import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
// src/server/auth-methods.ts?tss-serverfn-split
var getAuthMethods_createServerFn_handler = createServerRpc({
	id: "08a545ea00e627957c4f0b159a523fa0c6b344c9e9549052449104621a980c1d",
	name: "getAuthMethods",
	filename: "src/server/auth-methods.ts"
}, (opts) => getAuthMethods.__executeServer(opts));
var getAuthMethods = createServerFn({ method: "GET" }).handler(getAuthMethods_createServerFn_handler, async () => ({
	google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
	github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
	agentid: Boolean(process.env.AGENTID_CLIENT_ID && process.env.AGENTID_CLIENT_SECRET)
}));
export { getAuthMethods_createServerFn_handler };
