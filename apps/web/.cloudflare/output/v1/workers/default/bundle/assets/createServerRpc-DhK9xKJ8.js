import { f as TSS_SERVER_FUNCTION } from "./createServerFn-BK54modF.js";
// ../../node_modules/.pnpm/@tanstack+start-server-core@1.169.46/node_modules/@tanstack/start-server-core/dist/esm/createServerRpc.js
var createServerRpc = (serverFnMeta, splitImportFn) => {
	const url = "/_serverFn/" + serverFnMeta.id;
	return Object.assign(splitImportFn, {
		url,
		serverFnMeta,
		[TSS_SERVER_FUNCTION]: true
	});
};
export { createServerRpc as t };
