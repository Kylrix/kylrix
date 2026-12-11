# ─────────────────────────────────────────────────────────────────────────────
# Kylrix — Self-hosting management
# Single container: Next.js + local SQLite/libSQL.
# ─────────────────────────────────────────────────────────────────────────────

.PHONY: help install mint up down logs build restart status backup backup-sqld update clean shell

COMPOSE     := docker compose
BACKUP_DIR  := ./backups/$(shell date +%Y%m%d_%H%M%S)
DATA_VOLUME ?= kylrix-data
SQLD_VOLUME ?= kylrix-sqld-data

help: ## Show this help message
	@echo ""
	@echo "  Kylrix Self-Hosting"
	@echo "  ─────────────────────────────────────"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'
	@echo ""

install: ## One-command install (same as curl | bash selfhost.sh)
	@bash selfhost.sh

mint: ## Generate/preserve .env (auth secret, local DB path, product name)
	@bash selfhost/mint-env.sh

up: ## Start the app (pulls the published image if available)
	@$(COMPOSE) pull kylrix 2>/dev/null || true
	@$(COMPOSE) up -d kylrix
	@echo "  ✓ Running at $${APP_URL:-http://localhost:5003}"

down: ## Stop the app (data is preserved)
	@$(COMPOSE) down

logs: ## Follow app logs
	@$(COMPOSE) logs -f kylrix

build: ## Build the image locally
	@$(COMPOSE) build kylrix

restart: down up ## Restart the app

status: ## Show container status
	@$(COMPOSE) ps

update: ## Pull the newest published image and recreate
	@$(COMPOSE) pull kylrix
	@$(COMPOSE) up -d kylrix

backup: ## Back up the SQLite data volume to ./backups/
	@mkdir -p $(BACKUP_DIR)
	@docker run --rm -v $(DATA_VOLUME):/data:ro -v "$(shell pwd)/$(BACKUP_DIR)":/backup alpine \
		tar czf /backup/kylrix-data.tar.gz -C /data .
	@echo "  ✓ Backup saved to $(BACKUP_DIR)/kylrix-data.tar.gz"

backup-sqld: ## Back up the libSQL server (sqld) volume to ./backups/
	@mkdir -p $(BACKUP_DIR)
	@docker run --rm -v $(SQLD_VOLUME):/data:ro -v "$(shell pwd)/$(BACKUP_DIR)":/backup alpine \
		tar czf /backup/kylrix-sqld-data.tar.gz -C /data .
	@echo "  ✓ Backup saved to $(BACKUP_DIR)/kylrix-sqld-data.tar.gz"
	@echo "  Tip: stop the app first for a guaranteed-consistent snapshot."

clean: ## Remove the container and data volume (DESTRUCTIVE)
	@echo "⚠  This deletes the local database volume. Press Ctrl+C to abort."
	@sleep 5
	@$(COMPOSE) down -v --remove-orphans

shell: ## Open a shell in the running app container
	@$(COMPOSE) exec kylrix sh
