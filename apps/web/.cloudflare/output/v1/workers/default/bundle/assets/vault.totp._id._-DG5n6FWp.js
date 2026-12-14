import { t as PublicTotpView } from "./PublicTotpView-BYg_Rj_F.js";
import { n as Route } from "./router-CiT7hlJn.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/routes/vault.totp.$id.$.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
function LinkedPublicTotpPage() {
	const { signedIn, secret, comments } = Route.useLoaderData();
	const { _splat } = Route.useParams();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PublicTotpView, {
		secret,
		keySegments: _splat ? _splat.split("/").filter(Boolean) : [],
		signedIn,
		comments
	});
}
export { LinkedPublicTotpPage as component };
