# Self-host helpers

| File | Purpose |
|------|---------|
| `mint-env.sh` | Creates or updates `.env` with a local DB path, `BETTER_AUTH_SECRET`, and branding. Idempotent. |
| `Caddyfile` | Automatic-HTTPS reverse proxy used by `docker-compose.proxy.yml`. |
| `README.md` | This file. |
| `SKILL.md` | Agent-facing operational notes. |

The installer is [`../selfhost.sh`](../selfhost.sh); operator docs are [`../SELFHOST.md`](../SELFHOST.md).

A single container runs the Next.js standalone server against a local SQLite file in the `/app/data` volume. The schema is applied on boot by `scripts/selfhost-bootstrap.mjs`. Add `--sqld` (or the `docker-compose.sqld.yml` overlay) to run a bundled libSQL server instead of the local file. Appwrite, MariaDB, Redis, and their helper scripts were removed.
