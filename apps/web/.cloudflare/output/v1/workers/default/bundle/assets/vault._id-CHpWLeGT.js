import { t as PublicVaultView } from "./PublicVaultView-DR99rRBP.js";
import { D as Route } from "./router-CiT7hlJn.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/vault.$id.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function PublicVaultPage() {
	const { signedIn, secret, comments } = Route.useLoaderData();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PublicVaultView, {
		secret,
		signedIn,
		comments
	});
}
export { PublicVaultPage as component };
