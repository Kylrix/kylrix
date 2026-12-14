import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
import { C as Route, en as useNavigate } from "./router-CiT7hlJn.js";
import { t as LoaderCircle } from "./loader-circle-C0WxzduJ.js";
import { n as useWorkspace } from "./WorkspaceProvider-y8JC8rSA.js";
// src/routes/_app.app.$id.tsx?tsr-split=component
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function AppWorkspaceDeepLink() {
	const { id } = Route.useParams();
	const { userId } = Route.useLoaderData();
	const { workspaces, setActive } = useWorkspace();
	const navigate = useNavigate();
	(0, import_react.useEffect)(() => {
		if (id === userId) {
			setActive(null);
			navigate({
				to: "/ideas",
				replace: true
			});
			return;
		}
		if (workspaces.length === 0) return;
		if (workspaces.some((workspace) => workspace.id === id)) {
			setActive(id);
			navigate({
				to: "/ideas",
				replace: true
			});
			return;
		}
		navigate({
			to: "/workspaces",
			replace: true
		});
	}, [
		id,
		userId,
		workspaces,
		setActive,
		navigate
	]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "flex items-center justify-center py-16 text-[var(--ob-text-subtle)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoaderCircle, {
			size: 18,
			className: "animate-spin"
		})
	});
}
export { AppWorkspaceDeepLink as component };
