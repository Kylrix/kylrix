package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Addr                 string
	DatabaseURL          string
	Env                  string
	LogLevel             string
	SelfHosted           bool
	AllowedOrigins       []string
	RateLimitsDisabled   bool
	DBMaxConns           int32
	RealtimePollInterval time.Duration
	JobPollInterval      time.Duration
	JobWorkers           int
	ReadTimeout          time.Duration
	WriteTimeout         time.Duration
	ShutdownTimeout      time.Duration
}

func Load() (Config, error) {
	cfg := Config{
		Addr:                 env("KYLRIX_ADDR", ""),
		DatabaseURL:          env("KYLRIX_DATABASE_URL", env("DATABASE_URL", "postgres://kylrix:kylrix@127.0.0.1:5432/kylrix?sslmode=disable")),
		Env:                  strings.ToLower(env("KYLRIX_ENV", "development")),
		LogLevel:             strings.ToLower(env("KYLRIX_LOG_LEVEL", "info")),
		SelfHosted:           envBool("SELFHOSTED", true),
		AllowedOrigins:       splitCSV(env("KYLRIX_ALLOWED_ORIGINS", "http://localhost:3005,http://127.0.0.1:3005,http://localhost:5173,http://127.0.0.1:5173")),
		RateLimitsDisabled:   envBool("KYLRIX_RATE_LIMITS_DISABLED", false),
		DBMaxConns:           int32(envInt("KYLRIX_DB_MAX_CONNS", 20)),
		RealtimePollInterval: envDuration("KYLRIX_REALTIME_POLL_INTERVAL", 500*time.Millisecond),
		JobPollInterval:      envDuration("KYLRIX_JOB_POLL_INTERVAL", time.Second),
		JobWorkers:           envInt("KYLRIX_JOB_WORKERS", 2),
		ReadTimeout:          envDuration("KYLRIX_READ_TIMEOUT", 15*time.Second),
		WriteTimeout:         envDuration("KYLRIX_WRITE_TIMEOUT", 0),
		ShutdownTimeout:      envDuration("KYLRIX_SHUTDOWN_TIMEOUT", 10*time.Second),
	}
	if cfg.Addr == "" {
		port := env("PORT", "8080")
		host := env("BIND_HOST", "127.0.0.1")
		if strings.Contains(host, ":") && !strings.HasPrefix(host, "[") {
			host = "[" + host + "]"
		}
		cfg.Addr = host + ":" + port
	}
	if cfg.DBMaxConns < 1 {
		cfg.DBMaxConns = 1
	}
	if cfg.JobWorkers < 0 {
		cfg.JobWorkers = 0
	}
	if strings.TrimSpace(cfg.DatabaseURL) == "" {
		return Config{}, fmt.Errorf("KYLRIX_DATABASE_URL or DATABASE_URL is required")
	}
	return cfg, nil
}

func env(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func envBool(key string, fallback bool) bool {
	value, ok := os.LookupEnv(key)
	if !ok || strings.TrimSpace(value) == "" {
		return fallback
	}
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

func envInt(key string, fallback int) int {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(value)
	if err != nil {
		return fallback
	}
	return parsed
}

func envDuration(key string, fallback time.Duration) time.Duration {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	parsed, err := time.ParseDuration(value)
	if err != nil {
		return fallback
	}
	return parsed
}

func splitCSV(value string) []string {
	parts := strings.Split(value, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			out = append(out, strings.TrimRight(trimmed, "/"))
		}
	}
	return out
}
