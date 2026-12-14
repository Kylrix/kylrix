import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
// src/server/health.ts?tss-serverfn-split
/**
* Probes where runtime env actually lives. Returns counts and booleans only —
* never values. If the Worker boundary hides process.env, this reports it
* instead of letting a server function fail silently in production.
*/
var systemHealth_createServerFn_handler = createServerRpc({
	id: "c8803b73095a4cca5b08c56e0f1038e0fc76ff91aaccecc385e7b2d6529448f0",
	name: "systemHealth",
	filename: "src/server/health.ts"
}, (opts) => systemHealth.__executeServer(opts));
var systemHealth = createServerFn({ method: "GET" }).handler(systemHealth_createServerFn_handler, async () => {
	const processEnv = globalThis.process?.env ?? {};
	const processKeys = Object.keys(processEnv);
	let workerEnvKeys = 0;
	try {
		const worker = await import(
			/* @vite-ignore */
			"cloudflare:workers"
);
		workerEnvKeys = worker.env ? Object.keys(worker.env).length : 0;
	} catch {
		workerEnvKeys = 0;
	}
	return {
		processKeys: processKeys.length,
		hasTursoUrl: processKeys.includes("TURSO_DATABASE_URL"),
		hasTursoToken: processKeys.includes("TURSO_AUTH_TOKEN"),
		workerEnvKeys
	};
});
export { systemHealth_createServerFn_handler };
