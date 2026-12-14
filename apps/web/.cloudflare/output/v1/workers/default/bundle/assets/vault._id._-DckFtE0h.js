import { t as PublicVaultView } from "./PublicVaultView-DR99rRBP.js";
import { a as Route } from "./router-CiT7hlJn.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/vault.$id.$.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function LegacyPublicVaultPage() {
	const { signedIn, secret, comments } = Route.useLoaderData();
	const { _splat } = Route.useParams();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PublicVaultView, {
		secret,
		legacyKey: _splat ? _splat.split("/")[0] : void 0,
		signedIn,
		comments
	});
}
export { LegacyPublicVaultPage as component };
