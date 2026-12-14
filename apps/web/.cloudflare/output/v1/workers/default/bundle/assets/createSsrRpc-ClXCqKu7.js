import { t as getServerFnById } from "./__23tanstack-start-server-fn-resolver-BgPcOMwL.js";
import { f as TSS_SERVER_FUNCTION } from "./createServerFn-BK54modF.js";
// ../../node_modules/.pnpm/@tanstack+start-server-core@1.169.46/node_modules/@tanstack/start-server-core/dist/esm/createSsrRpc.js
var createSsrRpc = (functionId) => {
	const url = "/_serverFn/" + functionId;
	const serverFnMeta = { id: functionId };
	const fn = async (...args) => {
		return (await getServerFnById(functionId, { origin: "server" }))(...args);
	};
	return Object.assign(fn, {
		url,
		serverFnMeta,
		[TSS_SERVER_FUNCTION]: true
	});
};
export { createSsrRpc as t };
