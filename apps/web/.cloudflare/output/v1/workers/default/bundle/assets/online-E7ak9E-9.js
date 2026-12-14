import { o as __toESM } from "./rolldown-runtime-CYn-dmlW.js";
import { i as require_react } from "./useRouter-DWvO9hkB.js";
// src/lib/offline/online.ts
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
function useOnlineTick() {
	const [tick, setTick] = (0, import_react.useState)(0);
	(0, import_react.useEffect)(() => {
		const retry = () => setTick((value) => value + 1);
		window.addEventListener("online", retry);
		return () => window.removeEventListener("online", retry);
	}, []);
	return tick;
}
export { useOnlineTick as t };
