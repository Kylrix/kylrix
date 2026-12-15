import { defineConfig } from "cf/config";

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
		entrypoint: "@tanstack/react-start/server-entry",
		domains: ["kylrix.tech", "kylrix.space", "www.kylrix.space"],
	},
});
