import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { o as apiBillingStatus } from "./api-v1-zb3c3I23.js";
// src/server/billing.ts?tss-serverfn-split
var getBillingStatus_createServerFn_handler = createServerRpc({
	id: "55bdf567138ec731c364cc70ecdbfb73633643adb9f6908d16fa437498c3d796",
	name: "getBillingStatus",
	filename: "src/server/billing.ts"
}, (opts) => getBillingStatus.__executeServer(opts));
var getBillingStatus = createServerFn({ method: "GET" }).handler(getBillingStatus_createServerFn_handler, async () => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) return null;
	return apiBillingStatus(session.user.id);
});
export { getBillingStatus_createServerFn_handler };
