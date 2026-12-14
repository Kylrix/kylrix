import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react, r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// src/components/workspace/WorkspaceProvider.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var STORAGE_KEY = "kylrix_active_workspace";
var WorkspaceContext = (0, import_react.createContext)({
	workspaces: [],
	active: null,
	setActive: () => {}
});
function WorkspaceProvider({ workspaces, children }) {
	const [activeId, setActiveId] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (!stored) return;
		if (workspaces.some((workspace) => workspace.id === stored)) setActiveId(stored);
		else localStorage.removeItem(STORAGE_KEY);
	}, [workspaces]);
	const active = workspaces.find((workspace) => workspace.id === activeId) ?? null;
	const setActive = (id) => {
		if (id) localStorage.setItem(STORAGE_KEY, id);
		else localStorage.removeItem(STORAGE_KEY);
		setActiveId(id);
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(WorkspaceContext.Provider, {
		value: {
			workspaces,
			active,
			setActive
		},
		children
	});
}
function useWorkspace() {
	return (0, import_react.useContext)(WorkspaceContext);
}
export { useWorkspace as n, WorkspaceProvider as t };
