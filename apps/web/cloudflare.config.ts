import { bindings, defineConfig, exports, triggers } from "cf/config";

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
			"enable_ctx_exports",
		],
		entrypoint: "./src/server.ts",
		exports: {
			StrictRateLimiter: exports.durableObject({ storage: "sqlite" }),
		},
		domains: ["kylrix.tech", "kylrix.space", "www.kylrix.space"],
		placement: { mode: "smart" },
		env: {
			JOBS: bindings.queue({ name: "kylrix-jobs" }),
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
