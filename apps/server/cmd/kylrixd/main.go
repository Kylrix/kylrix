package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/kylrix/kylrix/apps/server/internal/app"
	"github.com/kylrix/kylrix/apps/server/internal/config"
	"github.com/kylrix/kylrix/apps/server/internal/db"
	"github.com/kylrix/kylrix/apps/server/internal/httpapi"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("invalid configuration", "error", err.Error())
		os.Exit(1)
	}
	logger := newLogger(cfg)
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	startupCtx, cancelStartup := context.WithTimeout(ctx, 30*time.Second)
	pool, err := db.Open(startupCtx, cfg.DatabaseURL, cfg.DBMaxConns)
	if err != nil {
		cancelStartup()
		logger.Error("database connection failed", "error", err.Error())
		os.Exit(1)
	}
	defer pool.Close()

	if !strings.EqualFold(os.Getenv("KYLRIX_AUTO_MIGRATE"), "false") {
		if err := db.Migrate(startupCtx, pool); err != nil {
			cancelStartup()
			logger.Error("database migration failed", "error", err.Error())
			os.Exit(1)
		}
	}
	cancelStartup()

	application := app.New(pool, cfg, logger)
	api := httpapi.New(application, cfg, logger)

	server := &http.Server{
		Addr:              cfg.Addr,
		Handler:           api.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       cfg.ReadTimeout,
		WriteTimeout:      cfg.WriteTimeout,
		IdleTimeout:       120 * time.Second,
	}

	var workers sync.WaitGroup
	if cfg.JobWorkers > 0 {
		for i := 0; i < cfg.JobWorkers; i++ {
			workers.Add(1)
			go func(workerID int) {
				defer workers.Done()
				runJobWorker(ctx, application, cfg.JobPollInterval, logger.With("worker", workerID))
			}(i)
		}
	}
	workers.Add(1)
	go func() {
		defer workers.Done()
		runRealtimeCleanup(ctx, application, logger)
	}()

	serveErr := make(chan error, 1)
	go func() {
		logger.Info("kylrixd listening",
			"addr", cfg.Addr, "env", cfg.Env, "node", "go-additive",
			"version", application.Version(), "selfHosted", cfg.SelfHosted,
			"jobWorkers", cfg.JobWorkers)
		serveErr <- server.ListenAndServe()
	}()

	select {
	case <-ctx.Done():
		logger.Info("shutdown requested")
	case err := <-serveErr:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server failed", "error", err.Error())
		}
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		logger.Warn("graceful shutdown failed", "error", err.Error())
		_ = server.Close()
	}
	stop()
	workers.Wait()
}

func newLogger(cfg config.Config) *slog.Logger {
	level := slog.LevelInfo
	switch strings.ToLower(cfg.LogLevel) {
	case "debug":
		level = slog.LevelDebug
	case "warn", "warning":
		level = slog.LevelWarn
	case "error":
		level = slog.LevelError
	}
	if cfg.Env == "development" {
		return slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: level}))
	}
	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: level}))
}

func runJobWorker(ctx context.Context, application *app.App, poll time.Duration, logger *slog.Logger) {
	if poll <= 0 {
		poll = time.Second
	}
	ticker := time.NewTicker(poll)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			for {
				processed, err := application.ProcessNextOutboxJob(ctx)
				if err != nil {
					if ctx.Err() == nil {
						logger.Warn("outbox worker error", "error", err.Error())
					}
					break
				}
				if !processed {
					break
				}
			}
		}
	}
}

func runRealtimeCleanup(ctx context.Context, application *app.App, logger *slog.Logger) {
	ticker := time.NewTicker(30 * time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			deleted, err := application.CleanupOldRealtimeEvents(ctx, 72*time.Hour)
			if err != nil {
				if ctx.Err() == nil {
					logger.Warn("realtime cleanup failed", "error", err.Error())
				}
				continue
			}
			if deleted > 0 {
				logger.Info("realtime events pruned", "deleted", deleted)
			}
		}
	}
}
