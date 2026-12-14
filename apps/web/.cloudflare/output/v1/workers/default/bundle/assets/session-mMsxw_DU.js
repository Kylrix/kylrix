import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/session.ts?tss-serverfn-split
var getCurrentSession_createServerFn_handler = createServerRpc({
	id: "5138599a263fe2b506500747f98167e13066730ea003ce76aa4d997ced7c2e66",
	name: "getCurrentSession",
	filename: "src/server/session.ts"
}, (opts) => getCurrentSession.__executeServer(opts));
var getCurrentSession = createServerFn({ method: "GET" }).handler(getCurrentSession_createServerFn_handler, async () => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) return null;
	const username = "username" in session.user && typeof session.user.username === "string" ? session.user.username : null;
	return {
		id: session.user.id,
		name: session.user.name,
		email: session.user.email,
		username,
		image: session.user.image ?? null
	};
});
export { getCurrentSession_createServerFn_handler };
