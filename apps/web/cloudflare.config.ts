import { bindings, defineConfig, triggers } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .env.local, dist/server/.dev.vars. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
	worker: {
		name: "app",
		compatibilityDate: "2025-09-02",
		compatibilityFlags: [
			"nodejs_compat",
		],
		entrypoint: "./src/server.ts",
		domains: ["kylrix.tech", "kylrix.space", "www.kylrix.space"],
		placement: { mode: "smart" },
		env: {
			JOBS: bindings.queue({ name: "kylrix-jobs" }),
			RL_AUTH: bindings.rateLimit({
				namespace: "kylrix-auth",
				simple: { limit: 120, period: 60 },
			}),
			RL_AUTH_STRICT: bindings.rateLimit({
				namespace: "kylrix-auth-strict",
				simple: { limit: 10, period: 10 },
			}),
			RL_MCP: bindings.rateLimit({
				namespace: "kylrix-mcp",
				simple: { limit: 300, period: 60 },
			}),
			RL_API: bindings.rateLimit({
				namespace: "kylrix-api",
				simple: { limit: 300, period: 60 },
			}),
			RL_PUBLIC: bindings.rateLimit({
				namespace: "kylrix-public",
				simple: { limit: 60, period: 60 },
			}),
			RL_PAGE: bindings.rateLimit({
				namespace: "kylrix-page",
				simple: { limit: 300, period: 60 },
			}),
		},
		triggers: [
			triggers.scheduled({ schedule: "* * * * *" }),
			triggers.queue({
				name: "kylrix-jobs",
				deadLetterQueue: "kylrix-jobs-dlq",
				maxBatchSize: 10,
				maxBatchTimeout: 5,
				maxConcurrency: 1,
				maxRetries: 5,
				retryDelay: 30,
			}),
		],
		logpush: true,
		observability: {
			enabled: true,
			redactQueryString: true,
			issues: { enabled: true },
			logs: {
				enabled: true,
				invocationLogs: true,
				persist: true,
			},
			traces: {
				enabled: true,
				persist: true,
			},
		},
	},
});
