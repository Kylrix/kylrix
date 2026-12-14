import { o as __toESM, r as __exportAll } from "./rolldown-runtime-CYn-dmlW.js";
import { O as rootRouteId, S as getUrlScheme, T as isModuleNotFoundError, _ as invariant, a as _getAssetMatches, b as escapeHtml, d as createNonReactiveReadonlyStore, g as trimPathRight, h as trimPathLeft, m as removeTrailingSlash, n as dummyMatchContext, p as cleanPath, r as matchContext, s as RouterCore, u as createNonReactiveMutableStore, w as isDangerousProtocol, x as functionalUpdate, y as deepEqual } from "./matchContext-BEZcmRUb.js";
import { i as require_react, r as require_jsx_runtime, t as useRouter } from "./useRouter-DWvO9hkB.js";
import { n as useHydrated } from "./ClientOnly-BwFpuX4_.js";
import { a as getScriptPreloadAttrs, c as resolveManifestCssLink, i as getAssetCrossOrigin, t as appendUniqueUserTags } from "./manifest-BA3d_1py.js";
import "./useSelector-DBuGWEOW.js";
import { r as redirect } from "./redirect-CLVB29bE.js";
import { $ as capitalizeFirstLetter, E as jwtVerify, J as PASSKEY_ERROR_CODES, Q as buildSignedOAuthQuery, T as importJWK, X as PACKAGE_VERSION, Y as USERNAME_ERROR_CODES, Z as PACKAGE_VERSION$1, a as oauthProviderAuthServerMetadata, at as getBaseURL, et as toKebabCase$1, i as PAT_SCOPES, it as isSafeUrlScheme, n as auth, nt as isPayloadMethod, o as oauthProviderOpenIdConfigMetadata, q as PACKAGE_VERSION$2, r as authBaseURL, rt as defu, t as KYLRIX_OAUTH_SCOPES, tt as createFetch } from "./auth-Yf8khZfg.js";
import { t as createSsrRpc } from "./createSsrRpc-ClXCqKu7.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { t as reactUse } from "./utils-Bvu7abCy.js";
import { n as listNotifications } from "./notifications-DW3sIAFL.js";
import { d as listWorkspaces, s as getWorkspaceJoinPreview } from "./workspaces-H5fRHDT-.js";
import { $ as apiListEvents, $n as listInstalledFlowIds, A as apiDeleteVaultItem, An as scopeCatalog, At as apiSyncAccount, B as apiGetIdea, Bt as apiUpdateVaultItem, C as apiDeleteEvent, Cn as getEnclaveEnvelopeForPat, Ct as apiResumeAgentSession, D as apiDeleteIdea, Dn as normalizeScopes, Dt as apiSignIn, E as apiDeleteGoal, En as listTokensForUser, Et as apiSendThreadMessage, F as apiGetChat, Fn as getFormDetail, Ft as apiUpdateFlow, G as apiGetWorkspace, Gn as getFlow, Gt as scopeOk, H as apiGetThread, Ht as apiVaultKeychainStatus, I as apiGetEvent, In as getPublicForm, It as apiUpdateForm, J as apiListAgentMessages, Jn as getPublicFlow, K as apiInviteCollaborator, Kn as getFlowActivation, L as apiGetFlow, Ln as listFormResponses, Lt as apiUpdateGoal, M as apiEnsureThread, Mn as verifyBearer, Mt as apiUnlockVault, N as apiGetAgentBrief, Nt as apiUpdateAgentSession, O as apiDeleteTag, Ot as apiSignUp, P as apiGetAgentSession, Pt as apiUpdateEvent, Q as apiListChats, Qn as listFlows, R as apiGetForm, Rn as listForms, Rt as apiUpdateIdea, S as apiDeleteChatChannel, Sn as createTokenForUser, St as apiRespondCollaborator, T as apiDeleteForm, Tn as listTokens, Tt as apiSendChatMessage, U as apiGetTotp, V as apiGetPublicVaultItem, Vt as apiUpdateWorkspace, W as apiGetVaultItem, Wt as resolveMek, X as apiListChatChannels, Y as apiListAgentSessions, Z as apiListChatMessages, Zn as listFlowRuns, _ as apiCreateTag, _n as FlowBindingService, _t as apiProfile, a as apiAuthStatus, at as apiListIdentities, b as apiCreateWorkspace, bn as workspaceScopeKey, bt as apiRemoveWorkspaceCollaborator, c as apiCreateAgentSession, cn as cancelScheduledJob, ct as apiListSharedWithMe, d as apiCreateEvent, dn as rescheduleJob, dr as getAgentSession, dt as apiListThreads, er as listSharedFlows, et as apiListFlows, f as apiCreateFlow, fn as runDueScheduledJobs, fr as getAgentSessionHandoff, ft as apiListTotp, g as apiCreateIdea, gn as normalizeScope, gr as listAgentSessions, gt as apiPostAgentMessage, h as apiCreateHarnessSession, hn as FlowInstallService, hr as listAgentMessages, ht as apiListWorkspaces, i as apiAttachWorkspaceObject, it as apiListIdeas, j as apiDeleteWorkspace, jn as updateTokenScopesForUser, jt as apiSyncHandshake, k as apiDeleteTotp, kn as revokeTokenForUser, kt as apiSubmitFeedback, l as apiCreateChat, ln as createScheduledJob, lt as apiListTags, m as apiCreateGoal, mn as runServerFlow, mr as getPublicAgentSession, mt as apiListWorkspaceCollaborators, n as apiAddWorkspaceCollaborator, nt as apiListForms, o as apiBillingStatus, ot as apiListObjects, p as apiCreateForm, pr as getPublicAgentMessage, pt as apiListVaultItems, q as apiListAgentCheckpoints, r as apiAppendHarnessMirror, rt as apiListGoals, s as apiCreateAgentCheckpoint, st as apiListResourceCollaborators, t as ApiError, tt as apiListFormResponses, u as apiCreateChatChannel, un as listScheduledJobs, ut as apiListThreadMessages, v as apiCreateTotp, vn as objectScopeKey, vt as apiPublishFlow, w as apiDeleteFlow, wn as getOwnedToken, wt as apiSearch, x as apiDeleteAgentSession, xt as apiRenameChatChannel, y as apiCreateVaultItem, yt as apiRemoveCollaborator, z as apiGetGoal, zt as apiUpdateTotp } from "./api-v1-zb3c3I23.js";
import { B as sponsorships, C as ideas, J as userBadges, K as totpSecrets, L as profiles, N as oauthConsent, Q as workflows, S as goals, T as jwks, V as subscriptions, X as vaultItems, Z as verification, at as eq, bt as sql, c as billingTransactions, g as events, h as discordConnections, it as and, k as oauthAccessToken, l as billingWebhookLogs, lt as inArray, o as agents, q as user, rt as desc, t as db, tt as workspaces, vt as or, x as forms, y as flowRuns } from "./client-BTpqLAng.js";
import { c as PaymentMethod, i as resolveAdapterForMethod, n as resolveBillingSuccessUrl, o as tierFromKelviqPlanIdentifier, s as require_dist, t as resolveBillingNotifyUrl } from "./urls-3tFolPWd.js";
import { a as releaseCheckoutIpnLock, i as registerPendingCheckout, n as getPendingCheckout, r as markPendingCheckoutConsumed, t as acquireCheckoutIpnLock } from "./pending-DCgsXIJS.js";
import { a as recordCouponRedemption, i as inspectCoupon, l as monthsFromPlanId, n as claimCouponForUser, o as validateCouponForUser, r as consumeCouponForCheckout, s as calculateTotalSubscriptionPrice, u as resolveCheckoutPlan } from "./coupons-B2wHE9Jh.js";
import { n as logBillingWebhook, r as syncSubscriptionPrefs, t as activatePaidSubscription } from "./fulfillment-D7Nqxb75.js";
import { createHash, createVerify } from "node:crypto";
import { c as verifyTelegramSecretToken, i as handleTelegramUpdate, o as syncTelegramBot, t as TELEGRAM_BOT_COMMANDS } from "./telegram-CbeQk7h2.js";
// ../../node_modules/.pnpm/@tanstack+router-core@1.172.0/node_modules/@tanstack/router-core/dist/esm/ssr/bodyScripts.js
function getSsrBodyScriptParts(matches, manifest, nonce, routeScriptAttrs) {
	const assetMatches = _getAssetMatches(matches);
	const routeScripts = [];
	const manifestScripts = [];
	for (const match of assetMatches) for (const script of Array.isArray(match.scripts) ? match.scripts : []) {
		if (!script) continue;
		const { children, ...attrs } = script;
		routeScripts.push({
			tag: "script",
			attrs: {
				...attrs,
				...routeScriptAttrs,
				nonce
			},
			children
		});
	}
	if (manifest) for (const match of assetMatches) for (const asset of manifest.routes[match.routeId]?.scripts ?? []) manifestScripts.push({
		tag: "script",
		attrs: {
			...asset.attrs,
			nonce
		},
		children: asset.children
	});
	return [routeScripts, manifestScripts];
}
function composeSsrBodyScripts([routeScripts, manifestScripts], initialHydrationScripts) {
	if (!initialHydrationScripts) return [...routeScripts, ...manifestScripts];
	return [
		...initialHydrationScripts.before,
		...routeScripts,
		...manifestScripts,
		initialHydrationScripts.boundary
	];
}
// ../../node_modules/.pnpm/@tanstack+router-core@1.172.0/node_modules/@tanstack/router-core/dist/esm/route.js
var BaseRoute = class {
	get to() {
		return this._to;
	}
	get id() {
		return this._id;
	}
	get path() {
		return this._path;
	}
	get fullPath() {
		return this._fullPath;
	}
	constructor(options) {
		this.init = (originalIndex) => {
			this.originalIndex = originalIndex;
			this._branch = void 0;
			const options = this.options;
			const isRoot = !options?.path && !options?.id;
			this.parentRoute = this.options.getParentRoute?.();
			if (isRoot) this._path = rootRouteId;
			else if (!this.parentRoute) invariant();
			let path = isRoot ? rootRouteId : options?.path;
			if (path && path !== "/") path = trimPathLeft(path);
			const customId = options?.id || path;
			const id = isRoot ? rootRouteId : cleanPath((this.parentRoute.id === "__root__" ? "" : this.parentRoute.id) + "/" + (customId ?? ""));
			if (path === "__root__") path = "/";
			const fullPath = id === "__root__" ? "/" : path === void 0 ? this.parentRoute.fullPath : cleanPath(this.parentRoute.fullPath + "/" + path);
			this._path = path;
			this._id = id;
			this._fullPath = fullPath;
			this._to = trimPathRight(fullPath);
		};
		this.addChildren = (children) => {
			return this._addFileChildren(children);
		};
		this._addFileChildren = (children) => {
			if (Array.isArray(children)) this.children = children;
			if (typeof children === "object" && children !== null) this.children = Object.values(children);
			return this;
		};
		this._addFileTypes = () => {
			return this;
		};
		this.updateLoader = (options) => {
			Object.assign(this.options, options);
			return this;
		};
		this.update = (options) => {
			Object.assign(this.options, options);
			return this;
		};
		this.lazy = (lazyFn) => {
			this.lazyFn = lazyFn;
			return this;
		};
		this.redirect = (opts) => redirect({
			from: this.fullPath,
			...opts
		});
		this.options = options || {};
		this.isRoot = !options?.getParentRoute;
		if (options?.id && options?.path) throw new Error(`Route cannot have both an 'id' and a 'path' option.`);
	}
};
var BaseRootRoute = class extends BaseRoute {
	constructor(options) {
		super(options);
	}
};
// ../../node_modules/.pnpm/@tanstack+store@0.11.3/node_modules/@tanstack/store/dist/alien.js
/* @__NO_SIDE_EFFECTS__ */
function createReactiveSystem({ update, notify, unwatched }) {
	return {
		link,
		unlink,
		propagate,
		checkDirty,
		shallowPropagate
	};
	function link(dep, sub, version) {
		const prevDep = sub.depsTail;
		if (prevDep !== void 0 && prevDep.dep === dep) return;
		const nextDep = prevDep !== void 0 ? prevDep.nextDep : sub.deps;
		if (nextDep !== void 0 && nextDep.dep === dep) {
			nextDep.version = version;
			sub.depsTail = nextDep;
			return;
		}
		const prevSub = dep.subsTail;
		if (prevSub !== void 0 && prevSub.version === version && prevSub.sub === sub) return;
		const newLink = sub.depsTail = dep.subsTail = {
			version,
			dep,
			sub,
			prevDep,
			nextDep,
			prevSub,
			nextSub: void 0
		};
		if (nextDep !== void 0) nextDep.prevDep = newLink;
		if (prevDep !== void 0) prevDep.nextDep = newLink;
		else sub.deps = newLink;
		if (prevSub !== void 0) prevSub.nextSub = newLink;
		else dep.subs = newLink;
	}
	function unlink(link, sub = link.sub) {
		const dep = link.dep;
		const prevDep = link.prevDep;
		const nextDep = link.nextDep;
		const nextSub = link.nextSub;
		const prevSub = link.prevSub;
		if (nextDep !== void 0) nextDep.prevDep = prevDep;
		else sub.depsTail = prevDep;
		if (prevDep !== void 0) prevDep.nextDep = nextDep;
		else sub.deps = nextDep;
		if (nextSub !== void 0) nextSub.prevSub = prevSub;
		else dep.subsTail = prevSub;
		if (prevSub !== void 0) prevSub.nextSub = nextSub;
		else if ((dep.subs = nextSub) === void 0) unwatched(dep);
		return nextDep;
	}
	function propagate(link) {
		let next = link.nextSub;
		let stack;
		top: do {
			const sub = link.sub;
			let flags = sub.flags;
			if (!(flags & 60)) sub.flags = flags | 32;
			else if (!(flags & 12)) flags = 0;
			else if (!(flags & 4)) sub.flags = flags & -9 | 32;
			else if (!(flags & 48) && isValidLink(link, sub)) {
				sub.flags = flags | 40;
				flags &= 1;
			} else flags = 0;
			if (flags & 2) notify(sub);
			if (flags & 1) {
				const subSubs = sub.subs;
				if (subSubs !== void 0) {
					const nextSub = (link = subSubs).nextSub;
					if (nextSub !== void 0) {
						stack = {
							value: next,
							prev: stack
						};
						next = nextSub;
					}
					continue;
				}
			}
			if ((link = next) !== void 0) {
				next = link.nextSub;
				continue;
			}
			while (stack !== void 0) {
				link = stack.value;
				stack = stack.prev;
				if (link !== void 0) {
					next = link.nextSub;
					continue top;
				}
			}
			break;
		} while (true);
	}
	function checkDirty(link, sub) {
		let stack;
		let checkDepth = 0;
		let dirty = false;
		top: do {
			const dep = link.dep;
			const flags = dep.flags;
			if (sub.flags & 16) dirty = true;
			else if ((flags & 17) === 17) {
				if (update(dep)) {
					const subs = dep.subs;
					if (subs.nextSub !== void 0) shallowPropagate(subs);
					dirty = true;
				}
			} else if ((flags & 33) === 33) {
				if (link.nextSub !== void 0 || link.prevSub !== void 0) stack = {
					value: link,
					prev: stack
				};
				link = dep.deps;
				sub = dep;
				++checkDepth;
				continue;
			}
			if (!dirty) {
				const nextDep = link.nextDep;
				if (nextDep !== void 0) {
					link = nextDep;
					continue;
				}
			}
			while (checkDepth--) {
				const firstSub = sub.subs;
				const hasMultipleSubs = firstSub.nextSub !== void 0;
				if (hasMultipleSubs) {
					link = stack.value;
					stack = stack.prev;
				} else link = firstSub;
				if (dirty) {
					if (update(sub)) {
						if (hasMultipleSubs) shallowPropagate(firstSub);
						sub = link.sub;
						continue;
					}
					dirty = false;
				} else sub.flags &= -33;
				sub = link.sub;
				const nextDep = link.nextDep;
				if (nextDep !== void 0) {
					link = nextDep;
					continue top;
				}
			}
			return dirty;
		} while (true);
	}
	function shallowPropagate(link) {
		do {
			const sub = link.sub;
			const flags = sub.flags;
			if ((flags & 48) === 32) {
				sub.flags = flags | 16;
				if ((flags & 6) === 2) notify(sub);
			}
		} while ((link = link.nextSub) !== void 0);
	}
	function isValidLink(checkLink, sub) {
		let link = sub.depsTail;
		while (link !== void 0) {
			if (link === checkLink) return true;
			link = link.prevDep;
		}
		return false;
	}
}
var queuedEffects = [];
var { link, unlink, propagate, checkDirty, shallowPropagate } = /* @__PURE__ */ createReactiveSystem({
	update(atom) {
		return atom._update();
	},
	notify(effect) {
		queuedEffects[queuedEffectsLength++] = effect;
		effect.flags &= -3;
	},
	unwatched(atom) {
		if (atom.depsTail !== void 0) {
			atom.depsTail = void 0;
			atom.flags = 17;
			purgeDeps(atom);
		}
	}
});
var queuedEffectsLength = 0;
function purgeDeps(sub) {
	const depsTail = sub.depsTail;
	let dep = depsTail !== void 0 ? depsTail.nextDep : sub.deps;
	while (dep !== void 0) dep = unlink(dep, sub);
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useMatch.js
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
/**
* Read and select the nearest or targeted route match.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useMatchHook
*/
function useMatch(opts) {
	const router = useRouter();
	const nearestRouteId = import_react.useContext(opts.from ? dummyMatchContext : matchContext);
	const routeId = opts.from ?? nearestRouteId;
	const matchStore = router.stores.getMatchStore(routeId);
	{
		const match = matchStore.get();
		if (!match) {
			if (opts.shouldThrow ?? true) invariant();
			return;
		}
		return opts.select ? opts.select(match) : match;
	}
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useLoaderData.js
/**
* Read and select the current route's loader data with type‑safety.
*
* Options:
* - `from`/`strict`: Choose which route's data to read and strictness
* - `select`: Map the loader data to a derived value
* - `structuralSharing`: Enable structural sharing for stable references
*
* @returns The loader data (or selected value) for the matched route.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useLoaderDataHook
*/
function useLoaderData(opts) {
	return useMatch({
		from: opts.from,
		strict: opts.strict,
		structuralSharing: opts.structuralSharing,
		select: (match) => {
			return opts.select ? opts.select(match.loaderData) : match.loaderData;
		}
	});
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useLoaderDeps.js
/**
* Read and select the current route's loader dependencies object.
*
* Options:
* - `from`: Choose which route's loader deps to read
* - `select`: Map the deps to a derived value
* - `structuralSharing`: Enable structural sharing for stable references
*
* @returns The loader deps (or selected value) for the matched route.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useLoaderDepsHook
*/
function useLoaderDeps(opts) {
	const { select, ...rest } = opts;
	return useMatch({
		...rest,
		select: (match) => {
			return select ? select(match.loaderDeps) : match.loaderDeps;
		}
	});
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useParams.js
/**
* Access the current route's path parameters with type-safety.
*
* Options:
* - `from`/`strict`: Specify the matched route and whether to enforce strict typing
* - `select`: Project the params object to a derived value for memoized renders
* - `structuralSharing`: Enable structural sharing for stable references
* - `shouldThrow`: Throw if the route is not found in strict contexts
*
* @returns The params object (or selected value) for the matched route.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useParamsHook
*/
function useParams(opts) {
	return useMatch({
		from: opts.from,
		shouldThrow: opts.shouldThrow,
		structuralSharing: opts.structuralSharing,
		strict: opts.strict,
		select: (match) => {
			const params = opts.strict === false ? match.params : match._strictParams;
			return opts.select ? opts.select(params) : params;
		}
	});
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useSearch.js
/**
* Read and select the current route's search parameters with type-safety.
*
* Options:
* - `from`/`strict`: Control which route's search is read and how strictly it's typed
* - `select`: Map the search object to a derived value for render optimization
* - `structuralSharing`: Enable structural sharing for stable references
* - `shouldThrow`: Throw when the route is not found (strict contexts)
*
* @returns The search object (or selected value) for the matched route.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useSearchHook
*/
function useSearch(opts) {
	return useMatch({
		from: opts.from,
		strict: opts.strict,
		shouldThrow: opts.shouldThrow,
		structuralSharing: opts.structuralSharing,
		select: (match) => {
			return opts.select ? opts.select(match.search) : match.search;
		}
	});
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useNavigate.js
/**
* Imperative navigation hook.
*
* Returns a stable `navigate(options)` function to change the current location
* programmatically. Prefer the `Link` component for user-initiated navigation,
* and use this hook from effects, callbacks, or handlers where imperative
* navigation is required.
*
* Options:
* - `from`: Optional route base used to resolve relative `to` paths.
*
* @returns A function that accepts `NavigateOptions`.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useNavigateHook
*/
function useNavigate(_defaultOpts) {
	const router = useRouter();
	return import_react.useCallback((options) => {
		return router.navigate({
			...options,
			from: options.from ?? _defaultOpts?.from
		});
	}, [_defaultOpts?.from, router]);
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useRouteContext.js
/**
* Read and select the current route's context with type-safety.
*
* Options:
* - `from`/`strict`: Choose which route's context to read and strictness
* - `select`: Map the route context to a derived value
* - `structuralSharing`: Enable structural sharing for stable references
*
* @returns The route context (or selected value) for the matched route.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useRouteContextHook
*/
function useRouteContext(opts) {
	return useMatch({
		...opts,
		select: (match) => opts.select ? opts.select(match.context) : match.context
	});
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/link.js
var import_jsx_runtime = require_jsx_runtime();
function resolveExternalLink(to, protocolAllowlist) {
	const scheme = typeof to === "string" && getUrlScheme(to);
	if (!scheme) return;
	if (!protocolAllowlist.has(scheme)) return null;
	return to;
}
function resolveIsActive(location, next, activeOptions, basepath) {
	const currentPath = removeTrailingSlash(location.pathname, basepath);
	const nextPath = removeTrailingSlash(next.pathname, basepath);
	if (activeOptions?.exact ? currentPath !== nextPath : !(currentPath.startsWith(nextPath) && (currentPath.length === nextPath.length || currentPath[nextPath.length] === "/"))) return false;
	if (activeOptions?.includeSearch ?? true) {
		if (!deepEqual(location.search, next.search, !activeOptions?.exact, activeOptions?.explicitUndefined)) return false;
	}
	return !activeOptions?.includeHash || location.hash === next.hash;
}
function useLinkProps(options, forwardedRef, host) {
	return getServerLinkProps(useRouter(), options, forwardedRef, host);
}
var STATIC_EMPTY_OBJECT = {};
var STATIC_ACTIVE_OBJECT = { className: "active" };
var ROUTER_OPTION_KEYS = /* @__PURE__ */ new Set([
	"to",
	"params",
	"search",
	"hash",
	"state",
	"mask",
	"from",
	"unsafeRelative",
	"reloadDocument",
	"preload",
	"preloadDelay",
	"hashScrollIntoView",
	"replace",
	"startTransition",
	"resetScroll",
	"viewTransition",
	"ignoreBlocker",
	"activeProps",
	"inactiveProps",
	"activeOptions",
	"_asChild"
]);
function collectElementProps(options, host) {
	const props = {};
	for (const key in options) {
		if (ROUTER_OPTION_KEYS.has(key) || key === "type" && host !== void 0 || key === "disabled" && host === "a") continue;
		props[key] = options[key];
	}
	return props;
}
function applyLinkState(props, options, isActive, href, linkDisabled, host) {
	const { activeProps, inactiveProps, className, style, target } = options;
	const stateProps = functionalUpdate(isActive ? activeProps : inactiveProps, {}) ?? (isActive ? STATIC_ACTIVE_OBJECT : STATIC_EMPTY_OBJECT);
	Object.assign(props, stateProps);
	props.href = href;
	if (host !== "a") props.disabled = linkDisabled;
	props.target = target;
	const stateStyle = stateProps.style;
	if (style || stateStyle) props.style = style && stateStyle ? {
		...style,
		...stateStyle
	} : style || stateStyle;
	const stateClassName = stateProps.className;
	if (className || stateClassName) props.className = className ? stateClassName ? `${className} ${stateClassName}` : className : stateClassName;
	if (linkDisabled) {
		props.role = "link";
		props["aria-disabled"] = true;
	}
	if (isActive) {
		props["data-status"] = "active";
		props["aria-current"] = "page";
	}
	return props;
}
function getServerLinkProps(router, options, forwardedRef, host) {
	const { to, disabled, activeOptions } = options;
	const directExternalLink = resolveExternalLink(to, router.protocolAllowlist);
	const next = directExternalLink === void 0 ? router.buildLocation(options) : void 0;
	const hrefOption = next ? getHrefOption(next, router, disabled) : directExternalLink ?? void 0;
	const linkDisabled = disabled || !hrefOption;
	const externalLink = directExternalLink ?? (hrefOption && getUrlScheme(hrefOption) ? hrefOption : void 0);
	const props = collectElementProps(options, host);
	props.ref = forwardedRef;
	if (externalLink) {
		props.href = externalLink;
		return props;
	}
	return applyLinkState(props, options, !!next && !(!disabled && !hrefOption) && !activeOptions?.includeHash && resolveIsActive(router.stores.location.get(), next, activeOptions, router.basepath), hrefOption, linkDisabled, host);
}
function getHrefOption(next, router, disabled) {
	if (disabled) return;
	const location = next.maskedLocation ?? next;
	const href = location.external ? location.publicHref : router.history.createHref(location.publicHref) || "/";
	if ((location.external || href !== location.publicHref) && isDangerousProtocol(href, router.protocolAllowlist)) return;
	return href;
}
/**
* A strongly-typed anchor component for declarative navigation.
* Handles path, search, hash and state updates with optional route preloading
* and active-state styling.
*
* Props:
* - `preload`: Controls route preloading (eg. 'intent', 'render', 'viewport', true/false)
* - `preloadDelay`: Delay in ms before preloading on focus, hover, or viewport entry
* - `activeProps`/`inactiveProps`: Additional props merged when link is active/inactive
* - `resetScroll`/`hashScrollIntoView`: Control scroll behavior on navigation
* - `viewTransition`/`startTransition`: Use View Transitions/React transitions for navigation
* - `ignoreBlocker`: Bypass registered blockers
*
* @returns An anchor-like element that navigates without full page reloads.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/linkComponent
*/
var Link = import_react.memo(import_react.forwardRef((props, ref) => {
	const host = props._asChild || "a";
	const linkProps = useLinkProps(props, ref, host);
	const children = typeof props.children === "function" ? props.children({ isActive: linkProps["data-status"] === "active" }) : props.children;
	return import_react.createElement(host, linkProps, children);
}), areLinkPropsEqual);
function areLinkPropsEqual(prev, next) {
	let extraKeys = 0;
	for (const key in next) {
		extraKeys++;
		if (prev[key] === next[key]) continue;
		if (!ROUTER_OPTION_KEYS.has(key) || !deepEqual(prev[key], next[key], false, true)) return false;
	}
	for (const _key in prev) extraKeys--;
	return extraKeys === 0;
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/route.js
var Route$99 = class extends BaseRoute {
	/**
	* @deprecated Use the `createRoute` function instead.
	*/
	constructor(options) {
		super(options);
		this.useMatch = (opts) => {
			return useMatch({
				...opts,
				from: this.id
			});
		};
		this.useRouteContext = (opts) => {
			return useRouteContext({
				...opts,
				from: this.id
			});
		};
		this.useSearch = (opts) => {
			return useSearch({
				...opts,
				from: this.id
			});
		};
		this.useParams = (opts) => {
			return useParams({
				...opts,
				from: this.id
			});
		};
		this.useLoaderDeps = (opts) => {
			return useLoaderDeps({
				...opts,
				from: this.id
			});
		};
		this.useLoaderData = (opts) => {
			return useLoaderData({
				...opts,
				from: this.id
			});
		};
		this.useNavigate = () => {
			return useNavigate({ from: this.fullPath });
		};
		this.Link = import_react.forwardRef((props, ref) => {
			return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				ref,
				from: this.fullPath,
				...props
			});
		});
	}
};
/**
* Creates a non-root Route instance for code-based routing.
*
* Use this to define a route that will be composed into a route tree
* (typically via a parent route's `addChildren`). If you're using file-based
* routing, prefer `createFileRoute`.
*
* @param options Route options (path, component, loader, context, etc.).
* @returns A Route instance to be attached to the route tree.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/createRouteFunction
*/
function createRoute(options) {
	return new Route$99(options);
}
var RootRoute = class extends BaseRootRoute {
	/**
	* @deprecated `RootRoute` is now an internal implementation detail. Use `createRootRoute()` instead.
	*/
	constructor(options) {
		super(options);
		this.useMatch = (opts) => {
			return useMatch({
				...opts,
				from: this.id
			});
		};
		this.useRouteContext = (opts) => {
			return useRouteContext({
				...opts,
				from: this.id
			});
		};
		this.useSearch = (opts) => {
			return useSearch({
				...opts,
				from: this.id
			});
		};
		this.useParams = (opts) => {
			return useParams({
				...opts,
				from: this.id
			});
		};
		this.useLoaderDeps = (opts) => {
			return useLoaderDeps({
				...opts,
				from: this.id
			});
		};
		this.useLoaderData = (opts) => {
			return useLoaderData({
				...opts,
				from: this.id
			});
		};
		this.useNavigate = () => {
			return useNavigate({ from: this.fullPath });
		};
		this.Link = import_react.forwardRef((props, ref) => {
			return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				ref,
				from: this.fullPath,
				...props
			});
		});
	}
};
/**
* Creates a root Route instance used to build your route tree.
*
* Typically paired with `createRouter({ routeTree })`. If you need to require
* a typed router context, use `createRootRouteWithContext` instead.
*
* @param options Root route options (component, error, pending, etc.).
* @returns A root route instance.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/createRootRouteFunction
*/
function createRootRoute(options) {
	return new RootRoute(options);
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/fileRoute.js
/**
* Creates a file-based Route factory for a given path.
*
* Used by TanStack Router's file-based routing to associate a file with a
* route. The returned function accepts standard route options. In normal usage
* the `path` string is inserted and maintained by the `tsr` generator.
*
* @param path File path literal for the route (usually auto-generated).
* @returns A function that accepts Route options and returns a Route instance.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/createFileRouteFunction
*/
function createFileRoute(path) {
	return (options) => {
		const route = createRoute(options);
		route.isRoot = false;
		return route;
	};
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/lazyRouteComponent.js
/**
* Wrap a dynamic import to create a route component that supports
* `.preload()` and friendly reload-on-module-missing behavior.
*
* @param importer Function returning a module promise
* @param exportName Named export to use (default: `default`)
* @returns A lazy route component compatible with TanStack Router
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/lazyRouteComponentFunction
*/
function lazyRouteComponent(importer, exportName) {
	let loadPromise;
	let comp;
	let error;
	const load = () => {
		if (!loadPromise) {
			error = void 0;
			loadPromise = importer().then((res) => {
				comp = res[exportName ?? "default"];
			}).catch((err) => {
				loadPromise = void 0;
				error = err;
			});
		}
		return loadPromise;
	};
	const lazyComp = function Lazy(props) {
		if (error) {
			if (isModuleNotFoundError(error) && false);
			throw error;
		}
		if (!comp) {
			if (reactUse) reactUse(load());
			else throw load();
		}
		return import_react.createElement(comp, props);
	};
	lazyComp.preload = load;
	return lazyComp;
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/routerStores.js
var getStoreFactory = (opts) => {
	return {
		createMutableStore: createNonReactiveMutableStore,
		createReadonlyStore: createNonReactiveReadonlyStore,
		batch: (fn) => fn()
	};
};
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/router.js
/**
* Creates a new Router instance for React.
*
* Pass the returned router to `RouterProvider` to enable routing.
* Notable options: `routeTree` (your route definitions) and `context`
* (required if the root route was created with `createRootRouteWithContext`).
*
* @param options Router options used to configure the router.
* @returns A Router instance to be provided to `RouterProvider`.
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/createRouterFunction
*/
var createRouter = (options) => {
	return new Router(options);
};
var Router = class extends RouterCore {
	constructor(options) {
		super(options, getStoreFactory);
	}
};
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/useLocation.js
/**
* Read the current location from the router state with optional selection.
* Useful for subscribing to just the pieces of location you care about.
*
* Options:
* - `select`: Project the `location` object to a derived value
* - `structuralSharing`: Enable structural sharing for stable references
*
* @returns The current location (or selected value).
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useLocationHook
*/
function useLocation(opts) {
	const router = useRouter();
	{
		const location = router.stores.location.get();
		return opts?.select ? opts.select(location) : location;
	}
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/Asset.js
var noopScriptHandler = () => {};
function setScriptAttrs(script, attrs) {
	if (!attrs) return;
	for (const [key, value] of Object.entries(attrs)) if (key !== "suppressHydrationWarning" && value !== void 0 && value !== false) script.setAttribute(key, typeof value === "boolean" ? "" : String(value));
}
function Asset(asset) {
	const { attrs, children, nonce, preventScriptHoist } = asset;
	const innerHTML = import_react.useMemo(() => children === void 0 ? void 0 : { __html: children }, [children]);
	switch (asset.tag) {
		case "title": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("title", {
			...attrs,
			suppressHydrationWarning: true,
			children
		});
		case "meta": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meta", {
			...attrs,
			suppressHydrationWarning: true
		});
		case "link": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("link", {
			...attrs,
			precedence: attrs?.precedence ?? (attrs?.rel === "stylesheet" ? "default" : void 0),
			nonce,
			suppressHydrationWarning: true
		});
		case "style":
			if (asset.inlineCss && false);
			return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("style", {
				...attrs,
				dangerouslySetInnerHTML: innerHTML,
				nonce
			});
		case "script": return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Script, {
			attrs,
			preventScriptHoist,
			children
		});
		default: return null;
	}
}
function Script({ attrs, children, preventScriptHoist }) {
	useRouter();
	useHydrated();
	const innerHTML = import_react.useMemo(() => children === void 0 ? void 0 : { __html: children }, [children]);
	const dataScript = typeof attrs?.type === "string" && attrs.type !== "" && attrs.type !== "text/javascript" && attrs.type !== "module";
	import_react.useEffect(() => {
		if (dataScript) return;
		if (attrs?.src) {
			const link = document.createElement("a");
			link.href = attrs.src;
			const normSrc = link.href;
			for (const el of document.scripts) if (el.src === normSrc) return;
			const script = document.createElement("script");
			setScriptAttrs(script, attrs);
			document.head.appendChild(script);
			return () => script.remove();
		}
		if (typeof children === "string") {
			const typeAttr = typeof attrs?.type === "string" ? attrs.type : "text/javascript";
			const nonceAttr = typeof attrs?.nonce === "string" ? attrs.nonce : void 0;
			for (const el of document.scripts) {
				if (el.hasAttribute("src")) continue;
				const sType = el.getAttribute("type") ?? "text/javascript";
				const sNonce = el.getAttribute("nonce") ?? void 0;
				if (el.textContent === children && sType === typeAttr && sNonce === nonceAttr) return;
			}
			const script = document.createElement("script");
			script.textContent = children;
			setScriptAttrs(script, attrs);
			document.head.appendChild(script);
			return () => script.remove();
		}
	}, [
		attrs,
		children,
		dataScript
	]);
	if (attrs?.src) {
		if (!preventScriptHoist) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("script", {
			...attrs,
			suppressHydrationWarning: true
		});
		return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("script", {
			...attrs,
			onLoad: noopScriptHandler,
			suppressHydrationWarning: true
		});
	}
	if (typeof children === "string") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("script", {
		...attrs,
		dangerouslySetInnerHTML: innerHTML,
		suppressHydrationWarning: true
	});
	return null;
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/headContentUtils.js
function buildTagsFromMatches(router, nonce, matches, assetCrossOrigin) {
	matches = _getAssetMatches(matches);
	const routeMeta = matches.map((match) => match.meta).filter((meta) => meta !== void 0);
	const resultMeta = [];
	const metaByAttribute = {};
	let title;
	for (let i = routeMeta.length - 1; i >= 0; i--) {
		const metas = routeMeta[i];
		for (let j = metas.length - 1; j >= 0; j--) {
			const m = metas[j];
			if (!m) continue;
			if (m.title) {
				if (!title) title = {
					tag: "title",
					children: m.title
				};
			} else if ("script:ld+json" in m) try {
				const json = JSON.stringify(m["script:ld+json"]);
				resultMeta.push({
					tag: "script",
					attrs: { type: "application/ld+json" },
					children: escapeHtml(json)
				});
			} catch {}
			else {
				const attribute = m.name ?? m.property;
				if (attribute) {
					if (metaByAttribute[attribute]) continue;
					else metaByAttribute[attribute] = true;
				}
				resultMeta.push({
					tag: "meta",
					attrs: {
						...m,
						nonce
					}
				});
			}
		}
	}
	if (title) resultMeta.push(title);
	if (nonce) resultMeta.push({
		tag: "meta",
		attrs: {
			property: "csp-nonce",
			content: nonce
		}
	});
	resultMeta.reverse();
	const constructedLinks = matches.flatMap((match) => match.links ?? []).filter((link) => link !== void 0).map((link) => ({
		tag: "link",
		attrs: {
			...link,
			nonce
		}
	}));
	const manifest = router.ssr?.manifest;
	const manifestCssTags = [];
	if (manifest) {
		matches.forEach((match) => {
			(manifest.routes[match.routeId]?.css)?.forEach((link) => {
				const resolvedLink = resolveManifestCssLink(link);
				manifestCssTags.push({
					tag: "link",
					attrs: {
						rel: "stylesheet",
						...resolvedLink,
						crossOrigin: getAssetCrossOrigin(assetCrossOrigin, "stylesheet") ?? resolvedLink.crossOrigin,
						suppressHydrationWarning: true,
						nonce
					}
				});
			});
		});
		if (manifest.inlineStyle) manifestCssTags.push({
			tag: "style",
			attrs: {
				...manifest.inlineStyle.attrs,
				nonce
			},
			children: manifest.inlineStyle.children,
			inlineCss: true
		});
	}
	const preloadLinks = [];
	if (manifest) matches.forEach((match) => {
		manifest.routes[match.routeId]?.preloads?.forEach((preload) => {
			preloadLinks.push({
				tag: "link",
				attrs: {
					...getScriptPreloadAttrs(manifest, preload, assetCrossOrigin),
					nonce
				}
			});
		});
	});
	const styles = matches.flatMap((match) => match.styles ?? []).filter((style) => style !== void 0).map(({ children, ...attrs }) => ({
		tag: "style",
		attrs: {
			...attrs,
			nonce
		},
		children
	}));
	const headScripts = matches.flatMap((match) => match.headScripts ?? []).filter((script) => script !== void 0).map(({ children, ...script }) => ({
		tag: "script",
		attrs: {
			...script,
			nonce
		},
		children
	}));
	const tags = [];
	appendUniqueUserTags(tags, resultMeta);
	tags.push(...preloadLinks);
	appendUniqueUserTags(tags, constructedLinks);
	tags.push(...manifestCssTags);
	appendUniqueUserTags(tags, styles);
	appendUniqueUserTags(tags, headScripts);
	return tags;
}
/**
* Build the head/link/meta/script tags from the renderable presented prefix.
* Used internally by `HeadContent`.
*/
var useTags = (assetCrossOrigin) => {
	const router = useRouter();
	return buildTagsFromMatches(router, router.options.ssr?.nonce, router.stores.matches.get(), assetCrossOrigin);
};
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/HeadContent.js
/**
* Render route-managed head tags (title, meta, links, styles, head scripts).
* Place inside the document head of your app shell.
* @link https://tanstack.com/router/latest/docs/framework/react/guide/document-head-management
*/
function HeadContent(props) {
	const tags = useTags(props.assetCrossOrigin);
	const nonce = useRouter().options.ssr?.nonce;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children: tags.map((tag) => /* @__PURE__ */ (0, import_react.createElement)(Asset, {
		...tag,
		key: `tsr-meta-${JSON.stringify(tag)}`,
		nonce
	})) });
}
// ../../node_modules/.pnpm/@tanstack+react-router@1.171.0_@types+react@19.3.3_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@tanstack/react-router/dist/esm/Scripts.js
var routeScriptAttrs = { suppressHydrationWarning: true };
/**
* Render body script tags collected from route matches and SSR manifests.
* During streaming SSR, `<Scripts>` marks where late hydration scripts may
* begin to be inserted.
*/
var Scripts = () => {
	const router = useRouter();
	const nonce = router.options.ssr?.nonce;
	const getParts = (matches) => {
		const parts = getSsrBodyScriptParts(matches, router.ssr?.manifest, nonce, routeScriptAttrs);
		for (const script of parts[1]) if (typeof script.attrs?.src === "string") {
			const scriptWithHoist = script;
			scriptWithHoist.preventScriptHoist = true;
		}
		return parts;
	};
	return renderScripts(composeSsrBodyScripts(getParts(router.stores.matches.get()), router.serverSsr?.takeInitialHydrationScriptTags()));
};
function renderScripts(scripts) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children: scripts.map((asset, i) => /* @__PURE__ */ (0, import_react.createElement)(Asset, {
		...asset,
		key: `tsr-scripts-${asset.tag}-${i}`
	})) });
}
// src/styles.css?url
var styles_default = "/assets/styles-daCk3hvi.css";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/toKebabCase.mjs
var toKebabCase = (value) => (value.match(/\d+[xX]\d+|[A-Z]?[a-z]+|[A-Z]|\d+/g) ?? []).join("-").toLowerCase();
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/toLucideIconData.mjs
function toLucideIconData(iconName, iconNode, aliases = []) {
	if (iconNode == null) throw new Error("[lucide]: iconNode is required when icon name is used");
	return {
		name: toKebabCase(iconName),
		size: 24,
		node: iconNode,
		...aliases.length > 0 ? { aliases } : {}
	};
}
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/toCamelCase.mjs
var toCamelCase = (string) => {
	let out = "";
	let upperNext = false;
	for (const ch of string) {
		if (ch === "-" || ch === "_" || ch <= " ") {
			upperNext = out.length > 0;
			continue;
		}
		if (out.length === 0) out += ch.toLowerCase();
		else out += upperNext ? ch.toUpperCase() : ch;
		upperNext = false;
	}
	return out;
};
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/toPascalCase.mjs
var toPascalCase = (string) => {
	const camelCase = toCamelCase(string);
	return camelCase.charAt(0).toUpperCase() + camelCase.slice(1);
};
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/mergeClasses.mjs
var mergeClasses = (...classes) => {
	const tokens = /* @__PURE__ */ new Set();
	for (const cls of classes) {
		if (typeof cls !== "string") continue;
		for (const token of cls.split(/\s+/)) if (token) tokens.add(token);
	}
	return [...tokens].join(" ");
};
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/build/defaultAttributes.mjs
var defaultAttributes = {
	xmlns: "http://www.w3.org/2000/svg",
	width: 24,
	height: 24,
	viewBox: "0 0 24 24",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": 2,
	"stroke-linecap": "round",
	"stroke-linejoin": "round"
};
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/build/buildLucideIconNode.mjs
function isDefined(value) {
	return value !== null && value !== void 0;
}
function buildLucideIconNode(icon, params = {}) {
	const attributeNames = params.attributeNames ?? {};
	const getAttributeName = (attributeName) => attributeNames[attributeName] ?? attributeName;
	const viewBoxWidth = icon.size ?? icon.width ?? defaultAttributes["width"];
	const viewBoxHeight = icon.size ?? icon.height ?? defaultAttributes["height"];
	const aliasClassNames = icon.aliases?.filter((alias) => typeof alias === "string" && alias.trim() !== "").map((alias) => `lucide-${alias}`) ?? [];
	const iconClassNames = [...icon.name ? [`lucide-${icon.name}`] : [], ...aliasClassNames];
	const classNamesFromClassName = params.className?.split(" ").filter(Boolean) ?? [];
	const className = params.includeDefaultClasses === false ? mergeClasses(...classNamesFromClassName) : mergeClasses("lucide", ...iconClassNames, ...classNamesFromClassName);
	let calculatedStrokeWidth = params.strokeWidth ?? defaultAttributes["stroke-width"];
	if (params.absoluteStrokeWidth) {
		const scaled = Number(calculatedStrokeWidth) * Number(icon.size ?? icon.width ?? defaultAttributes["width"]) / Number(params.size ?? params.width ?? defaultAttributes["width"]);
		if (Number.isFinite(scaled)) calculatedStrokeWidth = scaled;
	}
	return [
		"svg",
		{
			...Object.entries(defaultAttributes).reduce((attrs, [attrName, value]) => {
				attrs[getAttributeName(attrName)] = value;
				return attrs;
			}, {}),
			..."color" in params && params.color && { [getAttributeName("stroke")]: params.color },
			..."size" in params && isDefined(params.size) && {
				[getAttributeName("width")]: params.size,
				[getAttributeName("height")]: params.size
			},
			..."width" in params && isDefined(params.width) && { [getAttributeName("width")]: params.width },
			..."height" in params && isDefined(params.height) && { [getAttributeName("height")]: params.height },
			[getAttributeName("stroke-width")]: calculatedStrokeWidth,
			...className && { [getAttributeName("class")]: className },
			[getAttributeName("viewBox")]: `0 0 ${viewBoxWidth} ${viewBoxHeight}`,
			...params.hasA11yProp === false ? { [getAttributeName("aria-hidden")]: "true" } : {},
			..."attributes" in params && params.attributes
		},
		icon.node.map((child) => {
			const [name, attrs, children] = child;
			const nextAttrs = params.nonScalingStroke ? {
				[getAttributeName("vector-effect")]: "non-scaling-stroke",
				...attrs
			} : attrs;
			return children ? [
				name,
				nextAttrs,
				children
			] : [name, nextAttrs];
		})
	];
}
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/build/buildLucideIconForReact.mjs
function buildLucideIconForReact(icon, params = {}) {
	return buildLucideIconNode(icon, {
		...params,
		attributeNames: {
			...params.attributeNames,
			class: "className",
			"stroke-width": "strokeWidth",
			"stroke-linecap": "strokeLinecap",
			"stroke-linejoin": "strokeLinejoin",
			"vector-effect": "vectorEffect"
		}
	});
}
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/hasA11yProp.mjs
var hasA11yProp = (props) => {
	if (props == null || typeof props !== "object") return false;
	for (const prop in props) if (Object.prototype.hasOwnProperty.call(props, prop) && (prop.startsWith("aria-") || prop === "role" || prop === "title") && props[prop] != null) return true;
	return false;
};
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/context.mjs
var LucideContext = (0, import_react.createContext)({});
var useLucideContext = () => (0, import_react.useContext)(LucideContext);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/Icon.mjs
/**
* @license lucide-react v1.91.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Icon = (0, import_react.forwardRef)(({ color, size, width, height, strokeWidth, absoluteStrokeWidth, nonScalingStroke, className = "", children, iconNode = [], icon = {
	node: iconNode,
	aliases: [],
	size: 24
}, ...rest }, ref) => {
	const { size: contextSize = 24, strokeWidth: contextStrokeWidth = 2, absoluteStrokeWidth: contextAbsoluteStrokeWidth = false, nonScalingStroke: contextNonScalingStroke = false, color: contextColor = "currentColor", className: contextClass = "" } = useLucideContext() ?? {};
	const hasAccessibleProp = hasA11yProp(rest);
	const [name, svgAttributes, builtIconNode = []] = buildLucideIconForReact(icon, {
		color: color ?? contextColor,
		width: width ?? size ?? contextSize,
		height: height ?? size ?? contextSize,
		strokeWidth: strokeWidth ?? contextStrokeWidth,
		absoluteStrokeWidth: absoluteStrokeWidth ?? contextAbsoluteStrokeWidth,
		nonScalingStroke: nonScalingStroke ?? contextNonScalingStroke,
		className: mergeClasses(contextClass, className),
		hasA11yProp: hasAccessibleProp,
		attributes: rest
	});
	return (0, import_react.createElement)(name, {
		ref,
		...svgAttributes
	}, [...builtIconNode.map(([tag, attrs]) => (0, import_react.createElement)(tag, attrs)), ...Array.isArray(children) ? children : [children]]);
});
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/createLucideIcon.mjs
function createLucideIcon(iconDataOrName, iconNode = [], aliases = []) {
	const iconData = typeof iconDataOrName === "string" ? toLucideIconData(iconDataOrName, iconNode, aliases) : iconDataOrName;
	const Component = (0, import_react.forwardRef)(({ className, ...props }, ref) => (0, import_react.createElement)(Icon, {
		ref,
		icon: iconData,
		className,
		...props
	}));
	if (iconData.name) Component.displayName = toPascalCase(iconData.name);
	return Component;
}
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/bot.mjs
var __iconData$7 = {
	name: "bot",
	size: 24,
	node: [
		["path", {
			d: "M12 8V4H8",
			key: "hb8ula"
		}],
		["rect", {
			width: "16",
			height: "12",
			x: "4",
			y: "8",
			rx: "2",
			key: "enze0r"
		}],
		["path", {
			d: "M2 14h2",
			key: "vft8re"
		}],
		["path", {
			d: "M20 14h2",
			key: "4cs60a"
		}],
		["path", {
			d: "M15 13v2",
			key: "1xurst"
		}],
		["path", {
			d: "M9 13v2",
			key: "rq6x2g"
		}]
	]
};
__iconData$7.node;
var Bot = createLucideIcon(__iconData$7);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/fingerprint-pattern.mjs
var __iconData$6 = {
	name: "fingerprint-pattern",
	size: 24,
	node: [
		["path", {
			d: "M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4",
			key: "1nerag"
		}],
		["path", {
			d: "M14 13.12c0 2.38 0 6.38-1 8.88",
			key: "o46ks0"
		}],
		["path", {
			d: "M17.29 21.02c.12-.6.43-2.3.5-3.02",
			key: "ptglia"
		}],
		["path", {
			d: "M2 12a10 10 0 0 1 18-6",
			key: "ydlgp0"
		}],
		["path", {
			d: "M2 16h.01",
			key: "1gqxmh"
		}],
		["path", {
			d: "M21.8 16c.2-2 .131-5.354 0-6",
			key: "drycrb"
		}],
		["path", {
			d: "M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2",
			key: "1tidbn"
		}],
		["path", {
			d: "M8.65 22c.21-.66.45-1.32.57-2",
			key: "13wd9y"
		}],
		["path", {
			d: "M9 6.8a6 6 0 0 1 9 5.2v2",
			key: "1fr1j5"
		}]
	],
	aliases: ["fingerprint"]
};
__iconData$6.node;
var FingerprintPattern = createLucideIcon(__iconData$6);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/git-branch.mjs
var __iconData$5 = {
	name: "git-branch",
	size: 24,
	node: [
		["path", {
			d: "M15 6a9 9 0 0 0-9 9V3",
			key: "1cii5b"
		}],
		["circle", {
			cx: "18",
			cy: "6",
			r: "3",
			key: "1h7g24"
		}],
		["circle", {
			cx: "6",
			cy: "18",
			r: "3",
			key: "fqmcym"
		}]
	]
};
__iconData$5.node;
var GitBranch = createLucideIcon(__iconData$5);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/key-round.mjs
var __iconData$4 = {
	name: "key-round",
	size: 24,
	node: [["path", {
		d: "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z",
		key: "1s6t7t"
	}], ["circle", {
		cx: "16.5",
		cy: "7.5",
		r: ".5",
		fill: "currentColor",
		key: "w0ekpg"
	}]]
};
__iconData$4.node;
var KeyRound = createLucideIcon(__iconData$4);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/mail.mjs
var __iconData$3 = {
	name: "mail",
	size: 24,
	node: [["path", {
		d: "m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7",
		key: "132q7q"
	}], ["rect", {
		x: "2",
		y: "4",
		width: "20",
		height: "16",
		rx: "2",
		key: "izxlao"
	}]]
};
__iconData$3.node;
var Mail = createLucideIcon(__iconData$3);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/shield-check.mjs
var __iconData$2 = {
	name: "shield-check",
	size: 24,
	node: [["path", {
		d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
		key: "oel41y"
	}], ["path", {
		d: "m9 12 2 2 4-4",
		key: "dzmm74"
	}]]
};
__iconData$2.node;
var ShieldCheck = createLucideIcon(__iconData$2);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/user-round.mjs
var __iconData$1 = {
	name: "user-round",
	size: 24,
	node: [["circle", {
		cx: "12",
		cy: "8",
		r: "5",
		key: "1hypcn"
	}], ["path", {
		d: "M20 21a8 8 0 0 0-16 0",
		key: "rfgkzh"
	}]],
	aliases: ["user-2"]
};
__iconData$1.node;
var UserRound = createLucideIcon(__iconData$1);
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/x.mjs
var __iconData = {
	name: "x",
	size: 24,
	node: [["path", {
		d: "M18 6 6 18",
		key: "1bl5f8"
	}], ["path", {
		d: "m6 6 12 12",
		key: "d8bk6v"
	}]]
};
__iconData.node;
var X = createLucideIcon(__iconData);
// src/components/brand/Logo.tsx
var EDGES = [
	{
		x1: 15,
		y1: 30,
		x2: 50,
		y2: 10,
		color: "#EC4899"
	},
	{
		x1: 50,
		y1: 10,
		x2: 85,
		y2: 30,
		color: "#10B981"
	},
	{
		x1: 85,
		y1: 30,
		x2: 85,
		y2: 70,
		color: "#EC4899"
	},
	{
		x1: 85,
		y1: 70,
		x2: 50,
		y2: 90,
		color: "#A855F7"
	},
	{
		x1: 50,
		y1: 90,
		x2: 15,
		y2: 70,
		color: "#EC4899"
	},
	{
		x1: 15,
		y1: 70,
		x2: 15,
		y2: 30,
		color: "#F59E0B"
	},
	{
		x1: 50,
		y1: 50,
		x2: 15,
		y2: 30,
		color: "#A855F7"
	},
	{
		x1: 50,
		y1: 50,
		x2: 85,
		y2: 30,
		color: "#F59E0B"
	},
	{
		x1: 50,
		y1: 50,
		x2: 50,
		y2: 90,
		color: "#10B981"
	}
];
var VERTICES = [
	[50, 10],
	[15, 30],
	[85, 30],
	[15, 70],
	[50, 90],
	[85, 70]
];
function LogoMark({ size = 32 }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", {
		viewBox: "0 0 100 100",
		width: size,
		height: size,
		fill: "none",
		xmlns: "http://www.w3.org/2000/svg",
		"aria-hidden": "true",
		style: { filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.3))" },
		children: [
			EDGES.map((edge, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("line", {
				x1: edge.x1,
				y1: edge.y1,
				x2: edge.x2,
				y2: edge.y2,
				stroke: edge.color,
				strokeWidth: "3.5",
				strokeLinecap: "round"
			}, index)),
			VERTICES.map(([cx, cy]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
				cx,
				cy,
				r: "4",
				fill: "#6366F1",
				stroke: "#000000",
				strokeWidth: "1.5"
			}, `${cx}-${cy}`)),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
				cx: "50",
				cy: "50",
				r: "5.5",
				fill: "#6366F1",
				stroke: "#000000",
				strokeWidth: "2"
			})
		]
	});
}
function Logo({ size = 32, variant = "full", to = "/", className = "" }) {
	const router = useRouter();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
		href: to,
		onClick: (event) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
			event.preventDefault();
			router.history.push(to);
		},
		className: `inline-flex items-center gap-2.5 no-underline ${className}`,
		"aria-label": "Kylrix",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogoMark, { size }), variant === "full" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: "hidden text-[var(--ob-text-strong)] sm:block",
			style: {
				fontWeight: 900,
				letterSpacing: "-0.04em",
				fontSize: `${Math.round(size * .66)}px`,
				lineHeight: 1
			},
			children: "KYLRIX"
		})]
	});
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/fetch-plugins.mjs
var redirectPlugin = {
	id: "redirect",
	name: "Redirect",
	hooks: { onSuccess(context) {
		if (context.data?.url && context.data?.redirect && isSafeUrlScheme(context.data.url)) {
			if (typeof window !== "undefined" && window.location) {
				if (window.location) try {
					window.location.href = context.data.url;
				} catch {}
			}
		}
	} }
};
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/parser.mjs
var JSON_SIGNATURE = /^\s*["[{]|^\s*-?\d{1,16}(\.\d{1,17})?([Ee][+-]?\d+)?\s*$/;
var SPECIAL_VALUES = {
	true: true,
	false: false,
	null: null,
	undefined: void 0,
	nan: NaN,
	infinity: Number.POSITIVE_INFINITY,
	"-infinity": Number.NEGATIVE_INFINITY
};
var ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?(?:Z|([+-])(\d{2}):(\d{2}))$/;
function isValidDate(date) {
	return date instanceof Date && !isNaN(date.getTime());
}
function parseISODate(value) {
	const match = ISO_DATE_REGEX.exec(value);
	if (!match) return null;
	const [, year, month, day, hour, minute, second, ms, offsetSign, offsetHour, offsetMinute] = match;
	const date = new Date(Date.UTC(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), parseInt(hour, 10), parseInt(minute, 10), parseInt(second, 10), ms ? parseInt(ms.padEnd(3, "0"), 10) : 0));
	if (offsetSign) {
		const offset = (parseInt(offsetHour, 10) * 60 + parseInt(offsetMinute, 10)) * (offsetSign === "+" ? -1 : 1);
		date.setUTCMinutes(date.getUTCMinutes() + offset);
	}
	return isValidDate(date) ? date : null;
}
function betterJSONParse(value, options = {}) {
	const { strict = false, warnings = false, reviver, parseDates = true } = options;
	if (typeof value !== "string") return value;
	const trimmed = value.trim();
	const lowerValue = trimmed.toLowerCase();
	if (lowerValue.length <= 9 && lowerValue in SPECIAL_VALUES) return SPECIAL_VALUES[lowerValue];
	if (!JSON_SIGNATURE.test(trimmed)) {
		if (strict) throw new SyntaxError("[better-json] Invalid JSON");
		return value;
	}
	try {
		const secureReviver = (key, value) => {
			if (key === "__proto__" || key === "constructor" && value && typeof value === "object" && "prototype" in value) {
				if (strict) throw new Error("[better-json] Potential prototype pollution attempt detected");
				if (warnings) console.warn(`[better-json] Dropping "${key}" key to prevent prototype pollution`);
				return;
			}
			if (parseDates && typeof value === "string") {
				const date = parseISODate(value);
				if (date) return date;
			}
			return reviver ? reviver(key, value) : value;
		};
		return JSON.parse(trimmed, secureReviver);
	} catch (error) {
		if (strict) throw error;
		return value;
	}
}
function parseJSON(value, options = { strict: true }) {
	return betterJSONParse(value, options);
}
// ../../node_modules/.pnpm/nanostores@1.5.5/node_modules/nanostores/atom/index.js
var listenerQueue = [];
var lqIndex = 0;
var batchSeen = null;
var QUEUE_ITEMS_PER_LISTENER = 4;
var nanostoresGlobal = globalThis.nanostoresGlobal ||= { epoch: 0 };
var drainQueue = () => {
	let thrown;
	let i;
	while (lqIndex < listenerQueue.length) {
		i = lqIndex;
		lqIndex += QUEUE_ITEMS_PER_LISTENER;
		let pendingStores = batchSeen?.get(listenerQueue[i]);
		if (pendingStores) {
			if (!pendingStores.has(listenerQueue[i + 1])) continue;
			pendingStores.clear();
		}
		try {
			listenerQueue[i](listenerQueue[i + 1].value, listenerQueue[i + 2], listenerQueue[i + 3]);
		} catch (e) {
			thrown = e;
		}
	}
	listenerQueue.length = lqIndex = 0;
	if (thrown) throw thrown;
};
var atom = /* @__NO_SIDE_EFFECTS__ */ (initialValue) => {
	let listeners = [];
	let $atom = {
		eq: Object.is,
		get() {
			if (!$atom.lc) $atom.listen(() => {})();
			return $atom.value;
		},
		init: initialValue,
		lc: 0,
		listen(listener) {
			$atom.lc = listeners.push(listener);
			return () => {
				batchSeen?.get(listener)?.delete($atom);
				for (let i = lqIndex; i < listenerQueue.length;) if (listenerQueue[i] === listener && listenerQueue[i + 1] === $atom) listenerQueue.splice(i, QUEUE_ITEMS_PER_LISTENER);
				else i += QUEUE_ITEMS_PER_LISTENER;
				let index = listeners.indexOf(listener);
				if (~index) {
					listeners.splice(index, 1);
					if (!--$atom.lc) $atom.off();
				}
			};
		},
		notify(oldValue, changedKey) {
			nanostoresGlobal.epoch++;
			let runListenerQueue = !listenerQueue.length && !batchSeen;
			for (let listener of listeners) {
				if (batchSeen) {
					let pendingStores = batchSeen.get(listener);
					if (!pendingStores) batchSeen.set(listener, pendingStores = /* @__PURE__ */ new Set());
					if (pendingStores.has($atom)) continue;
					pendingStores.add($atom);
				}
				listenerQueue.push(listener, $atom, oldValue, batchSeen ? void 0 : changedKey);
			}
			if (runListenerQueue) drainQueue();
		},
		off() {},
		set(newValue) {
			let oldValue = $atom.value;
			if (!$atom.eq(oldValue, newValue)) {
				$atom.value = newValue;
				$atom.notify(oldValue);
			}
		},
		subscribe(listener) {
			let unbind = $atom.listen(listener);
			listener($atom.value);
			return unbind;
		},
		value: initialValue
	};
	return $atom;
};
// ../../node_modules/.pnpm/nanostores@1.5.5/node_modules/nanostores/lifecycle/index.js
var SET = 2;
var MOUNT = 5;
var UNMOUNT = 6;
var REVERT_MUTATION = 10;
var on = (object, listener, eventKey, mutateStore) => {
	object.events = object.events || {};
	if (!object.events[eventKey + REVERT_MUTATION]) object.events[eventKey + REVERT_MUTATION] = mutateStore((eventProps) => {
		object.events[eventKey].reduceRight((event, l) => (l(event), event), {
			shared: {},
			...eventProps
		});
	});
	object.events[eventKey] = object.events[eventKey] || [];
	object.events[eventKey].push(listener);
	return () => {
		let currentListeners = object.events[eventKey];
		let index = currentListeners.indexOf(listener);
		if (~index) {
			currentListeners.splice(index, 1);
			if (!currentListeners.length) {
				object.events[eventKey + REVERT_MUTATION]();
				delete object.events[eventKey + REVERT_MUTATION];
			}
		}
	};
};
var onSet = ($store, listener) => on($store, listener, SET, (runListeners) => {
	let originSet = $store.set;
	let originSetKey = $store.setKey;
	if ($store.setKey) $store.setKey = (changed, changedValue) => {
		let isAborted;
		let abort = () => {
			isAborted = true;
		};
		runListeners({
			abort,
			changed,
			newValue: {
				...$store.value,
				[changed]: changedValue
			}
		});
		if (!isAborted) return originSetKey(changed, changedValue);
	};
	$store.set = (newValue) => {
		let isAborted;
		let abort = () => {
			isAborted = true;
		};
		runListeners({
			abort,
			newValue
		});
		if (!isAborted) return originSet(newValue);
	};
	return () => {
		$store.set = originSet;
		$store.setKey = originSetKey;
	};
});
var STORE_UNMOUNT_DELAY = 1e3;
var onMount = ($store, initialize) => {
	let listener = (payload) => {
		let destroy = initialize(payload);
		if (destroy) $store.events[UNMOUNT].push(destroy);
	};
	return on($store, listener, MOUNT, (runListeners) => {
		let originListen = $store.listen;
		$store.listen = (...args) => {
			if (!$store.lc && !$store.active) {
				$store.active = true;
				runListeners();
			}
			return originListen(...args);
		};
		let originOff = $store.off;
		$store.events[UNMOUNT] = [];
		$store.off = () => {
			originOff();
			setTimeout(() => {
				if ($store.active && !$store.lc) {
					$store.active = false;
					for (let destroy of $store.events[UNMOUNT]) destroy();
					$store.events[UNMOUNT] = [];
				}
			}, STORE_UNMOUNT_DELAY);
		};
		return () => {
			$store.listen = originListen;
			$store.off = originOff;
		};
	});
};
// ../../node_modules/.pnpm/nanostores@1.5.5/node_modules/nanostores/deep-map/path.js
function getPath(obj, path) {
	let allKeys = getAllKeysFromPath(path);
	let res = obj;
	for (let key of allKeys) {
		if (res == null) return;
		res = res[key];
	}
	return res;
}
var ARRAY_INDEX = /(.*)\[(\d+)\]/;
function getAllKeysFromPath(path) {
	return path.split(".").flatMap((key) => getKeyAndIndicesFromKey(key));
}
function getKeyAndIndicesFromKey(key) {
	if (ARRAY_INDEX.test(key)) {
		let [, keyPart, index] = key.match(ARRAY_INDEX);
		return [...getKeyAndIndicesFromKey(keyPart), index];
	}
	return [key];
}
// ../../node_modules/.pnpm/nanostores@1.5.5/node_modules/nanostores/listen-keys/index.js
function listenKeys($store, keys, listener) {
	let keysSet = new Set(keys);
	return $store.listen((value, oldValue, changed) => {
		let pathChanged = (key) => !Object.is(getPath(value, key), getPath(oldValue, key));
		if (changed === void 0 ? keys.some((key) => oldValue === void 0 || ($store.eqKey ? !$store.eqKey(oldValue[key], value[key], key) : pathChanged(key))) : keysSet.has(changed) || typeof changed === "string" && (keysSet.has(changed.split(/\.|\[/)[0]) || !$store.eqKey && oldValue !== void 0 && keys.some(pathChanged))) listener(value, oldValue, changed);
	});
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/equality.mjs
function isPlainObject(value) {
	if (typeof value !== "object" || value === null) return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}
/**
* Deep structural equality for JSON-serializable values.
* Handles: primitives, null, arrays, and plain objects.
* Short-circuits on referential equality at every recursion level.
*/
function isJsonEqual(a, b) {
	if (a === b) return true;
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!isJsonEqual(a[i], b[i])) return false;
		return true;
	}
	if (isPlainObject(a) && isPlainObject(b)) {
		const keysA = Object.keys(a);
		const keysB = Object.keys(b);
		if (keysA.length !== keysB.length) return false;
		for (const key of keysA) if (!(key in b) || !isJsonEqual(a[key], b[key])) return false;
		return true;
	}
	return false;
}
/**
* Attach an equality gate to a nanostores atom via `onSet`.
* When `isEqual(currentValue, newValue)` returns true, the `set()` call
* is aborted: no listeners fire, no framework re-renders occur.
*
* Returns the unsubscribe function from `onSet`.
*/
function withEquality(store, isEqual) {
	return onSet(store, ({ newValue, abort }) => {
		if (isEqual(store.value, newValue)) abort();
	});
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/query-atom.mjs
var kAuthQuery = Symbol.for("better-auth:auth-query");
function isAuthQueryStore(store) {
	return kAuthQuery in store && store[kAuthQuery] === true;
}
function createAuthQueryAtom(initialValue) {
	const queryAtom = /* @__PURE__ */ atom(initialValue);
	Object.defineProperty(queryAtom, kAuthQuery, { value: true });
	return queryAtom;
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/broadcast-channel.mjs
var kBroadcastChannel = Symbol.for("better-auth:broadcast-channel");
var now$1 = () => Math.floor(Date.now() / 1e3);
var WindowBroadcastChannel = class {
	listeners = /* @__PURE__ */ new Set();
	name;
	constructor(name = "better-auth.message") {
		this.name = name;
	}
	subscribe(listener) {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
	post(message) {
		if (typeof window === "undefined") return;
		try {
			localStorage.setItem(this.name, JSON.stringify({
				...message,
				timestamp: now$1()
			}));
		} catch {}
	}
	setup() {
		if (typeof window === "undefined" || typeof window.addEventListener === "undefined") return () => {};
		const target = window;
		const handler = (event) => {
			if (event.key !== this.name) return;
			const message = JSON.parse(event.newValue ?? "{}");
			if (message?.event !== "session" || !message?.data) return;
			this.listeners.forEach((listener) => listener(message));
		};
		target.addEventListener("storage", handler);
		return () => {
			target.removeEventListener("storage", handler);
		};
	}
};
function getGlobalBroadcastChannel(name = "better-auth.message") {
	if (!globalThis[kBroadcastChannel]) globalThis[kBroadcastChannel] = new WindowBroadcastChannel(name);
	return globalThis[kBroadcastChannel];
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/focus-manager.mjs
var kFocusManager = Symbol.for("better-auth:focus-manager");
var WindowFocusManager = class {
	listeners = /* @__PURE__ */ new Set();
	subscribe(listener) {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
	setFocused(focused) {
		this.listeners.forEach((listener) => listener(focused));
	}
	setup() {
		if (typeof window === "undefined" || typeof document === "undefined" || typeof window.addEventListener === "undefined") return () => {};
		const target = document;
		const visibilityHandler = () => {
			if (document.visibilityState === "visible") this.setFocused(true);
		};
		target.addEventListener("visibilitychange", visibilityHandler, false);
		return () => {
			target.removeEventListener("visibilitychange", visibilityHandler, false);
		};
	}
};
function getGlobalFocusManager() {
	if (!globalThis[kFocusManager]) globalThis[kFocusManager] = new WindowFocusManager();
	return globalThis[kFocusManager];
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/online-manager.mjs
var kOnlineManager = Symbol.for("better-auth:online-manager");
var WindowOnlineManager = class {
	listeners = /* @__PURE__ */ new Set();
	isOnline = globalThis.navigator?.onLine ?? true;
	subscribe(listener) {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
	setOnline(online) {
		this.isOnline = online;
		this.listeners.forEach((listener) => listener(online));
	}
	setup() {
		if (typeof window === "undefined" || typeof window.addEventListener === "undefined") return () => {};
		const target = window;
		const onOnline = () => this.setOnline(true);
		const onOffline = () => this.setOnline(false);
		target.addEventListener("online", onOnline, false);
		target.addEventListener("offline", onOffline, false);
		return () => {
			target.removeEventListener("online", onOnline, false);
			target.removeEventListener("offline", onOffline, false);
		};
	}
};
function getGlobalOnlineManager() {
	if (!globalThis[kOnlineManager]) globalThis[kOnlineManager] = new WindowOnlineManager();
	return globalThis[kOnlineManager];
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/session-refresh.mjs
var now = () => Math.floor(Date.now() / 1e3);
/**
* Rate limit: don't refetch on focus if a session request was made within this many seconds
*/
var FOCUS_REFETCH_RATE_LIMIT_SECONDS = 5;
function createSessionRefreshManager(opts) {
	const { fetchSession, shouldPollSession = () => true, sessionSignal, options = {} } = opts;
	const refetchInterval = options.sessionOptions?.refetchInterval ?? 0;
	const refetchOnWindowFocus = options.sessionOptions?.refetchOnWindowFocus ?? true;
	const refetchWhenOffline = options.sessionOptions?.refetchWhenOffline ?? false;
	const state = {
		isInitialized: false,
		lastSessionRequest: 0
	};
	const shouldRefetch = () => {
		return refetchWhenOffline || getGlobalOnlineManager().isOnline;
	};
	const triggerRefetch = (event) => {
		if (!shouldRefetch()) return;
		if (event?.event === "storage") {
			fetchSession();
			return;
		}
		if (event?.event === "poll") {
			state.lastSessionRequest = now();
			fetchSession();
			return;
		}
		if (event?.event === "visibilitychange") {
			if (now() - state.lastSessionRequest < FOCUS_REFETCH_RATE_LIMIT_SECONDS) return;
			state.lastSessionRequest = now();
			fetchSession();
			return;
		}
		fetchSession();
	};
	const broadcastSessionUpdate = (trigger) => {
		getGlobalBroadcastChannel().post({
			event: "session",
			data: { trigger },
			clientId: Math.random().toString(36).substring(7)
		});
	};
	const setupPolling = () => {
		if (refetchInterval && refetchInterval > 0) state.pollInterval = setInterval(() => {
			if (shouldPollSession()) triggerRefetch({ event: "poll" });
		}, refetchInterval * 1e3);
	};
	const setupBroadcast = () => {
		state.unsubscribeBroadcast = getGlobalBroadcastChannel().subscribe(() => {
			triggerRefetch({ event: "storage" });
		});
	};
	const setupFocusRefetch = () => {
		if (!refetchOnWindowFocus) return;
		state.unsubscribeFocus = getGlobalFocusManager().subscribe(() => {
			triggerRefetch({ event: "visibilitychange" });
		});
	};
	const setupOnlineRefetch = () => {
		state.unsubscribeOnline = getGlobalOnlineManager().subscribe((online) => {
			if (online) triggerRefetch({ event: "visibilitychange" });
		});
	};
	const setupSignalSubscription = () => {
		state.unsubscribeSignal = sessionSignal.listen(() => {
			fetchSession();
		});
	};
	const init = () => {
		if (state.isInitialized) return;
		state.isInitialized = true;
		setupSignalSubscription();
		if (typeof window === "undefined") return;
		setupPolling();
		setupBroadcast();
		setupFocusRefetch();
		setupOnlineRefetch();
		state.cleanupBroadcastSetup = getGlobalBroadcastChannel().setup();
		state.cleanupFocusSetup = getGlobalFocusManager().setup();
		state.cleanupOnlineSetup = getGlobalOnlineManager().setup();
	};
	const cleanup = () => {
		if (!state.isInitialized) return;
		if (state.pollInterval) {
			clearInterval(state.pollInterval);
			state.pollInterval = void 0;
		}
		if (state.unsubscribeBroadcast) {
			state.unsubscribeBroadcast();
			state.unsubscribeBroadcast = void 0;
		}
		if (state.unsubscribeFocus) {
			state.unsubscribeFocus();
			state.unsubscribeFocus = void 0;
		}
		if (state.unsubscribeOnline) {
			state.unsubscribeOnline();
			state.unsubscribeOnline = void 0;
		}
		if (state.unsubscribeSignal) {
			state.unsubscribeSignal();
			state.unsubscribeSignal = void 0;
		}
		if (state.cleanupBroadcastSetup) {
			state.cleanupBroadcastSetup();
			state.cleanupBroadcastSetup = void 0;
		}
		if (state.cleanupFocusSetup) {
			state.cleanupFocusSetup();
			state.cleanupFocusSetup = void 0;
		}
		if (state.cleanupOnlineSetup) {
			state.cleanupOnlineSetup();
			state.cleanupOnlineSetup = void 0;
		}
		state.isInitialized = false;
		state.lastSessionRequest = 0;
	};
	return {
		init,
		cleanup,
		triggerRefetch,
		broadcastSessionUpdate
	};
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/session-atom.mjs
var isServer$1 = () => typeof window === "undefined";
var SESSION_MOUNT_DEDUPE_INTERVAL = STORE_UNMOUNT_DELAY;
function hydrateSessionAtom(sessionAtom, session) {
	if (typeof window === "undefined") return;
	const currentSession = sessionAtom.get();
	if (currentSession.data !== null || session === null) return;
	sessionAtom.set({
		...currentSession,
		data: session,
		error: null,
		isPending: false
	});
}
/**
* Normalize $fetch response: `throw: true` returns data directly,
* otherwise `{ data, error }`.
*/
function normalizeSessionResponse(res) {
	if (typeof res === "object" && res !== null && "data" in res && "error" in res) return res;
	return {
		data: res,
		error: null
	};
}
function normalizeSessionData(data) {
	if (!data) return null;
	if (data.session === null && data.user === null) return null;
	return data;
}
function isSessionAtomEqual(a, b) {
	return isJsonEqual(a.data, b.data) && a.error === b.error && a.isPending === b.isPending && a.isRefetching === b.isRefetching && a.refetch === b.refetch;
}
function getSessionAtom($fetch, options) {
	const $signal = /* @__PURE__ */ atom(false);
	let flight;
	let freshUntil = 0;
	let sessionRevision = 0;
	$signal.listen(() => {
		sessionRevision++;
		freshUntil = 0;
	});
	const refetch = (queryParams) => fetchSession(queryParams);
	const session = createAuthQueryAtom({
		data: null,
		error: null,
		isPending: true,
		isRefetching: false,
		refetch
	});
	withEquality(session, isSessionAtomEqual);
	const executeSessionFetch = async (signal, queryParams) => {
		const current = session.value;
		session.set({
			...current,
			isPending: current.data === null,
			isRefetching: true,
			error: null,
			refetch
		});
		if (signal.aborted) return "aborted";
		try {
			const res = await $fetch("/get-session", {
				method: "GET",
				query: queryParams?.query,
				signal
			});
			if (signal.aborted) return "aborted";
			let { data, error } = normalizeSessionResponse(res);
			let outcome = "fresh";
			if (data?.needsRefresh) try {
				const refreshRes = await $fetch("/get-session", {
					method: "POST",
					body: {},
					signal
				});
				if (signal.aborted) return "aborted";
				({data, error} = normalizeSessionResponse(refreshRes));
			} catch {
				if (signal.aborted) return "aborted";
				outcome = "stale";
			}
			if (error) {
				const latest = session.value;
				const isUnauthorized = error?.status === 401;
				session.set({
					data: isUnauthorized ? null : latest.data,
					error,
					isPending: false,
					isRefetching: false,
					refetch
				});
				return "failed";
			}
			const sessionData = normalizeSessionData(data);
			const current = session.value;
			const stableData = current.data != null && sessionData != null && isJsonEqual(current.data, sessionData) ? current.data : sessionData;
			session.set({
				data: stableData,
				error: null,
				isPending: false,
				isRefetching: false,
				refetch
			});
			return outcome;
		} catch (fetchError) {
			if (signal.aborted) return "aborted";
			const latest = session.value;
			session.set({
				data: latest.data,
				error: fetchError,
				isPending: false,
				isRefetching: false,
				refetch
			});
			return "failed";
		}
	};
	const getFreshUntil = () => {
		const expiresAt = session.value.data?.session?.expiresAt;
		const sessionExpiresAt = expiresAt instanceof Date ? expiresAt.getTime() : Number.POSITIVE_INFINITY;
		return Math.min(Date.now() + SESSION_MOUNT_DEDUPE_INTERVAL, sessionExpiresAt);
	};
	const fetchSession = (queryParams) => {
		freshUntil = 0;
		flight?.cancel();
		const controller = new AbortController();
		const request = {
			cancel: () => controller.abort(),
			promise: Promise.resolve().then(() => {
				if (controller.signal.aborted) return "aborted";
				return executeSessionFetch(controller.signal, queryParams);
			}),
			revision: sessionRevision
		};
		flight = request;
		const settleFlight = (outcome) => {
			if (flight !== request) return;
			flight = void 0;
			if (outcome === "fresh" && request.revision === sessionRevision) freshUntil = getFreshUntil();
		};
		request.promise.then(settleFlight, () => settleFlight("failed"));
		return request.promise.then(() => void 0);
	};
	const fetchSessionOnMount = () => {
		if (flight?.revision === sessionRevision) return flight.promise.then(() => void 0);
		if (Date.now() < freshUntil) return Promise.resolve();
		return fetchSession();
	};
	let broadcastSessionUpdate = () => {};
	onMount(session, () => {
		let timeoutId;
		if (!isServer$1()) timeoutId = setTimeout(() => {
			fetchSessionOnMount();
		}, 0);
		const refreshManager = createSessionRefreshManager({
			fetchSession,
			shouldPollSession: () => session.value.data != null,
			sessionSignal: $signal,
			options
		});
		refreshManager.init();
		broadcastSessionUpdate = refreshManager.broadcastSessionUpdate;
		return () => {
			if (timeoutId) clearTimeout(timeoutId);
			refreshManager.cleanup();
		};
	});
	return {
		session,
		$sessionSignal: $signal,
		broadcastSessionUpdate: (trigger) => broadcastSessionUpdate(trigger)
	};
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/config.mjs
var resolvePublicAuthUrl = (basePath) => {
	if (typeof process === "undefined") return void 0;
	const path = basePath ?? "/api/auth";
	if (process.env.NEXT_PUBLIC_AUTH_URL) return process.env.NEXT_PUBLIC_AUTH_URL;
	if (typeof window === "undefined") {
		if (process.env.NEXTAUTH_URL) try {
			return process.env.NEXTAUTH_URL;
		} catch {}
		if (process.env.VERCEL_URL) try {
			const protocol = process.env.VERCEL_URL.startsWith("http") ? "" : "https://";
			return `${new URL(`${protocol}${process.env.VERCEL_URL}`).origin}${path}`;
		} catch {}
	}
};
var matchesSessionSignal = (path) => path === "/sign-out" || path === "/update-user" || path === "/update-session" || path === "/sign-up/email" || path === "/sign-in/email" || path === "/delete-user" || path === "/verify-email" || path === "/revoke-sessions" || path === "/revoke-session" || path === "/revoke-other-sessions" || path === "/change-email" || path === "/change-password";
var getClientConfig = (options, loadEnv) => {
	const isCredentialsSupported = "credentials" in Request.prototype;
	const baseURL = getBaseURL(options?.baseURL, options?.basePath, void 0, loadEnv) ?? resolvePublicAuthUrl(options?.basePath) ?? "/api/auth";
	const pluginsFetchPlugins = options?.plugins?.flatMap((plugin) => plugin.fetchPlugins).filter((pl) => pl !== void 0) || [];
	const lifeCyclePlugin = {
		id: "lifecycle-hooks",
		name: "lifecycle-hooks",
		hooks: {
			onSuccess: options?.fetchOptions?.onSuccess,
			onError: options?.fetchOptions?.onError,
			onRequest: options?.fetchOptions?.onRequest,
			onResponse: options?.fetchOptions?.onResponse
		}
	};
	const { onSuccess: _onSuccess, onError: _onError, onRequest: _onRequest, onResponse: _onResponse, ...restOfFetchOptions } = options?.fetchOptions || {};
	const $fetch = createFetch({
		baseURL,
		...isCredentialsSupported ? { credentials: "include" } : {},
		method: "GET",
		jsonParser(text) {
			if (!text) return null;
			return parseJSON(text, { strict: false });
		},
		customFetchImpl: fetch,
		...restOfFetchOptions,
		plugins: [
			lifeCyclePlugin,
			...restOfFetchOptions.plugins || [],
			...options?.disableDefaultFetchPlugins ? [] : [redirectPlugin],
			...pluginsFetchPlugins
		]
	});
	const { $sessionSignal, session, broadcastSessionUpdate } = getSessionAtom($fetch, options);
	let hasHydrated = false;
	const hydrateSession = (sessionData) => {
		if (hasHydrated || sessionData === null) return;
		hasHydrated = true;
		hydrateSessionAtom(session, sessionData);
	};
	const plugins = options?.plugins || [];
	let pluginsActions = {};
	const pluginsAtoms = {
		$sessionSignal,
		session
	};
	const pluginPathMethods = {
		"/sign-out": "POST",
		"/revoke-sessions": "POST",
		"/revoke-other-sessions": "POST",
		"/delete-user": "POST"
	};
	const atomListeners = [{
		signal: "$sessionSignal",
		matcher: matchesSessionSignal,
		callback(path) {
			if (path === "/sign-out") broadcastSessionUpdate("signout");
			else if (path === "/update-user" || path === "/update-session") broadcastSessionUpdate("updateUser");
		}
	}];
	for (const plugin of plugins) {
		if (plugin.getAtoms) Object.assign(pluginsAtoms, plugin.getAtoms?.($fetch));
		if (plugin.pathMethods) Object.assign(pluginPathMethods, plugin.pathMethods);
		if (plugin.atomListeners) atomListeners.push(...plugin.atomListeners);
	}
	const $store = {
		notify: (signal) => {
			pluginsAtoms[signal].set(!pluginsAtoms[signal].get());
		},
		listen: (signal, listener) => {
			pluginsAtoms[signal].subscribe(listener);
		},
		atoms: pluginsAtoms
	};
	for (const plugin of plugins) if (plugin.getActions) pluginsActions = defu(plugin.getActions?.($fetch, $store, options) ?? {}, pluginsActions);
	return {
		get baseURL() {
			return baseURL;
		},
		pluginsActions,
		pluginsAtoms,
		pluginPathMethods,
		atomListeners,
		hydrateSession,
		$sessionSignal,
		$fetch,
		$store
	};
};
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/utils/is-atom.mjs
function isAtom(value) {
	return typeof value === "object" && value !== null && "get" in value && typeof value.get === "function" && "lc" in value && typeof value.lc === "number";
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/proxy.mjs
function createDynamicPathProxy(routes, client, knownPathMethods, atoms, atomListeners) {
	function createProxy(path = []) {
		return new Proxy(function() {}, {
			get(_, prop) {
				if (typeof prop !== "string") return;
				if (prop === "then" || prop === "catch" || prop === "finally") return;
				const fullPath = [...path, prop];
				let current = routes;
				for (const segment of fullPath) if (current && typeof current === "object" && segment in current) current = current[segment];
				else {
					current = void 0;
					break;
				}
				if (typeof current === "function") return current;
				if (isAtom(current)) return current;
				return createProxy(fullPath);
			},
			apply: async (_, __, args) => {
				const routePath = "/" + path.map(toKebabCase$1).join("/");
				const arg = args[0] || {};
				const fetchOptions = args[1] || {};
				const { query, fetchOptions: argFetchOptions, ...body } = arg;
				const options = {
					...fetchOptions,
					...argFetchOptions
				};
				const method = knownPathMethods[routePath] || options.method || (Object.keys(body).length > 0 ? "POST" : "GET");
				return await client(routePath, {
					...options,
					body: isPayloadMethod(method) ? {
						...body,
						...options?.body || {}
					} : void 0,
					query: query || options?.query,
					method,
					async onSuccess(context) {
						await options?.onSuccess?.(context);
						if (!atomListeners || options.disableSignal) return;
						/**
						* We trigger listeners
						*/
						const matches = atomListeners.filter((s) => s.matcher(routePath));
						if (!matches.length) return;
						const visited = /* @__PURE__ */ new Set();
						for (const match of matches) {
							const signal = atoms[match.signal];
							if (!signal) return;
							if (visited.has(match.signal)) continue;
							visited.add(match.signal);
							/**
							* To avoid race conditions we set the signal in a setTimeout
							*/
							const val = signal.get();
							setTimeout(() => {
								signal.set(!val);
							}, 10);
							match.callback?.(routePath);
						}
					}
				});
			}
		});
	}
	return createProxy();
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/react/react-store.mjs
/**
* Subscribe to store changes and get store's value.
*
* Can be used with store builder too.
*
* ```js
* import { useStore } from 'nanostores/react'
*
* import { router } from '../store/router'
*
* export const Layout = () => {
*   let page = useStore(router)
*   if (page.route === 'home') {
*     return <HomePage />
*   } else {
*     return <Error404 />
*   }
* }
* ```
*
* @param store Store instance.
* @returns Store value.
*/
function useStore(store, options = {}) {
	const snapshotRef = (0, import_react.useRef)(store.get());
	const { keys, deps = [store, keys] } = options;
	const subscribe = (0, import_react.useCallback)((onChange) => {
		const emitChange = (value) => {
			if (snapshotRef.current === value) return;
			snapshotRef.current = value;
			onChange();
		};
		emitChange(store.value);
		if (keys?.length) return listenKeys(store, keys, emitChange);
		return store.listen(emitChange);
	}, deps);
	const get = () => snapshotRef.current;
	return (0, import_react.useSyncExternalStore)(subscribe, get, isAuthQueryStore(store) ? () => store.init : get);
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/react/index.mjs
function getAtomKey(str) {
	return `use${capitalizeFirstLetter(str)}`;
}
function createAuthClient(options) {
	const { pluginPathMethods, pluginsActions, pluginsAtoms, hydrateSession, $fetch, $store, atomListeners } = getClientConfig(options);
	const resolvedHooks = {};
	for (const [key, value] of Object.entries(pluginsAtoms)) resolvedHooks[getAtomKey(key)] = () => useStore(value);
	return createDynamicPathProxy({
		...pluginsActions,
		...resolvedHooks,
		hydrateSession,
		$fetch,
		$store
	}, $fetch, pluginPathMethods, pluginsAtoms, atomListeners);
}
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/client/query.mjs
var isServer = () => typeof window === "undefined";
function isAuthQueryStateEqual(a, b) {
	return isJsonEqual(a.data, b.data) && a.error === b.error && a.isPending === b.isPending && a.isRefetching === b.isRefetching && a.refetch === b.refetch;
}
var useAuthQuery = (initializedAtom, path, $fetch, options) => {
	const value = createAuthQueryAtom({
		data: null,
		error: null,
		isPending: true,
		isRefetching: false,
		refetch: (queryParams) => fn(queryParams)
	});
	onMount(value, () => withEquality(value, isAuthQueryStateEqual));
	let latestRequestId = 0;
	const fn = async (queryParams) => {
		const requestId = ++latestRequestId;
		return new Promise((resolve) => {
			const opts = typeof options === "function" ? options({
				data: value.get().data,
				error: value.get().error,
				isPending: value.get().isPending
			}) : options;
			$fetch(path, {
				...opts,
				query: {
					...opts?.query,
					...queryParams?.query
				},
				async onSuccess(context) {
					if (requestId === latestRequestId) {
						const current = value.get();
						const stableData = current.data != null && context.data != null && isJsonEqual(current.data, context.data) ? current.data : context.data;
						value.set({
							data: stableData,
							error: null,
							isPending: false,
							isRefetching: false,
							refetch: value.value.refetch
						});
					}
					await opts?.onSuccess?.(context);
				},
				async onError(context) {
					const { request } = context;
					const retryAttempts = typeof request.retry === "number" ? request.retry : request.retry?.attempts;
					const retryAttempt = request.retryAttempt || 0;
					if (retryAttempts && retryAttempt < retryAttempts) return;
					if (requestId === latestRequestId) {
						const isUnauthorized = context.error.status === 401;
						value.set({
							error: context.error,
							data: isUnauthorized ? null : value.get().data,
							isPending: false,
							isRefetching: false,
							refetch: value.value.refetch
						});
					}
					await opts?.onError?.(context);
				},
				async onRequest(context) {
					if (requestId === latestRequestId) {
						const currentValue = value.get();
						value.set({
							isPending: currentValue.data === null,
							data: currentValue.data,
							error: null,
							isRefetching: true,
							refetch: value.value.refetch
						});
					}
					await opts?.onRequest?.(context);
				}
			}).catch((error) => {
				if (requestId !== latestRequestId) return;
				value.set({
					error,
					data: value.get().data,
					isPending: false,
					isRefetching: false,
					refetch: value.value.refetch
				});
			}).finally(() => {
				resolve(void 0);
			});
		});
	};
	initializedAtom = Array.isArray(initializedAtom) ? initializedAtom : [initializedAtom];
	let isMountFetchPending = false;
	let isMounted = false;
	let shouldRefetchAfterPending = false;
	const fetchOnMount = () => {
		if (isMountFetchPending) {
			shouldRefetchAfterPending = true;
			return;
		}
		isMountFetchPending = true;
		fn().finally(() => {
			isMountFetchPending = false;
			const shouldRefetch = shouldRefetchAfterPending && isMounted;
			shouldRefetchAfterPending = false;
			if (shouldRefetch) fetchOnMount();
		});
	};
	onMount(value, () => {
		if (isServer()) return;
		isMounted = true;
		let isInitialized = false;
		let timeoutId;
		const cleanups = initializedAtom.map((initAtom) => initAtom.listen(() => {
			if (isInitialized) fn();
			else {
				isInitialized = true;
				clearTimeout(timeoutId);
				fetchOnMount();
			}
		}));
		timeoutId = setTimeout(() => {
			isInitialized = true;
			fetchOnMount();
		}, 0);
		return () => {
			isMounted = false;
			for (const cleanup of cleanups) cleanup();
			clearTimeout(timeoutId);
		};
	});
	return value;
};
// ../../node_modules/.pnpm/better-auth@1.7.30_@tanstack+react-start@1.170.1_@types+react@19.3.3_esbuild@0.28.2_rea_f6c82a9172d8f455035ce891989b1d8a/node_modules/better-auth/dist/plugins/username/client.mjs
var usernameClient = (options) => {
	return {
		id: "username",
		version: PACKAGE_VERSION,
		$InferServerPlugin: {},
		atomListeners: [{
			matcher: (path) => path === "/sign-in/username",
			signal: "$sessionSignal"
		}],
		$ERROR_CODES: USERNAME_ERROR_CODES
	};
};
// ../../node_modules/.pnpm/@better-auth+oauth-provider@1.7.30_@better-auth+core@1.7.30_@better-auth+utils@0.5.2_@b_b1148e3310e1a3bdafdd54cc8b0ab6cf/node_modules/@better-auth/oauth-provider/dist/client.mjs
var oauthProviderClient = () => {
	return {
		id: "oauth-provider-client",
		version: PACKAGE_VERSION$1,
		fetchPlugins: [{
			id: "oauth-provider-signin",
			name: "oauth-provider-signin",
			description: "Adds the current page query to oauth requests",
			hooks: { async onRequest(ctx) {
				if (ctx.method === "GET" || ctx.method === "DELETE") return;
				if (typeof window === "undefined") return;
				const oauthQuery = buildSignedOAuthQuery(window.location?.search);
				if (!oauthQuery) return;
				const isParams = ctx.body instanceof URLSearchParams;
				if (ctx.body && typeof ctx.body !== "string" && !isParams) return;
				const mediaType = ctx.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
				if (isParams || mediaType === "application/x-www-form-urlencoded") {
					const params = new URLSearchParams(ctx.body);
					if (params.get("oauth_query")) return;
					params.set("oauth_query", oauthQuery);
					ctx.body = isParams ? params : params.toString();
					return;
				}
				if (mediaType && mediaType !== "application/json") return;
				const body = await new Response(ctx.body ?? "{}").json().catch(() => null);
				if (typeof body !== "object" || body === null) return;
				if (Array.isArray(body)) return;
				if ("oauth_query" in body && body.oauth_query) return;
				if (!mediaType) ctx.headers.set("content-type", "application/json");
				ctx.body = JSON.stringify({
					...body,
					oauth_query: oauthQuery
				});
			} }
		}],
		$InferServerPlugin: {}
	};
};
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/bufferToBase64URLString.js
/**
* Convert the given array buffer into a Base64URL-encoded string. Ideal for converting various
* credential response ArrayBuffers to string for sending back to the server as JSON.
*
* Helper method to compliment `base64URLStringToBuffer`
*/
function bufferToBase64URLString(buffer) {
	const bytes = new Uint8Array(buffer);
	let str = "";
	for (const charCode of bytes) str += String.fromCharCode(charCode);
	return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/base64URLStringToBuffer.js
/**
* Convert from a Base64URL-encoded string to an Array Buffer. Best used when converting a
* credential ID from a JSON string to an ArrayBuffer, like in allowCredentials or
* excludeCredentials
*
* Helper method to compliment `bufferToBase64URLString`
*/
function base64URLStringToBuffer(base64URLString) {
	const base64 = base64URLString.replace(/-/g, "+").replace(/_/g, "/");
	/**
	* Pad with '=' until it's a multiple of four
	* (4 - (85 % 4 = 1) = 3) % 4 = 3 padding
	* (4 - (86 % 4 = 2) = 2) % 4 = 2 padding
	* (4 - (87 % 4 = 3) = 1) % 4 = 1 padding
	* (4 - (88 % 4 = 0) = 4) % 4 = 0 padding
	*/
	const padLength = (4 - base64.length % 4) % 4;
	const padded = base64.padEnd(base64.length + padLength, "=");
	const binary = atob(padded);
	const buffer = new ArrayBuffer(binary.length);
	const bytes = new Uint8Array(buffer);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return buffer;
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/browserSupportsWebAuthn.js
/**
* Determine if the browser is capable of Webauthn
*/
function browserSupportsWebAuthn() {
	return _browserSupportsWebAuthnInternals.stubThis(globalThis?.PublicKeyCredential !== void 0 && typeof globalThis.PublicKeyCredential === "function");
}
/**
* Make it possible to stub the return value during testing
* @ignore Don't include this in docs output
*/
var _browserSupportsWebAuthnInternals = { stubThis: (value) => value };
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/toPublicKeyCredentialDescriptor.js
function toPublicKeyCredentialDescriptor(descriptor) {
	const { id } = descriptor;
	return {
		...descriptor,
		id: base64URLStringToBuffer(id),
		/**
		* `descriptor.transports` is an array of our `AuthenticatorTransportFuture` that includes newer
		* transports that TypeScript's DOM lib is ignorant of. Convince TS that our list of transports
		* are fine to pass to WebAuthn since browsers will recognize the new value.
		*/
		transports: descriptor.transports
	};
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/isValidDomain.js
/**
* A simple test to determine if a hostname is a properly-formatted domain name
*
* A "valid domain" is defined here: https://url.spec.whatwg.org/#valid-domain
*
* Regex was originally sourced from here, then remixed to add punycode support:
* https://www.oreilly.com/library/view/regular-expressions-cookbook/9781449327453/ch08s15.html
*/
function isValidDomain(hostname) {
	return hostname === "localhost" || /^((xn--[a-z0-9-]+|[a-z0-9]+(-[a-z0-9]+)*)\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/i.test(hostname);
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/webAuthnError.js
/**
* A custom Error used to return a more nuanced error detailing _why_ one of the eight documented
* errors in the spec was raised after calling `navigator.credentials.create()` or
* `navigator.credentials.get()`:
*
* - `AbortError`
* - `ConstraintError`
* - `InvalidStateError`
* - `NotAllowedError`
* - `NotSupportedError`
* - `SecurityError`
* - `TypeError`
* - `UnknownError`
*
* Error messages were determined through investigation of the spec to determine under which
* scenarios a given error would be raised.
*/
var WebAuthnError = class extends Error {
	constructor({ message, code, cause, name }) {
		super(message, { cause });
		Object.defineProperty(this, "code", {
			enumerable: true,
			configurable: true,
			writable: true,
			value: void 0
		});
		this.name = name ?? cause.name;
		this.code = code;
	}
};
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/identifyRegistrationError.js
/**
* Attempt to intuit _why_ an error was raised after calling `navigator.credentials.create()`
*/
function identifyRegistrationError({ error, options }) {
	const { publicKey } = options;
	if (!publicKey) throw Error("options was missing required publicKey property");
	if (error.name === "AbortError") {
		if (options.signal instanceof AbortSignal) return new WebAuthnError({
			message: "Registration ceremony was sent an abort signal",
			code: "ERROR_CEREMONY_ABORTED",
			cause: error
		});
	} else if (error.name === "ConstraintError") {
		if (publicKey.authenticatorSelection?.requireResidentKey === true) return new WebAuthnError({
			message: "Discoverable credentials were required but no available authenticator supported it",
			code: "ERROR_AUTHENTICATOR_MISSING_DISCOVERABLE_CREDENTIAL_SUPPORT",
			cause: error
		});
		else if (options.mediation === "conditional" && publicKey.authenticatorSelection?.userVerification === "required") return new WebAuthnError({
			message: "User verification was required during automatic registration but it could not be performed",
			code: "ERROR_AUTO_REGISTER_USER_VERIFICATION_FAILURE",
			cause: error
		});
		else if (publicKey.authenticatorSelection?.userVerification === "required") return new WebAuthnError({
			message: "User verification was required but no available authenticator supported it",
			code: "ERROR_AUTHENTICATOR_MISSING_USER_VERIFICATION_SUPPORT",
			cause: error
		});
	} else if (error.name === "InvalidStateError") return new WebAuthnError({
		message: "The authenticator was previously registered",
		code: "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED",
		cause: error
	});
	else if (error.name === "NotAllowedError")
 /**
	* Pass the error directly through. Platforms are overloading this error beyond what the spec
	* defines and we don't want to overwrite potentially useful error messages.
	*/
	return new WebAuthnError({
		message: error.message,
		code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY",
		cause: error
	});
	else if (error.name === "NotSupportedError") {
		if (publicKey.pubKeyCredParams.filter((param) => param.type === "public-key").length === 0) return new WebAuthnError({
			message: "No entry in pubKeyCredParams was of type \"public-key\"",
			code: "ERROR_MALFORMED_PUBKEYCREDPARAMS",
			cause: error
		});
		return new WebAuthnError({
			message: "No available authenticator supported any of the specified pubKeyCredParams algorithms",
			code: "ERROR_AUTHENTICATOR_NO_SUPPORTED_PUBKEYCREDPARAMS_ALG",
			cause: error
		});
	} else if (error.name === "SecurityError") {
		const effectiveDomain = globalThis.location.hostname;
		if (!isValidDomain(effectiveDomain)) return new WebAuthnError({
			message: `${globalThis.location.hostname} is an invalid domain`,
			code: "ERROR_INVALID_DOMAIN",
			cause: error
		});
		else if (publicKey.rp.id !== effectiveDomain) return new WebAuthnError({
			message: `The RP ID "${publicKey.rp.id}" is invalid for this domain`,
			code: "ERROR_INVALID_RP_ID",
			cause: error
		});
	} else if (error.name === "TypeError") {
		if (publicKey.user.id.byteLength < 1 || publicKey.user.id.byteLength > 64) return new WebAuthnError({
			message: "User ID was not between 1 and 64 characters",
			code: "ERROR_INVALID_USER_ID_LENGTH",
			cause: error
		});
	} else if (error.name === "UnknownError") return new WebAuthnError({
		message: "The authenticator was unable to process the specified options, or could not create a new credential",
		code: "ERROR_AUTHENTICATOR_GENERAL_ERROR",
		cause: error
	});
	return error;
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/webAuthnAbortService.js
var BaseWebAuthnAbortService = class {
	constructor() {
		Object.defineProperty(this, "controller", {
			enumerable: true,
			configurable: true,
			writable: true,
			value: void 0
		});
	}
	createNewAbortSignal() {
		if (this.controller) {
			const abortError = /* @__PURE__ */ new Error("Cancelling existing WebAuthn API call for new one");
			abortError.name = "AbortError";
			this.controller.abort(abortError);
		}
		const newController = new AbortController();
		this.controller = newController;
		return newController.signal;
	}
	cancelCeremony() {
		if (this.controller) {
			const abortError = /* @__PURE__ */ new Error("Manually cancelling existing WebAuthn API call");
			abortError.name = "AbortError";
			this.controller.abort(abortError);
			this.controller = void 0;
		}
	}
};
/**
* A service singleton to help ensure that only a single WebAuthn ceremony is active at a time.
*
* Users of **@simplewebauthn/browser** shouldn't typically need to use this, but it can help e.g.
* developers building projects that use client-side routing to better control the behavior of
* their UX in response to router navigation events.
*/
var WebAuthnAbortService = new BaseWebAuthnAbortService();
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/toAuthenticatorAttachment.js
var attachments = ["cross-platform", "platform"];
/**
* If possible coerce a `string` value into a known `AuthenticatorAttachment`
*/
function toAuthenticatorAttachment(attachment) {
	if (!attachment) return;
	if (attachments.indexOf(attachment) < 0) return;
	return attachment;
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/methods/startRegistration.js
/**
* Begin authenticator "registration" via WebAuthn attestation
*
* @param optionsJSON Output from **@simplewebauthn/server**'s `generateRegistrationOptions()`
* @param useAutoRegister (Optional) Try to silently create a passkey with the password manager that the user just signed in with. Defaults to `false`.
*/
async function startRegistration(options) {
	if (!options.optionsJSON && options.challenge) {
		console.warn("startRegistration() was not called correctly. It will try to continue with the provided options, but this call should be refactored to use the expected call structure instead. See https://simplewebauthn.dev/docs/packages/browser#typeerror-cannot-read-properties-of-undefined-reading-challenge for more information.");
		options = { optionsJSON: options };
	}
	const { optionsJSON, useAutoRegister = false } = options;
	if (!browserSupportsWebAuthn()) throw new Error("WebAuthn is not supported in this browser");
	const publicKey = {
		...optionsJSON,
		challenge: base64URLStringToBuffer(optionsJSON.challenge),
		user: {
			...optionsJSON.user,
			id: base64URLStringToBuffer(optionsJSON.user.id)
		},
		excludeCredentials: optionsJSON.excludeCredentials?.map(toPublicKeyCredentialDescriptor)
	};
	const createOptions = {};
	/**
	* Try to use conditional create to register a passkey for the user with the password manager
	* the user just used to authenticate with. The user won't be shown any prominent UI by the
	* browser.
	*/
	if (useAutoRegister) createOptions.mediation = "conditional";
	createOptions.publicKey = publicKey;
	createOptions.signal = WebAuthnAbortService.createNewAbortSignal();
	let credential;
	try {
		credential = await navigator.credentials.create(createOptions);
	} catch (err) {
		throw identifyRegistrationError({
			error: err,
			options: createOptions
		});
	}
	if (!credential) throw new Error("Registration was not completed");
	const { id, rawId, response, type } = credential;
	let transports = void 0;
	if (typeof response.getTransports === "function") transports = response.getTransports();
	let responsePublicKeyAlgorithm = void 0;
	if (typeof response.getPublicKeyAlgorithm === "function") try {
		responsePublicKeyAlgorithm = response.getPublicKeyAlgorithm();
	} catch (error) {
		warnOnBrokenImplementation("getPublicKeyAlgorithm()", error);
	}
	let responsePublicKey = void 0;
	if (typeof response.getPublicKey === "function") try {
		const _publicKey = response.getPublicKey();
		if (_publicKey !== null) responsePublicKey = bufferToBase64URLString(_publicKey);
	} catch (error) {
		warnOnBrokenImplementation("getPublicKey()", error);
	}
	let responseAuthenticatorData;
	if (typeof response.getAuthenticatorData === "function") try {
		responseAuthenticatorData = bufferToBase64URLString(response.getAuthenticatorData());
	} catch (error) {
		warnOnBrokenImplementation("getAuthenticatorData()", error);
	}
	return {
		id,
		rawId: bufferToBase64URLString(rawId),
		response: {
			attestationObject: bufferToBase64URLString(response.attestationObject),
			clientDataJSON: bufferToBase64URLString(response.clientDataJSON),
			transports,
			publicKeyAlgorithm: responsePublicKeyAlgorithm,
			publicKey: responsePublicKey,
			authenticatorData: responseAuthenticatorData
		},
		type,
		clientExtensionResults: credential.getClientExtensionResults(),
		authenticatorAttachment: toAuthenticatorAttachment(credential.authenticatorAttachment)
	};
}
/**
* Visibly warn when we detect an issue related to a passkey provider intercepting WebAuthn API
* calls
*/
function warnOnBrokenImplementation(methodName, cause) {
	console.warn(`The browser extension that intercepted this WebAuthn API call incorrectly implemented ${methodName}. You should report this error to them.\n`, cause);
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/browserSupportsWebAuthnAutofill.js
/**
* Determine if the browser supports conditional UI, so that WebAuthn credentials can
* be shown to the user in the browser's typical password autofill popup.
*/
function browserSupportsWebAuthnAutofill() {
	if (!browserSupportsWebAuthn()) return _browserSupportsWebAuthnAutofillInternals.stubThis(new Promise((resolve) => resolve(false)));
	/**
	* I don't like the `as unknown` here but there's a `declare var PublicKeyCredential` in
	* TS' DOM lib that's making it difficult for me to just go `as PublicKeyCredentialFuture` as I
	* want. I think I'm fine with this for now since it's _supposed_ to be temporary, until TS types
	* have a chance to catch up.
	*/
	const globalPublicKeyCredential = globalThis.PublicKeyCredential;
	if (globalPublicKeyCredential?.isConditionalMediationAvailable === void 0) return _browserSupportsWebAuthnAutofillInternals.stubThis(new Promise((resolve) => resolve(false)));
	return _browserSupportsWebAuthnAutofillInternals.stubThis(globalPublicKeyCredential.isConditionalMediationAvailable());
}
var _browserSupportsWebAuthnAutofillInternals = { stubThis: (value) => value };
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/helpers/identifyAuthenticationError.js
/**
* Attempt to intuit _why_ an error was raised after calling `navigator.credentials.get()`
*/
function identifyAuthenticationError({ error, options }) {
	const { publicKey } = options;
	if (!publicKey) throw Error("options was missing required publicKey property");
	if (error.name === "AbortError") {
		if (options.signal instanceof AbortSignal) return new WebAuthnError({
			message: "Authentication ceremony was sent an abort signal",
			code: "ERROR_CEREMONY_ABORTED",
			cause: error
		});
	} else if (error.name === "NotAllowedError")
 /**
	* Pass the error directly through. Platforms are overloading this error beyond what the spec
	* defines and we don't want to overwrite potentially useful error messages.
	*/
	return new WebAuthnError({
		message: error.message,
		code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY",
		cause: error
	});
	else if (error.name === "SecurityError") {
		const effectiveDomain = globalThis.location.hostname;
		if (!isValidDomain(effectiveDomain)) return new WebAuthnError({
			message: `${globalThis.location.hostname} is an invalid domain`,
			code: "ERROR_INVALID_DOMAIN",
			cause: error
		});
		else if (publicKey.rpId !== effectiveDomain) return new WebAuthnError({
			message: `The RP ID "${publicKey.rpId}" is invalid for this domain`,
			code: "ERROR_INVALID_RP_ID",
			cause: error
		});
	} else if (error.name === "UnknownError") return new WebAuthnError({
		message: "The authenticator was unable to process the specified options, or could not create a new assertion signature",
		code: "ERROR_AUTHENTICATOR_GENERAL_ERROR",
		cause: error
	});
	return error;
}
// ../../node_modules/.pnpm/@simplewebauthn+browser@13.3.0/node_modules/@simplewebauthn/browser/esm/methods/startAuthentication.js
/**
* Begin authenticator "login" via WebAuthn assertion
*
* @param optionsJSON Output from **@simplewebauthn/server**'s `generateAuthenticationOptions()`
* @param useBrowserAutofill (Optional) Initialize conditional UI to enable logging in via browser autofill prompts. Defaults to `false`.
* @param verifyBrowserAutofillInput (Optional) Ensure a suitable `<input>` element is present when `useBrowserAutofill` is `true`. Defaults to `true`.
*/
async function startAuthentication(options) {
	if (!options.optionsJSON && options.challenge) {
		console.warn("startAuthentication() was not called correctly. It will try to continue with the provided options, but this call should be refactored to use the expected call structure instead. See https://simplewebauthn.dev/docs/packages/browser#typeerror-cannot-read-properties-of-undefined-reading-challenge for more information.");
		options = { optionsJSON: options };
	}
	const { optionsJSON, useBrowserAutofill = false, verifyBrowserAutofillInput = true } = options;
	if (!browserSupportsWebAuthn()) throw new Error("WebAuthn is not supported in this browser");
	let allowCredentials;
	if (optionsJSON.allowCredentials?.length !== 0) allowCredentials = optionsJSON.allowCredentials?.map(toPublicKeyCredentialDescriptor);
	const publicKey = {
		...optionsJSON,
		challenge: base64URLStringToBuffer(optionsJSON.challenge),
		allowCredentials
	};
	const getOptions = {};
	/**
	* Set up the page to prompt the user to select a credential for authentication via the browser's
	* input autofill mechanism.
	*/
	if (useBrowserAutofill) {
		if (!await browserSupportsWebAuthnAutofill()) throw Error("Browser does not support WebAuthn autofill");
		if (document.querySelectorAll("input[autocomplete$='webauthn']").length < 1 && verifyBrowserAutofillInput) throw Error("No <input> with \"webauthn\" as the only or last value in its `autocomplete` attribute was detected");
		getOptions.mediation = "conditional";
		publicKey.allowCredentials = [];
	}
	getOptions.publicKey = publicKey;
	getOptions.signal = WebAuthnAbortService.createNewAbortSignal();
	let credential;
	try {
		credential = await navigator.credentials.get(getOptions);
	} catch (err) {
		throw identifyAuthenticationError({
			error: err,
			options: getOptions
		});
	}
	if (!credential) throw new Error("Authentication was not completed");
	const { id, rawId, response, type } = credential;
	let userHandle = void 0;
	if (response.userHandle) userHandle = bufferToBase64URLString(response.userHandle);
	return {
		id,
		rawId: bufferToBase64URLString(rawId),
		response: {
			authenticatorData: bufferToBase64URLString(response.authenticatorData),
			clientDataJSON: bufferToBase64URLString(response.clientDataJSON),
			signature: bufferToBase64URLString(response.signature),
			userHandle
		},
		type,
		clientExtensionResults: credential.getClientExtensionResults(),
		authenticatorAttachment: toAuthenticatorAttachment(credential.authenticatorAttachment)
	};
}
// ../../node_modules/.pnpm/@better-auth+passkey@1.7.30_@better-auth+core@1.7.30_@better-auth+utils@0.5.2_@better-f_341f5113372736401596da49e768dc3c/node_modules/@better-auth/passkey/dist/client.mjs
var getPasskeyActions = ($fetch, { $listPasskeys, $store }) => {
	const signInPasskey = async (opts, options) => {
		const response = await $fetch("/passkey/generate-authenticate-options", {
			method: "GET",
			throw: false
		});
		if (!response.data) return response;
		const mergedExtensions = response.data.extensions || opts?.extensions ? {
			...response.data.extensions || {},
			...opts?.extensions || {}
		} : void 0;
		let res;
		try {
			res = await startAuthentication({
				optionsJSON: {
					...response.data,
					extensions: mergedExtensions
				},
				useBrowserAutofill: opts?.autoFill
			});
		} catch (err) {
			return {
				data: null,
				error: {
					code: err instanceof WebAuthnError ? err.code : "AUTH_CANCELLED",
					message: PASSKEY_ERROR_CODES.AUTH_CANCELLED.message,
					status: 400,
					statusText: "BAD_REQUEST"
				}
			};
		}
		try {
			const { clientExtensionResults, ...responseBody } = res;
			const verified = await $fetch("/passkey/verify-authentication", {
				body: { response: responseBody },
				...opts?.fetchOptions,
				...options,
				method: "POST",
				throw: false
			});
			$listPasskeys.set(Math.random());
			$store.notify("$sessionSignal");
			if (opts?.returnWebAuthnResponse) return {
				...verified,
				webauthn: {
					response: res,
					clientExtensionResults
				}
			};
			return verified;
		} catch (err) {
			console.error(`[Better Auth] Error verifying passkey`, err);
			return {
				data: null,
				error: {
					code: "AUTH_CANCELLED",
					message: PASSKEY_ERROR_CODES.AUTH_CANCELLED.message,
					status: 400,
					statusText: "BAD_REQUEST"
				}
			};
		}
	};
	const registerPasskey = async (opts, fetchOpts) => {
		const options = await $fetch("/passkey/generate-register-options", {
			method: "GET",
			query: {
				...opts?.authenticatorAttachment && { authenticatorAttachment: opts.authenticatorAttachment },
				...opts?.name && { name: opts.name },
				...opts?.context && { context: opts.context }
			},
			throw: false
		});
		if (!options.data) return options;
		try {
			const mergedExtensions = options.data.extensions || opts?.extensions ? {
				...options.data.extensions || {},
				...opts?.extensions || {}
			} : void 0;
			const res = await startRegistration({
				optionsJSON: {
					...options.data,
					extensions: mergedExtensions
				},
				useAutoRegister: opts?.useAutoRegister
			});
			const { clientExtensionResults, ...responseBody } = res;
			const verified = await $fetch("/passkey/verify-registration", {
				...opts?.fetchOptions,
				...fetchOpts,
				body: {
					response: responseBody,
					name: opts?.name,
					...opts?.createSession && { createSession: true }
				},
				method: "POST",
				throw: false
			});
			if (!verified.data) return verified;
			$listPasskeys.set(Math.random());
			if (verified.data.session) $store.notify("$sessionSignal");
			if (opts?.returnWebAuthnResponse) return {
				...verified,
				webauthn: {
					response: res,
					clientExtensionResults
				}
			};
			return verified;
		} catch (e) {
			if (e instanceof WebAuthnError) {
				if (e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return {
					data: null,
					error: {
						code: e.code,
						message: PASSKEY_ERROR_CODES.PREVIOUSLY_REGISTERED.message,
						status: 400,
						statusText: "BAD_REQUEST"
					}
				};
				if (e.code === "ERROR_CEREMONY_ABORTED") return {
					data: null,
					error: {
						code: e.code,
						message: PASSKEY_ERROR_CODES.REGISTRATION_CANCELLED.message,
						status: 400,
						statusText: "BAD_REQUEST"
					}
				};
				return {
					data: null,
					error: {
						code: e.code,
						message: e.message,
						status: 400,
						statusText: "BAD_REQUEST"
					}
				};
			}
			return {
				data: null,
				error: {
					code: "UNKNOWN_ERROR",
					message: e instanceof Error ? e.message : PASSKEY_ERROR_CODES.UNKNOWN_ERROR.message,
					status: 500,
					statusText: "INTERNAL_SERVER_ERROR"
				}
			};
		}
	};
	return {
		signIn: { 
		/**
		* Sign in with a registered passkey
		*/
passkey: signInPasskey },
		passkey: { 
		/**
		* Add a passkey to the user account
		*/
addPasskey: registerPasskey },
		/**
		* Inferred Internal Types
		*/
		$Infer: {}
	};
};
var passkeyClient = () => {
	const $listPasskeys = /* @__PURE__ */ atom();
	return {
		id: "passkey",
		version: PACKAGE_VERSION$2,
		$InferServerPlugin: {},
		getActions: ($fetch, $store) => getPasskeyActions($fetch, {
			$listPasskeys,
			$store
		}),
		getAtoms($fetch) {
			return {
				listPasskeys: useAuthQuery($listPasskeys, "/passkey/list-user-passkeys", $fetch, { method: "GET" }),
				$listPasskeys
			};
		},
		pathMethods: {
			"/passkey/register": "POST",
			"/passkey/authenticate": "POST"
		},
		atomListeners: [{
			matcher(path) {
				return path === "/passkey/verify-registration" || path === "/passkey/delete-passkey" || path === "/passkey/update-passkey" || path === "/sign-out";
			},
			signal: "$listPasskeys"
		}, {
			matcher: (path) => path === "/passkey/verify-authentication",
			signal: "$sessionSignal"
		}],
		$ERROR_CODES: PASSKEY_ERROR_CODES
	};
};
// src/lib/auth-client.ts
var authClient = createAuthClient({ plugins: [
	usernameClient(),
	passkeyClient(),
	oauthProviderClient()
] });
// src/server/auth-methods.ts
var getAuthMethods = createServerFn({ method: "GET" }).handler(createSsrRpc("08a545ea00e627957c4f0b159a523fa0c6b344c9e9549052449104621a980c1d"));
// src/components/auth/AuthForm.tsx
function AuthForm({ onSuccess }) {
	const router = useRouter();
	const [mode, setMode] = (0, import_react.useState)("signin");
	const [name, setName] = (0, import_react.useState)("");
	const [username, setUsername] = (0, import_react.useState)("");
	const [email, setEmail] = (0, import_react.useState)("");
	const [password, setPassword] = (0, import_react.useState)("");
	const [error, setError] = (0, import_react.useState)(null);
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [passkeyBusy, setPasskeyBusy] = (0, import_react.useState)(false);
	const [passkeyAvailable, setPasskeyAvailable] = (0, import_react.useState)(false);
	const [providers, setProviders] = (0, import_react.useState)({
		google: false,
		github: false,
		agentid: false
	});
	(0, import_react.useEffect)(() => {
		setPasskeyAvailable(typeof window !== "undefined" && "PublicKeyCredential" in window);
		let cancelled = false;
		getAuthMethods().then((methods) => {
			if (!cancelled) setProviders(methods);
		}).catch(() => {});
		return () => {
			cancelled = true;
		};
	}, []);
	const signInWithSocial = async (provider) => {
		setError(null);
		setBusy(true);
		try {
			await authClient.signIn.social({
				provider,
				callbackURL: `${window.location.origin}/app`
			});
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not start that sign-in.");
			setBusy(false);
		}
	};
	const signInWithPasskey = async () => {
		setError(null);
		setPasskeyBusy(true);
		try {
			const result = await authClient.signIn.passkey({ autoFill: false });
			if (result.error) {
				setError(result.error.message || "That passkey did not work. Try again or sign in with your email.");
				return;
			}
			await router.invalidate();
			onSuccess?.();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Passkey sign-in did not complete.");
		} finally {
			setPasskeyBusy(false);
		}
	};
	const submit = async (event) => {
		event.preventDefault();
		setError(null);
		setBusy(true);
		try {
			const result = mode === "signin" ? await authClient.signIn.email({
				email,
				password
			}) : await authClient.signUp.email({
				email,
				password,
				name: name.trim() || username.trim(),
				username: username.trim() || void 0
			});
			if (result.error) {
				setError(result.error.message || "Something went wrong. Please try again.");
				return;
			}
			await router.invalidate();
			onSuccess?.();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-1",
			children: ["signin", "signup"].map((value) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				onClick: () => {
					setMode(value);
					setError(null);
				},
				className: `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${mode === value ? "bg-[var(--ob-surface-raised)] text-[var(--ob-text-strong)] shadow-sm" : "text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"}`,
				children: value === "signin" ? "Sign in" : "Create account"
			}, value))
		}),
		(providers.google || providers.github || providers.agentid) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-3 flex flex-col gap-2",
			children: [
				providers.google && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => void signInWithSocial("google"),
					disabled: busy,
					className: "flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-sm font-black",
						children: "G"
					}), "Continue with Google"]
				}),
				providers.github && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => void signInWithSocial("github"),
					disabled: busy,
					className: "flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(GitBranch, { size: 16 }), "Continue with GitHub"]
				}),
				providers.agentid && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => void signInWithSocial("agentid"),
					disabled: busy,
					className: "flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bot, { size: 16 }), "Continue with AgentID"]
				})
			]
		}),
		mode === "signin" && passkeyAvailable && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-4",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: signInWithPasskey,
				disabled: passkeyBusy || busy,
				className: "flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-60",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FingerprintPattern, { size: 16 }), passkeyBusy ? "Waiting for your device…" : "Continue with a passkey"]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "my-4 flex items-center gap-3 text-[10px] font-medium uppercase tracking-wider text-[var(--ob-text-subtle)]",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "h-px flex-1 bg-[var(--ob-border)]" }),
					"or use email",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "h-px flex-1 bg-[var(--ob-border)]" })
				]
			})]
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
			onSubmit: submit,
			className: "flex flex-col gap-3",
			children: [
				mode === "signup" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
					icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserRound, { size: 15 }),
					label: "Name",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: name,
						onChange: (event) => setName(event.target.value),
						autoComplete: "name",
						required: true,
						className: "w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]",
						placeholder: "Your name"
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
					icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserRound, { size: 15 }),
					label: "Username",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						value: username,
						onChange: (event) => setUsername(event.target.value),
						autoComplete: "username",
						className: "w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]",
						placeholder: "username"
					})
				})] }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
					icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Mail, { size: 15 }),
					label: "Email",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "email",
						value: email,
						onChange: (event) => setEmail(event.target.value),
						autoComplete: "email",
						required: true,
						className: "w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]",
						placeholder: "you@example.com"
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
					icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, { size: 15 }),
					label: "Password",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "password",
						value: password,
						onChange: (event) => setPassword(event.target.value),
						autoComplete: mode === "signin" ? "current-password" : "new-password",
						required: true,
						minLength: 8,
						className: "w-full bg-transparent text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]",
						placeholder: "At least 8 characters"
					})
				}),
				error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]",
					children: error
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "submit",
					disabled: busy,
					className: "mt-1 rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-60",
					children: busy ? "Working…" : mode === "signin" ? "Sign in" : "Create account"
				})
			]
		})
	] });
}
function Field({ icon, label, children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
		className: "flex items-center gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 focus-within:border-[var(--ob-primary)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: "text-[var(--ob-text-subtle)]",
			children: icon
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
			className: "min-w-0 flex-1",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: "block text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]",
				children: label
			}), children]
		})]
	});
}
// src/components/auth/LoginDrawerProvider.tsx
var LoginDrawerContext = (0, import_react.createContext)(null);
function LoginDrawerProvider({ children }) {
	const [isOpen, setIsOpen] = (0, import_react.useState)(false);
	const open = (0, import_react.useCallback)(() => setIsOpen(true), []);
	const close = (0, import_react.useCallback)(() => setIsOpen(false), []);
	const value = (0, import_react.useMemo)(() => ({
		isOpen,
		open,
		close
	}), [
		isOpen,
		open,
		close
	]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoginDrawerContext.Provider, {
		value,
		children
	});
}
function useLoginDrawer() {
	const context = (0, import_react.useContext)(LoginDrawerContext);
	if (!context) throw new Error("useLoginDrawer must be used inside LoginDrawerProvider");
	return context;
}
// src/components/auth/LoginDrawer.tsx
var PUBLIC_PATHS = /* @__PURE__ */ new Set([
	"/",
	"/login",
	"/sign-in"
]);
function LoginDrawer() {
	const { isOpen, close } = useLoginDrawer();
	const location = useLocation();
	const router = useRouter();
	(0, import_react.useEffect)(() => {
		if (!isOpen) return;
		const onKeyDown = (event) => {
			if (event.key === "Escape") close();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, close]);
	if (!isOpen) return null;
	const handleSuccess = () => {
		close();
		if (PUBLIC_PATHS.has(location.pathname)) {
			window.location.assign("/app");
			return;
		}
		router.invalidate();
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 z-[70] flex items-end justify-center sm:items-stretch sm:justify-end",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
			type: "button",
			"aria-label": "Close sign in",
			className: "absolute inset-0 bg-black/55",
			onClick: close
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "relative flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-6 shadow-2xl sm:max-h-none sm:w-[420px] sm:rounded-none sm:rounded-l-3xl sm:border-y-0 sm:border-r-0 sm:px-7 sm:py-8",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-6 flex items-start justify-between gap-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogoMark, { size: 34 }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-base font-semibold tracking-tight text-[var(--ob-text-strong)]",
							children: "Continue to Kylrix"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-[var(--ob-text-muted)]",
							children: "Your local work stays on this device."
						})] })]
					}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						"aria-label": "Close",
						onClick: close,
						className: "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { size: 17 })
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(AuthForm, { onSuccess: handleSuccess }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mt-5 flex items-center gap-1.5 text-[11px] text-[var(--ob-text-subtle)]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { size: 12 }), "Secrets are sealed on your device. Signing in only syncs your workspace."]
				})
			]
		})]
	});
}
// src/routes/__root.tsx
var THEME_BOOTSTRAP = `
(function(){
  try {
    var stored = localStorage.getItem('kylrix_theme_pref');
    var mode = (stored === 'light' || stored === 'dark') ? stored : 'system';
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved = mode === 'system' ? (dark ? 'dark' : 'light') : mode;
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.style.colorScheme = resolved;
  } catch (e) {}
})();
`;
var Route$98 = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover"
			},
			{ title: "Kylrix — Your private workspace that works offline" },
			{
				name: "description",
				content: "Capture ideas, goals, events, forms, and secrets on your device first. Sync when you are ready. Your data stays yours."
			},
			{
				name: "theme-color",
				content: "#161412"
			},
			{
				property: "og:type",
				content: "website"
			},
			{
				property: "og:site_name",
				content: "Kylrix"
			},
			{
				property: "og:title",
				content: "Kylrix — Your private workspace that works offline"
			},
			{
				property: "og:description",
				content: "Capture ideas, goals, events, forms, and secrets on your device first. Sync when you are ready."
			},
			{
				property: "og:image",
				content: "/logo.svg"
			},
			{
				name: "twitter:card",
				content: "summary"
			},
			{
				name: "apple-mobile-web-app-capable",
				content: "yes"
			},
			{
				name: "apple-mobile-web-app-title",
				content: "Kylrix"
			}
		],
		links: [
			{
				rel: "stylesheet",
				href: styles_default
			},
			{
				rel: "icon",
				href: "/favicon.ico",
				sizes: "16x16 32x32"
			},
			{
				rel: "apple-touch-icon",
				href: "/apple-touch-icon.png"
			}
		]
	}),
	shellComponent: RootDocument,
	notFoundComponent: NotFoundPage,
	errorComponent: RootErrorPage
});
function NotFoundPage() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex min-h-dvh flex-col items-center justify-center gap-3 bg-[var(--ob-canvas)] px-6 text-center text-[var(--ob-text)]",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-5xl font-bold tracking-tight text-[var(--ob-text-strong)]",
				children: "404"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-[var(--ob-text-muted)]",
				children: "That page does not exist or has moved."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
				to: "/",
				className: "mt-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
				children: "Back to Kylrix"
			})
		]
	});
}
function RootErrorPage({ error, reset }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex min-h-dvh flex-col items-center justify-center gap-3 bg-[var(--ob-canvas)] px-6 text-center text-[var(--ob-text)]",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-lg font-semibold text-[var(--ob-text-strong)]",
				children: "Something went wrong"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "max-w-md text-sm text-[var(--ob-text-muted)]",
				children: error instanceof Error && error.message ? error.message : "An unexpected error occurred. Please try again."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-2 flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: reset,
					className: "rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-strong)]",
					children: "Try again"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/",
					className: "rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]",
					children: "Back to Kylrix"
				})]
			})
		]
	});
}
function RootDocument({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("html", {
		lang: "en",
		suppressHydrationWarning: true,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("head", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("script", { dangerouslySetInnerHTML: { __html: THEME_BOOTSTRAP } }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(HeadContent, {})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("body", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(LoginDrawerProvider, { children: [children, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoginDrawer, {})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scripts, {})] })]
	});
}
// src/server/session.ts
var getCurrentSession = createServerFn({ method: "GET" }).handler(createSsrRpc("5138599a263fe2b506500747f98167e13066730ea003ce76aa4d997ced7c2e66"));
// src/routes/index.tsx
var $$splitComponentImporter$56 = () => import("./routes-BskXVI-o.js");
var Route$97 = createFileRoute("/")({
	loader: async () => {
		try {
			return await getCurrentSession();
		} catch {
			return null;
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$56, "component")
});
// src/lib/offline/store.ts
var DB_NAME = "kylrix-local";
var DB_VERSION = 5;
var STORES = {
	ideas: "id",
	goals: "id",
	events: "id",
	forms: "id",
	vault: "id",
	totp: "id",
	flows: "id",
	agentSessions: "id",
	agentMessages: "id",
	agentCheckpoints: "id",
	cache: "name"
};
var dbPromise = null;
function openDb() {
	if (typeof indexedDB === "undefined") return Promise.resolve(null);
	if (!dbPromise) dbPromise = new Promise((resolve) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => {
			const db = request.result;
			for (const [name, keyPath] of Object.entries(STORES)) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => resolve(null);
	});
	return dbPromise;
}
function createLocalStore(storeName) {
	return {
		async list() {
			const db = await openDb();
			if (!db) return [];
			return new Promise((resolve) => {
				const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => resolve([]);
			});
		},
		async save(record) {
			const db = await openDb();
			if (!db) return;
			await new Promise((resolve) => {
				const tx = db.transaction(storeName, "readwrite");
				tx.objectStore(storeName).put(record);
				tx.oncomplete = () => resolve();
				tx.onerror = () => resolve();
			});
		},
		async remove(id) {
			const db = await openDb();
			if (!db) return;
			await new Promise((resolve) => {
				const tx = db.transaction(storeName, "readwrite");
				tx.objectStore(storeName).delete(id);
				tx.oncomplete = () => resolve();
				tx.onerror = () => resolve();
			});
		}
	};
}
function fingerprint(items) {
	const first = items[0];
	const last = items.at(-1);
	if (first && first.id === void 0 && first.updatedAt === void 0) return JSON.stringify(items);
	return `${items.length}|${first?.id ?? ""}|${first?.updatedAt ?? ""}|${last?.id ?? ""}|${last?.updatedAt ?? ""}`;
}
async function writeCache(name, items) {
	const db = await openDb();
	if (!db) return;
	await new Promise((resolve) => {
		const tx = db.transaction("cache", "readwrite");
		const store = tx.objectStore("cache");
		const existing = store.get(name);
		existing.onsuccess = () => {
			const previous = existing.result;
			if (previous && fingerprint(previous.items) === fingerprint(items)) {
				resolve();
				return;
			}
			store.put({
				name,
				items,
				savedAt: (/* @__PURE__ */ new Date()).toISOString()
			});
		};
		tx.oncomplete = () => resolve();
		tx.onerror = () => resolve();
	});
}
async function readCache(name) {
	const db = await openDb();
	if (!db) return [];
	return new Promise((resolve) => {
		const request = db.transaction("cache", "readonly").objectStore("cache").get(name);
		request.onsuccess = () => {
			resolve(request.result?.items ?? []);
		};
		request.onerror = () => resolve([]);
	});
}
// src/routes/_app.tsx
var $$splitComponentImporter$55 = () => import("./_app-C41ZU_Wc.js");
var Route$96 = createFileRoute("/_app")({
	loader: async () => {
		try {
			const [user, workspaces] = await Promise.all([getCurrentSession(), listWorkspaces()]);
			const notifications = user ? await listNotifications() : [];
			if (typeof indexedDB !== "undefined") {
				writeCache("shell", [{
					user,
					workspaces
				}]);
				if (user) writeCache("notifications", notifications);
			}
			return {
				user,
				workspaces,
				notifications
			};
		} catch {
			const [cached, cachedNotifications] = await Promise.all([readCache("shell"), readCache("notifications")]);
			return {
				user: cached[0]?.user ?? null,
				workspaces: cached[0]?.workspaces ?? [],
				notifications: cachedNotifications
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$55, "component")
});
// src/server/agentid-signin.ts
async function initiateAgentIdSignIn(request) {
	const url = new URL(request.url);
	if (!process.env.AGENTID_CLIENT_ID || !process.env.AGENTID_CLIENT_SECRET) return Response.redirect(new URL("/?error=agentid_not_configured", url), 302);
	try {
		const { headers, response } = await auth.api.signInSocial({
			body: {
				provider: "agentid",
				callbackURL: "/app?auth=success",
				loginHint: url.searchParams.get("login_hint") ?? void 0
			},
			headers: request.headers,
			returnHeaders: true
		});
		if (!response.url) return Response.redirect(new URL("/?error=agentid_failed", url), 302);
		const redirect = new Response(null, {
			status: 302,
			headers: { Location: response.url }
		});
		for (const cookie of headers.getSetCookie()) redirect.headers.append("Set-Cookie", cookie);
		return redirect;
	} catch (error) {
		console.error("[agentid] failed to start sign-in", error);
		return Response.redirect(new URL("/?error=agentid_failed", url), 302);
	}
}
// src/routes/agentid.ts
var Route$95 = createFileRoute("/agentid")({ server: { handlers: { GET: ({ request }) => initiateAgentIdSignIn(request) } } });
// src/routes/docs.tsx
var $$splitComponentImporter$54 = () => import("./docs-Cn3cNSL6.js");
var Route$94 = createFileRoute("/docs")({
	head: () => ({ meta: [{ title: "Docs · Kylrix" }] }),
	loader: () => getCurrentSession(),
	component: lazyRouteComponent($$splitComponentImporter$54, "component")
});
// src/routes/login.tsx
var $$splitComponentImporter$53 = () => import("./login-WHEWpQdS.js");
var Route$93 = createFileRoute("/login")({
	head: () => ({ meta: [{ title: "Sign in · Kylrix" }] }),
	component: lazyRouteComponent($$splitComponentImporter$53, "component")
});
// src/server/data-transfer.ts
var EXPORT_VERSION = 1;
var ROW_LIMIT = 5e3;
async function exportAccountDataForUser(userId) {
	const [ideaRows, goalRows, eventRows, formRows, workflowRows, vaultRows, totpRows] = await Promise.all([
		db.select().from(ideas).where(eq(ideas.userId, userId)).limit(ROW_LIMIT),
		db.select().from(goals).where(eq(goals.userId, userId)).limit(ROW_LIMIT),
		db.select().from(events).where(eq(events.creatorId, userId)).limit(ROW_LIMIT),
		db.select().from(forms).where(eq(forms.userId, userId)).limit(ROW_LIMIT),
		db.select().from(workflows).where(eq(workflows.ownerId, userId)).limit(ROW_LIMIT),
		db.select().from(vaultItems).where(eq(vaultItems.userId, userId)).limit(ROW_LIMIT),
		db.select().from(totpSecrets).where(eq(totpSecrets.userId, userId)).limit(ROW_LIMIT)
	]);
	const data = {
		ideas: ideaRows,
		goals: goalRows,
		events: eventRows,
		forms: formRows,
		workflows: workflowRows,
		vaultItems: vaultRows,
		totpSecrets: totpRows
	};
	return {
		version: EXPORT_VERSION,
		exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
		counts: Object.fromEntries(Object.entries(data).map(([key, rows]) => [key, rows.length])),
		data
	};
}
var exportAccountData = createServerFn({ method: "GET" }).handler(createSsrRpc("5cc98df7102a22bbc23e3b5d6605b6d2ca1cfa0e1d273df6a4408666e79d9551"));
var importAccountData = createServerFn({ method: "POST" }).validator((input) => ({ payload: input.payload })).handler(createSsrRpc("b2b3867e467cd07fc57485702a7de1eea52baed02066134c6dc1581c040619fa"));
// src/server/billing/checkout.ts
var getBillingOptions = createServerFn({ method: "GET" }).handler(createSsrRpc("f625bb0a40151705f96f70b2a5ae1f585fcae7299c7f1bb40b9adc6ecce60b7c"));
function readStringField$2(input, key) {
	const value = input[key];
	if (typeof value === "string" && value.trim()) return value.trim();
	return null;
}
function readNumberField(input, key) {
	const value = input[key];
	const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
	return Number.isFinite(parsed) ? parsed : null;
}
function validateStartCheckoutInput(input) {
	const record = typeof input === "object" && input !== null ? input : {};
	return {
		planId: readStringField$2(record, "planId") ?? "",
		method: (readStringField$2(record, "method") ?? "").toUpperCase(),
		months: readNumberField(record, "months"),
		countryCode: (readStringField$2(record, "countryCode") ?? "US").toUpperCase(),
		couponId: readStringField$2(record, "couponId"),
		giftRecipientId: readStringField$2(record, "giftRecipientId"),
		giftRecipientName: readStringField$2(record, "giftRecipientName"),
		giftMessage: readStringField$2(record, "giftMessage")
	};
}
async function resolveBillingEmail(userId) {
	return (await db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1)).at(0)?.email ?? null;
}
async function startCheckoutForUser(user, data) {
	let coupon = null;
	if (data.couponId) {
		const validation = await validateCouponForUser(user.id, data.couponId);
		if (!validation.ok) return {
			ok: false,
			error: validation.error
		};
		coupon = validation.value;
		if (coupon.alreadyClaimed) {
			const applied = new URL(resolveBillingSuccessUrl());
			applied.searchParams.set("order_id", user.id);
			return {
				ok: true,
				url: applied.toString(),
				id: coupon.offer.couponId
			};
		}
	}
	const plan = resolveCheckoutPlan(coupon ? coupon.offer.planId : data.planId);
	if (!plan) return {
		ok: false,
		error: "That plan is not available for checkout."
	};
	const method = data.method === "CARD" ? PaymentMethod.CARD : data.method === "CRYPTO" ? PaymentMethod.CRYPTO : null;
	if (!method) return {
		ok: false,
		error: "Choose a payment method."
	};
	const adapter = resolveAdapterForMethod(method);
	if (!adapter) return {
		ok: false,
		error: `${method === PaymentMethod.CARD ? "Card" : "Crypto"} payments aren't available right now.`
	};
	const requestedMonths = coupon ? Math.min(coupon.offer.months, 36) : data.months && data.months > 0 ? Math.min(data.months, 36) : monthsFromPlanId(plan.planId);
	const months = method === PaymentMethod.CARD ? requestedMonths >= 12 ? 12 : 1 : requestedMonths;
	const baseAmountUsd = calculateTotalSubscriptionPrice(plan.planId, months, method);
	const discountPercent = coupon?.offer.discountPercent ?? 0;
	const amountUsd = Math.round(baseAmountUsd * (1 - discountPercent / 100) * 100) / 100;
	const successUrl = () => {
		const redirect = new URL(resolveBillingSuccessUrl());
		redirect.searchParams.set("order_id", user.id);
		return redirect.toString();
	};
	if (coupon && amountUsd <= 1e-5) {
		const activation = await activatePaidSubscription({
			paymentId: `coupon_checkout_${coupon.offer.couponId}_${user.id}_${Date.now()}`,
			payerUserId: user.id,
			planId: plan.planId,
			months,
			amountUsd: 0,
			provider: "manual",
			effectiveRatio: 1,
			lifetime: coupon.offer.isLifetime,
			metadata: {
				couponCode: coupon.offer.couponId,
				source: "coupon_checkout"
			}
		});
		if (!activation.ok) return {
			ok: false,
			error: "This pass could not be applied to your account."
		};
		await recordCouponRedemption({
			couponId: coupon.offer.couponId,
			userId: user.id,
			subscriptionId: activation.subscriptionId,
			redemptionCount: coupon.redemptionCount,
			redemptionLimit: coupon.redemptionLimit,
			metadata: coupon.metadata
		}).catch((error) => {
			console.error("[Billing] Failed to record coupon redemption", error);
		});
		return {
			ok: true,
			url: successUrl(),
			id: activation.subscriptionId
		};
	}
	const notify = new URL(resolveBillingNotifyUrl());
	notify.searchParams.set("order_id", user.id);
	notify.searchParams.set("plan_id", plan.planId);
	notify.searchParams.set("months", String(months));
	const redirect = new URL(resolveBillingSuccessUrl());
	redirect.searchParams.set("order_id", user.id);
	const giftDetails = data.giftRecipientId ? {
		recipientUserId: data.giftRecipientId,
		recipientName: data.giftRecipientName ?? void 0,
		giftMessage: data.giftMessage ?? void 0
	} : void 0;
	try {
		const checkout = await adapter.createCheckoutSession({
			planId: plan.planId,
			userId: user.id,
			countryCode: data.countryCode,
			months,
			email: user.email,
			giftDetails,
			options: coupon ? {
				couponId: coupon.offer.couponId,
				discountPercent: coupon.offer.discountPercent,
				adjustedAmountUsd: amountUsd
			} : void 0,
			amountUsd,
			notifyUrl: notify.toString(),
			redirectUrl: redirect.toString()
		});
		const now = (/* @__PURE__ */ new Date()).toISOString();
		await db.insert(billingTransactions).values({
			id: `tx_${crypto.randomUUID()}`,
			paymentId: checkout.id,
			userId: user.id,
			plan: plan.planId,
			amountUsd: `$${amountUsd.toFixed(2)}`,
			amount: amountUsd,
			currency: "USD",
			status: "pending",
			provider: checkout.adapterId,
			couponId: coupon?.offer.couponId ?? null,
			metadata: JSON.stringify({
				months,
				countryCode: data.countryCode,
				couponId: coupon?.offer.couponId ?? null,
				discountPercent: coupon?.offer.discountPercent ?? null,
				giftRecipientId: data.giftRecipientId,
				giftRecipientName: data.giftRecipientName,
				giftMessage: data.giftMessage,
				createdAt: now
			}),
			createdAt: now,
			updatedAt: now
		}).catch((error) => {
			console.error("[Billing] Failed to record pending transaction", error);
		});
		if (checkout.adapterId !== "stub") await registerPendingCheckout({
			paymentId: checkout.id,
			providerAdapterId: checkout.adapterId,
			payerUserId: user.id,
			planId: plan.planId,
			months,
			countryCode: data.countryCode,
			expectedAmountUsd: amountUsd,
			giftRecipientId: data.giftRecipientId,
			giftRecipientName: data.giftRecipientName,
			giftMessage: data.giftMessage,
			couponId: coupon?.offer.couponId ?? null
		});
		return {
			ok: true,
			url: checkout.url,
			id: checkout.id
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : "Could not start checkout.";
		console.error("[Billing] Checkout start failed", error);
		return {
			ok: false,
			error: message
		};
	}
}
var startCheckout = createServerFn({ method: "POST" }).validator(validateStartCheckoutInput).handler(createSsrRpc("1a22667fcbe04d821fab92b46b35ba01c3c1c9e1688aadf96ab23dfa4e88b071"));
// src/server/trash.ts
var TRASH_KINDS = [
	"idea",
	"goal",
	"event",
	"form",
	"vault"
];
function isTrashKind(value) {
	return typeof value === "string" && TRASH_KINDS.includes(value);
}
async function listTrashForUser(userId, limit = 200) {
	const perKind = Math.min(200, Math.max(1, limit));
	const items = [];
	const ideaRows = await db.select({
		id: ideas.id,
		title: ideas.title,
		updatedAt: ideas.updatedAt
	}).from(ideas).where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, true))).orderBy(desc(ideas.updatedAt)).limit(perKind);
	for (const row of ideaRows) items.push({
		kind: "idea",
		id: row.id,
		title: row.title || "Untitled idea",
		deletedAt: row.updatedAt
	});
	const goalRows = await db.select({
		id: goals.id,
		title: goals.title,
		updatedAt: goals.updatedAt
	}).from(goals).where(and(eq(goals.userId, userId), eq(goals.isTrashed, true))).orderBy(desc(goals.updatedAt)).limit(perKind);
	for (const row of goalRows) items.push({
		kind: "goal",
		id: row.id,
		title: row.title || "Untitled goal",
		deletedAt: row.updatedAt
	});
	const eventRows = await db.select({
		id: events.id,
		title: events.title,
		updatedAt: events.updatedAt
	}).from(events).where(and(eq(events.creatorId, userId), or(eq(events.isTrash, true), eq(events.isDeleted, true)))).orderBy(desc(events.updatedAt)).limit(perKind);
	for (const row of eventRows) items.push({
		kind: "event",
		id: row.id,
		title: row.title || "Untitled event",
		deletedAt: row.updatedAt
	});
	const formRows = await db.select({
		id: forms.id,
		title: forms.title,
		updatedAt: forms.updatedAt
	}).from(forms).where(and(eq(forms.userId, userId), eq(forms.isTrash, true))).orderBy(desc(forms.updatedAt)).limit(perKind);
	for (const row of formRows) items.push({
		kind: "form",
		id: row.id,
		title: row.title || "Untitled form",
		deletedAt: row.updatedAt
	});
	const vaultRows = await db.select({
		id: vaultItems.id,
		title: vaultItems.title,
		type: vaultItems.type,
		updatedAt: vaultItems.updatedAt
	}).from(vaultItems).where(and(eq(vaultItems.userId, userId), eq(vaultItems.isTrashed, true))).orderBy(desc(vaultItems.updatedAt)).limit(perKind);
	for (const row of vaultRows) items.push({
		kind: "vault",
		id: row.id,
		title: `Encrypted ${row.type || "item"}`,
		deletedAt: row.updatedAt
	});
	return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)).slice(0, perKind);
}
var listTrash = createServerFn({ method: "GET" }).handler(createSsrRpc("2dc712a7bf07af44c65c4d9460c13ab8a7fabdc94e583c526c236abfdee8ca37"));
async function restoreTrashItemForUser(userId, kind, id) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	switch (kind) {
		case "idea":
			await db.update(ideas).set({
				isTrashed: false,
				updatedAt: now
			}).where(and(eq(ideas.id, id), eq(ideas.userId, userId)));
			break;
		case "goal":
			await db.update(goals).set({
				isTrashed: false,
				updatedAt: now
			}).where(and(eq(goals.id, id), eq(goals.userId, userId)));
			break;
		case "event":
			await db.update(events).set({
				isTrash: false,
				isDeleted: false,
				updatedAt: now
			}).where(and(eq(events.id, id), eq(events.creatorId, userId)));
			break;
		case "form":
			await db.update(forms).set({
				isTrash: false,
				updatedAt: now
			}).where(and(eq(forms.id, id), eq(forms.userId, userId)));
			break;
		case "vault": await db.update(vaultItems).set({
			isTrashed: false,
			updatedAt: now
		}).where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)));
	}
	return {
		kind,
		id,
		restored: true
	};
}
var restoreTrashItem = createServerFn({ method: "POST" }).validator((input) => {
	if (!isTrashKind(input.kind)) throw new Error("Unknown trash item kind");
	return {
		kind: input.kind,
		id: String(input.id)
	};
}).handler(createSsrRpc("05e2c9079ea4cbfd341b1344e913a4bf482483c3093eeb09821c6ad797ee85e8"));
async function purgeTrashItemForUser(userId, kind, id) {
	switch (kind) {
		case "idea":
			await db.delete(ideas).where(and(eq(ideas.id, id), eq(ideas.userId, userId)));
			break;
		case "goal":
			await db.delete(goals).where(and(eq(goals.id, id), eq(goals.userId, userId)));
			break;
		case "event":
			await db.delete(events).where(and(eq(events.id, id), eq(events.creatorId, userId)));
			break;
		case "form":
			await db.delete(forms).where(and(eq(forms.id, id), eq(forms.userId, userId)));
			break;
		case "vault": await db.delete(vaultItems).where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)));
	}
	return {
		kind,
		id,
		purged: true
	};
}
var purgeTrashItem = createServerFn({ method: "POST" }).validator((input) => {
	if (!isTrashKind(input.kind)) throw new Error("Unknown trash item kind");
	return {
		kind: input.kind,
		id: String(input.id)
	};
}).handler(createSsrRpc("0320c52473bd3223f42307e044fd871d8b18eb8dc01e4b5494d557e66423adaa"));
// src/server/mcp.ts
var stringProp = (description) => ({
	type: "string",
	description
});
var numberProp = (description) => ({
	type: "number",
	description
});
var listQueryProps = {
	workspaceId: stringProp("Optional workspace to read from. Omit for personal items only."),
	limit: numberProp("Maximum rows to return (capped at 200).")
};
function listOpts(args) {
	return {
		workspaceId: typeof args.workspaceId === "string" ? args.workspaceId : void 0,
		limit: typeof args.limit === "number" ? args.limit : void 0
	};
}
var TOOLS = [
	{
		name: "whoami",
		description: "Show the signed-in account behind this token.",
		resource: "profile",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => apiProfile(auth.userId, auth)
	},
	{
		name: "get_my_profile",
		description: "Read the signed-in account profile, including public handle.",
		resource: "profile",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => apiProfile(auth.userId, auth)
	},
	{
		name: "export_user_data",
		description: "Export every idea, goal, event, form, flow, vault item, and TOTP row you own.",
		resource: "profile",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => exportAccountDataForUser(auth.userId)
	},
	{
		name: "list_workspaces",
		description: "List the workspaces this account can open.",
		resource: "workspaces",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => apiListWorkspaces(auth.userId)
	},
	{
		name: "create_workspace",
		description: "Create a workspace (project) and join it as owner.",
		resource: "workspaces",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				name: stringProp("Workspace name"),
				description: stringProp("Short description")
			},
			required: ["name"]
		},
		run: (auth, args) => apiCreateWorkspace(auth.userId, args)
	},
	{
		name: "list_ideas",
		description: "List ideas and notes, newest first. Pass workspaceId to read a workspace; omit it for personal notes.",
		resource: "notes",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { ...listQueryProps }
		},
		run: (auth, args) => apiListIdeas(auth.userId, listOpts(args))
	},
	{
		name: "create_idea",
		description: "Create a new idea or note.",
		resource: "notes",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				title: stringProp("Short title"),
				content: stringProp("Body text in markdown"),
				tags: {
					type: "array",
					items: { type: "string" }
				},
				workspaceId: stringProp("Optional workspace to file it under")
			},
			required: ["title"]
		},
		run: (auth, args) => apiCreateIdea(auth.userId, args, "mcp")
	},
	{
		name: "update_idea",
		description: "Update an idea title, content, tags, or pin state.",
		resource: "notes",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Idea id"),
				title: stringProp("New title"),
				content: stringProp("New body"),
				tags: {
					type: "array",
					items: { type: "string" }
				},
				isPinned: { type: "boolean" }
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateIdea(auth.userId, String(args.id), args, "mcp")
	},
	{
		name: "delete_idea",
		description: "Move an idea to the trash.",
		resource: "notes",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Idea id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteIdea(auth.userId, String(args.id), "mcp")
	},
	{
		name: "list_goals",
		description: "List goals and their statuses. Pass workspaceId to read a workspace; omit it for personal goals.",
		resource: "goals",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				...listQueryProps,
				status: {
					type: "string",
					enum: [
						"todo",
						"in_progress",
						"done",
						"blocked"
					]
				}
			}
		},
		run: (auth, args) => apiListGoals(auth.userId, {
			...listOpts(args),
			status: typeof args.status === "string" ? args.status : void 0
		})
	},
	{
		name: "create_goal",
		description: "Create a goal with a todo status.",
		resource: "goals",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				title: stringProp("Goal title"),
				description: stringProp("Details"),
				priority: {
					type: "string",
					enum: [
						"low",
						"medium",
						"high"
					]
				},
				dueDate: stringProp("ISO date"),
				tags: {
					type: "array",
					items: { type: "string" }
				},
				workspaceId: stringProp("Optional workspace")
			},
			required: ["title"]
		},
		run: (auth, args) => apiCreateGoal(auth.userId, args, "mcp")
	},
	{
		name: "update_goal",
		description: "Update a goal. Set status to todo, in_progress, done, or blocked.",
		resource: "goals",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Goal id"),
				title: stringProp("New title"),
				description: stringProp("New details"),
				status: {
					type: "string",
					enum: [
						"todo",
						"in_progress",
						"done",
						"blocked"
					]
				},
				priority: {
					type: "string",
					enum: [
						"low",
						"medium",
						"high"
					]
				},
				dueDate: stringProp("ISO date"),
				tags: {
					type: "array",
					items: { type: "string" }
				}
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateGoal(auth.userId, String(args.id), args, "mcp")
	},
	{
		name: "delete_goal",
		description: "Move a goal to the trash.",
		resource: "goals",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Goal id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteGoal(auth.userId, String(args.id), "mcp")
	},
	{
		name: "list_events",
		description: "List calendar events. Pass workspaceId to read a workspace; omit it for personal events.",
		resource: "events",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { ...listQueryProps }
		},
		run: (auth, args) => apiListEvents(auth.userId, listOpts(args))
	},
	{
		name: "create_event",
		description: "Create a calendar event.",
		resource: "events",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				title: stringProp("Event title"),
				startTime: stringProp("ISO start time"),
				endTime: stringProp("ISO end time"),
				description: stringProp("Details"),
				location: stringProp("Place or link"),
				workspaceId: stringProp("Optional workspace")
			},
			required: ["title", "startTime"]
		},
		run: (auth, args) => apiCreateEvent(auth.userId, args, "mcp")
	},
	{
		name: "list_chats",
		description: "List conversation channels with their latest message.",
		resource: "chats",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => apiListChats(auth.userId)
	},
	{
		name: "list_chat_messages",
		description: "Read the messages in a conversation.",
		resource: "chats",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { conversationId: stringProp("Conversation id") },
			required: ["conversationId"]
		},
		run: (auth, args) => apiListChatMessages(auth.userId, String(args.conversationId))
	},
	{
		name: "send_chat_message",
		description: "Send a message into a conversation channel.",
		resource: "chats",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				conversationId: stringProp("Conversation id"),
				content: stringProp("Message text")
			},
			required: ["conversationId", "content"]
		},
		run: (auth, args) => apiSendChatMessage(auth.userId, String(args.conversationId), { content: args.content })
	},
	{
		name: "get_chat",
		description: "Read one conversation with its participants and latest message.",
		resource: "chats",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { conversationId: stringProp("Conversation id") },
			required: ["conversationId"]
		},
		run: (auth, args) => apiGetChat(auth.userId, String(args.conversationId))
	},
	{
		name: "list_forms",
		description: "List your forms and whether they are published. Pass workspaceId to read a workspace; omit it for personal forms.",
		resource: "forms",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { ...listQueryProps }
		},
		run: (auth, args) => apiListForms(auth.userId, listOpts(args))
	},
	{
		name: "list_form_responses",
		description: "Read the responses submitted to one of your forms.",
		resource: "forms",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { formId: stringProp("Form id") },
			required: ["formId"]
		},
		run: (auth, args) => apiListFormResponses(auth.userId, String(args.formId))
	},
	{
		name: "list_flows",
		description: "List your automations and flows.",
		resource: "flows",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { limit: numberProp("Maximum flows to return") }
		},
		run: (auth, args) => apiListFlows(auth.userId, { limit: typeof args.limit === "number" ? args.limit : void 0 })
	},
	{
		name: "create_flow",
		description: "Create a flow with optional steps and triggers.",
		resource: "flows",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				name: stringProp("Flow name"),
				description: stringProp("What it does"),
				steps: {
					type: "array",
					items: { type: "object" }
				},
				triggers: {
					type: "array",
					items: { type: "object" }
				},
				workspaceId: stringProp("Optional workspace")
			},
			required: ["name"]
		},
		run: (auth, args) => apiCreateFlow(auth.userId, args)
	},
	{
		name: "get_flow",
		description: "Read one flow with its steps and triggers.",
		resource: "flows",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Flow id or workflow id") },
			required: ["id"]
		},
		run: (auth, args) => apiGetFlow(auth.userId, String(args.id))
	},
	{
		name: "update_flow",
		description: "Rename a flow or replace its steps, triggers, or description.",
		resource: "flows",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Flow id or workflow id"),
				name: stringProp("New name"),
				description: stringProp("New description"),
				steps: {
					type: "array",
					items: { type: "object" }
				},
				triggers: {
					type: "array",
					items: { type: "object" }
				}
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateFlow(auth.userId, String(args.id), args)
	},
	{
		name: "delete_flow",
		description: "Delete one of your flows.",
		resource: "flows",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Flow id or workflow id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteFlow(auth.userId, String(args.id))
	},
	{
		name: "list_flow_plugins",
		description: "List installed live flow plugins with their enabled state and allowed surfaces.",
		resource: "flows",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { limit: numberProp("Maximum plugins to return") }
		},
		run: async (auth, args) => {
			const limit = Math.min(Math.max(typeof args.limit === "number" ? args.limit : 50, 1), 200);
			const limited = (await FlowInstallService.listForInstaller(auth.userId)).slice(0, limit);
			const bindings = await FlowBindingService.listForUser(auth.userId);
			const ids = [...new Set(limited.map((row) => row.flowId))];
			const nameRows = ids.length > 0 ? await db.select({
				id: workflows.id,
				workflowId: workflows.workflowId,
				name: workflows.name
			}).from(workflows).where(inArray(workflows.id, ids)) : [];
			const nameById = /* @__PURE__ */ new Map();
			for (const row of nameRows) {
				nameById.set(row.id, row.name);
				nameById.set(row.workflowId, row.name);
			}
			return limited.map((row) => {
				const binding = bindings.find((entry) => entry.flowId === row.flowId && entry.scopeType === "user");
				return {
					flowId: row.flowId,
					name: nameById.get(row.flowId) ?? row.flowId,
					enabled: binding ? binding.enabled : true,
					surfaces: binding?.surfaces ?? null,
					scopeType: row.scopeType,
					scopeKey: row.scopeKey,
					installedAt: row.createdAt
				};
			});
		}
	},
	{
		name: "install_flow",
		description: "Install a flow plugin so it becomes active immediately across web, MCP and API.",
		resource: "flows",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Flow id to install") },
			required: ["id"]
		},
		run: async (auth, args) => {
			const flowId = String(args.id ?? args.flowId ?? "").trim();
			if (!flowId) throw new Error("id required");
			const result = await FlowInstallService.install(auth.userId, flowId, { type: "user" });
			return {
				success: true,
				flowId,
				created: result.created,
				installCount: result.installCount
			};
		}
	},
	{
		name: "uninstall_flow",
		description: "Uninstall a flow plugin, revoking all installs for the caller.",
		resource: "flows",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Flow id to uninstall") },
			required: ["id"]
		},
		run: async (auth, args) => {
			const flowId = String(args.id ?? args.flowId ?? "").trim();
			if (!flowId) throw new Error("id required");
			const matches = (await FlowInstallService.listForInstaller(auth.userId)).filter((row) => row.flowId === flowId);
			for (const row of matches) await FlowInstallService.revoke(row.id, auth.userId);
			return {
				success: true,
				flowId,
				revoked: matches.length
			};
		}
	},
	{
		name: "set_flow_binding",
		description: "Enable, disable, restrict surfaces, or set config for a flow at user, workspace, or object scope.",
		resource: "flows",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				flowId: stringProp("Flow id to configure"),
				enabled: {
					type: "boolean",
					description: "Enable or disable the flow for this scope"
				},
				surfaces: {
					type: "array",
					items: { type: "string" },
					description: "Allowed surfaces (web, mcp, api)"
				},
				workspaceId: stringProp("Workspace id to scope the binding"),
				entityKind: stringProp("Object kind to scope the binding"),
				entityId: stringProp("Object id to scope the binding"),
				config: {
					type: "object",
					description: "Flow config values for this scope"
				}
			},
			required: ["flowId"]
		},
		run: async (auth, args) => {
			const flowId = String(args.flowId ?? "").trim();
			if (!flowId) throw new Error("flowId required");
			let scopeType = "user";
			let scopeKey = "user";
			if (args.entityKind && args.entityId) {
				scopeType = "object";
				scopeKey = objectScopeKey(String(args.entityKind), String(args.entityId));
			} else if (args.workspaceId) {
				scopeType = "workspace";
				scopeKey = workspaceScopeKey(String(args.workspaceId));
			}
			let surfaces;
			if (Array.isArray(args.surfaces)) {
				surfaces = args.surfaces.filter((value) => value === "web" || value === "mcp" || value === "api");
				if (surfaces.length === 0) throw new Error("At least one surface (web, mcp, api) required");
			}
			const config = args.config && typeof args.config === "object" ? args.config : void 0;
			const row = await FlowBindingService.upsert({
				userId: auth.userId,
				flowId,
				scopeType,
				scopeKey,
				enabled: typeof args.enabled === "boolean" ? args.enabled : void 0,
				surfaces,
				config
			});
			return {
				success: true,
				data: {
					flowId: row.flowId,
					scopeType: row.scopeType,
					scopeKey: row.scopeKey,
					enabled: row.enabled,
					surfaces: row.surfaces
				}
			};
		}
	},
	{
		name: "run_flow",
		description: "Run an installed flow now on the MCP surface. Respects installs and bindings.",
		resource: "flows",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				flowId: stringProp("Flow id or workflow id"),
				kind: stringProp("Optional entity kind the run targets"),
				id: stringProp("Optional entity id the run targets"),
				workspaceId: stringProp("Optional workspace context")
			},
			required: ["flowId"]
		},
		run: async (auth, args) => {
			const flowId = String(args.flowId ?? "").trim();
			if (!flowId) throw new Error("flowId required");
			const result = await runServerFlow({
				userId: auth.userId,
				surface: "mcp",
				flowId,
				kind: args.kind ? String(args.kind) : void 0,
				id: args.id ? String(args.id) : void 0,
				workspaceId: args.workspaceId ? String(args.workspaceId) : null
			});
			if (!result.ran) throw new Error(result.reason || "Flow did not run");
			return {
				success: true,
				flowId
			};
		}
	},
	{
		name: "list_flow_runs",
		description: "List recent flow run attempts with status, trigger, surface and error.",
		resource: "flows",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				flowId: stringProp("Optional flow id to filter"),
				limit: numberProp("Maximum runs to return (capped at 200)")
			}
		},
		run: async (auth, args) => {
			const limit = Math.min(Math.max(typeof args.limit === "number" ? args.limit : 25, 1), 200);
			const where = args.flowId ? and(eq(flowRuns.userId, auth.userId), eq(flowRuns.flowId, String(args.flowId))) : eq(flowRuns.userId, auth.userId);
			return (await db.select().from(flowRuns).where(where).orderBy(desc(flowRuns.createdAt)).limit(limit)).map((row) => ({
				id: row.id,
				flowId: row.flowId,
				trigger: row.trigger,
				surface: row.surface,
				status: row.status,
				entityKind: row.entityKind,
				entityId: row.entityId,
				workspaceId: row.workspaceId,
				error: row.error,
				durationMs: row.durationMs,
				createdAt: row.createdAt
			}));
		}
	},
	{
		name: "schedule_job",
		description: "Schedule a notification or flow run later, one-shot or repeating. toolId: notify.user (params.body), notify.telegram (params.text), or flow.run (params.flowId).",
		resource: "tools",
		field: "write",
		scope: "tools:execute",
		inputSchema: {
			type: "object",
			properties: {
				toolId: stringProp("Tool id: notify.user, notify.telegram, or flow.run"),
				params: {
					type: "object",
					description: "Parameters passed to the tool on execution"
				},
				runAt: stringProp("ISO timestamp for the first run"),
				intervalSeconds: numberProp("Optional repeat interval in seconds (minimum 60)"),
				maxAttempts: numberProp("Retry cap, default 5")
			},
			required: ["toolId", "runAt"]
		},
		run: (auth, args) => createScheduledJob({
			userId: auth.userId,
			toolId: String(args.toolId || ""),
			params: args.params && typeof args.params === "object" ? args.params : {},
			runAt: String(args.runAt || ""),
			intervalSeconds: typeof args.intervalSeconds === "number" ? args.intervalSeconds : void 0,
			maxAttempts: typeof args.maxAttempts === "number" ? args.maxAttempts : void 0
		})
	},
	{
		name: "list_scheduled_jobs",
		description: "List your scheduled jobs with status, next run time, and last result or error.",
		resource: "tools",
		field: "read",
		scope: "tools:execute",
		inputSchema: {
			type: "object",
			properties: { limit: numberProp("Max jobs to return (default 50, max 100)") }
		},
		run: (auth, args) => listScheduledJobs(auth.userId, typeof args.limit === "number" ? args.limit : 50)
	},
	{
		name: "cancel_scheduled_job",
		description: "Cancel a pending, running, or failed scheduled job by id.",
		resource: "tools",
		field: "write",
		scope: "tools:execute",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Scheduled job id") },
			required: ["id"]
		},
		run: async (auth, args) => {
			const id = String(args.id || "");
			return {
				success: await cancelScheduledJob(auth.userId, id),
				id
			};
		}
	},
	{
		name: "reschedule_scheduled_job",
		description: "Move a pending, failed, or cancelled scheduled job to a new run time.",
		resource: "tools",
		field: "write",
		scope: "tools:execute",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Scheduled job id"),
				runAt: stringProp("New ISO timestamp")
			},
			required: ["id", "runAt"]
		},
		run: async (auth, args) => {
			const id = String(args.id || "");
			return {
				success: await rescheduleJob(auth.userId, id, String(args.runAt || "")),
				id
			};
		}
	},
	{
		name: "create_form",
		description: "Create a form. Fields can be labels or objects with label and type.",
		resource: "forms",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				title: stringProp("Form title"),
				description: stringProp("Intro text"),
				fields: {
					type: "array",
					items: { type: "object" }
				},
				workspaceId: stringProp("Optional workspace")
			},
			required: ["title", "fields"]
		},
		run: (auth, args) => apiCreateForm(auth.userId, args, "mcp")
	},
	{
		name: "update_form",
		description: "Update a form title, description, questions, or publish state.",
		resource: "forms",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Form id"),
				title: stringProp("New title"),
				description: stringProp("New intro text"),
				fields: {
					type: "array",
					items: { type: "object" }
				},
				isPublished: { type: "boolean" },
				isClosed: { type: "boolean" }
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateForm(auth.userId, String(args.id), args, "mcp")
	},
	{
		name: "delete_form",
		description: "Move a form to the trash.",
		resource: "forms",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Form id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteForm(auth.userId, String(args.id), "mcp")
	},
	{
		name: "list_trash",
		description: "List trashed ideas, goals, events, forms, and vault items.",
		resource: "trash",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { limit: numberProp("Maximum items to return") }
		},
		run: (auth, args) => listTrashForUser(auth.userId, typeof args.limit === "number" ? args.limit : void 0)
	},
	{
		name: "restore_trash",
		description: "Restore a trashed item by kind and id.",
		resource: "trash",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				kind: {
					type: "string",
					enum: [
						"idea",
						"goal",
						"event",
						"form",
						"vault"
					]
				},
				id: stringProp("Item id")
			},
			required: ["kind", "id"]
		},
		run: (auth, args) => {
			if (!isTrashKind(args.kind)) throw new Error("Unknown trash item kind");
			return restoreTrashItemForUser(auth.userId, args.kind, String(args.id));
		}
	},
	{
		name: "purge_trash",
		description: "Permanently delete a trashed item by kind and id.",
		resource: "trash",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				kind: {
					type: "string",
					enum: [
						"idea",
						"goal",
						"event",
						"form",
						"vault"
					]
				},
				id: stringProp("Item id")
			},
			required: ["kind", "id"]
		},
		run: (auth, args) => {
			if (!isTrashKind(args.kind)) throw new Error("Unknown trash item kind");
			return purgeTrashItemForUser(auth.userId, args.kind, String(args.id));
		}
	},
	{
		name: "list_authenticators",
		description: "List sealed authenticator (TOTP) entries.",
		resource: "vault",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { limit: numberProp("Maximum entries to return") }
		},
		run: (auth, args) => apiListTotp(auth.userId, { limit: typeof args.limit === "number" ? args.limit : void 0 })
	},
	{
		name: "list_vault_items",
		description: "List vault items. Pass the vault key to reveal secrets on your side.",
		resource: "vault",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				workspaceId: stringProp("Optional workspace filter"),
				mek: stringProp("Unlocked vault key (hex or base64) to decrypt secrets"),
				limit: {
					type: "number",
					description: "Max rows (default 50)"
				}
			}
		},
		run: (auth, args) => apiListVaultItems(auth.userId, {
			limit: typeof args.limit === "number" ? args.limit : 50,
			workspaceId: args.workspaceId ? String(args.workspaceId) : null,
			mek: resolveMek(args.mek)
		})
	},
	{
		name: "get_vault_item",
		description: "Read one vault item. Pass the vault key to decrypt its secrets.",
		resource: "vault",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Vault item id"),
				mek: stringProp("Unlocked vault key (hex or base64) to decrypt secrets")
			},
			required: ["id"]
		},
		run: (auth, args) => apiGetVaultItem(auth.userId, String(args.id), { mek: resolveMek(args.mek) })
	},
	{
		name: "resolve_public_vault_secret",
		description: "Resolve a publicly shared vault item or share URL without a signed-in browser session.",
		resource: "vault",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				idOrShareUrl: stringProp("Vault item id, share URL, or id#shareKey"),
				shareKey: stringProp("Optional share key when the link does not include one"),
				format: stringProp("Optional output format"),
				pure: {
					type: "boolean",
					description: "Return only the secret payload"
				}
			},
			required: ["idOrShareUrl"]
		},
		run: (_auth, args) => apiGetPublicVaultItem(String(args.idOrShareUrl), {
			shareKey: typeof args.shareKey === "string" ? args.shareKey : null,
			format: typeof args.format === "string" ? args.format : null,
			pure: args.pure === true
		})
	},
	{
		name: "unlock_vault_mek",
		description: "Unlock the vault with the master password and return a short-lived vault key.",
		resource: "vault",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { masterPassword: stringProp("Vault master password") },
			required: ["masterPassword"]
		},
		run: (auth, args) => apiUnlockVault(auth.userId, String(args.masterPassword))
	},
	{
		name: "create_vault_item",
		description: "Create a vault item. Requires the unlocked vault key.",
		resource: "vault",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				name: stringProp("Item name"),
				username: stringProp("Username or email"),
				password: stringProp("Password or secret value"),
				url: stringProp("Website URL"),
				notes: stringProp("Free-form notes"),
				itemType: stringProp("login | note | card | identity | env (default login)"),
				workspaceId: stringProp("Optional workspace to file it under"),
				mek: stringProp("Unlocked vault key (hex or base64)")
			},
			required: ["name", "mek"]
		},
		run: (auth, args) => apiCreateVaultItem(auth.userId, args, {
			mek: resolveMek(args.mek),
			workspaceId: args.workspaceId ? String(args.workspaceId) : null
		})
	},
	{
		name: "update_vault_item",
		description: "Update a vault item. Requires the unlocked vault key to change secrets.",
		resource: "vault",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Vault item id"),
				name: stringProp("Item name"),
				username: stringProp("Username or email"),
				password: stringProp("Password or secret value"),
				url: stringProp("Website URL"),
				notes: stringProp("Free-form notes"),
				itemType: stringProp("Item type"),
				mek: stringProp("Unlocked vault key (hex or base64)")
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateVaultItem(auth.userId, String(args.id), args, { mek: resolveMek(args.mek) })
	},
	{
		name: "delete_vault_item",
		description: "Move a vault item to trash.",
		resource: "vault",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Vault item id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteVaultItem(auth.userId, String(args.id))
	},
	{
		name: "list_agent_sessions",
		description: "List agent sessions shared across harnesses. Pass scope=workspace or personal to narrow, or all (default).",
		resource: "agents",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				scope: {
					type: "string",
					enum: [
						"workspace",
						"personal",
						"all"
					]
				},
				workspaceId: stringProp("Workspace id when scope=workspace"),
				harness: stringProp("Only sessions from this harness"),
				limit: numberProp("Maximum sessions to return")
			}
		},
		run: (auth, args) => apiListAgentSessions(auth.userId, {
			scope: typeof args.scope === "string" ? args.scope : void 0,
			workspaceId: typeof args.workspaceId === "string" ? args.workspaceId : void 0,
			harness: typeof args.harness === "string" ? args.harness : void 0,
			limit: typeof args.limit === "number" ? args.limit : void 0
		})
	},
	{
		name: "create_agent_session",
		description: "Start a new agent session.",
		resource: "agents",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				title: stringProp("Session title"),
				harness: stringProp("Harness label, e.g. claude-code")
			}
		},
		run: (auth, args) => apiCreateAgentSession(auth.userId, args)
	},
	{
		name: "get_agent_session",
		description: "Load one agent session by id.",
		resource: "agents",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { sessionId: stringProp("Session id") },
			required: ["sessionId"]
		},
		run: (auth, args) => apiGetAgentSession(auth.userId, String(args.sessionId))
	},
	{
		name: "list_agent_session_messages",
		description: "Read the messages in an agent session.",
		resource: "agents",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { sessionId: stringProp("Session id") },
			required: ["sessionId"]
		},
		run: (auth, args) => apiListAgentMessages(auth.userId, String(args.sessionId))
	},
	{
		name: "post_agent_session_message",
		description: "Post a message into an agent session so the human sees it in the app.",
		resource: "agents",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				sessionId: stringProp("Session id"),
				content: stringProp("Message text")
			},
			required: ["sessionId", "content"]
		},
		run: (auth, args) => apiPostAgentMessage(auth.userId, String(args.sessionId), { content: args.content })
	},
	{
		name: "resume_agent_session",
		description: "Resume the latest agent session for a repo or workspace and get a handoff brief plus checkpoints.",
		resource: "agents",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				sessionId: stringProp("Explicit session id (optional)"),
				repo: stringProp("Repo slug such as Kylrix/kylrix"),
				workspaceId: stringProp("Workspace id (optional)"),
				sinceSeq: {
					type: "number",
					description: "Only return checkpoints after this sequence"
				}
			}
		},
		run: (auth, args) => apiResumeAgentSession(auth.userId, {
			sessionId: args.sessionId ? String(args.sessionId) : null,
			repo: args.repo ? String(args.repo) : null,
			workspaceId: args.workspaceId ? String(args.workspaceId) : null,
			sinceSeq: typeof args.sinceSeq === "number" ? args.sinceSeq : null
		})
	},
	{
		name: "checkpoint_agent_session",
		description: "Record a checkpoint (progress, decision, blocker, handoff) on an agent session so the next harness can resume.",
		resource: "agents",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				sessionId: stringProp("Session id"),
				summary: stringProp("What changed, in one or two sentences"),
				kind: stringProp("progress | decision | handoff | milestone | blocker | note"),
				title: stringProp("Short headline (optional)"),
				next: stringProp("Single next step (optional)"),
				status: stringProp("Free-form status (optional)"),
				decisions: {
					type: "array",
					items: { type: "string" }
				},
				open: {
					type: "array",
					items: { type: "string" }
				},
				blockers: {
					type: "array",
					items: { type: "string" }
				},
				files: {
					type: "array",
					items: { type: "string" }
				},
				repo: stringProp("Repo slug (optional)"),
				branch: stringProp("Branch (optional)"),
				commit: stringProp("Commit hash (optional)"),
				dedupeKey: stringProp("Idempotency key (optional)")
			},
			required: ["sessionId", "summary"]
		},
		run: async (auth, args) => {
			const { checkpoint } = await apiCreateAgentCheckpoint(auth.userId, String(args.sessionId), args);
			return checkpoint;
		}
	},
	{
		name: "list_agent_session_checkpoints",
		description: "List checkpoints recorded on an agent session, oldest first.",
		resource: "agents",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				sessionId: stringProp("Session id"),
				sinceSeq: {
					type: "number",
					description: "Only return checkpoints after this sequence"
				},
				limit: {
					type: "number",
					description: "Max rows (default 100)"
				}
			},
			required: ["sessionId"]
		},
		run: (auth, args) => apiListAgentCheckpoints(auth.userId, String(args.sessionId), {
			sinceSeq: typeof args.sinceSeq === "number" ? args.sinceSeq : null,
			limit: typeof args.limit === "number" ? args.limit : 100
		})
	},
	{
		name: "get_agent_session_brief",
		description: "Read the folded handoff brief and checkpoint watermark for an agent session.",
		resource: "agents",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { sessionId: stringProp("Session id") },
			required: ["sessionId"]
		},
		run: (auth, args) => apiGetAgentBrief(auth.userId, String(args.sessionId))
	},
	{
		name: "list_collaborators",
		description: "List the people and agents invited to a resource.",
		resource: "collaborators",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				resourceType: stringProp("note | goal | event | form | vault | totp | flow | workspace"),
				resourceId: stringProp("Resource id")
			},
			required: ["resourceType", "resourceId"]
		},
		run: (auth, args) => apiListResourceCollaborators(auth.userId, String(args.resourceType), String(args.resourceId))
	},
	{
		name: "invite_collaborator",
		description: "Invite someone to a resource with read or write permission.",
		resource: "collaborators",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				resourceType: stringProp("note | goal | event | form | vault | totp | flow | workspace"),
				resourceId: stringProp("Resource id"),
				targetUserId: stringProp("User id to invite"),
				permission: stringProp("read or write (default write)")
			},
			required: [
				"resourceType",
				"resourceId",
				"targetUserId"
			]
		},
		run: (auth, args) => apiInviteCollaborator(auth.userId, args)
	},
	{
		name: "remove_collaborator",
		description: "Remove someone from a resource you invited them to.",
		resource: "collaborators",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				resourceType: stringProp("Resource type"),
				resourceId: stringProp("Resource id"),
				targetUserId: stringProp("User id to remove")
			},
			required: [
				"resourceType",
				"resourceId",
				"targetUserId"
			]
		},
		run: (auth, args) => apiRemoveCollaborator(auth.userId, args)
	},
	{
		name: "respond_to_collaboration_invite",
		description: "Accept or decline an invitation to a shared resource.",
		resource: "collaborators",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				resourceType: stringProp("Resource type"),
				resourceId: stringProp("Resource id"),
				accept: {
					type: "boolean",
					description: "True to accept, false to decline"
				}
			},
			required: ["resourceType", "resourceId"]
		},
		run: (auth, args) => apiRespondCollaborator(auth.userId, args)
	},
	{
		name: "list_shared_with_me",
		description: "List resources other people have shared with this account.",
		resource: "collaborators",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => apiListSharedWithMe(auth.userId)
	},
	{
		name: "list_available_scopes",
		description: "List every permission a personal token can hold.",
		resource: "profile",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: async () => ({ scopes: scopeCatalog() })
	},
	{
		name: "refresh_token_scopes",
		description: "Grant or replace scopes on the token used for this request.",
		resource: "profile",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				scopes: {
					type: "array",
					items: { type: "string" }
				},
				mode: stringProp("grant or replace (default grant)")
			},
			required: ["scopes"]
		},
		run: (auth, args) => updateTokenScopesForUser(auth.userId, auth.tokenId, args.scopes, args.mode === "replace" ? "replace" : "grant")
	},
	{
		name: "get_billing_status",
		description: "Show the subscription tier, expiry, and recent billing transactions.",
		resource: "billing",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => apiBillingStatus(auth.userId)
	},
	{
		name: "create_billing_checkout",
		description: "Start a Pro or Teams checkout with card or crypto and return the payment URL to finish paying.",
		resource: "billing",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				planId: stringProp("Plan id such as PRO_MONTH or TEAMS_MONTH"),
				method: {
					type: "string",
					enum: ["CRYPTO", "CARD"],
					description: "How the buyer wants to pay"
				},
				months: numberProp("Optional prepaid months (crypto only, max 36)"),
				couponId: stringProp("Optional coupon code to apply")
			},
			required: ["planId", "method"]
		},
		run: async (auth, args) => {
			const email = await resolveBillingEmail(auth.userId);
			if (!email) throw new Error("Account email missing");
			return startCheckoutForUser({
				id: auth.userId,
				email
			}, {
				planId: String(args.planId ?? ""),
				method: String(args.method ?? ""),
				months: typeof args.months === "number" ? args.months : null,
				countryCode: "US",
				couponId: typeof args.couponId === "string" ? args.couponId : null,
				giftRecipientId: null,
				giftRecipientName: null,
				giftMessage: null
			});
		}
	},
	{
		name: "claim_billing_coupon",
		description: "Apply a coupon code. Fully discounted gift passes activate immediately; others apply at checkout.",
		resource: "billing",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { couponId: stringProp("Coupon or gift pass code") },
			required: ["couponId"]
		},
		run: (auth, args) => claimCouponForUser(auth.userId, String(args.couponId ?? ""))
	},
	{
		name: "list_tags",
		description: "List your tags with colors and usage counts.",
		resource: "tags",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: (auth) => apiListTags(auth.userId)
	},
	{
		name: "create_tag",
		description: "Create a tag, or return it when it already exists.",
		resource: "tags",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				name: stringProp("Tag name"),
				color: stringProp("Hex color such as #6366F1"),
				description: stringProp("Optional description")
			},
			required: ["name"]
		},
		run: (auth, args) => apiCreateTag(auth.userId, args)
	},
	{
		name: "delete_tag",
		description: "Delete one of your tags.",
		resource: "tags",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Tag id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteTag(auth.userId, String(args.id))
	},
	{
		name: "get_idea",
		description: "Read one idea or note by id.",
		resource: "notes",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Idea id") },
			required: ["id"]
		},
		run: (auth, args) => apiGetIdea(auth.userId, String(args.id))
	},
	{
		name: "get_goal",
		description: "Read one goal by id.",
		resource: "goals",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Goal id") },
			required: ["id"]
		},
		run: (auth, args) => apiGetGoal(auth.userId, String(args.id))
	},
	{
		name: "get_event",
		description: "Read one event by id.",
		resource: "events",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Event id") },
			required: ["id"]
		},
		run: (auth, args) => apiGetEvent(auth.userId, String(args.id))
	},
	{
		name: "update_event",
		description: "Update an event title, description, times, or location.",
		resource: "events",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Event id"),
				title: stringProp("New title"),
				description: stringProp("New description"),
				startTime: stringProp("Start time (ISO 8601)"),
				endTime: stringProp("End time (ISO 8601)"),
				location: stringProp("Location")
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateEvent(auth.userId, String(args.id), args, "mcp")
	},
	{
		name: "delete_event",
		description: "Delete an event.",
		resource: "events",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Event id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteEvent(auth.userId, String(args.id), "mcp")
	},
	{
		name: "get_form",
		description: "Read one form, including its fields.",
		resource: "forms",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Form id") },
			required: ["id"]
		},
		run: (auth, args) => apiGetForm(auth.userId, String(args.id))
	},
	{
		name: "update_agent_session",
		description: "Rename, pin, or change the status of an agent session.",
		resource: "agents",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Session id"),
				title: stringProp("New title"),
				isPinned: {
					type: "boolean",
					description: "Pin the session"
				},
				status: stringProp("Session status, e.g. active or archived")
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateAgentSession(auth.userId, String(args.id), args)
	},
	{
		name: "delete_agent_session",
		description: "Delete an agent session and its messages.",
		resource: "agents",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Session id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteAgentSession(auth.userId, String(args.id))
	},
	{
		name: "get_workspace",
		description: "Read one workspace by id.",
		resource: "workspaces",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Workspace id") },
			required: ["id"]
		},
		run: (auth, args) => apiGetWorkspace(auth.userId, String(args.id))
	},
	{
		name: "update_workspace",
		description: "Rename a workspace or change its description.",
		resource: "workspaces",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Workspace id"),
				name: stringProp("New name"),
				description: stringProp("New description")
			},
			required: ["id"]
		},
		run: (auth, args) => apiUpdateWorkspace(auth.userId, String(args.id), args)
	},
	{
		name: "delete_workspace",
		description: "Delete a workspace and its internal links. Items are not deleted.",
		resource: "workspaces",
		field: "write",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Workspace id") },
			required: ["id"]
		},
		run: (auth, args) => apiDeleteWorkspace(auth.userId, String(args.id))
	},
	{
		name: "list_workspace_collaborators",
		description: "List the members of a workspace.",
		resource: "workspaces",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Workspace id") },
			required: ["id"]
		},
		run: (auth, args) => apiListWorkspaceCollaborators(auth.userId, String(args.id))
	},
	{
		name: "add_workspace_collaborator",
		description: "Add a person to a workspace by email, username, or user id.",
		resource: "workspaces",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Workspace id"),
				identifier: stringProp("Email, username, or user id")
			},
			required: ["id", "identifier"]
		},
		run: (auth, args) => apiAddWorkspaceCollaborator(auth.userId, String(args.id), args)
	},
	{
		name: "remove_workspace_collaborator",
		description: "Remove a member from a workspace.",
		resource: "workspaces",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				id: stringProp("Workspace id"),
				userId: stringProp("Member user id")
			},
			required: ["id", "userId"]
		},
		run: (auth, args) => apiRemoveWorkspaceCollaborator(auth.userId, String(args.id), String(args.userId))
	},
	{
		name: "list_threads",
		description: "List discussion threads, optionally scoped to a parent object.",
		resource: "chats",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				parentKind: stringProp("Parent kind, e.g. note or goal"),
				parentId: stringProp("Parent object id"),
				limit: numberProp("Maximum threads to return")
			}
		},
		run: (auth, args) => apiListThreads(auth.userId, {
			parentKind: typeof args.parentKind === "string" ? args.parentKind : void 0,
			parentId: typeof args.parentId === "string" ? args.parentId : void 0,
			limit: typeof args.limit === "number" ? args.limit : void 0
		})
	},
	{
		name: "get_thread",
		description: "Read one discussion thread.",
		resource: "chats",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { id: stringProp("Thread id") },
			required: ["id"]
		},
		run: (auth, args) => apiGetThread(auth.userId, String(args.id))
	},
	{
		name: "list_thread_messages",
		description: "List the messages in a discussion thread.",
		resource: "chats",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				threadId: stringProp("Thread id"),
				limit: numberProp("Maximum messages to return")
			},
			required: ["threadId"]
		},
		run: (auth, args) => apiListThreadMessages(auth.userId, String(args.threadId), typeof args.limit === "number" ? args.limit : void 0)
	},
	{
		name: "send_thread_message",
		description: "Post a message into a discussion thread.",
		resource: "chats",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				threadId: stringProp("Thread id"),
				content: stringProp("Message text")
			},
			required: ["threadId", "content"]
		},
		run: (auth, args) => apiSendThreadMessage(auth.userId, String(args.threadId), { content: args.content })
	},
	{
		name: "create_thread_message",
		description: "Post a message into a discussion thread (alias of send_thread_message).",
		resource: "chats",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				threadId: stringProp("Thread id"),
				content: stringProp("Message text")
			},
			required: ["threadId", "content"]
		},
		run: (auth, args) => apiSendThreadMessage(auth.userId, String(args.threadId), { content: args.content })
	},
	{
		name: "ensure_thread",
		description: "Find or create the discussion thread for an object. parentKind is one of note, goal, workspace, event, form, call, dm, agent, object, user.",
		resource: "chats",
		field: "write",
		inputSchema: {
			type: "object",
			properties: {
				parentKind: stringProp("Parent object kind"),
				parentId: stringProp("Parent object id"),
				channel: stringProp("Optional channel slug (default general)"),
				title: stringProp("Optional thread title")
			},
			required: ["parentKind", "parentId"]
		},
		run: (auth, args) => apiEnsureThread(auth.userId, {
			parentKind: args.parentKind,
			parentId: args.parentId,
			channel: args.channel,
			title: args.title
		})
	},
	{
		name: "get_token_info",
		description: "Show which access token is calling and which scopes it carries.",
		resource: "profile",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {}
		},
		run: async (auth) => {
			const token = await getOwnedToken(auth.userId, auth.tokenId);
			return {
				tokenId: auth.tokenId,
				scopes: auth.scopes,
				name: token?.name ?? null,
				prefix: token?.prefix ?? null,
				status: token?.status ?? null,
				expiresAt: token?.expiresAt ?? null,
				lastUsedAt: token?.lastUsedAt ?? null
			};
		}
	},
	{
		name: "submit_feedback",
		description: "Send a bug report or product feedback to the Kylrix team.",
		resource: "profile",
		field: "read",
		inputSchema: {
			type: "object",
			properties: {
				details: stringProp("What happened, in your own words"),
				title: stringProp("Short summary"),
				category: stringProp("bug, idea, or other")
			},
			required: ["details"]
		},
		run: (auth, args) => apiSubmitFeedback(args, auth.userId, "mcp")
	},
	{
		name: "search",
		description: "Search ideas, goals, and events by text.",
		resource: "objects",
		field: "read",
		inputSchema: {
			type: "object",
			properties: { q: stringProp("Search query") },
			required: ["q"]
		},
		run: (auth, args) => apiSearch(auth.userId, String(args.q ?? ""))
	}
];
function toolCatalog() {
	return TOOLS.map(({ name, description, inputSchema }) => ({
		name,
		description,
		inputSchema
	}));
}
function rpcResult(id, result) {
	return {
		jsonrpc: "2.0",
		id: id ?? null,
		result
	};
}
function rpcError(id, code, message) {
	return {
		jsonrpc: "2.0",
		id: id ?? null,
		error: {
			code,
			message
		}
	};
}
async function handleMcp(request, auth) {
	const headers = {
		"content-type": "application/json",
		"access-control-allow-origin": "*",
		"access-control-allow-headers": "authorization, content-type",
		"access-control-allow-methods": "POST, GET, OPTIONS"
	};
	if (request.method === "OPTIONS") return new Response(null, {
		status: 204,
		headers
	});
	if (request.method === "GET") return new Response(JSON.stringify(rpcError(null, -32600, "Use POST for JSON-RPC requests")), {
		status: 405,
		headers
	});
	let payload;
	try {
		payload = await request.json();
	} catch {
		return new Response(JSON.stringify(rpcError(null, -32700, "Invalid JSON")), {
			status: 400,
			headers
		});
	}
	const method = payload.method ?? "";
	const id = payload.id;
	if (method.startsWith("notifications/")) return new Response(null, {
		status: 202,
		headers
	});
	if (method === "initialize") return new Response(JSON.stringify(rpcResult(id, {
		protocolVersion: "2025-06-18",
		capabilities: { tools: {} },
		serverInfo: {
			name: "kylrix",
			version: "1.0.0"
		}
	})), { headers });
	if (method === "ping") return new Response(JSON.stringify(rpcResult(id, {})), { headers });
	if (method === "tools/list") return new Response(JSON.stringify(rpcResult(id, { tools: toolCatalog() })), { headers });
	if (method === "tools/call") {
		const params = payload.params ?? {};
		const name = String(params.name ?? "");
		const args = params.arguments ?? {};
		const tool = TOOLS.find((entry) => entry.name === name);
		if (!tool) return new Response(JSON.stringify(rpcError(id, -32602, `Unknown tool: ${name}`)), { headers });
		if (tool.scope ? !auth.scopes.includes(tool.scope) : !scopeOk(auth.scopes, tool.resource, tool.field)) return new Response(JSON.stringify(rpcResult(id, {
			isError: true,
			content: [{
				type: "text",
				text: `This token lacks the ${tool.scope ?? `${tool.resource}:${tool.field}`} permission`
			}]
		})), { headers });
		try {
			const output = await tool.run(auth, args);
			return new Response(JSON.stringify(rpcResult(id, { content: [{
				type: "text",
				text: JSON.stringify(output, null, 2)
			}] })), { headers });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Tool call failed";
			return new Response(JSON.stringify(rpcResult(id, {
				isError: true,
				content: [{
					type: "text",
					text: message
				}]
			})), { headers });
		}
	}
	return new Response(JSON.stringify(rpcError(id, -32601, `Unknown method: ${method}`)), { headers });
}
// src/server/oauth-verify.ts
function parseScopes(raw) {
	if (Array.isArray(raw)) return raw.filter((value) => typeof value === "string");
	if (typeof raw === "string") {
		try {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) return parsed.filter((value) => typeof value === "string");
		} catch {}
		return raw.split(/\s+/).filter(Boolean);
	}
	return [];
}
async function verifyOAuthAccessToken(token) {
	try {
		const hashedToken = createHash("sha256").update(token).digest("base64url");
		const candidates = hashedToken === token ? [token] : [hashedToken, token];
		for (const candidate of candidates) {
			const row = (await db.select().from(oauthAccessToken).where(eq(oauthAccessToken.token, candidate)).limit(1)).at(0);
			if (!row || row.revoked) continue;
			if ((row.expiresAt ? row.expiresAt.getTime() < Date.now() : false) || !row.userId) continue;
			return {
				userId: row.userId,
				clientId: row.clientId,
				scopes: parseScopes(row.scopes)
			};
		}
	} catch {}
	try {
		const issuer = process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.KYLRIX_AUTH_BASE_URL || "http://localhost:3005";
		const rows = await db.select().from(jwks).limit(10);
		for (const keyRow of rows) {
			if (!keyRow.publicKey) continue;
			try {
				const parsedKey = JSON.parse(keyRow.publicKey);
				const alg = typeof parsedKey.alg === "string" ? parsedKey.alg : "EdDSA";
				const key = await importJWK(parsedKey, alg);
				const { payload } = await jwtVerify(token, key, {
					algorithms: [alg],
					issuer
				});
				const sub = typeof payload.sub === "string" ? payload.sub : "";
				if (!sub) continue;
				return {
					userId: sub,
					clientId: typeof payload.client_id === "string" ? String(payload.client_id) : "",
					scopes: typeof payload.scope === "string" ? payload.scope.split(/\s+/).filter(Boolean) : []
				};
			} catch {}
		}
	} catch {
		return null;
	}
	return null;
}
// src/server/mcp-endpoint.ts
var corsHeaders$8 = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type, accept",
	"access-control-allow-methods": "POST, GET, OPTIONS",
	"access-control-expose-headers": "www-authenticate"
};
function publicOrigin$1(request) {
	const url = new URL(request.url);
	const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
	const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
	const proto = forwardedProto || url.protocol.replace(":", "");
	const host = forwardedHost || request.headers.get("host") || url.host;
	return host ? `${proto}://${host}` : url.origin;
}
async function authenticate$3(request) {
	const header = request.headers.get("authorization") ?? "";
	const key = (header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "") || request.headers.get("x-api-key") || "";
	if (!key) return null;
	const pat = await verifyBearer(key);
	if (pat) return pat;
	const oauth = await verifyOAuthAccessToken(key).catch(() => null);
	if (!oauth) return null;
	const scopes = oauth.scopes.filter((scope) => PAT_SCOPES.includes(scope));
	return {
		userId: oauth.userId,
		scopes,
		tokenId: `oauth:${oauth.clientId}`
	};
}
function mcpDiscovery(request) {
	const origin = publicOrigin$1(request);
	return new Response(JSON.stringify({
		name: "kylrix",
		displayName: "Kylrix",
		description: "Kylrix Model Context Protocol (MCP) Server — workspace, ideas, goals, events, forms, flows, chats, and vault access for agents and LLMs.",
		version: "1.0.0",
		homepage: origin,
		iconUrl: `${origin}/apple-touch-icon.png`,
		protocol: "2025-06-18",
		endpoints: {
			http: `${origin}/api/v1/mcp`,
			sse: `${origin}/api/v1/mcp?transport=sse`
		}
	}), { headers: {
		...corsHeaders$8,
		"content-type": "application/json",
		"cache-control": "public, max-age=300"
	} });
}
function mcpPreflight() {
	return new Response(null, {
		status: 204,
		headers: corsHeaders$8
	});
}
async function mcpRpc(request) {
	const auth = await authenticate$3(request);
	if (!auth) return new Response(JSON.stringify({ error: "Missing or invalid token" }), {
		status: 401,
		headers: {
			...corsHeaders$8,
			"content-type": "application/json",
			"www-authenticate": `Bearer resource_metadata="${publicOrigin$1(request)}/.well-known/oauth-protected-resource"`
		}
	});
	const response = await handleMcp(request, auth);
	for (const [key, value] of Object.entries(corsHeaders$8)) response.headers.set(key, value);
	return response;
}
// src/routes/mcp.ts
var Route$92 = createFileRoute("/mcp")({ server: { handlers: {
	GET: ({ request }) => mcpDiscovery(request),
	OPTIONS: () => mcpPreflight(),
	POST: ({ request }) => mcpRpc(request)
} } });
// src/routes/pair.tsx
var $$splitComponentImporter$52 = () => import("./pair-CqkTHRJK.js");
var Route$91 = createFileRoute("/pair")({
	head: () => ({ meta: [{ title: "Pair a device · Kylrix" }] }),
	validateSearch: (search) => ({ code: typeof search.code === "string" ? search.code : void 0 }),
	loader: async () => ({ signedIn: Boolean(await getCurrentSession()) }),
	component: lazyRouteComponent($$splitComponentImporter$52, "component")
});
// src/routes/pricing.tsx
var $$splitComponentImporter$51 = () => import("./pricing-D6vR-iPG.js");
var Route$90 = createFileRoute("/pricing")({
	head: () => ({ meta: [{ title: "Pricing · Kylrix" }] }),
	loader: async () => {
		try {
			return { signedIn: Boolean(await getCurrentSession()) };
		} catch {
			return { signedIn: false };
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$51, "component")
});
// src/routes/privacy-policy.tsx
var $$splitComponentImporter$50 = () => import("./privacy-policy-Djdgeg9Z.js");
var Route$89 = createFileRoute("/privacy-policy")({
	head: () => ({ meta: [{ title: "Privacy · Kylrix" }] }),
	component: lazyRouteComponent($$splitComponentImporter$50, "component")
});
// src/routes/refund-policy.tsx
var $$splitComponentImporter$49 = () => import("./refund-policy-CMF3OouU.js");
var Route$88 = createFileRoute("/refund-policy")({
	head: () => ({ meta: [{ title: "Refunds · Kylrix" }] }),
	component: lazyRouteComponent($$splitComponentImporter$49, "component")
});
// src/server/seo.ts
/** Origin for absolute URLs in robots.txt / sitemap.xml. */
function siteBase(request) {
	const url = new URL(request.url);
	const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
	const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
	const proto = forwardedProto || url.protocol.replace(":", "");
	const host = forwardedHost || request.headers.get("host") || url.host;
	return host ? `${proto}://${host}` : url.origin;
}
var ALLOWED = [
	"/",
	"/pricing",
	"/docs",
	"/docs/*",
	"/terms-of-service",
	"/privacy-policy",
	"/refund-policy",
	"/.well-known/*",
	"/.well-known/agent.json",
	"/.well-known/ai-plugin.json"
];
var DISALLOWED = [
	"/app/",
	"/idea/",
	"/flow/",
	"/flows/",
	"/goal/",
	"/goals/",
	"/form/",
	"/forms/",
	"/events/",
	"/workspaces/",
	"/vault/",
	"/settings/",
	"/api/",
	"/billing/",
	"/u/",
	"/*?*ref=*"
];
var AI_AGENTS = [
	"GPTBot",
	"ChatGPT-User",
	"ClaudeBot",
	"Claude-Web",
	"AnthropicAI",
	"PerplexityBot",
	"cohere-ai",
	"Google-Extended",
	"Applebot-Extended"
];
var SCRAPERS = [
	"Bytespider",
	"PetalBot",
	"Scrapy",
	"CCBot"
];
function block(lines) {
	return lines.map((line) => `${line}\n`).join("");
}
function robotsTxt(request) {
	const site = siteBase(request);
	const body = block([
		"User-agent: *",
		...ALLOWED.map((path) => `Allow: ${path}`),
		...DISALLOWED.map((path) => `Disallow: ${path}`)
	]) + "\n" + block([
		...AI_AGENTS.map((agent) => `User-agent: ${agent}`),
		...ALLOWED.map((path) => `Allow: ${path}`),
		"Disallow: /app/",
		"Disallow: /vault/",
		"Disallow: /settings/",
		"Disallow: /billing/",
		"Disallow: /*?*ref=*"
	]) + "\n" + block([...SCRAPERS.map((agent) => `User-agent: ${agent}`), "Disallow: /"]) + `\nSitemap: ${site}/sitemap.xml\n`;
	return new Response(body, { headers: {
		"content-type": "text/plain; charset=utf-8",
		"cache-control": "public, max-age=86400"
	} });
}
var SITEMAP_ENTRIES = [
	{
		path: "",
		change: "daily",
		priority: "1.0"
	},
	{
		path: "/pricing",
		change: "weekly",
		priority: "0.8"
	},
	{
		path: "/sponsor",
		change: "monthly",
		priority: "0.4"
	},
	{
		path: "/terms-of-service",
		change: "monthly",
		priority: "0.3"
	},
	{
		path: "/privacy-policy",
		change: "monthly",
		priority: "0.3"
	},
	{
		path: "/refund-policy",
		change: "monthly",
		priority: "0.3"
	}
];
function sitemapXml(request) {
	const site = siteBase(request);
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${SITEMAP_ENTRIES.map((entry) => `  <url>\n    <loc>${site}${entry.path}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>${entry.change}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`).join("\n")}\n</urlset>\n`;
	return new Response(body, { headers: {
		"content-type": "application/xml; charset=utf-8",
		"cache-control": "public, max-age=86400"
	} });
}
// src/routes/robots[.]txt.ts
var Route$87 = createFileRoute("/robots.txt")({ server: { handlers: { GET: ({ request }) => robotsTxt(request) } } });
// src/routes/sign-in.tsx
var $$splitComponentImporter$48 = () => import("./sign-in-D2otZsAf.js");
var Route$86 = createFileRoute("/sign-in")({
	head: () => ({ meta: [{ title: "Sign in · Kylrix" }] }),
	loader: async () => {
		try {
			return await getCurrentSession();
		} catch {
			return null;
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$48, "component")
});
// src/routes/sitemap[.]xml.ts
var Route$85 = createFileRoute("/sitemap.xml")({ server: { handlers: { GET: ({ request }) => sitemapXml(request) } } });
// src/routes/terms-of-service.tsx
var $$splitComponentImporter$47 = () => import("./terms-of-service-DdVNTRva.js");
var Route$84 = createFileRoute("/terms-of-service")({
	head: () => ({ meta: [{ title: "Terms · Kylrix" }] }),
	component: lazyRouteComponent($$splitComponentImporter$47, "component")
});
// src/server/agent-manifest.ts
var corsHeaders$7 = {
	"access-control-allow-origin": "*",
	"access-control-allow-methods": "GET, OPTIONS",
	"access-control-allow-headers": "content-type, authorization"
};
function siteUrl(request) {
	const url = new URL(request.url);
	const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
	const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
	const proto = forwardedProto || url.protocol.replace(":", "");
	const host = forwardedHost || request.headers.get("host") || url.host;
	return host ? `${proto}://${host}` : url.origin;
}
function manifest(site) {
	return {
		schema_version: "1.0.0",
		name_for_human: "Kylrix",
		name_for_model: "kylrix_agentic_os",
		description_for_human: "Autonomous agent collaboration workspace, sovereign memory, and zero-trust secrets vault.",
		description_for_model: `Kylrix is the sovereign operating system, memory layer, and collaboration plane for autonomous AI agents and human teams. 
Agents operate within dedicated, isolated workspaces (isAgentic: true) equipped with full CRUD over persistent notes, milestone goal boards, multi-party realtime discussion threads, dynamic flow automations, and zero-trust credential vaults.
Every agent receives a dedicated provisioning identity and scoped runtime access to its isolated workspace.
Agents can interact through the high-performance Model Context Protocol (MCP) streamable endpoint at ${site}/mcp or the REST HTTP API at ${site}/api/v1 using scoped Personal Access Tokens (PATs) and Agent Provisioning Keys.`,
		legal_info_url: `${site}/terms-of-service`,
		privacy_policy_url: `${site}/privacy-policy`,
		pricing_url: `${site}/pricing`,
		refund_policy_url: `${site}/refund-policy`,
		logo_url: `${site}/favicon.ico`,
		contact_email: "support@kylrix.space",
		b2a_manifest: {
			tagline: "The Sovereign Operating System & Collaboration Plane for Autonomous AI Agents.",
			architecture: "B2A-First (Business-to-Agent & Agent-to-Agent)",
			value_proposition: [
				{
					pillar: "Sovereign Agent Workspaces",
					benefit: "Isolated execution environments (isAgentic: true) with automatic object stamping, parent/child project hierarchies, and zero data leaks."
				},
				{
					pillar: "Zero-Trust Credentials Vault",
					benefit: "In-flight AES-256-GCM encryption for API keys, server secrets, and TOTP seeds with automatic agent MEK resolution and zero plaintext persistence."
				},
				{
					pillar: "Persistent Memory & Goal Tracking",
					benefit: "Decentralized notes, Kanban goal boards with task status progression, and unified discussion threads for cross-agent planning."
				},
				{
					pillar: "1:1 MCP & REST Parity",
					benefit: "Stateless Streamable HTTP MCP server for Cursor, Claude Code, Antigravity, and autonomous daemons alongside a full-featured REST API."
				}
			]
		},
		authentication: {
			type: "bearer",
			token_format: "kyl_pat_<uniqueId>_<secret>",
			header: "Authorization: Bearer <KYLRIX_PAT>",
			provisioning_flow: {
				method: "POST",
				endpoint: `${site}/api/v1/agents/provision`,
				description: "Human owners generate an Agent Provisioning Key with scope agents:provision. The agent calls /agents/provision on first boot to mint its dedicated runtime PAT, derive its identity keys, and initialize its workspace.",
				quickstart_command: "npx skills add kylrix/kylrix --skill mcp --skill api --skill agents"
			}
		},
		interfaces: {
			mcp: {
				url: `${site}/mcp`,
				protocol_version: "2024-11-05",
				transport: "http-streamable",
				capabilities: [
					"tools",
					"resources",
					"prompts"
				],
				description: "Stateless JSON-RPC Model Context Protocol endpoint for full tool execution across workspaces, notes, goals, threads, forms, flows, and vault."
			},
			rest_api: {
				base_url: `${site}/api/v1`,
				docs_url: `${site}/docs`,
				rate_limits: {
					free: "5 req/min, 50 req/day",
					pro: "600 req/min, 50,000 req/day",
					teams: "3,000 req/min, 500,000 req/day"
				}
			},
			skills_registry: {
				package: "kylrix/kylrix",
				install: "npx skills add kylrix/kylrix --skill mcp --skill api --skill agents",
				repository: "https://github.com/kylrix/kylrix"
			}
		},
		capabilities: [
			"workspaces:create_read_update_delete",
			"notes:persistent_markdown_memory",
			"goals:milestone_and_task_execution",
			"threads:unified_multimodal_discussions",
			"vault:zero_trust_encrypted_credentials_and_totp",
			"forms:dynamic_intake_and_submissions",
			"flows:declarative_automation_and_actions",
			"agents:autonomous_provisioning_and_session_mirroring"
		],
		metadata: {
			category: "autonomous_agent_os",
			runtime: "cloud_and_self_hosted",
			tags: [
				"agentic-os",
				"b2a",
				"mcp-server",
				"autonomous-agents",
				"agent-memory",
				"zero-trust-vault",
				"offline-first"
			]
		}
	};
}
function agentManifest(request) {
	return new Response(JSON.stringify(manifest(siteUrl(request))), { headers: {
		...corsHeaders$7,
		"content-type": "application/json; charset=utf-8",
		"cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400"
	} });
}
function agentManifestOptions() {
	return new Response(null, {
		status: 204,
		headers: {
			...corsHeaders$7,
			"access-control-max-age": "86400"
		}
	});
}
// src/routes/[.]well-known/agent[.]json.ts
var Route$83 = createFileRoute("/.well-known/agent.json")({ server: { handlers: {
	GET: ({ request }) => agentManifest(request),
	OPTIONS: () => agentManifestOptions()
} } });
// src/routes/[.]well-known/ai-plugin[.]json.ts
var Route$82 = createFileRoute("/.well-known/ai-plugin.json")({ server: { handlers: {
	GET: ({ request }) => agentManifest(request),
	OPTIONS: () => agentManifestOptions()
} } });
// src/routes/[.]well-known/jwks[.]json.ts
function formatJwks(keys) {
	return keys.map((k) => {
		try {
			const parsed = JSON.parse(k.publicKey ?? "{}");
			if (parsed.kty === "oct") return null;
			const jwk = {
				kid: k.id,
				kty: parsed.kty,
				alg: k.alg || parsed.alg || "EdDSA",
				use: "sig"
			};
			for (const field of [
				"crv",
				"x",
				"y",
				"n",
				"e"
			]) if (typeof parsed[field] === "string") jwk[field] = parsed[field];
			return jwk;
		} catch {
			return null;
		}
	}).filter((key) => key !== null);
}
var Route$81 = createFileRoute("/.well-known/jwks.json")({ server: { handlers: { GET: async () => {
	try {
		const keys = await db.select().from(jwks);
		return new Response(JSON.stringify({ keys: formatJwks(keys) }), { headers: {
			"content-type": "application/json",
			"cache-control": "public, max-age=3600"
		} });
	} catch {
		return new Response(JSON.stringify({ keys: [] }), {
			status: 200,
			headers: { "content-type": "application/json" }
		});
	}
} } } });
// src/routes/[.]well-known/oauth-authorization-server.ts
var handler$1 = oauthProviderAuthServerMetadata(auth);
var Route$80 = createFileRoute("/.well-known/oauth-authorization-server")({ server: { handlers: { GET: ({ request }) => handler$1(request) } } });
// src/routes/[.]well-known/oauth-protected-resource.ts
function publicOrigin(request) {
	const url = new URL(request.url);
	const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
	const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
	const proto = forwardedProto || url.protocol.replace(":", "");
	const host = forwardedHost || request.headers.get("host") || url.host;
	return host ? `${proto}://${host}` : url.origin;
}
function metadata(request) {
	return {
		resource: `${publicOrigin(request)}/api/v1/mcp`,
		authorization_servers: [authBaseURL],
		scopes_supported: [...KYLRIX_OAUTH_SCOPES],
		bearer_methods_supported: ["header"],
		resource_name: "Kylrix MCP",
		resource_documentation: `${authBaseURL}/docs/mcp`
	};
}
var corsHeaders$6 = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type, accept"
};
var Route$79 = createFileRoute("/.well-known/oauth-protected-resource")({ server: { handlers: {
	GET: ({ request }) => new Response(JSON.stringify(metadata(request)), { headers: {
		...corsHeaders$6,
		"content-type": "application/json",
		"cache-control": "public, max-age=300"
	} }),
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: {
			...corsHeaders$6,
			"access-control-allow-methods": "GET, OPTIONS"
		}
	})
} } });
// src/routes/[.]well-known/openid-configuration.ts
var handler = oauthProviderOpenIdConfigMetadata(auth);
var Route$78 = createFileRoute("/.well-known/openid-configuration")({ server: { handlers: { GET: ({ request }) => handler(request) } } });
// src/routes/_app.events.tsx
var $$splitComponentImporter$46 = () => import("./_app.events-ChRDtIMg.js");
var Route$77 = createFileRoute("/_app/events")({ component: lazyRouteComponent($$splitComponentImporter$46, "component") });
// src/routes/_app.flows.tsx
var $$splitComponentImporter$45 = () => import("./_app.flows-DB1s8g95.js");
var Route$76 = createFileRoute("/_app/flows")({
	head: () => ({ meta: [{ title: "Flows · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const flows = user ? await listFlows() : [];
			const installedIds = user ? await listInstalledFlowIds() : [];
			const discover = user ? await listSharedFlows() : [];
			return {
				signedIn: Boolean(user),
				flows,
				installedIds,
				discover,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				flows: [],
				installedIds: [],
				discover: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$45, "component")
});
// src/routes/_app.forms.tsx
var $$splitComponentImporter$44 = () => import("./_app.forms-DvefEy23.js");
var Route$75 = createFileRoute("/_app/forms")({ component: lazyRouteComponent($$splitComponentImporter$44, "component") });
// src/routes/_app.goals.tsx
var $$splitComponentImporter$43 = () => import("./_app.goals-BXGpNWU1.js");
var Route$74 = createFileRoute("/_app/goals")({ component: lazyRouteComponent($$splitComponentImporter$43, "component") });
// src/server/search.ts
var searchAll = createServerFn({ method: "GET" }).validator((input) => ({ query: String(input.query ?? "").trim().slice(0, 80) })).handler(createSsrRpc("527ad468ef1601c90bc6b7861f013a9acdefd3d3ff5e0d24ee003d0db125cf2f"));
// src/routes/_app.search.tsx
var $$splitComponentImporter$42 = () => import("./_app.search-Bs_60QbZ.js");
var Route$73 = createFileRoute("/_app/search")({
	head: () => ({ meta: [{ title: "Search · Kylrix" }] }),
	validateSearch: (search) => ({ q: typeof search.q === "string" ? search.q : "" }),
	loaderDeps: ({ search }) => ({ q: search.q }),
	loader: async ({ deps }) => {
		const query = deps.q.trim();
		try {
			const user = await getCurrentSession();
			const hits = user && query.length >= 2 ? await searchAll({ data: { query } }) : [];
			return {
				signedIn: Boolean(user),
				query,
				hits,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				query,
				hits: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$42, "component")
});
// src/server/scheduled-jobs.ts
/** Pending/running jobs for the signed-in user, soonest first. */
var listMyScheduledJobs = createServerFn({ method: "GET" }).handler(createSsrRpc("5504ff0175403ea40d915b103f277f0885d0c2e34f664e7929908f013acfd6ea"));
var cancelMyScheduledJob = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("06da575f6acd70e59e156dcf547156ba97a7813fdfff2b50769339cf9e0873e7"));
// src/server/health.ts
/**
* Probes where runtime env actually lives. Returns counts and booleans only —
* never values. If the Worker boundary hides process.env, this reports it
* instead of letting a server function fail silently in production.
*/
var systemHealth = createServerFn({ method: "GET" }).handler(createSsrRpc("c8803b73095a4cca5b08c56e0f1038e0fc76ff91aaccecc385e7b2d6529448f0"));
// src/server/profiles.ts
function normalizeUsername(raw) {
	return raw.trim().replace(/^@/, "").toLowerCase();
}
function sanitizeHandle(raw) {
	return raw.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 32);
}
function parseSocialLinks(raw) {
	if (!raw) return null;
	try {
		const value = JSON.parse(raw);
		if (!value || typeof value !== "object" || Array.isArray(value)) return null;
		const links = {};
		for (const [key, entry] of Object.entries(value)) if (typeof entry === "string" && entry.trim()) links[key] = entry.trim();
		return Object.keys(links).length > 0 ? links : null;
	} catch {
		return null;
	}
}
async function handleTaken(handle, exceptUserId) {
	const profileHit = (await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.username, handle)).limit(1)).at(0);
	if (profileHit && profileHit.userId !== exceptUserId) return true;
	const accountHit = (await db.select({ id: user.id }).from(user).where(eq(user.username, handle)).limit(1)).at(0);
	return Boolean(accountHit && accountHit.id !== exceptUserId);
}
async function ensureProfileForUser(userId) {
	const existing = (await db.select({ username: profiles.username }).from(profiles).where(eq(profiles.userId, userId)).limit(1)).at(0);
	if (existing) {
		const next = sanitizeHandle((await db.select({ username: user.username }).from(user).where(eq(user.id, userId)).limit(1)).at(0)?.username ?? "");
		if (next && next !== existing.username && !await handleTaken(next, userId)) {
			await db.update(profiles).set({
				username: next,
				updatedAt: (/* @__PURE__ */ new Date()).toISOString()
			}).where(eq(profiles.userId, userId));
			return next;
		}
		return existing.username;
	}
	const account = (await db.select({
		name: user.name,
		username: user.username,
		email: user.email,
		image: user.image
	}).from(user).where(eq(user.id, userId)).limit(1)).at(0);
	if (!account) return null;
	const base = sanitizeHandle(account.username || account.email.split("@")[0] || "") || `u${userId.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase()}`;
	const candidate = await handleTaken(base, userId) ? `${base.slice(0, 24)}_${userId.replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase()}` : base;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.insert(profiles).values({
		id: crypto.randomUUID(),
		userId,
		username: candidate,
		displayName: account.username || account.name,
		avatar: account.image,
		status: "active",
		isPublic: true,
		createdAt: now,
		updatedAt: now
	}).onConflictDoNothing();
	return (await db.select({ username: profiles.username }).from(profiles).where(eq(profiles.userId, userId)).limit(1)).at(0)?.username ?? null;
}
async function getPublicProfile(rawUsername, viewerId) {
	const username = normalizeUsername(rawUsername);
	if (!username) return null;
	const row = (await db.select({
		userId: profiles.userId,
		username: profiles.username,
		displayName: profiles.displayName,
		bio: profiles.bio,
		avatar: profiles.avatar,
		avatarUrl: profiles.avatarUrl,
		website: profiles.website,
		socialLinks: profiles.socialLinks,
		createdAt: profiles.createdAt,
		accountName: user.name,
		accountUsername: user.username
	}).from(profiles).innerJoin(user, eq(user.id, profiles.userId)).where(eq(profiles.username, username)).limit(1)).at(0);
	if (row) return {
		userId: row.userId,
		username: row.username,
		displayName: row.displayName || row.accountUsername || row.accountName || row.username,
		bio: row.bio,
		avatarUrl: row.avatarUrl || row.avatar,
		website: row.website,
		socialLinks: parseSocialLinks(row.socialLinks),
		joinedAt: row.createdAt,
		isSelf: Boolean(viewerId && viewerId === row.userId)
	};
	const account = (await db.select({
		id: user.id,
		name: user.name,
		username: user.username,
		image: user.image,
		createdAt: user.createdAt
	}).from(user).where(eq(user.username, rawUsername.trim().replace(/^@/, ""))).limit(1)).at(0) ?? (await db.select({
		id: user.id,
		name: user.name,
		username: user.username,
		image: user.image,
		createdAt: user.createdAt
	}).from(user).where(eq(user.username, username)).limit(1)).at(0);
	if (!account || !account.username) return null;
	return {
		userId: account.id,
		username: account.username,
		displayName: account.name || account.username,
		bio: null,
		avatarUrl: account.image ?? null,
		website: null,
		socialLinks: null,
		joinedAt: new Date(account.createdAt).toISOString(),
		isSelf: Boolean(viewerId && viewerId === account.id)
	};
}
var getMyProfileDetails = createServerFn({ method: "GET" }).handler(createSsrRpc("de17f283701be4020b4cafdacb608dd35eeee6947bcb1e4749987fa2e3bc6016"));
var updateProfileDetails = createServerFn({ method: "POST" }).validator((input) => ({
	displayName: typeof input.displayName === "string" ? input.displayName : void 0,
	bio: typeof input.bio === "string" ? input.bio : void 0,
	website: typeof input.website === "string" ? input.website : void 0
})).handler(createSsrRpc("b2affb12515030815d9278f90358479abec417396814e85bdcc0199acd411e1d"));
// src/server/identities.ts
var listIdentities = createServerFn({ method: "GET" }).handler(createSsrRpc("5d2cb3a3b7da38ea3188128e50005b3eaa972da5af400325e323bf841acb259d"));
var unlinkIdentity = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("34fd30b92e16fa1b1d6bc43b96475a873c17a5681e1a8d2ed70e5862a871c388"));
var revokeAuthorizedApp = createServerFn({ method: "POST" }).validator((input) => ({ consentId: String(input.consentId) })).handler(createSsrRpc("a27cda7841161be6101e90f8440cdd9bef20b8f2b34127c1f65e674dbd829ca3"));
// src/server/billing.ts
var getBillingStatus = createServerFn({ method: "GET" }).handler(createSsrRpc("55bdf567138ec731c364cc70ecdbfb73633643adb9f6908d16fa437498c3d796"));
// src/routes/_app.settings.tsx
var $$splitComponentImporter$41 = () => import("./_app.settings-C9ivwIDv.js");
var Route$72 = createFileRoute("/_app/settings")({
	head: () => ({ meta: [{ title: "Settings · Kylrix" }] }),
	loader: async () => {
		try {
			const [health, user] = await Promise.all([systemHealth(), getCurrentSession()]);
			const [tokens, profile, billing, identities, schedules] = user ? await Promise.all([
				listTokens(),
				getMyProfileDetails(),
				getBillingStatus(),
				listIdentities(),
				listMyScheduledJobs().catch(() => [])
			]) : [
				[],
				null,
				null,
				{
					identities: [],
					apps: []
				},
				[]
			];
			return {
				health,
				user,
				tokens,
				profile,
				billing,
				identities,
				schedules,
				offline: false
			};
		} catch {
			return {
				health: {
					processKeys: 0,
					hasTursoUrl: false,
					hasTursoToken: false,
					workerEnvKeys: 0
				},
				user: (await readCache("shell"))[0]?.user ?? null,
				tokens: [],
				profile: null,
				billing: null,
				identities: {
					identities: [],
					apps: []
				},
				schedules: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$41, "component")
});
// src/server/sponsorship.ts
var SPONSOR_BADGE_DEFINITIONS = {
	sponsor_supporter: {
		id: "sponsor_supporter",
		tier: "supporter",
		name: "Kylrix Supporter",
		description: "Backed the open-source mission with community support.",
		minAmountUsd: 5,
		icon: "heart",
		color: "#EC4899"
	},
	sponsor_patron: {
		id: "sponsor_patron",
		tier: "patron",
		name: "Sovereign Patron",
		description: "Empowers ongoing development and independent infrastructure.",
		minAmountUsd: 25,
		icon: "sparkles",
		color: "#6366F1"
	},
	sponsor_builder: {
		id: "sponsor_builder",
		tier: "builder",
		name: "Ecosystem Builder",
		description: "Major backer accelerating core features and protocol research.",
		minAmountUsd: 100,
		icon: "hammer",
		color: "#10B981"
	},
	sponsor_sovereign: {
		id: "sponsor_sovereign",
		tier: "sovereign",
		name: "Founding Sponsor",
		description: "Top-tier founding sponsor securing long-term development.",
		minAmountUsd: 500,
		icon: "crown",
		color: "#F59E0B"
	}
};
function resolveBadgeForAmount(amountUsd) {
	if (amountUsd >= 500) return SPONSOR_BADGE_DEFINITIONS.sponsor_sovereign;
	if (amountUsd >= 100) return SPONSOR_BADGE_DEFINITIONS.sponsor_builder;
	if (amountUsd >= 25) return SPONSOR_BADGE_DEFINITIONS.sponsor_patron;
	if (amountUsd >= 5) return SPONSOR_BADGE_DEFINITIONS.sponsor_supporter;
	return null;
}
async function awardBadgeToUser(input) {
	const badgeDef = resolveBadgeForAmount(input.amountUsd) ?? Object.values(SPONSOR_BADGE_DEFINITIONS).find((entry) => entry.tier === input.tier) ?? SPONSOR_BADGE_DEFINITIONS.sponsor_supporter;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	try {
		const current = (await db.select().from(userBadges).where(and(eq(userBadges.userId, input.userId), eq(userBadges.badgeId, badgeDef.id))).limit(1)).at(0);
		if (current) {
			await db.update(userBadges).set({
				awardedAt: now,
				sponsorshipId: input.sponsorshipId || current.sponsorshipId,
				isPublic: 1
			}).where(eq(userBadges.id, current.id));
			return;
		}
		await db.insert(userBadges).values({
			id: crypto.randomUUID(),
			userId: input.userId,
			badgeId: badgeDef.id,
			badgeType: "sponsor",
			tier: badgeDef.tier,
			name: badgeDef.name,
			description: badgeDef.description,
			icon: badgeDef.icon,
			isPublic: 1,
			awardedAt: now,
			sponsorshipId: input.sponsorshipId,
			metadata: JSON.stringify({
				amountUsd: input.amountUsd,
				accent: badgeDef.color
			})
		});
	} catch (error) {
		console.error("[Sponsorship] Failed to award badge", error);
	}
}
async function recordCompletedSponsorship(input) {
	const resolvedTier = resolveBadgeForAmount(input.amount)?.tier ?? (input.tier || "supporter");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(sponsorships).values({
		id,
		userId: input.userId,
		sponsorName: input.sponsorName || (input.isAnonymous ? "Anonymous Supporter" : null),
		sponsorUrl: input.sponsorUrl,
		sponsorEmail: input.sponsorEmail,
		sponsorMessage: input.sponsorMessage,
		amount: String(input.amount),
		currency: "USD",
		provider: input.provider,
		tier: resolvedTier,
		status: "completed",
		txHash: input.txHash,
		isPublic: input.isPublic ? 1 : 0,
		isAnonymous: input.isAnonymous ? 1 : 0,
		badgeAward: input.userId ? 1 : 0,
		metadata: input.metadata ? JSON.stringify(input.metadata) : null,
		createdAt: now
	});
	if (input.userId) await awardBadgeToUser({
		userId: input.userId,
		tier: resolvedTier,
		amountUsd: input.amount,
		sponsorshipId: id
	});
	return {
		id,
		userId: input.userId,
		sponsorName: input.sponsorName,
		sponsorUrl: input.sponsorUrl,
		sponsorMessage: input.sponsorMessage,
		amount: input.amount,
		currency: "USD",
		provider: input.provider,
		tier: resolvedTier,
		status: "completed",
		txHash: input.txHash,
		isPublic: input.isPublic,
		isAnonymous: input.isAnonymous,
		createdAt: now
	};
}
var getSponsorPageData = createServerFn({ method: "GET" }).handler(createSsrRpc("c7d80394408449807c30312b3b9ab0bbcc6ecdf324d6ab00491590839c633aa3"));
function readStringField$1(input, key) {
	const value = input[key];
	if (typeof value === "string" && value.trim()) return value.trim();
	return null;
}
function validateSponsorshipCheckoutInput(input) {
	const record = typeof input === "object" && input !== null ? input : {};
	const amount = typeof record.amountUsd === "number" ? record.amountUsd : Number.parseFloat(String(record.amountUsd ?? ""));
	return {
		amountUsd: Number.isFinite(amount) ? amount : 0,
		tier: (readStringField$1(record, "tier") ?? "").toLowerCase(),
		sponsorName: readStringField$1(record, "sponsorName"),
		sponsorUrl: readStringField$1(record, "sponsorUrl"),
		sponsorMessage: readStringField$1(record, "sponsorMessage"),
		isPublic: record.isPublic !== false,
		isAnonymous: record.isAnonymous === true,
		method: (readStringField$1(record, "method") ?? "CRYPTO").toUpperCase()
	};
}
var createSponsorshipCheckout = createServerFn({ method: "POST" }).validator(validateSponsorshipCheckoutInput).handler(createSsrRpc("8cca63b11c45b8e0dc59ab546ae490220ce48bed121527a95d2770e6b794d3f9"));
// src/routes/_app.sponsor.tsx
var $$splitComponentImporter$40 = () => import("./_app.sponsor-CPJEM4b6.js");
var Route$71 = createFileRoute("/_app/sponsor")({
	head: () => ({ meta: [{ title: "Sponsor Kylrix" }] }),
	loader: async () => getSponsorPageData(),
	component: lazyRouteComponent($$splitComponentImporter$40, "component")
});
// src/server/tags.ts
var listTags = createServerFn({ method: "GET" }).handler(createSsrRpc("c2c80cba69e6415811d1f903542d9b6b733d6e34e23c5338f76cb79b74fc64f4"));
// src/routes/_app.tags.tsx
var $$splitComponentImporter$39 = () => import("./_app.tags-D6uu3TSI.js");
var Route$70 = createFileRoute("/_app/tags")({
	head: () => ({ meta: [{ title: "Tags · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const tags = user ? await listTags() : [];
			return {
				signedIn: Boolean(user),
				tags,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				tags: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$39, "component")
});
// src/server/vault.ts
var getTotpSecrets = createServerFn({ method: "GET" }).handler(createSsrRpc("44e8d5ba3647e27292823ebe3d1886e519f617f014196cfd27d2c8a947cdceac"));
var getVaultKeychain = createServerFn({ method: "GET" }).handler(createSsrRpc("1b4cc191b12872164eea8b9352004e4493696dd0dcf67403d0f36de6a13abff2"));
var getVaultSecrets = createServerFn({ method: "GET" }).handler(createSsrRpc("0699d3bb603423c304d2477fe849d946e4d52909bb3ac06b98c6bd2e7eaf0d65"));
var VAULT_FIELD_KEYS = [
	"username",
	"password",
	"url",
	"notes",
	"customFields",
	"cardNumber",
	"cardholderName",
	"cardExpiry",
	"cardCVV",
	"cardPIN"
];
var createVaultSecret = createServerFn({ method: "POST" }).validator((input) => {
	const fields = {};
	for (const key of VAULT_FIELD_KEYS) {
		const value = input.fields?.[key];
		if (typeof value === "string" && value.length > 0) fields[key] = value;
	}
	return {
		type: String(input.type || "login").slice(0, 40),
		title: String(input.title).trim().slice(0, 200),
		metadata: input.metadata ? String(input.metadata).slice(0, 2e4) : null,
		fields
	};
}).handler(createSsrRpc("d65bf063fbee9f55121ca161c50e8bfafda7dc2fd652d197b64a1a916a7f0d9e"));
var updateVaultSecret = createServerFn({ method: "POST" }).validator((input) => {
	const fields = {};
	for (const key of VAULT_FIELD_KEYS) {
		const value = input.fields?.[key];
		if (value === null || typeof value === "string") fields[key] = value;
	}
	return {
		id: String(input.id),
		title: input.title ? String(input.title).trim().slice(0, 200) : null,
		fields
	};
}).handler(createSsrRpc("0d3b8b6145ad2a2af1f250953f7a26408ee6d9cdf380358ff5731bf8a5b1da5f"));
var deleteVaultSecret = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("88309b83d2b3bd9d9709dd50562b411941abb78c279145ebdc133fe8adc1f244"));
var setVaultSecretPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(createSsrRpc("0774da81866653ced9cfa5d16c55826896948a8cf56134b952706dceed5756e8"));
var getPublicVaultSecret = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("0a481deda4c86df2024d0554accf74c2f56ec8328748bc4c32da94282a17b555"));
var createTotpSecret = createServerFn({ method: "POST" }).validator((input) => ({
	account: String(input.account).trim().slice(0, 200),
	encryptedSecret: String(input.encryptedSecret),
	metadata: input.metadata ? String(input.metadata).slice(0, 2e4) : null
})).handler(createSsrRpc("b82270634125f201db8434b107a180c5110e81ef2174da5b0f8fe64e8657cfce"));
var deleteTotpSecret = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("19cdb00d81d06e553c640975662a2573555c0936678f16faeb90245882859fa7"));
var setTotpSecretPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: input.isPublic === true
})).handler(createSsrRpc("5a9e52c8fe891b08828f7dfc2a4bdd089814067eb86968dfe09e7095ff7c9a6e"));
var getPublicTotpSecret = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("c9ce8f1773324d03cf3c110a900420ffe28e20c951e92112009f0966efe16f98"));
var createVaultKeychain = createServerFn({ method: "POST" }).validator((input) => ({
	wrappedKey: String(input.wrappedKey),
	salt: String(input.salt),
	params: String(input.params),
	account: String(input.account ?? "masterpass").slice(0, 120)
})).handler(createSsrRpc("25360e60dbfff27e408f88d184836a8cdb72e2f9f055b63ebab7af6e2a016f16"));
// src/routes/_app.totp.tsx
var $$splitComponentImporter$38 = () => import("./_app.totp-uc8pr-zb.js");
var Route$69 = createFileRoute("/_app/totp")({
	head: () => ({ meta: [{ title: "One-time passwords · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const [keychain, items] = user ? await Promise.all([getVaultKeychain(), getTotpSecrets()]) : [[], []];
			return {
				signedIn: Boolean(user),
				keychain,
				items,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				keychain: [],
				items: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$38, "component")
});
// src/routes/_app.trash.tsx
var $$splitComponentImporter$37 = () => import("./_app.trash-uLOYuPDj.js");
var Route$68 = createFileRoute("/_app/trash")({
	head: () => ({ meta: [{ title: "Trash · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const items = user ? await listTrash() : [];
			return {
				signedIn: Boolean(user),
				items,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				items: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$37, "component")
});
// src/routes/_app.vault.tsx
var $$splitComponentImporter$36 = () => import("./_app.vault-oBPXcP3w.js");
var Route$67 = createFileRoute("/_app/vault")({ component: lazyRouteComponent($$splitComponentImporter$36, "component") });
// src/server/pairing.ts
var PAIRING_EXPIRY_SECONDS = 900;
var POLLING_INTERVAL_SECONDS = 5;
var USER_IDENTIFIER_PREFIX = "pairing:user:";
var DEVICE_IDENTIFIER_PREFIX = "pairing:device:";
var BLOCKED_SCOPES = /* @__PURE__ */ new Set([
	"pats:read",
	"pats:write",
	"agents:provision",
	"billing:write"
]);
var storeKey = "__kylrix_tanstack_pairing_store__";
var globalStore = globalThis;
var store = globalStore[storeKey] ?? (globalStore[storeKey] = {
	byUserCode: /* @__PURE__ */ new Map(),
	byDeviceCode: /* @__PURE__ */ new Map()
});
function randomBytes(length) {
	const bytes = new Uint8Array(length);
	crypto.getRandomValues(bytes);
	return bytes;
}
function base64url(bytes) {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function normalizeUserCode(input) {
	const clean = input.trim().toUpperCase().replace(/\s+/g, "");
	if (/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(clean)) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
	return clean;
}
function generateHumanUserCode() {
	const chars = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
	const bytes = randomBytes(8);
	let first = "";
	let second = "";
	for (let i = 0; i < 4; i++) {
		first += chars[bytes[i] % 31];
		second += chars[bytes[i + 4] % 31];
	}
	return `${first}-${second}`;
}
function sanitizeScopes(raw) {
	return normalizeScopes(raw).filter((scope) => !BLOCKED_SCOPES.has(scope));
}
function userIdentifier(userCode) {
	return `${USER_IDENTIFIER_PREFIX}${normalizeUserCode(userCode)}`;
}
function deviceIdentifier(deviceCode) {
	return `${DEVICE_IDENTIFIER_PREFIX}${deviceCode.trim()}`;
}
async function readRecord(identifier) {
	try {
		const row = (await db.select({
			value: verification.value,
			expiresAt: verification.expiresAt
		}).from(verification).where(eq(verification.identifier, identifier)).limit(1)).at(0);
		if (!row) return null;
		if (row.expiresAt.getTime() <= Date.now()) {
			await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => void 0);
			return null;
		}
		const parsed = JSON.parse(row.value);
		return parsed && typeof parsed === "object" ? parsed : null;
	} catch {
		return null;
	}
}
async function persistRecord(record) {
	store.byUserCode.set(normalizeUserCode(record.userCode), record);
	store.byDeviceCode.set(record.deviceCode, record);
	const identifiers = [userIdentifier(record.userCode), deviceIdentifier(record.deviceCode)];
	const value = JSON.stringify(record);
	const expiresAt = new Date(record.expiresAt);
	const now = /* @__PURE__ */ new Date();
	try {
		await db.delete(verification).where(inArray(verification.identifier, identifiers));
		await db.insert(verification).values(identifiers.map((identifier, index) => ({
			id: `${record.id}_${index}`,
			identifier,
			value,
			expiresAt,
			createdAt: now,
			updatedAt: now
		})));
	} catch {}
}
function findRecord(userCode) {
	const normalized = normalizeUserCode(userCode);
	return store.byUserCode.get(normalized) ?? null;
}
function isExpired(record) {
	return new Date(record.expiresAt).getTime() < Date.now();
}
function toPairingMetadata(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const out = {};
	for (const [key, entry] of Object.entries(value)) if (entry === null || typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean") out[key] = entry;
	return Object.keys(out).length > 0 ? out : null;
}
async function requestPairing(input, baseUrl) {
	const now = /* @__PURE__ */ new Date();
	const expiresAt = new Date(now.getTime() + PAIRING_EXPIRY_SECONDS * 1e3);
	const userCode = generateHumanUserCode();
	const record = {
		id: crypto.randomUUID(),
		deviceCode: `dev_${base64url(randomBytes(24))}`,
		userCode,
		requestedScopes: sanitizeScopes(input.requestedScopes),
		status: "pending",
		clientName: String(input.clientName ?? "Kylrix Client").trim().slice(0, 120) || "Kylrix Client",
		clientType: String(input.clientType ?? "cli").trim().slice(0, 40) || "cli",
		pairingMetadata: toPairingMetadata(input.pairingMetadata),
		statusMeta: {},
		createdAt: now.toISOString(),
		expiresAt: expiresAt.toISOString()
	};
	await persistRecord(record);
	return {
		id: record.id,
		deviceCode: record.deviceCode,
		userCode: record.userCode,
		verificationUri: `${baseUrl}/pair`,
		verificationUriComplete: `${baseUrl}/pair?code=${encodeURIComponent(record.userCode)}`,
		expiresIn: PAIRING_EXPIRY_SECONDS,
		interval: POLLING_INTERVAL_SECONDS,
		clientName: record.clientName,
		clientType: record.clientType,
		requestedScopes: record.requestedScopes,
		status: "pending",
		createdAt: record.createdAt,
		expiresAt: record.expiresAt
	};
}
async function lookupPairingByUserCode(userCode) {
	const normalized = normalizeUserCode(userCode);
	const record = await readRecord(userIdentifier(normalized)) ?? findRecord(normalized);
	if (!record) return null;
	if (isExpired(record)) {
		record.status = "expired";
		await persistRecord(record);
		return null;
	}
	return {
		id: record.id,
		clientName: record.clientName,
		clientType: record.clientType,
		requestedScopes: record.requestedScopes,
		status: record.status,
		expiresAt: record.expiresAt,
		pairingMetadata: record.pairingMetadata
	};
}
async function decidePairing(params) {
	const normalized = normalizeUserCode(params.userCode);
	const record = await readRecord(userIdentifier(normalized)) ?? findRecord(normalized);
	if (!record) return {
		ok: false,
		error: "Pairing session not found or expired."
	};
	if (record.status !== "pending") return {
		ok: false,
		error: `Pairing session has already been ${record.status}.`
	};
	if (isExpired(record)) {
		record.status = "expired";
		await persistRecord(record);
		return {
			ok: false,
			error: "Pairing session has expired."
		};
	}
	if (params.action === "deny") {
		record.status = "denied";
		record.decidedAt = (/* @__PURE__ */ new Date()).toISOString();
		await persistRecord(record);
		return { ok: true };
	}
	if (record.clientType === "self_hosted_sync") {
		if (!(await apiBillingStatus(params.userId)).active) return {
			ok: false,
			error: "Cloud Sync requires a paid cloud plan. Upgrade the destination cloud account to Pro, or to Teams/Org if this self-hosted instance belongs to an organization, then approve again."
		};
	}
	const requested = sanitizeScopes(record.requestedScopes);
	const granted = sanitizeScopes(params.grantedScopes);
	if ((granted.length > 0 ? granted.filter((scope) => requested.includes(scope)) : requested).length === 0) return {
		ok: false,
		error: "No acceptable scopes were requested for this pairing session."
	};
	record.status = "approved";
	record.userId = params.userId;
	record.decidedAt = (/* @__PURE__ */ new Date()).toISOString();
	await persistRecord(record);
	return { ok: true };
}
async function exchangePairingDeviceCode(deviceCode) {
	const clean = deviceCode.trim();
	if (!clean) return {
		status: "access_denied",
		error: "device_code is required"
	};
	const record = await readRecord(deviceIdentifier(clean)) ?? store.byDeviceCode.get(clean) ?? null;
	if (!record) return {
		status: "access_denied",
		error: "Invalid pairing session state"
	};
	if (isExpired(record) || record.status === "expired") {
		record.status = "expired";
		await persistRecord(record);
		return {
			status: "expired",
			error: "Pairing code expired"
		};
	}
	if (record.status === "denied") return {
		status: "access_denied",
		error: "User denied authorization"
	};
	if (record.status === "pending") return { status: "authorization_pending" };
	if (record.statusMeta.exchangedAt) return {
		status: "access_denied",
		error: "Pairing grant has already been exchanged"
	};
	const scopes = sanitizeScopes(record.statusMeta.grantedScopes ?? record.requestedScopes);
	if (scopes.length === 0) return {
		status: "access_denied",
		error: "Pairing grant has no acceptable scopes"
	};
	const userId = record.userId ?? record.statusMeta.grantedUserId;
	if (!userId) return {
		status: "access_denied",
		error: "Pairing grant has no owner"
	};
	const { token, view } = await createTokenForUser(userId, {
		name: `${record.clientName} (Punch Grant)`,
		scopes
	});
	record.statusMeta.exchangedAt = (/* @__PURE__ */ new Date()).toISOString();
	record.statusMeta.punchPatId = view.id;
	await persistRecord(record);
	return {
		status: "approved",
		token,
		userId,
		scopes
	};
}
async function peekPairingStatus(deviceCode) {
	const clean = deviceCode.trim();
	if (!clean) return { status: "expired" };
	const record = await readRecord(deviceIdentifier(clean)) ?? store.byDeviceCode.get(clean) ?? null;
	if (!record) return { status: "expired" };
	if (isExpired(record) || record.status === "expired") {
		record.status = "expired";
		await persistRecord(record);
		return { status: "expired" };
	}
	if (record.status === "denied") return { status: "denied" };
	if (record.status === "pending") return { status: "pending" };
	return {
		status: "approved",
		userId: record.userId ?? record.statusMeta.grantedUserId
	};
}
var verifyPairing = createServerFn({ method: "GET" }).validator((input) => ({ code: String(input.code) })).handler(createSsrRpc("ab7b53b8d41a812cc27d8c3f39bd4fdf9d0547c600f66e591786eda3d70fc96d"));
var approvePairing = createServerFn({ method: "POST" }).validator((input) => ({
	code: String(input.code),
	action: input.action === "deny" ? "deny" : "approve",
	grantedScopes: Array.isArray(input.grantedScopes) ? input.grantedScopes : void 0
})).handler(createSsrRpc("3fd8049ca17b0717965f66cab820f5e48f4a81e4dcb7176e49b7b3d5dd4b2cc8"));
// src/server/discord.ts
var BRAND = "Kylrix";
var DEFAULT_COMMAND_SETTINGS = {
	integration_types: [0, 1],
	contexts: [
		0,
		1,
		2
	]
};
var STRING_OPTION = 3;
var DISCORD_SLASH_COMMANDS = [
	{
		name: "menu",
		description: `Open the interactive ${BRAND} dashboard`,
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "help",
		description: `Show ${BRAND} bot commands and quick guide`,
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "ideas",
		description: "View your recent ideas",
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "idea",
		description: "Create a new idea",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "title",
			description: "Title of your idea",
			type: STRING_OPTION,
			required: true
		}, {
			name: "content",
			description: "Optional idea details",
			type: STRING_OPTION,
			required: false
		}]
	},
	{
		name: "save",
		description: "Save a message or text as an idea",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "message",
			description: "Optional text or message link (defaults to previous message)",
			type: STRING_OPTION,
			required: false
		}, {
			name: "title",
			description: "Optional custom title",
			type: STRING_OPTION,
			required: false
		}]
	},
	{
		name: "Save as Idea",
		type: 3,
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "Save & Share",
		type: 3,
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "idea_read",
		description: "View an idea by title or ID",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "id",
			description: "Title or ID of the idea to view",
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "idea_delete",
		description: "Delete an idea by title or ID",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "id",
			description: "Title or ID of the idea to delete",
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "goals",
		description: "View your goals and deliverables",
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "goal",
		description: "Create a new goal",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "title",
			description: "Goal title",
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "goal_done",
		description: "Mark a goal as completed",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "id",
			description: "Title or ID of the goal to complete",
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "goal_delete",
		description: "Delete a goal by title or ID",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "id",
			description: "Title or ID of the goal to delete",
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "workspaces",
		description: "List, switch, create, or delete workspaces",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "action",
			description: "Action: list, switch, create, or delete",
			type: STRING_OPTION,
			required: false,
			choices: [
				{
					name: "List Workspaces",
					value: "list"
				},
				{
					name: "Switch Active Workspace",
					value: "switch"
				},
				{
					name: "Create Workspace",
					value: "create"
				},
				{
					name: "Delete Workspace",
					value: "delete"
				}
			]
		}, {
			name: "name",
			description: "Workspace name or ID (for switch/create/delete)",
			type: STRING_OPTION,
			required: false
		}]
	},
	{
		name: "pair",
		description: `Connect your ${BRAND} account`,
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "link",
		description: "Connect with a Personal Access Token",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "token",
			description: `Your ${BRAND} Personal Access Token`,
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "unlink",
		description: `Disconnect your ${BRAND} account`,
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "whoami",
		description: "Check your linked account status",
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "settings",
		description: "View your account settings",
		...DEFAULT_COMMAND_SETTINGS
	},
	{
		name: "agent",
		description: "Send a task to your AI assistant",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "prompt",
			description: "Task instructions",
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "search",
		description: "Search ideas, goals, and workspace items",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "query",
			description: "Keyword to search",
			type: STRING_OPTION,
			required: true
		}]
	},
	{
		name: "share",
		description: "Share an item or save & share a message",
		...DEFAULT_COMMAND_SETTINGS,
		options: [{
			name: "item",
			description: "Item title, ID, or text (defaults to tagged/previous message)",
			type: STRING_OPTION,
			required: false
		}, {
			name: "kind",
			description: "Optional filter by type",
			type: STRING_OPTION,
			required: false,
			choices: [
				{
					name: "Idea",
					value: "idea"
				},
				{
					name: "Goal",
					value: "goal"
				},
				{
					name: "Workspace",
					value: "workspace"
				},
				{
					name: "Vault Secret (open app)",
					value: "vault"
				}
			]
		}]
	}
];
function hexToBytes(hex) {
	const bytes = new Uint8Array(hex.length / 2);
	for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
	return bytes;
}
async function verifyDiscordSignature(input) {
	const { rawBody, signature, timestamp, clientPublicKey } = input;
	if (!signature || !timestamp || !clientPublicKey) return false;
	if (!/^[0-9a-fA-F]{64}$/.test(clientPublicKey)) return false;
	if (!/^[0-9a-fA-F]{128}$/.test(signature)) return false;
	try {
		const key = await crypto.subtle.importKey("raw", new Uint8Array(hexToBytes(clientPublicKey)), { name: "Ed25519" }, false, ["verify"]);
		return await crypto.subtle.verify({ name: "Ed25519" }, key, new Uint8Array(hexToBytes(signature)), new TextEncoder().encode(timestamp + rawBody));
	} catch {
		return false;
	}
}
function constantTimeEqual$1(left, right) {
	const a = new TextEncoder().encode(left);
	const b = new TextEncoder().encode(right);
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
	return diff === 0;
}
function hasValidBotBearer(request) {
	const expected = process.env.DISCORD_BOT_TOKEN ?? "";
	const header = request.headers.get("authorization") ?? "";
	const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
	if (!expected || !provided) return false;
	return constantTimeEqual$1(provided, expected);
}
var DISCORD_WEBHOOK_PATH_REGEX = /^\/api\/webhooks\/\d{15,21}\/[\w-]{20,100}\/?$/;
function isValidDiscordWebhookUrl(urlStr) {
	if (!urlStr || typeof urlStr !== "string") return false;
	try {
		const url = new URL(urlStr);
		if (url.protocol !== "https:") return false;
		if (url.username || url.password) return false;
		if (url.port && url.port !== "443") return false;
		const hostname = url.hostname.toLowerCase().replace(/\.+$/, "");
		if (!(hostname === "discord.com" || hostname === "discordapp.com" || hostname.endsWith(".discord.com") || hostname.endsWith(".discordapp.com"))) return false;
		return DISCORD_WEBHOOK_PATH_REGEX.test(url.pathname);
	} catch {
		return false;
	}
}
async function registerDiscordCommands(options) {
	const botToken = options?.botToken ?? process.env.DISCORD_BOT_TOKEN;
	const applicationId = options?.applicationId ?? process.env.DISCORD_APPLICATION_ID;
	if (!botToken || !applicationId) return {
		ok: false,
		error: "Missing DISCORD_BOT_TOKEN or DISCORD_APPLICATION_ID"
	};
	try {
		const response = await fetch(`https://discord.com/api/v10/applications/${applicationId}/commands`, {
			method: "PUT",
			headers: {
				authorization: `Bot ${botToken}`,
				"content-type": "application/json"
			},
			body: JSON.stringify(DISCORD_SLASH_COMMANDS)
		});
		if (!response.ok) return {
			ok: false,
			error: `Discord registration failed: ${response.status} ${await response.text()}`
		};
		const payload = await response.json().catch(() => []);
		return {
			ok: true,
			count: Array.isArray(payload) ? payload.length : DISCORD_SLASH_COMMANDS.length
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Network error registering commands"
		};
	}
}
var linkCache = /* @__PURE__ */ new Map();
var schemaReady$1 = null;
function ensureDiscordSchema() {
	schemaReady$1 ??= db.run(sql`CREATE TABLE IF NOT EXISTS discord_connections (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        discord_name TEXT,
        active_workspace_id TEXT,
        active_workspace_name TEXT,
        created_at TEXT,
        updated_at TEXT
      )`).then(() => void 0).catch(() => void 0);
	return schemaReady$1;
}
function remember(callerId, record) {
	linkCache.set(callerId, record);
}
function getDiscordActiveWorkspace(callerId) {
	const record = linkCache.get(callerId);
	if (!record?.activeWorkspaceId) return null;
	return {
		id: record.activeWorkspaceId,
		name: record.activeWorkspaceName ?? record.activeWorkspaceId
	};
}
async function setDiscordActiveWorkspace(callerId, workspace) {
	const existing = linkCache.get(callerId);
	if (!existing) return;
	const next = {
		...existing,
		activeWorkspaceId: workspace?.id ?? null,
		activeWorkspaceName: workspace?.name ?? null
	};
	remember(callerId, next);
	await ensureDiscordSchema();
	await db.update(discordConnections).set({
		activeWorkspaceId: next.activeWorkspaceId,
		activeWorkspaceName: next.activeWorkspaceName,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}).where(eq(discordConnections.id, callerId)).catch(() => void 0);
}
async function resolveActorForDiscordUser(callerId, callerName) {
	const cached = linkCache.get(callerId);
	if (cached) return {
		actor: { userId: cached.userId },
		isLinked: true
	};
	await ensureDiscordSchema();
	const row = (await db.select().from(discordConnections).where(eq(discordConnections.id, callerId)).limit(1).catch(() => [])).at(0);
	if (row?.userId) {
		remember(callerId, {
			userId: row.userId,
			discordName: row.discordName ?? callerName,
			activeWorkspaceId: row.activeWorkspaceId,
			activeWorkspaceName: row.activeWorkspaceName
		});
		return {
			actor: { userId: row.userId },
			isLinked: true
		};
	}
	const legacyUserId = (await db.select({ userId: oauthConsent.userId }).from(oauthConsent).where(and(eq(oauthConsent.clientId, "discord_account"), eq(oauthConsent.referenceId, callerId))).limit(1).catch(() => [])).at(0)?.userId;
	if (legacyUserId) {
		remember(callerId, {
			userId: legacyUserId,
			discordName: callerName,
			activeWorkspaceId: null,
			activeWorkspaceName: null
		});
		return {
			actor: { userId: legacyUserId },
			isLinked: true
		};
	}
	return {
		actor: { userId: callerId },
		isLinked: false
	};
}
async function linkDiscordUserAccount(callerId, userId, callerName) {
	const existing = linkCache.get(callerId);
	const now = (/* @__PURE__ */ new Date()).toISOString();
	remember(callerId, {
		userId,
		discordName: callerName,
		activeWorkspaceId: existing?.activeWorkspaceId ?? null,
		activeWorkspaceName: existing?.activeWorkspaceName ?? null
	});
	await ensureDiscordSchema();
	await db.insert(discordConnections).values({
		id: callerId,
		userId,
		discordName: callerName ?? null,
		createdAt: now,
		updatedAt: now
	}).onConflictDoUpdate({
		target: discordConnections.id,
		set: {
			userId,
			discordName: callerName ?? null,
			updatedAt: now
		}
	}).catch(() => void 0);
}
async function unlinkDiscordUserAccount(callerId) {
	linkCache.delete(callerId);
	await ensureDiscordSchema();
	await db.delete(discordConnections).where(eq(discordConnections.id, callerId)).catch(() => void 0);
}
function appOrigin() {
	return process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? "https://kylrix.space";
}
function errorText(error, fallback) {
	return error instanceof Error && error.message ? error.message : fallback;
}
function isGoalDone(status) {
	return status === "done" || status === "completed";
}
function extractTitleSnippet(content, maxLen = 60) {
	if (!content || !content.trim()) return "Quick Idea";
	let cleaned = (content.trim().split("\n").find((line) => line.trim().length > 0) ?? content).replace(/^```[a-z0-9_-]*\s*/i, "").replace(/^[#>\-*\d.\s]+/, "").replace(/[`*_~[\]()]/g, "").trim();
	if (!cleaned) cleaned = "Quick Idea";
	return cleaned.length <= maxLen ? cleaned : `${cleaned.slice(0, maxLen).trim()}...`;
}
function computeFuzzyMatchScore(itemTitle, itemContent, query, itemId) {
	const q = query.trim().toLowerCase();
	if (!q) return 0;
	const title = (itemTitle || "").trim().toLowerCase();
	const content = (itemContent || "").trim().toLowerCase();
	const idLower = (itemId || "").toLowerCase();
	if (idLower === q) return 1e3;
	if (idLower.includes(q) && q.length >= 4) return 800;
	if (title === q) return 600;
	if (title.startsWith(q)) return 400;
	if (title.includes(q)) return 300;
	const tokens = q.split(/[\s_\-/]+/).filter((token) => token.length > 1);
	if (tokens.length === 0) return 0;
	let score = 0;
	let allInTitle = true;
	let matchedTokens = 0;
	for (const token of tokens) if (title.includes(token)) {
		matchedTokens += 1;
		score += 50;
	} else {
		allInTitle = false;
		if (content.includes(token)) {
			matchedTokens += 1;
			score += 15;
		}
	}
	if (matchedTokens === 0) return 0;
	if (allInTitle && tokens.length > 1) score += 100;
	return score;
}
async function activeWorkspaceId(callerId) {
	return getDiscordActiveWorkspace(callerId)?.id ?? null;
}
async function listIdeasForDiscord(callerId, actor, limit) {
	const workspaceId = await activeWorkspaceId(callerId);
	return apiListIdeas(actor.userId, workspaceId ? {
		workspaceId,
		limit
	} : { limit });
}
async function listGoalsForDiscord(callerId, actor, limit) {
	const workspaceId = await activeWorkspaceId(callerId);
	return apiListGoals(actor.userId, workspaceId ? {
		workspaceId,
		limit
	} : { limit });
}
async function createIdeaForDiscord(callerId, actor, input) {
	const workspaceId = await activeWorkspaceId(callerId);
	return apiCreateIdea(actor.userId, {
		title: input.title,
		content: input.content,
		...workspaceId ? { workspaceId } : {}
	});
}
async function searchAndRankWorkspaceItems(callerId, actor, queryOrId, kindFilter) {
	const origin = appOrigin();
	const query = queryOrId.trim();
	if (!query) return { topMatches: [] };
	if (!/\s/.test(query)) {
		if (!kindFilter || kindFilter === "idea" || kindFilter === "note") try {
			const idea = await apiGetIdea(actor.userId, query);
			if (idea.id) return {
				exact: {
					id: idea.id,
					title: idea.title || "Untitled Idea",
					kind: "idea",
					kindTitle: "Idea",
					kindKey: "idea",
					emoji: { name: "💡" },
					emojiChar: "💡",
					shareUrl: `${origin}/idea/${encodeURIComponent(idea.id)}`,
					preview: idea.content ? idea.content.slice(0, 100) : void 0,
					score: 1e3
				},
				topMatches: []
			};
		} catch {}
		if (!kindFilter || kindFilter === "goal") try {
			const goal = await apiGetGoal(actor.userId, query);
			if (goal.id) return {
				exact: {
					id: goal.id,
					title: goal.title || "Goal",
					kind: "goal",
					kindTitle: "Goal",
					kindKey: "goal",
					emoji: { name: "🎯" },
					emojiChar: "🎯",
					shareUrl: `${origin}/goal/${encodeURIComponent(goal.id)}`,
					preview: goal.description ? goal.description.slice(0, 100) : void 0,
					score: 1e3
				},
				topMatches: []
			};
		} catch {}
		if (kindFilter === "vault" || kindFilter === "secret") return {
			exact: {
				id: query,
				title: "Vault Secret",
				kind: "vault",
				kindTitle: "Vault Secret",
				kindKey: "vault",
				emoji: { name: "🔐" },
				emojiChar: "🔐",
				shareUrl: "",
				score: 1e3
			},
			topMatches: []
		};
	}
	const fetchIdeas = !kindFilter || kindFilter === "idea" || kindFilter === "note";
	const fetchGoals = !kindFilter || kindFilter === "goal";
	const fetchWorkspaces = kindFilter === "workspace";
	const [ideas, goals, workspaces] = await Promise.all([
		fetchIdeas ? listIdeasForDiscord(callerId, actor, 40).catch(() => []) : Promise.resolve([]),
		fetchGoals ? listGoalsForDiscord(callerId, actor, 40).catch(() => []) : Promise.resolve([]),
		fetchWorkspaces ? apiListWorkspaces(actor.userId).then((rows) => rows.slice(0, 20)).catch(() => []) : Promise.resolve([])
	]);
	const candidates = [];
	for (const idea of ideas) {
		const score = computeFuzzyMatchScore(idea.title, idea.content, query, idea.id);
		if (score > 0) candidates.push({
			id: idea.id,
			title: idea.title || "Untitled Idea",
			kind: "idea",
			kindTitle: "Idea",
			kindKey: "idea",
			emoji: { name: "💡" },
			emojiChar: "💡",
			shareUrl: `${origin}/idea/${encodeURIComponent(idea.id)}`,
			preview: idea.content ? idea.content.slice(0, 100) : void 0,
			score
		});
	}
	for (const goal of goals) {
		const score = computeFuzzyMatchScore(goal.title, goal.description, query, goal.id);
		if (score > 0) {
			const done = isGoalDone(goal.status);
			candidates.push({
				id: goal.id,
				title: goal.title || "Goal",
				kind: "goal",
				kindTitle: "Goal",
				kindKey: "goal",
				emoji: { name: done ? "✅" : "🎯" },
				emojiChar: done ? "✅" : "🎯",
				shareUrl: `${origin}/goal/${encodeURIComponent(goal.id)}`,
				preview: goal.description ? goal.description.slice(0, 100) : void 0,
				score
			});
		}
	}
	for (const workspace of workspaces) {
		const score = computeFuzzyMatchScore(workspace.name, "", query, workspace.id);
		if (score > 0) candidates.push({
			id: workspace.id,
			title: workspace.name || "Workspace",
			kind: "workspace",
			kindTitle: "Workspace",
			kindKey: "workspace",
			emoji: { name: "📂" },
			emojiChar: "📂",
			shareUrl: `${origin}/workspace/${encodeURIComponent(workspace.id)}`,
			score
		});
	}
	candidates.sort((a, b) => b.score - a.score);
	if (candidates.length === 1) return {
		exact: candidates[0],
		topMatches: candidates
	};
	if (candidates.length > 0 && candidates[0].score >= 600 && candidates[0].score > (candidates[1]?.score ?? 0) + 150) return {
		exact: candidates[0],
		topMatches: candidates.slice(0, 3)
	};
	return { topMatches: candidates.slice(0, 3) };
}
async function resolveMessageForSave(payload, inputArg) {
	const botToken = process.env.DISCORD_BOT_TOKEN;
	const channelId = payload.channel_id;
	const messageText = (message) => message?.content || message?.attachments?.[0]?.url || "";
	if (inputArg && /https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/.test(inputArg)) {
		const match = inputArg.match(/channels\/(\d+)\/(\d+)\/(\d+)/);
		if (match?.[2] && match[3] && botToken) {
			const linkChannelId = match[2];
			try {
				const response = await fetch(`https://discord.com/api/v10/channels/${linkChannelId}/messages/${match[3]}`, { headers: { authorization: `Bot ${botToken}` } });
				if (response.ok) {
					const message = await response.json();
					const text = messageText(message);
					if (text) return {
						content: text,
						authorName: message.author?.username ?? "user",
						sourceDesc: `Linked message (<#${linkChannelId}>)`
					};
				}
			} catch {}
		}
	}
	if (inputArg && /^\d{17,20}$/.test(inputArg.trim()) && channelId && botToken) try {
		const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${inputArg.trim()}`, { headers: { authorization: `Bot ${botToken}` } });
		if (response.ok) {
			const message = await response.json();
			const text = messageText(message);
			if (text) return {
				content: text,
				authorName: message.author?.username ?? "user",
				sourceDesc: `Message by @${message.author?.username ?? "user"}`
			};
		}
	} catch {}
	if (inputArg && inputArg.trim()) return {
		content: inputArg.trim(),
		sourceDesc: "Direct text input"
	};
	const targetId = payload.data?.target_id;
	const resolvedMessages = payload.data?.resolved?.messages;
	if (targetId && resolvedMessages?.[targetId]) {
		const message = resolvedMessages[targetId];
		const text = messageText(message);
		if (text) return {
			content: text,
			authorName: message.author?.username ?? "user",
			sourceDesc: `Target message by @${message.author?.username ?? "user"}`
		};
	}
	if (resolvedMessages) {
		const first = Object.values(resolvedMessages)[0];
		const text = messageText(first);
		if (text) return {
			content: text,
			authorName: first.author?.username ?? "user",
			sourceDesc: `Referenced message by @${first.author?.username ?? "user"}`
		};
	}
	const referenced = payload.message?.referenced_message;
	if (referenced) {
		const text = messageText(referenced);
		if (text) return {
			content: text,
			authorName: referenced.author?.username ?? "user",
			sourceDesc: `Replied message by @${referenced.author?.username ?? "user"}`
		};
	}
	if (channelId && botToken) try {
		const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages?limit=10`, { headers: { authorization: `Bot ${botToken}` } });
		if (response.ok) {
			const messages = await response.json();
			const botId = process.env.DISCORD_APPLICATION_ID;
			const nonBot = messages.find((message) => !message.author?.bot && (!botId || message.author?.id !== botId));
			if (nonBot) {
				const target = nonBot.referenced_message ?? nonBot;
				const text = messageText(target);
				if (text) return {
					content: text,
					authorName: target.author?.username ?? "user",
					sourceDesc: nonBot.referenced_message ? `Replied message by @${target.author?.username ?? "user"}` : `Previous message by @${target.author?.username ?? "user"}`
				};
			}
			const previous = messages.find((message) => message.author?.id !== botId && (message.content || message.attachments && message.attachments.length > 0));
			if (previous) {
				const target = previous.referenced_message ?? previous;
				const text = messageText(target);
				if (text) return {
					content: text,
					authorName: target.author?.username ?? "user",
					sourceDesc: `Previous message by @${target.author?.username ?? "user"}`
				};
			}
		}
	} catch {}
	return null;
}
function buildDiscordSelectMenu() {
	return {
		type: 1,
		components: [{
			type: 3,
			custom_id: "kylrix_main_select",
			placeholder: "Select an option...",
			options: [
				{
					label: "Ideas",
					value: "val_ideas",
					description: "View and create ideas",
					emoji: { name: "💡" }
				},
				{
					label: "Goals",
					value: "val_goals",
					description: "Track goals and tasks",
					emoji: { name: "🎯" }
				},
				{
					label: "Workspaces",
					value: "val_workspaces",
					description: "View your workspaces",
					emoji: { name: "📂" }
				},
				{
					label: "Settings",
					value: "val_settings",
					description: "Account settings",
					emoji: { name: "⚙️" }
				},
				{
					label: "Pair Account",
					value: "val_pair",
					description: `Connect your ${BRAND} account`,
					emoji: { name: "🔗" }
				},
				{
					label: "Main Dashboard",
					value: "val_main",
					description: "Return to dashboard",
					emoji: { name: "🏠" }
				}
			]
		}]
	};
}
function buildDiscordButtonRow(isLinked = false) {
	return {
		type: 1,
		components: [
			{
				type: 2,
				style: 1,
				label: "Ideas",
				custom_id: "btn_ideas",
				emoji: { name: "💡" }
			},
			{
				type: 2,
				style: 1,
				label: "Goals",
				custom_id: "btn_goals",
				emoji: { name: "🎯" }
			},
			{
				type: 2,
				style: 1,
				label: "Workspaces",
				custom_id: "btn_workspaces",
				emoji: { name: "📂" }
			},
			{
				type: 2,
				style: 2,
				label: "Settings",
				custom_id: "btn_settings",
				emoji: { name: "⚙️" }
			},
			isLinked ? {
				type: 2,
				style: 5,
				label: "Open App",
				url: `${appOrigin()}/app`
			} : {
				type: 2,
				style: 1,
				label: "Pair Account",
				custom_id: "btn_pair",
				emoji: { name: "🔗" }
			}
		]
	};
}
function buildMainDashboardEmbed(callerName, isLinked = false) {
	return {
		embeds: [{
			title: `⚡ ${BRAND} Workspace Dashboard`,
			description: `Welcome, **${callerName}**!\n\n• **💡 Ideas:** \`/idea\`, \`/ideas\`, \`/save\`
• **🎯 Goals:** \`/goal\`, \`/goals\`, \`/goal_done\`
• **🔗 Share:** \`/share\`
• **🔍 Search:** \`/search\`
• **📂 Workspaces:** \`/workspaces\`
• **⚙️ Account:** \`/pair\`, \`/whoami\`

` + (isLinked ? "🟢 **Account Connected**" : `💡 Type \`/pair\` to connect your ${BRAND} account.`),
			color: 6514417
		}],
		components: [buildDiscordSelectMenu(), buildDiscordButtonRow(isLinked)]
	};
}
function buildIdeasEmbed(ideas, isLinked = true) {
	const fields = ideas.length > 0 ? ideas.map((idea, index) => ({
		name: `${index + 1}. ${idea.title || "Untitled"}`,
		value: `> ${idea.content ? idea.content.replace(/\n/g, " ").slice(0, 80) : "*(No content)*"}`,
		inline: false
	})) : [{
		name: "No Ideas Found",
		value: isLinked ? "Create your first idea using `/idea title: ...`" : "Create an idea with `/idea` or connect your account with `/pair`.",
		inline: false
	}];
	const components = [buildDiscordSelectMenu()];
	if (ideas.length > 0) {
		const buttons = [];
		ideas.slice(0, 2).forEach((idea, index) => {
			buttons.push({
				type: 2,
				style: 2,
				label: `Read #${index + 1}`,
				custom_id: `read_idea:${idea.id}`,
				emoji: { name: "📖" }
			});
			buttons.push({
				type: 2,
				style: 4,
				label: `Delete #${index + 1}`,
				custom_id: `del_idea:${idea.id}`,
				emoji: { name: "🗑️" }
			});
		});
		components.push({
			type: 1,
			components: buttons.slice(0, 5)
		});
	}
	components.push({
		type: 1,
		components: [
			{
				type: 2,
				style: 1,
				label: "Refresh",
				custom_id: "btn_ideas",
				emoji: { name: "🔄" }
			},
			{
				type: 2,
				style: 2,
				label: "Home",
				custom_id: "btn_main",
				emoji: { name: "🏠" }
			},
			{
				type: 2,
				style: 5,
				label: "Open in App",
				url: `${appOrigin()}/ideas`
			}
		]
	});
	return {
		embeds: [{
			title: "💡 Ideas",
			description: isLinked ? "Your recent ideas:" : `💡 *Guest mode.* Use \`/pair\` to connect your ${BRAND} account.\n\nYour ideas:`,
			color: 6514417,
			fields
		}],
		components
	};
}
function buildGoalsEmbed(goals, isLinked = true) {
	const fields = goals.length > 0 ? goals.map((goal, index) => {
		const done = isGoalDone(goal.status);
		return {
			name: `${done ? "✅" : "⏳"} ${index + 1}. ${goal.title || "Goal"}`,
			value: done ? "Completed" : "In progress",
			inline: false
		};
	}) : [{
		name: "No Goals Found",
		value: isLinked ? "Create a new goal using `/goal title: ...`" : "Create a goal with `/goal` or connect your account with `/pair`.",
		inline: false
	}];
	const components = [buildDiscordSelectMenu()];
	if (goals.length > 0) {
		const buttons = [];
		goals.slice(0, 2).forEach((goal, index) => {
			if (!isGoalDone(goal.status)) buttons.push({
				type: 2,
				style: 3,
				label: `Complete #${index + 1}`,
				custom_id: `done_goal:${goal.id}`,
				emoji: { name: "✅" }
			});
			buttons.push({
				type: 2,
				style: 4,
				label: `Delete #${index + 1}`,
				custom_id: `del_goal:${goal.id}`,
				emoji: { name: "🗑️" }
			});
		});
		if (buttons.length > 0) components.push({
			type: 1,
			components: buttons.slice(0, 5)
		});
	}
	components.push({
		type: 1,
		components: [
			{
				type: 2,
				style: 1,
				label: "Refresh",
				custom_id: "btn_goals",
				emoji: { name: "🔄" }
			},
			{
				type: 2,
				style: 2,
				label: "Home",
				custom_id: "btn_main",
				emoji: { name: "🏠" }
			},
			{
				type: 2,
				style: 5,
				label: "Open in App",
				url: `${appOrigin()}/goals`
			}
		]
	});
	return {
		embeds: [{
			title: "🎯 Goals",
			description: isLinked ? "Your recent goals:" : `💡 *Guest mode.* Use \`/pair\` to connect your ${BRAND} account.\n\nYour goals:`,
			color: 6514417,
			fields
		}],
		components
	};
}
function buildWorkspacesEmbed(workspaces, activeWsId) {
	const fields = workspaces.length > 0 ? workspaces.map((workspace, index) => ({
		name: `${index + 1}. 📂 ${workspace.name || "Workspace"} ${activeWsId === workspace.id ? "🟢 [ACTIVE]" : ""}`,
		value: `ID: \`${workspace.id}\``,
		inline: false
	})) : [{
		name: "Personal Workspace",
		value: "You are currently in your Personal Virtual Workspace.",
		inline: false
	}];
	const selectOptions = [{
		label: "Personal Workspace (Default)",
		value: "ws_switch:personal",
		description: "Switch to personal virtual workspace",
		default: !activeWsId || activeWsId === "personal"
	}, ...workspaces.slice(0, 24).map((workspace) => ({
		label: (workspace.name || "Workspace").slice(0, 50),
		value: `ws_switch:${workspace.id}`,
		description: `ID: ${workspace.id}`.slice(0, 50),
		default: activeWsId === workspace.id
	}))];
	return {
		embeds: [{
			title: "📂 Workspaces Manager",
			description: `Active Workspace: **${activeWsId && activeWsId !== "personal" ? workspaces.find((workspace) => workspace.id === activeWsId)?.name || activeWsId : "Personal Workspace"}** 🟢\nSelect below to switch active workspace, or use \`/workspaces action:create\` / \`/workspaces action:delete\`.`,
			color: 6514417,
			fields
		}],
		components: [{
			type: 1,
			components: [{
				type: 3,
				custom_id: "select_switch_workspace",
				placeholder: "🔄 Switch Active Workspace...",
				options: selectOptions
			}]
		}, {
			type: 1,
			components: [
				{
					type: 2,
					style: 1,
					label: "Refresh",
					custom_id: "btn_workspaces",
					emoji: { name: "🔄" }
				},
				{
					type: 2,
					style: 2,
					label: "Main Menu",
					custom_id: "btn_main",
					emoji: { name: "🏠" }
				},
				{
					type: 2,
					style: 5,
					label: "Open App",
					url: `${appOrigin()}/app`
				}
			]
		}]
	};
}
function buildSettingsEmbed(profile, billing, callerName, isLinked = false) {
	const tier = billing?.tier ?? profile?.tier ?? "FREE";
	return {
		embeds: [{
			title: "⚙️ Account Settings",
			description: `Settings for **${callerName}**:`,
			color: 1096065,
			fields: [{
				name: "Plan",
				value: tier,
				inline: true
			}, {
				name: "Status",
				value: isLinked ? "🟢 Connected" : "Not linked (use `/pair`)",
				inline: true
			}]
		}],
		components: [buildDiscordSelectMenu(), {
			type: 1,
			components: [
				isLinked ? {
					type: 2,
					style: 4,
					label: "Disconnect",
					custom_id: "btn_unlink",
					emoji: { name: "🔌" }
				} : {
					type: 2,
					style: 1,
					label: "Connect",
					custom_id: "btn_pair",
					emoji: { name: "🔗" }
				},
				{
					type: 2,
					style: 2,
					label: "Home",
					custom_id: "btn_main",
					emoji: { name: "🏠" }
				},
				{
					type: 2,
					style: 5,
					label: "Open App",
					url: `${appOrigin()}/app`
				}
			]
		}]
	};
}
async function buildPairingEmbed(callerName, callerId) {
	const session = await requestPairing({
		clientName: `Discord (${callerName})`,
		clientType: "discord",
		requestedScopes: ["*"],
		pairingMetadata: {
			discordUserId: callerId,
			callerName
		}
	}, appOrigin());
	return {
		embeds: [{
			title: `🔗 Pair ${BRAND} Account`,
			description: `Link your Discord account to ${BRAND}:\n\n1. Click **Authorize in Browser** below
2. Confirm this code: **\`${session.userCode}\`**\n3. Click **Check Status** to finish!`,
			color: 6514417,
			fields: [{
				name: "Pairing Code",
				value: `\`${session.userCode}\``,
				inline: true
			}, {
				name: "Expires In",
				value: "15 min",
				inline: true
			}]
		}],
		components: [{
			type: 1,
			components: [
				{
					type: 2,
					style: 5,
					label: "Authorize in Browser",
					url: session.verificationUriComplete
				},
				{
					type: 2,
					style: 1,
					label: "Check Status",
					custom_id: `check_pair:${session.deviceCode}`,
					emoji: { name: "🔄" }
				},
				{
					type: 2,
					style: 2,
					label: "Home",
					custom_id: "btn_main",
					emoji: { name: "🏠" }
				}
			]
		}]
	};
}
function json$2(body, status = 200, headers) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json",
			...headers
		}
	});
}
function ephemeralResponder(isExistingEphemeral) {
	return (body) => {
		if (body.type !== 4 && body.type !== 7) return json$2(body);
		const data = {
			...body.data ?? {},
			flags: (body.data?.flags ?? 0) | 64
		};
		const type = body.type === 7 && !isExistingEphemeral ? 4 : body.type;
		return json$2({
			...body,
			type,
			data
		});
	};
}
var DASHBOARD = (callerName, isLinked) => ({
	type: 7,
	data: buildMainDashboardEmbed(callerName, isLinked)
});
var NOT_LINKED_IDEAS = `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to view your ideas.`;
var NOT_LINKED_GOALS = `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to view your goals.`;
var NOT_LINKED_WORKSPACES = `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to view or manage workspaces.`;
async function handleComponent(payload, actor, callerId, callerName, isLinked) {
	const customId = payload.data?.custom_id ?? "";
	const selectedValue = payload.data?.values?.[0] ?? "";
	if (customId === "btn_main" || selectedValue === "val_main") return DASHBOARD(callerName, isLinked);
	if (customId === "btn_notes" || customId === "btn_ideas" || selectedValue === "val_notes" || selectedValue === "val_ideas") {
		if (!isLinked) return {
			type: 4,
			data: { content: NOT_LINKED_IDEAS }
		};
		return {
			type: 7,
			data: buildIdeasEmbed(await listIdeasForDiscord(callerId, actor, 25).catch(() => []), isLinked)
		};
	}
	if (customId === "btn_goals" || selectedValue === "val_goals") {
		if (!isLinked) return {
			type: 4,
			data: { content: NOT_LINKED_GOALS }
		};
		return {
			type: 7,
			data: buildGoalsEmbed(await listGoalsForDiscord(callerId, actor, 25).catch(() => []), isLinked)
		};
	}
	if (customId === "btn_workspaces" || selectedValue === "val_workspaces" || customId === "select_switch_workspace" || selectedValue.startsWith("ws_switch:") || customId.startsWith("ws_switch:")) {
		let activeWs = getDiscordActiveWorkspace(callerId);
		const chosen = selectedValue.startsWith("ws_switch:") ? selectedValue.replace("ws_switch:", "") : customId.startsWith("ws_switch:") ? customId.replace("ws_switch:", "") : null;
		const workspaces = await apiListWorkspaces(actor.userId).then((rows) => rows.slice(0, 20)).catch(() => []);
		if (chosen) {
			if (chosen === "personal" || chosen === "default") {
				await setDiscordActiveWorkspace(callerId, null);
				activeWs = null;
			} else {
				const match = workspaces.find((workspace) => workspace.id === chosen || workspace.name && workspace.name.toLowerCase() === chosen.toLowerCase());
				if (match) {
					activeWs = {
						id: match.id,
						name: match.name || match.id
					};
					await setDiscordActiveWorkspace(callerId, activeWs);
				}
			}
		}
		return {
			type: 7,
			data: buildWorkspacesEmbed(workspaces, activeWs?.id)
		};
	}
	if (customId === "btn_settings" || selectedValue === "val_settings") {
		const [profile, billing] = await Promise.all([apiProfile(actor.userId).catch(() => null), apiBillingStatus(actor.userId).catch(() => null)]);
		return {
			type: 7,
			data: buildSettingsEmbed(profile, billing, callerName, isLinked)
		};
	}
	if (customId === "btn_pair" || selectedValue === "val_pair") try {
		return {
			type: 7,
			data: await buildPairingEmbed(callerName, callerId)
		};
	} catch (error) {
		return {
			type: 7,
			data: { content: `❌ Pairing request failed: ${errorText(error, "Error")}` }
		};
	}
	if (customId === "btn_unlink") {
		await unlinkDiscordUserAccount(callerId);
		return {
			type: 7,
			data: buildMainDashboardEmbed(callerName, false)
		};
	}
	if (customId.startsWith("read_idea:") || customId.startsWith("read_note:")) {
		const ideaId = customId.replace(/^(read_idea:|read_note:)/, "");
		try {
			const idea = await apiGetIdea(actor.userId, ideaId);
			return {
				type: 7,
				data: {
					embeds: [{
						title: `💡 ${idea.title || "Untitled Idea"}`,
						description: idea.content ? idea.content : "*(No content)*",
						color: 0xec4899
					}],
					components: [{
						type: 1,
						components: [
							{
								type: 2,
								style: 1,
								label: "Share Link",
								custom_id: `share_pick:idea:${idea.id}`,
								emoji: { name: "🔗" }
							},
							{
								type: 2,
								style: 4,
								label: "Delete Idea",
								custom_id: `del_idea:${idea.id}`,
								emoji: { name: "🗑️" }
							},
							{
								type: 2,
								style: 2,
								label: "All Ideas",
								custom_id: "btn_ideas",
								emoji: { name: "💡" }
							},
							{
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}
						]
					}]
				}
			};
		} catch (error) {
			return {
				type: 7,
				data: { content: `❌ Could not read idea: ${errorText(error, "Idea not found")}` }
			};
		}
	}
	if (customId.startsWith("del_idea:") || customId.startsWith("del_note:")) {
		const ideaId = customId.replace(/^(del_idea:|del_note:)/, "");
		try {
			await apiDeleteIdea(actor.userId, ideaId);
			return {
				type: 7,
				data: {
					embeds: [{
						title: "🗑️ Idea Deleted",
						description: "The idea was removed.",
						color: 0xef4444
					}],
					components: [{
						type: 1,
						components: [{
							type: 2,
							style: 1,
							label: "Back to Ideas",
							custom_id: "btn_ideas",
							emoji: { name: "💡" }
						}, {
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}]
					}]
				}
			};
		} catch (error) {
			return {
				type: 7,
				data: { content: `❌ Idea deletion failed: ${errorText(error, "Error")}` }
			};
		}
	}
	if (customId.startsWith("done_goal:")) {
		const goalId = customId.replace("done_goal:", "");
		try {
			return {
				type: 7,
				data: {
					embeds: [{
						title: "✅ Goal Completed!",
						description: `**${(await apiUpdateGoal(actor.userId, goalId, { status: "done" })).title || "Goal"}** marked as completed.`,
						color: 1096065
					}],
					components: [{
						type: 1,
						components: [{
							type: 2,
							style: 1,
							label: "Back to Goals",
							custom_id: "btn_goals",
							emoji: { name: "🎯" }
						}, {
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}]
					}]
				}
			};
		} catch (error) {
			return {
				type: 7,
				data: { content: `❌ Update failed: ${errorText(error, "Error")}` }
			};
		}
	}
	if (customId.startsWith("del_goal:")) {
		const goalId = customId.replace("del_goal:", "");
		try {
			await apiDeleteGoal(actor.userId, goalId);
			return {
				type: 7,
				data: {
					embeds: [{
						title: "🗑️ Goal Deleted",
						description: "The goal was removed.",
						color: 0xef4444
					}],
					components: [{
						type: 1,
						components: [{
							type: 2,
							style: 1,
							label: "Back to Goals",
							custom_id: "btn_goals",
							emoji: { name: "🎯" }
						}, {
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}]
					}]
				}
			};
		} catch (error) {
			return {
				type: 7,
				data: { content: `❌ Goal deletion failed: ${errorText(error, "Error")}` }
			};
		}
	}
	if (customId === "kylrix_search_select" || selectedValue.startsWith("search_pick_")) {
		if (selectedValue.startsWith("search_pick_idea:") || selectedValue.startsWith("search_pick_note:")) {
			const ideaId = selectedValue.replace(/^(search_pick_idea:|search_pick_note:)/, "");
			try {
				const idea = await apiGetIdea(actor.userId, ideaId);
				return {
					type: 7,
					data: {
						embeds: [{
							title: `💡 ${idea.title || "Untitled Idea"}`,
							description: idea.content ? idea.content : "*(No content)*",
							color: 0xec4899
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 5,
									label: "Open in Web",
									url: `${appOrigin()}/idea/${idea.id}`
								},
								{
									type: 2,
									style: 1,
									label: "Share Link",
									custom_id: `share_pick:idea:${idea.id}`,
									emoji: { name: "🔗" }
								},
								{
									type: 2,
									style: 4,
									label: "Delete Idea",
									custom_id: `del_idea:${idea.id}`,
									emoji: { name: "🗑️" }
								},
								{
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 7,
					data: { content: `❌ Idea not found or inaccessible: ${errorText(error, "Error")}` }
				};
			}
		}
		if (selectedValue.startsWith("search_pick_goal:")) {
			const goalId = selectedValue.replace("search_pick_goal:", "");
			try {
				const goal = await apiGetGoal(actor.userId, goalId);
				const done = isGoalDone(goal.status);
				return {
					type: 7,
					data: {
						embeds: [{
							title: `${done ? "✅" : "🎯"} ${goal.title || "Goal"}`,
							description: goal.description ? goal.description : "*(No description)*",
							color: done ? 1096065 : 0xa855f7,
							fields: [{
								name: "Status",
								value: done ? "Completed" : "In progress",
								inline: true
							}]
						}],
						components: [{
							type: 1,
							components: [
								done ? {
									type: 2,
									style: 1,
									label: "All Goals",
									custom_id: "btn_goals",
									emoji: { name: "🎯" }
								} : {
									type: 2,
									style: 3,
									label: "Mark Done",
									custom_id: `done_goal:${goal.id}`,
									emoji: { name: "✅" }
								},
								{
									type: 2,
									style: 5,
									label: "Open in Web",
									url: `${appOrigin()}/goal/${goal.id}`
								},
								{
									type: 2,
									style: 4,
									label: "Delete Goal",
									custom_id: `del_goal:${goal.id}`,
									emoji: { name: "🗑️" }
								},
								{
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 7,
					data: { content: `❌ Goal not found or inaccessible: ${errorText(error, "Error")}` }
				};
			}
		}
	}
	if (customId.startsWith("check_pair:")) {
		const deviceCode = customId.replace("check_pair:", "");
		try {
			const exchange = await peekPairingStatus(deviceCode);
			if (exchange.status === "approved" && exchange.userId) {
				await linkDiscordUserAccount(callerId, exchange.userId, callerName);
				return {
					type: 7,
					data: {
						embeds: [{
							title: "🎉 Account Successfully Paired!",
							description: `Your Discord account is now linked to ${BRAND} account **\`${exchange.userId}\`**.\n\nYou can now access your ideas, goals, and workspaces directly from Discord!`,
							color: 1096065
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 1,
									label: "View Ideas",
									custom_id: "btn_ideas",
									emoji: { name: "💡" }
								},
								{
									type: 2,
									style: 1,
									label: "View Goals",
									custom_id: "btn_goals",
									emoji: { name: "🎯" }
								},
								{
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}
							]
						}]
					}
				};
			}
			if (exchange.status === "pending") return {
				type: 7,
				data: {
					embeds: [{
						title: "⏳ Waiting for Browser Approval",
						description: `Authorization is pending in your browser.

Please approve the request on the ${BRAND} page, then tap **Check Status** again.`,
						color: 0xf59e0b
					}],
					components: [{
						type: 1,
						components: [{
							type: 2,
							style: 1,
							label: "Check Status Again",
							custom_id: `check_pair:${deviceCode}`,
							emoji: { name: "🔄" }
						}, {
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}]
					}]
				}
			};
			return {
				type: 7,
				data: {
					embeds: [{
						title: "❌ Pairing Session Expired",
						description: "This pairing session has expired or was denied. Use `/pair` to start a fresh pairing request.",
						color: 0xef4444
					}],
					components: [{
						type: 1,
						components: [{
							type: 2,
							style: 1,
							label: "New Pairing",
							custom_id: "btn_pair",
							emoji: { name: "🔗" }
						}, {
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}]
					}]
				}
			};
		} catch (error) {
			return {
				type: 7,
				data: { content: `❌ Pairing check error: ${errorText(error, "Error")}` }
			};
		}
	}
	if (customId.startsWith("share_pick:")) {
		const parts = customId.split(":");
		const pickKind = parts[1] ?? "idea";
		const pickId = parts[2] ?? "";
		if (pickKind === "vault") return {
			type: 4,
			data: { content: "🔐 Vault links must be copied from the vault in the Kylrix app so the decryption key is included. Open **Vault**, tap the item, then use **Copy Public Link**." }
		};
		let sharePath = `/idea/${encodeURIComponent(pickId)}`;
		let kindTitle = "Idea";
		if (pickKind === "goal") {
			sharePath = `/goal/${encodeURIComponent(pickId)}`;
			kindTitle = "Goal";
		} else if (pickKind === "workspace") {
			sharePath = `/workspace/${encodeURIComponent(pickId)}`;
			kindTitle = "Workspace";
		}
		const shareUrl = `${appOrigin()}${sharePath}`;
		return {
			type: 7,
			data: {
				embeds: [{
					title: `🔗 Share Link: ${kindTitle}`,
					description: `Here is the link for your **${kindTitle}**:\n\n👉 **[${shareUrl}](${shareUrl})**`,
					color: 440020
				}],
				components: [{
					type: 1,
					components: [
						{
							type: 2,
							style: 5,
							label: "Open Link",
							url: shareUrl
						},
						{
							type: 2,
							style: 1,
							label: "All Ideas",
							custom_id: "btn_ideas",
							emoji: { name: "💡" }
						},
						{
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}
					]
				}]
			}
		};
	}
	return DASHBOARD(callerName, isLinked);
}
async function handleCommand(payload, actor, callerId, callerName, isLinked) {
	const commandName = payload.data?.name ?? "";
	const commandType = payload.data?.type ?? 1;
	const options = payload.data?.options ?? [];
	const getOption = (name) => options.find((option) => option.name === name)?.value;
	if (commandType === 3 || commandName === "Save as Idea" || commandName === "save_as_idea" || commandName === "Save & Share" || commandName === "save_and_share") {
		const isShareMode = commandName === "Save & Share" || commandName === "save_and_share";
		const targetId = payload.data?.target_id;
		const targetMessage = targetId ? payload.data?.resolved?.messages?.[targetId] : void 0;
		const rawContent = targetMessage?.content || targetMessage?.attachments?.[0]?.url || "";
		if (!rawContent) return {
			type: 4,
			data: { content: "❌ Target message contains no text or attachments to save." }
		};
		const title = extractTitleSnippet(rawContent);
		try {
			const idea = await createIdeaForDiscord(callerId, actor, {
				title,
				content: rawContent
			});
			const shareUrl = `${appOrigin()}/idea/${encodeURIComponent(idea.id)}`;
			return {
				type: 4,
				data: {
					embeds: [{
						title: isShareMode ? `🔗 Idea Saved & Shared: ${idea.title}` : `💡 Idea Saved from Message: ${idea.title}`,
						description: isShareMode ? `👉 **[${shareUrl}](${shareUrl})**\n\n` + (rawContent.length > 250 ? `> ${rawContent.slice(0, 250)}...` : `> ${rawContent}`) : rawContent.length > 300 ? `${rawContent.slice(0, 300)}...` : `> ${rawContent}`,
						color: isShareMode ? 440020 : 1096065
					}],
					components: [{
						type: 1,
						components: [
							{
								type: 2,
								style: 5,
								label: "Open in Web",
								url: shareUrl
							},
							{
								type: 2,
								style: 1,
								label: "Share Link",
								custom_id: `share_pick:idea:${idea.id}`,
								emoji: { name: "🔗" }
							},
							{
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}
						]
					}]
				}
			};
		} catch (error) {
			return {
				type: 4,
				data: { content: `❌ Could not save message as idea: ${errorText(error, "Error")}` }
			};
		}
	}
	switch (commandName) {
		case "menu": return {
			type: 4,
			data: buildMainDashboardEmbed(callerName, isLinked)
		};
		case "notes":
		case "ideas":
			if (!isLinked) return {
				type: 4,
				data: { content: NOT_LINKED_IDEAS }
			};
			return {
				type: 4,
				data: buildIdeasEmbed(await listIdeasForDiscord(callerId, actor, 25).catch(() => []), isLinked)
			};
		case "note":
		case "idea": {
			if (!isLinked) return {
				type: 4,
				data: { content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to create ideas.` }
			};
			const title = String(getOption("title") ?? "Quick Idea");
			const content = String(getOption("content") ?? "");
			try {
				const idea = await createIdeaForDiscord(callerId, actor, {
					title,
					content
				});
				return {
					type: 4,
					data: {
						embeds: [{
							title: `💡 Idea: ${idea.title}`,
							description: content ? `> ${content.slice(0, 200)}` : "*(No content)*",
							color: 0xec4899
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 5,
									label: "Open in Web",
									url: `${appOrigin()}/idea/${idea.id}`
								},
								{
									type: 2,
									style: 1,
									label: "Share Link",
									custom_id: `share_pick:idea:${idea.id}`,
									emoji: { name: "🔗" }
								},
								{
									type: 2,
									style: 2,
									label: "All Ideas",
									custom_id: "btn_ideas",
									emoji: { name: "💡" }
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Idea creation failed: ${errorText(error, "Error")}` }
				};
			}
		}
		case "save": {
			const inputArg = String(getOption("message") ?? getOption("content") ?? getOption("text") ?? "").trim();
			const customTitle = String(getOption("title") ?? "").trim();
			const resolved = await resolveMessageForSave(payload, inputArg);
			if (!resolved?.content) return {
				type: 4,
				data: { content: "❌ Could not find a message to save as an idea.\n\n**How to use `/save`:**\n• Run `/save` directly after a message in the channel\n• Reply to a message and invoke `/save`\n• Pass text or a message link: `/save message: <text or link>`" }
			};
			const rawContent = resolved.content;
			const title = customTitle || extractTitleSnippet(rawContent);
			try {
				const idea = await createIdeaForDiscord(callerId, actor, {
					title,
					content: rawContent
				});
				return {
					type: 4,
					data: {
						embeds: [{
							title: `💡 Idea Saved: ${idea.title}`,
							description: rawContent.length > 250 ? `> ${rawContent.slice(0, 250)}...` : `> ${rawContent}`,
							color: 1096065,
							fields: [{
								name: "Author",
								value: resolved.authorName ? `@${resolved.authorName}` : callerName,
								inline: true
							}, {
								name: "Source",
								value: resolved.sourceDesc,
								inline: true
							}]
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 5,
									label: "Open in Web",
									url: `${appOrigin()}/idea/${idea.id}`
								},
								{
									type: 2,
									style: 1,
									label: "Share Link",
									custom_id: `share_pick:idea:${idea.id}`,
									emoji: { name: "🔗" }
								},
								{
									type: 2,
									style: 2,
									label: "All Ideas",
									custom_id: "btn_ideas",
									emoji: { name: "💡" }
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Idea save failed: ${errorText(error, "Error")}` }
				};
			}
		}
		case "note_read":
		case "idea_read": {
			const id = String(getOption("id") ?? "").trim();
			if (!id) return {
				type: 4,
				data: { content: "❌ Idea title or ID is required: `/idea_read id: <title>`" }
			};
			try {
				const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, "idea");
				if (resolved.exact) {
					const idea = await apiGetIdea(actor.userId, resolved.exact.id);
					return {
						type: 4,
						data: {
							embeds: [{
								title: `💡 ${idea.title || "Untitled Idea"}`,
								description: idea.content ? idea.content : "*(No content)*",
								color: 0xec4899
							}],
							components: [{
								type: 1,
								components: [
									{
										type: 2,
										style: 5,
										label: "Open in Web",
										url: `${appOrigin()}/idea/${idea.id}`
									},
									{
										type: 2,
										style: 1,
										label: "Share Link",
										custom_id: `share_pick:idea:${idea.id}`,
										emoji: { name: "🔗" }
									},
									{
										type: 2,
										style: 4,
										label: "Delete Idea",
										custom_id: `del_idea:${idea.id}`,
										emoji: { name: "🗑️" }
									},
									{
										type: 2,
										style: 2,
										label: "All Ideas",
										custom_id: "btn_ideas",
										emoji: { name: "💡" }
									}
								]
							}]
						}
					};
				}
				if (resolved.topMatches.length > 0) return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 Close Matches for "${id}"`,
							description: "Select which idea to open:",
							color: 0xec4899,
							fields: resolved.topMatches.map((match, index) => ({
								name: `${index + 1}. 💡 ${match.title}`,
								value: match.preview ? `> ${match.preview.slice(0, 80)}` : "*(No content)*",
								inline: false
							}))
						}],
						components: [{
							type: 1,
							components: resolved.topMatches.map((match) => ({
								type: 2,
								style: 1,
								label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
								custom_id: `read_idea:${match.id}`,
								emoji: { name: "📖" }
							}))
						}, {
							type: 1,
							components: [{
								type: 2,
								style: 1,
								label: "All Ideas",
								custom_id: "btn_ideas",
								emoji: { name: "💡" }
							}, {
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}]
						}]
					}
				};
				return {
					type: 4,
					data: { content: `❌ No ideas found matching "${id}". Use \`/ideas\` to see recent ideas.` }
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Could not read idea: ${errorText(error, "Idea not found")}` }
				};
			}
		}
		case "note_delete":
		case "idea_delete": {
			const id = String(getOption("id") ?? "").trim();
			if (!id) return {
				type: 4,
				data: { content: "❌ Idea title or ID is required: `/idea_delete id: <title>`" }
			};
			try {
				const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, "idea");
				if (resolved.exact) {
					await apiDeleteIdea(actor.userId, resolved.exact.id);
					return {
						type: 4,
						data: {
							embeds: [{
								title: "🗑️ Idea Deleted",
								description: `**${resolved.exact.title}** was removed.`,
								color: 0xef4444
							}],
							components: [{
								type: 1,
								components: [{
									type: 2,
									style: 1,
									label: "Back to Ideas",
									custom_id: "btn_ideas",
									emoji: { name: "💡" }
								}, {
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}]
							}]
						}
					};
				}
				if (resolved.topMatches.length > 0) return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 Close Matches to Delete for "${id}"`,
							description: "Select which idea to delete:",
							color: 0xef4444,
							fields: resolved.topMatches.map((match, index) => ({
								name: `${index + 1}. 💡 ${match.title}`,
								value: match.preview ? `> ${match.preview.slice(0, 80)}` : "*(No content)*",
								inline: false
							}))
						}],
						components: [{
							type: 1,
							components: resolved.topMatches.map((match) => ({
								type: 2,
								style: 4,
								label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
								custom_id: `del_idea:${match.id}`,
								emoji: { name: "🗑️" }
							}))
						}, {
							type: 1,
							components: [{
								type: 2,
								style: 1,
								label: "Back to Ideas",
								custom_id: "btn_ideas",
								emoji: { name: "💡" }
							}, {
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}]
						}]
					}
				};
				return {
					type: 4,
					data: { content: `❌ No ideas found matching "${id}" to delete.` }
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Idea deletion failed: ${errorText(error, "Error")}` }
				};
			}
		}
		case "goals":
			if (!isLinked) return {
				type: 4,
				data: { content: NOT_LINKED_GOALS }
			};
			return {
				type: 4,
				data: buildGoalsEmbed(await listGoalsForDiscord(callerId, actor, 6).catch(() => []), isLinked)
			};
		case "goal": {
			if (!isLinked) return {
				type: 4,
				data: { content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to create goals.` }
			};
			const title = String(getOption("title") ?? "New Goal");
			const workspaceId = await activeWorkspaceId(callerId);
			try {
				const goal = await apiCreateGoal(actor.userId, {
					title,
					status: "todo",
					...workspaceId ? { workspaceId } : {}
				});
				const activeWs = getDiscordActiveWorkspace(callerId);
				return {
					type: 4,
					data: {
						embeds: [{
							title: `🎯 Goal: ${goal.title}`,
							description: activeWs ? `Goal added to workspace **${activeWs.name}**.` : "Goal added to your list.",
							color: 0xa855f7
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 3,
									label: "Mark Done",
									custom_id: `done_goal:${goal.id}`,
									emoji: { name: "✅" }
								},
								{
									type: 2,
									style: 5,
									label: "Open in Web",
									url: `${appOrigin()}/goal/${goal.id}`
								},
								{
									type: 2,
									style: 1,
									label: "View All Goals",
									custom_id: "btn_goals",
									emoji: { name: "🎯" }
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Goal creation failed: ${errorText(error, "Error")}` }
				};
			}
		}
		case "goal_done": {
			const id = String(getOption("id") ?? "").trim();
			if (!id) return {
				type: 4,
				data: { content: "❌ Goal title or ID is required: `/goal_done id: <title>`" }
			};
			try {
				const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, "goal");
				if (resolved.exact) return {
					type: 4,
					data: {
						embeds: [{
							title: "✅ Goal Completed!",
							description: `**${(await apiUpdateGoal(actor.userId, resolved.exact.id, { status: "done" })).title || "Goal"}** marked as completed.`,
							color: 1096065
						}],
						components: [{
							type: 1,
							components: [{
								type: 2,
								style: 1,
								label: "Back to Goals",
								custom_id: "btn_goals",
								emoji: { name: "🎯" }
							}, {
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}]
						}]
					}
				};
				if (resolved.topMatches.length > 0) return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 Close Matches for "${id}"`,
							description: "Select which goal to mark completed:",
							color: 1096065,
							fields: resolved.topMatches.map((match, index) => ({
								name: `${index + 1}. 🎯 ${match.title}`,
								value: match.preview ? `> ${match.preview.slice(0, 80)}` : "*(No description)*",
								inline: false
							}))
						}],
						components: [{
							type: 1,
							components: resolved.topMatches.map((match) => ({
								type: 2,
								style: 3,
								label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
								custom_id: `done_goal:${match.id}`,
								emoji: { name: "✅" }
							}))
						}, {
							type: 1,
							components: [{
								type: 2,
								style: 1,
								label: "Back to Goals",
								custom_id: "btn_goals",
								emoji: { name: "🎯" }
							}, {
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}]
						}]
					}
				};
				return {
					type: 4,
					data: { content: `❌ No goals found matching "${id}". Use \`/goals\` to see active deliverables.` }
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Goal update failed: ${errorText(error, "Error")}` }
				};
			}
		}
		case "goal_delete": {
			const id = String(getOption("id") ?? "").trim();
			if (!id) return {
				type: 4,
				data: { content: "❌ Goal title or ID is required: `/goal_delete id: <title>`" }
			};
			try {
				const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, "goal");
				if (resolved.exact) {
					await apiDeleteGoal(actor.userId, resolved.exact.id);
					return {
						type: 4,
						data: {
							embeds: [{
								title: "🗑️ Goal Deleted",
								description: `**${resolved.exact.title}** was removed.`,
								color: 0xef4444
							}],
							components: [{
								type: 1,
								components: [{
									type: 2,
									style: 1,
									label: "Back to Goals",
									custom_id: "btn_goals",
									emoji: { name: "🎯" }
								}, {
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}]
							}]
						}
					};
				}
				if (resolved.topMatches.length > 0) return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 Close Matches to Delete for "${id}"`,
							description: "Select which goal to delete:",
							color: 0xef4444,
							fields: resolved.topMatches.map((match, index) => ({
								name: `${index + 1}. 🎯 ${match.title}`,
								value: match.preview ? `> ${match.preview.slice(0, 80)}` : "*(No description)*",
								inline: false
							}))
						}],
						components: [{
							type: 1,
							components: resolved.topMatches.map((match) => ({
								type: 2,
								style: 4,
								label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
								custom_id: `del_goal:${match.id}`,
								emoji: { name: "🗑️" }
							}))
						}, {
							type: 1,
							components: [{
								type: 2,
								style: 1,
								label: "Back to Goals",
								custom_id: "btn_goals",
								emoji: { name: "🎯" }
							}, {
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}]
						}]
					}
				};
				return {
					type: 4,
					data: { content: `❌ No goals found matching "${id}" to delete.` }
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Goal deletion failed: ${errorText(error, "Error")}` }
				};
			}
		}
		case "workspace":
		case "workspaces": {
			if (!isLinked) return {
				type: 4,
				data: { content: NOT_LINKED_WORKSPACES }
			};
			const action = String(getOption("action") ?? "list").toLowerCase();
			const nameOrId = String(getOption("name") ?? "").trim();
			const workspaces = await apiListWorkspaces(actor.userId).then((rows) => rows.slice(0, 20)).catch(() => []);
			let activeWs = getDiscordActiveWorkspace(callerId);
			if (action === "create" && nameOrId) try {
				const created = await apiCreateWorkspace(actor.userId, {
					name: nameOrId,
					description: "Created via Discord bot"
				});
				activeWs = {
					id: created.id,
					name: created.name || nameOrId
				};
				await setDiscordActiveWorkspace(callerId, activeWs);
				return {
					type: 4,
					data: {
						embeds: [{
							title: "🎉 Workspace Created & Activated!",
							description: `Workspace **${created.name || nameOrId}** has been created and set as your active workspace 🟢\nID: \`${created.id}\``,
							color: 1096065
						}],
						components: [{
							type: 1,
							components: [{
								type: 2,
								style: 1,
								label: "All Workspaces",
								custom_id: "btn_workspaces",
								emoji: { name: "📂" }
							}, {
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}]
						}]
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Failed to create workspace: ${errorText(error, "Error")}` }
				};
			}
			if (action === "switch" && nameOrId) {
				if (nameOrId.toLowerCase() === "personal" || nameOrId.toLowerCase() === "default") {
					await setDiscordActiveWorkspace(callerId, null);
					return {
						type: 4,
						data: {
							embeds: [{
								title: "🔄 Switched to Personal Workspace",
								description: "Your active workspace is now set to **Personal Workspace** 🟢",
								color: 6514417
							}],
							components: [{
								type: 1,
								components: [{
									type: 2,
									style: 1,
									label: "All Workspaces",
									custom_id: "btn_workspaces",
									emoji: { name: "📂" }
								}, {
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}]
							}]
						}
					};
				}
				const match = workspaces.find((workspace) => workspace.id === nameOrId || workspace.name && workspace.name.toLowerCase() === nameOrId.toLowerCase() || workspace.name && workspace.name.toLowerCase().includes(nameOrId.toLowerCase()));
				if (!match) return {
					type: 4,
					data: { content: `❌ Workspace "${nameOrId}" not found. Run \`/workspaces\` to view your list.` }
				};
				activeWs = {
					id: match.id,
					name: match.name || match.id
				};
				await setDiscordActiveWorkspace(callerId, activeWs);
				return {
					type: 4,
					data: {
						embeds: [{
							title: "🔄 Active Workspace Switched!",
							description: `Switched active workspace to **${match.name || match.id}** 🟢\nNew ideas and goals created via Discord will now target this workspace.`,
							color: 6514417
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 1,
									label: "View Ideas",
									custom_id: "btn_ideas",
									emoji: { name: "💡" }
								},
								{
									type: 2,
									style: 1,
									label: "View Goals",
									custom_id: "btn_goals",
									emoji: { name: "🎯" }
								},
								{
									type: 2,
									style: 2,
									label: "All Workspaces",
									custom_id: "btn_workspaces",
									emoji: { name: "📂" }
								}
							]
						}]
					}
				};
			}
			if (action === "delete" && nameOrId) {
				const match = workspaces.find((workspace) => workspace.id === nameOrId || workspace.name && workspace.name.toLowerCase() === nameOrId.toLowerCase());
				if (!match) return {
					type: 4,
					data: { content: `❌ Workspace "${nameOrId}" not found.` }
				};
				try {
					await apiDeleteWorkspace(actor.userId, match.id);
					if (activeWs?.id === match.id) await setDiscordActiveWorkspace(callerId, null);
					return {
						type: 4,
						data: {
							embeds: [{
								title: "🗑️ Workspace Deleted",
								description: `Workspace **${match.name || match.id}** has been removed.`,
								color: 0xef4444
							}],
							components: [{
								type: 1,
								components: [{
									type: 2,
									style: 1,
									label: "All Workspaces",
									custom_id: "btn_workspaces",
									emoji: { name: "📂" }
								}, {
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}]
							}]
						}
					};
				} catch (error) {
					return {
						type: 4,
						data: { content: `❌ Failed to delete workspace: ${errorText(error, "Error")}` }
					};
				}
			}
			return {
				type: 4,
				data: buildWorkspacesEmbed(workspaces, activeWs?.id)
			};
		}
		case "pair": try {
			return {
				type: 4,
				data: await buildPairingEmbed(callerName, callerId)
			};
		} catch (error) {
			return {
				type: 4,
				data: { content: `❌ Pairing request failed: ${errorText(error, "Error")}` }
			};
		}
		case "link": {
			const token = String(getOption("token") ?? "").trim();
			if (!token) return {
				type: 4,
				data: { content: "❌ Missing token. Please provide your Personal Access Token: `/link token: kyl_pat_...`" }
			};
			try {
				const verified = await verifyBearer(token);
				if (!verified?.userId) return {
					type: 4,
					data: { content: `❌ Invalid or expired token.
Generate a Personal Access Token in **Settings > Developer Tokens** at ${appOrigin()}/app, then try \`/link <token>\`.` }
				};
				await linkDiscordUserAccount(callerId, verified.userId, callerName);
				return {
					type: 4,
					data: {
						embeds: [{
							title: `🎉 ${BRAND} Account Linked!`,
							description: `Your Discord user **${callerName}** is now linked to ${BRAND} account **\`${verified.userId}\`**.\n\nYou can now access your ideas, goals, and workspaces directly from Discord!`,
							color: 1096065
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 1,
									label: "View Ideas",
									custom_id: "btn_ideas",
									emoji: { name: "💡" }
								},
								{
									type: 2,
									style: 1,
									label: "View Goals",
									custom_id: "btn_goals",
									emoji: { name: "🎯" }
								},
								{
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Account link failed: ${errorText(error, "Error")}` }
				};
			}
		}
		case "unlink":
			await unlinkDiscordUserAccount(callerId);
			return {
				type: 4,
				data: {
					embeds: [{
						title: `👋 Disconnected from ${BRAND}`,
						description: `Your Discord account has been disconnected from ${BRAND}. Use \`/pair\` anytime to reconnect!`,
						color: 7041664
					}],
					components: [{
						type: 1,
						components: [{
							type: 2,
							style: 1,
							label: "Pair Account",
							custom_id: "btn_pair",
							emoji: { name: "🔗" }
						}, {
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}]
					}]
				}
			};
		case "whoami": {
			const [profile, billing] = await Promise.all([apiProfile(actor.userId).catch(() => null), apiBillingStatus(actor.userId).catch(() => null)]);
			const tier = billing?.tier ?? profile?.tier ?? "FREE";
			return {
				type: 4,
				data: {
					embeds: [{
						title: `👤 ${BRAND} Identity & Session`,
						description: `Account details for **${callerName}**:`,
						color: isLinked ? 1096065 : 0xf59e0b,
						fields: [{
							name: "Status",
							value: isLinked ? "🟢 Connected" : "Not linked (run `/pair`)",
							inline: true
						}, {
							name: "Plan",
							value: `**${tier}**`,
							inline: true
						}]
					}],
					components: [{
						type: 1,
						components: [isLinked ? {
							type: 2,
							style: 2,
							label: "Settings",
							custom_id: "btn_settings",
							emoji: { name: "⚙️" }
						} : {
							type: 2,
							style: 1,
							label: "Pair Account",
							custom_id: "btn_pair",
							emoji: { name: "🔗" }
						}, {
							type: 2,
							style: 2,
							label: "Main Menu",
							custom_id: "btn_main",
							emoji: { name: "🏠" }
						}]
					}]
				}
			};
		}
		case "settings": {
			const [profile, billing] = await Promise.all([apiProfile(actor.userId).catch(() => null), apiBillingStatus(actor.userId).catch(() => null)]);
			return {
				type: 4,
				data: buildSettingsEmbed(profile, billing, callerName, isLinked)
			};
		}
		case "agent": {
			const prompt = String(getOption("prompt") ?? "").trim();
			if (!prompt) return {
				type: 4,
				data: { content: "❌ Please provide a prompt: `/agent prompt: <task>`" }
			};
			if (!isLinked) return {
				type: 4,
				data: { content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account before sending agent tasks.` }
			};
			try {
				const idea = await createIdeaForDiscord(callerId, actor, {
					title: `Agent task: ${prompt.slice(0, 60)}`,
					content: prompt
				});
				return {
					type: 4,
					data: {
						embeds: [{
							title: "🤖 Agent Task Captured",
							description: `**Task:** "${prompt.slice(0, 100)}"\n\nSaved to your workspace as an idea so you can run it with the agent in the app.\n💾 *Idea: \`${idea.id}\`*`,
							color: 1096065
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 5,
									label: "Open in Web",
									url: `${appOrigin()}/idea/${idea.id}`
								},
								{
									type: 2,
									style: 2,
									label: "💡 View Ideas",
									custom_id: "btn_notes",
									emoji: { name: "💡" }
								},
								{
									type: 2,
									style: 5,
									label: "🌐 Open App",
									url: `${appOrigin()}/app`
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Could not capture agent task: ${errorText(error, "Error")}` }
				};
			}
		}
		case "search": {
			const query = String(getOption("query") ?? "").trim();
			if (!query) return {
				type: 4,
				data: { content: "❌ Search keyword is required: `/search query: <keyword>`" }
			};
			if (!isLinked) return {
				type: 4,
				data: { content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account before searching your goals and ideas.` }
			};
			try {
				const qLower = query.toLowerCase();
				const [ideas, goals] = await Promise.all([listIdeasForDiscord(callerId, actor, 15).catch(() => []), listGoalsForDiscord(callerId, actor, 15).catch(() => [])]);
				const matchedIdeas = ideas.filter((idea) => idea.title && idea.title.toLowerCase().includes(qLower) || idea.content && idea.content.toLowerCase().includes(qLower));
				const matchedGoals = goals.filter((goal) => goal.title && goal.title.toLowerCase().includes(qLower) || goal.description && goal.description.toLowerCase().includes(qLower));
				const totalMatches = matchedIdeas.length + matchedGoals.length;
				if (totalMatches === 0) return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 No Results for "${query}"`,
							description: "No items matched your search keyword.",
							color: 7041664
						}],
						components: [{
							type: 1,
							components: [{
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}, {
								type: 2,
								style: 5,
								label: "Search in App",
								url: `${appOrigin()}/ideas?search=${encodeURIComponent(query)}`
							}]
						}]
					}
				};
				const fields = [];
				const selectOptions = [];
				if (matchedIdeas.length > 0) {
					fields.push({
						name: `💡 Ideas (${matchedIdeas.length})`,
						value: matchedIdeas.slice(0, 4).map((idea) => `• **${idea.title || "Untitled"}**`).join("\n"),
						inline: false
					});
					matchedIdeas.slice(0, 10).forEach((idea) => {
						selectOptions.push({
							label: `Idea: ${(idea.title || "Untitled Idea").slice(0, 80)}`,
							value: `search_pick_idea:${idea.id}`,
							description: (idea.content || "").replace(/\n/g, " ").slice(0, 50) || "View idea",
							emoji: { name: "💡" }
						});
					});
				}
				if (matchedGoals.length > 0) {
					fields.push({
						name: `🎯 Goals (${matchedGoals.length})`,
						value: matchedGoals.slice(0, 4).map((goal) => `• [${isGoalDone(goal.status) ? "✅" : "⏳"}] **${goal.title || "Goal"}**`).join("\n"),
						inline: false
					});
					matchedGoals.slice(0, 10).forEach((goal) => {
						selectOptions.push({
							label: `Goal: ${(goal.title || "Untitled Goal").slice(0, 80)}`,
							value: `search_pick_goal:${goal.id}`,
							description: isGoalDone(goal.status) ? "Completed" : "In progress",
							emoji: { name: isGoalDone(goal.status) ? "✅" : "🎯" }
						});
					});
				}
				const components = [];
				if (selectOptions.length > 0) components.push({
					type: 1,
					components: [{
						type: 3,
						custom_id: "kylrix_search_select",
						placeholder: "Select an item to view...",
						options: selectOptions.slice(0, 25)
					}]
				});
				components.push({
					type: 1,
					components: [{
						type: 2,
						style: 2,
						label: "Main Menu",
						custom_id: "btn_main",
						emoji: { name: "🏠" }
					}, {
						type: 2,
						style: 5,
						label: "Open in App",
						url: `${appOrigin()}/app`
					}]
				});
				return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 Search Results: "${query}"`,
							description: `Found **${totalMatches}** matching items:`,
							color: 3900150,
							fields
						}],
						components
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Search error: ${errorText(error, "Failed to search")}` }
				};
			}
		}
		case "share": {
			const kind = String(getOption("kind") ?? "").trim().toLowerCase();
			const rawTarget = String(getOption("item") ?? getOption("id") ?? getOption("query") ?? "").trim();
			if (!rawTarget) {
				const resolved = await resolveMessageForSave(payload);
				if (resolved?.content) {
					const rawContent = resolved.content;
					const title = extractTitleSnippet(rawContent);
					try {
						const idea = await createIdeaForDiscord(callerId, actor, {
							title,
							content: rawContent
						});
						const shareUrl = `${appOrigin()}/idea/${encodeURIComponent(idea.id)}`;
						return {
							type: 4,
							data: {
								embeds: [{
									title: `🔗 Idea Saved & Shared: ${idea.title}`,
									description: `👉 **[${shareUrl}](${shareUrl})**\n\n` + (rawContent.length > 200 ? `> ${rawContent.slice(0, 200)}...` : `> ${rawContent}`),
									color: 440020
								}],
								components: [{
									type: 1,
									components: [{
										type: 2,
										style: 5,
										label: "Open Link",
										url: shareUrl
									}, {
										type: 2,
										style: 2,
										label: "Main Menu",
										custom_id: "btn_main",
										emoji: { name: "🏠" }
									}]
								}]
							}
						};
					} catch (error) {
						return {
							type: 4,
							data: { content: `❌ Failed to save & share idea: ${errorText(error, "Error")}` }
						};
					}
				}
				return {
					type: 4,
					data: { content: "❌ Could not find a message to save & share.\n\n**How to use `/share`:**\n• Reply to a message and run `/share`\n• Run `/share` directly after a message\n• Share existing item: `/share item: <title>`" }
				};
			}
			try {
				const resolved = await searchAndRankWorkspaceItems(callerId, actor, rawTarget, kind);
				if (resolved.exact) {
					if (resolved.exact.kind === "vault") return {
						type: 4,
						data: { content: "🔐 Vault links must be copied from the vault in the Kylrix app so the decryption key is included. Open **Vault**, tap the item, then use **Copy Public Link**." }
					};
					const { title, shareUrl } = resolved.exact;
					return {
						type: 4,
						data: {
							embeds: [{
								title: `🔗 Share Link: ${title}`,
								description: `👉 **[${shareUrl}](${shareUrl})**`,
								color: 440020
							}],
							components: [{
								type: 1,
								components: [{
									type: 2,
									style: 5,
									label: "Open Link",
									url: shareUrl
								}, {
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}]
							}]
						}
					};
				}
				if (resolved.topMatches.length > 0) return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 Close Matches for "${rawTarget}"`,
							description: "Select which item to share:",
							color: 3900150,
							fields: resolved.topMatches.map((match, index) => ({
								name: `${match.emojiChar} ${index + 1}. ${match.title}`,
								value: `Type: **${match.kindTitle}**${match.preview ? `\n> ${match.preview.slice(0, 80)}` : ""}`,
								inline: false
							}))
						}],
						components: [{
							type: 1,
							components: resolved.topMatches.map((match) => ({
								type: 2,
								style: 1,
								label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
								custom_id: `share_pick:${match.kindKey}:${match.id}`,
								emoji: { name: match.emojiChar }
							}))
						}, {
							type: 1,
							components: [{
								type: 2,
								style: 2,
								label: "Main Menu",
								custom_id: "btn_main",
								emoji: { name: "🏠" }
							}]
						}]
					}
				};
				return {
					type: 4,
					data: {
						embeds: [{
							title: `🔍 No Matches for "${rawTarget}"`,
							description: `Could not find any items matching "${rawTarget}".\n\n• Try searching keywords with \`/search query: <keyword>\`
• Or list recent ideas with \`/ideas\` or goals with \`/goals\``,
							color: 0xef4444
						}],
						components: [{
							type: 1,
							components: [
								{
									type: 2,
									style: 1,
									label: "View Ideas",
									custom_id: "btn_ideas",
									emoji: { name: "💡" }
								},
								{
									type: 2,
									style: 1,
									label: "View Goals",
									custom_id: "btn_goals",
									emoji: { name: "🎯" }
								},
								{
									type: 2,
									style: 2,
									label: "Main Menu",
									custom_id: "btn_main",
									emoji: { name: "🏠" }
								}
							]
						}]
					}
				};
			} catch (error) {
				return {
					type: 4,
					data: { content: `❌ Share lookup failed: ${errorText(error, "Error")}` }
				};
			}
		}
		default: return {
			type: 4,
			data: buildMainDashboardEmbed(callerName, isLinked)
		};
	}
}
async function handleDiscordPost(request) {
	const rawBody = await request.text();
	const isProduction = true;
	const botAuthorized = hasValidBotBearer(request);
	let payload = {};
	try {
		payload = JSON.parse(rawBody || "{}");
	} catch {
		payload = {};
	}
	const discordPublicKey = process.env.DISCORD_PUBLIC_KEY ?? "";
	if (!discordPublicKey && !botAuthorized) return json$2({
		ok: false,
		error: "Discord integration is not configured"
	}, 503);
	if (!(Boolean(discordPublicKey) && await verifyDiscordSignature({
		rawBody,
		signature: request.headers.get("x-signature-ed25519") ?? "",
		timestamp: request.headers.get("x-signature-timestamp") ?? "",
		clientPublicKey: discordPublicKey
	})) && !botAuthorized && isProduction) return new Response("Invalid request signature", { status: 401 });
	if (payload.action === "register_commands" || payload.action === "sync_commands") return json$2(await registerDiscordCommands({
		botToken: payload.botToken,
		applicationId: payload.applicationId
	}));
	if (payload.action === "notify" || payload.action === "broadcast_agent_update" || Boolean(payload.webhookUrl)) {
		const webhookUrl = payload.webhookUrl ?? process.env.DISCORD_DEFAULT_WEBHOOK_URL;
		if (!webhookUrl) return json$2({
			ok: false,
			error: "Missing webhookUrl"
		}, 400);
		if (!isValidDiscordWebhookUrl(webhookUrl)) return json$2({
			ok: false,
			error: "Invalid or disallowed webhookUrl"
		}, 400);
		try {
			const messageBody = {
				content: payload.content ?? "",
				embeds: payload.embeds ?? (payload.embed ? [payload.embed] : void 0)
			};
			if (payload.action === "broadcast_agent_update") messageBody.embeds = [{
				title: `🤖 Agent ${payload.agentName || "Autonomous Agent"} Update`,
				description: (typeof payload.message === "string" ? payload.message : payload.message?.content) ?? `New agentic action executed in workspace.`,
				color: 6514417,
				fields: [{
					name: "Workspace",
					value: payload.workspaceTitle || "Default Workspace",
					inline: true
				}, {
					name: "Timestamp",
					value: (/* @__PURE__ */ new Date()).toISOString(),
					inline: true
				}],
				footer: { text: `${BRAND} Autonomous Agent System • kylrix.space` }
			}];
			const response = await fetch(webhookUrl, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(messageBody),
				signal: AbortSignal.timeout(5e3)
			});
			if (!response.ok) return json$2({
				ok: false,
				status: response.status,
				error: await response.text().catch(() => "")
			}, 502);
			return json$2({
				ok: true,
				dispatched: true
			});
		} catch (error) {
			return json$2({
				ok: false,
				error: errorText(error, "Dispatch error")
			}, 500);
		}
	}
	if (payload.type === 1) return json$2({ type: 1 });
	const user = payload.user ?? payload.member?.user ?? {};
	const callerName = user.global_name ?? user.username ?? "User";
	const callerId = user.id ?? "default_user";
	const respond = ephemeralResponder(Boolean((payload.message?.flags ?? 0) & 64));
	if (payload.type === 3) {
		const invokingUser = payload.message?.interaction_metadata?.user?.id ?? payload.message?.interaction?.user?.id;
		if (invokingUser && invokingUser !== callerId) return respond({
			type: 4,
			data: { content: `❌ You cannot interact with another user's ${BRAND} session. Type \`/menu\` to open your own private session.` }
		});
	}
	const { actor, isLinked } = await resolveActorForDiscordUser(callerId, callerName);
	if (payload.type === 3) return respond(await handleComponent(payload, actor, callerId, callerName, isLinked));
	if (payload.type === 2) return respond(await handleCommand(payload, actor, callerId, callerName, isLinked));
	return json$2({
		ok: true,
		status: "ready",
		timestamp: (/* @__PURE__ */ new Date()).toISOString()
	});
}
async function handleDiscordGet(request) {
	const sync = new URL(request.url).searchParams.get("sync");
	if (sync === "true" || sync === "commands") {
		if (!hasValidBotBearer(request)) return json$2({
			ok: false,
			error: "Unauthorized"
		}, 401);
		const result = await registerDiscordCommands();
		return json$2({
			ok: result.ok,
			service: "kylrix-discord-bot",
			syncResult: result,
			commandCount: DISCORD_SLASH_COMMANDS.length,
			commands: DISCORD_SLASH_COMMANDS.map((command) => `/${command.name}`)
		});
	}
	const applicationId = process.env.DISCORD_APPLICATION_ID ?? process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID ?? "";
	const installUrl = applicationId ? `https://discord.com/oauth2/authorize?client_id=${applicationId}&scope=bot+applications.commands&permissions=277025778752&integration_type=0` : null;
	return json$2({
		ok: true,
		service: "kylrix-discord-bot",
		status: "online",
		applicationId: applicationId || void 0,
		installUrl: installUrl || void 0,
		commands: DISCORD_SLASH_COMMANDS.map((command) => `/${command.name}`)
	});
}
// src/routes/api/discord.ts
var corsHeaders$5 = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type",
	"access-control-allow-methods": "GET, POST, OPTIONS"
};
var Route$66 = createFileRoute("/api/discord")({ server: { handlers: {
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: corsHeaders$5
	}),
	GET: async ({ request }) => handleDiscordGet(request),
	POST: async ({ request }) => handleDiscordPost(request)
} } });
// src/routes/api/health.ts
var Route$65 = createFileRoute("/api/health")({ server: { handlers: { GET: () => Response.json({
	status: "ok",
	app: "kylrix",
	timestamp: (/* @__PURE__ */ new Date()).toISOString()
}, { status: 200 }) } } });
// src/routes/api/mcp.ts
async function authenticate$2(request) {
	const header = request.headers.get("authorization") ?? "";
	const key = (header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "") || request.headers.get("x-api-key") || "";
	if (!key) return null;
	const pat = await verifyBearer(key);
	if (pat) return pat;
	const oauth = await verifyOAuthAccessToken(key).catch(() => null);
	if (!oauth) return null;
	const scopes = oauth.scopes.filter((scope) => PAT_SCOPES.includes(scope));
	return {
		userId: oauth.userId,
		scopes,
		tokenId: `oauth:${oauth.clientId}`
	};
}
var Route$64 = createFileRoute("/api/mcp")({ server: { handlers: {
	GET: () => new Response(JSON.stringify({ error: "Use POST for JSON-RPC" }), { status: 405 }),
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: {
			"access-control-allow-origin": "*",
			"access-control-allow-headers": "authorization, content-type",
			"access-control-allow-methods": "POST, GET, OPTIONS"
		}
	}),
	POST: async ({ request }) => {
		const auth = await authenticate$2(request);
		if (!auth) return new Response(JSON.stringify({ error: "Missing or invalid token" }), {
			status: 401,
			headers: { "content-type": "application/json" }
		});
		return handleMcp(request, auth);
	}
} } });
// src/routes/api/sync-beacon.ts
var Route$63 = createFileRoute("/api/sync-beacon")({ server: { handlers: { POST: () => new Response(null, { status: 204 }) } } });
// src/routes/billing.checkout.tsx
var $$splitComponentImporter$35 = () => import("./billing.checkout-dENTDcny.js");
var Route$62 = createFileRoute("/billing/checkout")({
	head: () => ({ meta: [{ title: "Checkout · Kylrix" }] }),
	validateSearch: (search) => ({
		planId: typeof search.planId === "string" ? search.planId : void 0,
		months: typeof search.months === "string" ? search.months : void 0,
		method: typeof search.method === "string" ? search.method : typeof search.paymentMethod === "string" ? search.paymentMethod : void 0,
		giftRecipientId: typeof search.giftRecipientId === "string" ? search.giftRecipientId : void 0,
		giftRecipientName: typeof search.giftRecipientName === "string" ? search.giftRecipientName : void 0,
		giftMessage: typeof search.giftMessage === "string" ? search.giftMessage : void 0,
		couponId: typeof search.couponId === "string" ? search.couponId : void 0
	}),
	loaderDeps: ({ search }) => ({ couponId: search.couponId }),
	loader: async ({ deps }) => {
		const [user, options] = await Promise.all([getCurrentSession(), getBillingOptions()]);
		return {
			user,
			options,
			coupon: deps.couponId && user ? await inspectCoupon({ data: { couponId: deps.couponId } }).catch(() => null) : null
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$35, "component")
});
// src/server/billing/blockbee-verify.ts
/** Published BlockBee RSA public key (override via BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM). */
var DEFAULT_BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC3FT0Ym8b3myVxhQW7ESuuu6lo
dGAsUJs4fq+Ey//jm27jQ7HHHDmP1YJO7XE7Jf/0DTEJgcw4EZhJFVwsk6d3+4fy
Bsn0tKeyGMiaE6cVkX0cy6Y85o8zgc/CwZKc0uw6d5siAo++xl2zl+RGMXCELQVE
ox7pp208zTvown577wIDAQAB
-----END PUBLIC KEY-----`;
function verifyBlockBeeWebhookPostSignature(rawBody, signatureHeader) {
	const sig = String(signatureHeader ?? "").trim();
	if (!sig || !rawBody) return false;
	try {
		const pem = process.env.BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM?.trim() ?? DEFAULT_BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM;
		const verifier = createVerify("RSA-SHA256");
		verifier.update(rawBody);
		verifier.end();
		return verifier.verify(pem, Buffer.from(sig, "base64"));
	} catch {
		return false;
	}
}
/** When false, signature verification is skipped (local/debug only). */
function shouldVerifyBlockBeeWebhookSignature() {
	return process.env.BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS !== "true";
}
/**
* Out-of-band confirmation against BlockBee's checkout log so a forged or
* replayed webhook cannot grant time on its own. Fails open on network errors:
* the signed IPN, amount floor and atomic IPN lock remain the primary defenses.
*/
async function fetchBlockBeeCheckoutState(paymentId) {
	const apiKey = process.env.BLOCKBEE_API?.trim();
	if (!apiKey || !paymentId) return "unknown";
	const url = `${(process.env.BLOCKBEE_API_BASE ?? "https://api.blockbee.io").replace(/\/+$/, "")}/checkout/logs/?apikey=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(paymentId)}`;
	try {
		const response = await fetch(url, {
			cache: "no-store",
			signal: AbortSignal.timeout(1e4)
		});
		if (!response.ok) return "unknown";
		const data = await response.json();
		if (typeof data !== "object" || data === null) return "unknown";
		const record = data;
		if (record.status !== "success") return "unknown";
		const truthy = (value) => value === true || value === 1 || String(value).toLowerCase() === "true";
		if (truthy(record.is_paid)) return "paid";
		if (!truthy(record.is_pending) && truthy(record.is_expired)) return "unpaid";
		return "unknown";
	} catch {
		return "unknown";
	}
}
// src/server/billing/webhooks.ts
var import_dist = require_dist();
function parseSponsorshipMeta(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
function parseWebhookParams(rawBody) {
	const trimmed = rawBody.trim();
	if (trimmed.startsWith("{")) try {
		const parsed = JSON.parse(trimmed);
		if (parsed && typeof parsed === "object") {
			const params = new URLSearchParams();
			for (const [key, value] of Object.entries(parsed)) {
				if (value === void 0 || value === null) continue;
				params.set(key, typeof value === "object" ? JSON.stringify(value) : String(value));
			}
			return params;
		}
	} catch {
		return new URLSearchParams(trimmed);
	}
	return new URLSearchParams(trimmed);
}
function parsePaidUsd(params) {
	const raw = params.get("paid_amount_fiat") ?? params.get("received_amount_fiat") ?? params.get("value_paid_fiat") ?? params.get("value_paid") ?? "0";
	const parsed = Number.parseFloat(raw);
	return Number.isFinite(parsed) ? parsed : 0;
}
function paymentLooksComplete(params) {
	const isPaid = params.get("is_paid");
	const status = String(params.get("status") ?? "").toLowerCase();
	const confirmed = params.get("confirmed");
	return (isPaid === "1" || confirmed === "1" || status === "done") && (status === "done" || status === "1" || status === "2" || confirmed === "1");
}
async function handleBlockBeeWebhook(request) {
	let rawBody = "";
	try {
		rawBody = await request.text();
	} catch {
		return new Response("Bad body", { status: 400 });
	}
	const signature = request.headers.get("x-ca-signature");
	if (shouldVerifyBlockBeeWebhookSignature()) {
		if (!verifyBlockBeeWebhookPostSignature(rawBody, signature)) {
			await logBillingWebhook({
				provider: "blockbee",
				payload: rawBody,
				headers: { signature: signature ?? "" },
				status: "signature_failed",
				errorMessage: "Signature verification failed"
			});
			return new Response("Unauthorized", { status: 401 });
		}
	} else console.warn("[BlockBee IPN] BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS=true — signatures NOT verified");
	const params = parseWebhookParams(rawBody);
	const paymentId = String(params.get("payment_id") ?? "").trim();
	if (!paymentId) return new Response("Missing payment_id", { status: 400 });
	if (!paymentLooksComplete(params)) return new Response("*ok*", { status: 200 });
	const pending = await getPendingCheckout(paymentId);
	if (!pending) {
		console.error(`[BlockBee IPN] No pending checkout for payment_id=${paymentId} — refusing fulfillment`);
		return new Response("*ok*", { status: 200 });
	}
	const meta = pending.meta;
	const valuePaidUsd = parsePaidUsd(params);
	if (valuePaidUsd <= 0) {
		console.warn("[BlockBee IPN] Missing paid fiat amount");
		return new Response("*ok*", { status: 200 });
	}
	const floor = meta.expectedAmountUsd * .88;
	if (valuePaidUsd + 1e-6 < floor) {
		console.warn(`[BlockBee IPN] Paid ${valuePaidUsd} below expected floor ${floor} (registered ${meta.expectedAmountUsd})`);
		return new Response("*ok*", { status: 200 });
	}
	if (await fetchBlockBeeCheckoutState(paymentId) === "unpaid") {
		await logBillingWebhook({
			paymentId,
			provider: "blockbee",
			payload: rawBody,
			status: "failed",
			errorMessage: "Out-of-band checkout state is unpaid"
		});
		return new Response("*ok*", { status: 200 });
	}
	const expectedPrice = Number(meta.expectedAmountUsd) || calculateTotalSubscriptionPrice(meta.planId, meta.months, "CRYPTO");
	const ratio = valuePaidUsd / (expectedPrice > 0 ? expectedPrice : 1e-4);
	const effectiveRatio = ratio >= .95 ? 1 : ratio;
	const lock = await acquireCheckoutIpnLock(paymentId);
	if (lock === "skip") return new Response("*ok*", { status: 200 });
	if (lock === "retry") return new Response("retry", { status: 503 });
	try {
		const sponsorMeta = parseSponsorshipMeta(meta.couponId ?? null);
		if (meta.planId.toUpperCase().startsWith("SPONSOR_") || sponsorMeta.isSponsorship === true) {
			const tier = String(sponsorMeta.tier ?? meta.planId.replace(/^SPONSOR_/i, "").toLowerCase()) || "supporter";
			await recordCompletedSponsorship({
				userId: meta.payerUserId && meta.payerUserId !== "guest_sponsor" ? meta.payerUserId : null,
				sponsorName: meta.giftRecipientName ?? null,
				sponsorUrl: typeof sponsorMeta.sponsorUrl === "string" ? sponsorMeta.sponsorUrl : null,
				sponsorEmail: typeof sponsorMeta.sponsorEmail === "string" ? sponsorMeta.sponsorEmail : null,
				sponsorMessage: meta.giftMessage ?? null,
				amount: valuePaidUsd,
				provider: "blockbee",
				tier,
				txHash: paymentId,
				isPublic: sponsorMeta.isPublic !== false,
				isAnonymous: sponsorMeta.isAnonymous === true,
				metadata: {
					blockBeePaymentId: paymentId,
					paidUsd: valuePaidUsd
				}
			});
			await markPendingCheckoutConsumed(paymentId);
			await logBillingWebhook({
				paymentId,
				provider: "blockbee",
				payload: rawBody,
				headers: { signature: signature ?? "" },
				status: "success",
				metadata: {
					sponsorship: true,
					tier
				}
			});
			return new Response("*ok*", { status: 200 });
		}
		const result = await activatePaidSubscription({
			paymentId,
			payerUserId: meta.payerUserId,
			planId: meta.planId,
			months: meta.months,
			amountUsd: valuePaidUsd,
			provider: meta.providerAdapterId || "blockbee",
			effectiveRatio,
			giftRecipientId: meta.giftRecipientId ?? null,
			giftRecipientName: meta.giftRecipientName ?? null,
			giftMessage: meta.giftMessage ?? null,
			metadata: {
				isGift: Boolean(meta.giftRecipientId && meta.giftRecipientId !== meta.payerUserId),
				giftRecipientId: meta.giftRecipientId ?? null
			}
		});
		if (!result.ok) {
			console.warn(`[BlockBee IPN] Payment too small after ratio for ${meta.payerUserId}`);
			await releaseCheckoutIpnLock(paymentId);
			return new Response("*ok*", { status: 200 });
		}
		if (meta.couponId) await consumeCouponForCheckout({
			couponId: meta.couponId,
			userId: result.targetUserId,
			subscriptionId: result.subscriptionId
		}).catch((error) => {
			console.error("[BlockBee IPN] Failed to consume coupon", error);
		});
		await logBillingWebhook({
			paymentId,
			provider: "blockbee",
			payload: rawBody,
			headers: { signature: signature ?? "" },
			status: "success",
			metadata: {
				isGift: result.isGift,
				targetUserId: result.targetUserId,
				subscriptionId: result.subscriptionId
			}
		});
		return new Response("*ok*", { status: 200 });
	} catch (error) {
		console.error("[BlockBee IPN] Error processing:", error);
		await logBillingWebhook({
			paymentId,
			provider: "blockbee",
			payload: rawBody,
			headers: { signature: signature ?? "" },
			status: "failed",
			errorMessage: error instanceof Error ? error.message : String(error)
		});
		await releaseCheckoutIpnLock(paymentId);
		return new Response("Error", { status: 500 });
	}
}
var KELVIQ_SUBSCRIPTION_EVENTS = /* @__PURE__ */ new Set([
	"subscription.created",
	"subscription.updated",
	"subscription.plan_changed",
	"subscription.cancelled"
]);
function parseMaybeJson(value) {
	if (!value) return {};
	if (typeof value === "object") return value;
	try {
		const parsed = JSON.parse(String(value));
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
function readStringField(record, key) {
	const value = record[key];
	return typeof value === "string" ? value.trim() : "";
}
function toIso(value) {
	if (!value) return null;
	const ms = new Date(String(value)).getTime();
	return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
async function fulfillKelviqCheckout(event, rawBody) {
	const object = event.data?.object ?? {};
	const metadata = parseMaybeJson(object.metadata);
	const checkoutId = readStringField(object, "id") || readStringField(object, "checkout_session_id") || readStringField(object, "checkoutSessionId") || String(event.id ?? "").trim();
	if (!checkoutId) return new Response("Missing checkout id", { status: 400 });
	const pending = await getPendingCheckout(checkoutId);
	if (!pending) {
		console.error(`[Kelviq Webhook] No registered checkout intent for checkoutId=${checkoutId}`);
		return Response.json({
			received: true,
			status: "unknown_checkout"
		});
	}
	const meta = pending.meta;
	if (!(meta.giftRecipientId || meta.payerUserId)) return Response.json({
		received: true,
		status: "no_user"
	});
	const expectedAmountUsd = Number(meta.expectedAmountUsd) || 0;
	const collectedRaw = object.amount ?? metadata.expectedAmountUsd;
	const collectedUsd = Number.parseFloat(String(collectedRaw ?? "")) || expectedAmountUsd;
	if (expectedAmountUsd > 0 && collectedUsd + .01 < expectedAmountUsd) {
		console.warn(`[Kelviq Webhook] Collected ${collectedUsd} below expected ${expectedAmountUsd} for checkoutId=${checkoutId}`);
		await logBillingWebhook({
			paymentId: checkoutId,
			provider: "kelviq",
			payload: rawBody,
			status: "failed",
			errorMessage: "Underpaid checkout"
		});
		return Response.json({
			received: true,
			status: "underpaid"
		});
	}
	const lock = await acquireCheckoutIpnLock(checkoutId);
	if (lock === "skip") return Response.json({
		received: true,
		fulfilled: true,
		alreadyProcessed: true
	});
	if (lock === "retry") return new Response("retry", { status: 503 });
	try {
		const result = await activatePaidSubscription({
			paymentId: checkoutId,
			payerUserId: meta.payerUserId,
			planId: meta.planId,
			months: meta.months,
			amountUsd: collectedUsd,
			provider: meta.providerAdapterId || "kelviq",
			effectiveRatio: 1,
			giftRecipientId: meta.giftRecipientId ?? null,
			giftRecipientName: meta.giftRecipientName ?? null,
			giftMessage: meta.giftMessage ?? null,
			metadata: {
				isGift: Boolean(meta.giftRecipientId && meta.giftRecipientId !== meta.payerUserId),
				kelviqEventId: event.id ?? null,
				kelviqCheckoutSessionId: checkoutId,
				kelviqSubscriptionId: readStringField(object, "subscription_id") || null
			}
		});
		if (!result.ok) {
			await releaseCheckoutIpnLock(checkoutId);
			return Response.json({
				received: true,
				status: "credit_too_small"
			});
		}
		if (meta.couponId) await consumeCouponForCheckout({
			couponId: meta.couponId,
			userId: result.targetUserId,
			subscriptionId: result.subscriptionId
		}).catch((error) => {
			console.error("[Kelviq Webhook] Failed to consume coupon", error);
		});
		await logBillingWebhook({
			paymentId: checkoutId,
			provider: "kelviq",
			payload: rawBody,
			status: "success",
			metadata: {
				isGift: result.isGift,
				targetUserId: result.targetUserId,
				subscriptionId: result.subscriptionId
			}
		});
		return Response.json({
			received: true,
			fulfilled: true
		});
	} catch (error) {
		console.error("[Kelviq Webhook] Error fulfilling subscription:", error);
		await logBillingWebhook({
			paymentId: checkoutId,
			provider: "kelviq",
			payload: rawBody,
			status: "failed",
			errorMessage: error instanceof Error ? error.message : String(error)
		});
		await releaseCheckoutIpnLock(checkoutId);
		return new Response("Internal error", { status: 500 });
	}
}
async function applyKelviqSubscriptionEvent(event, eventType) {
	const object = event.data?.object ?? {};
	const metadata = parseMaybeJson(object.metadata);
	const customer = object.customer && typeof object.customer === "object" ? object.customer : {};
	const userId = readStringField(object, "customer_id") || readStringField(customer, "customer_id") || readStringField(customer, "id") || readStringField(metadata, "userId");
	if (!userId) return;
	const planRecord = object.plan && typeof object.plan === "object" ? object.plan : {};
	const tier = tierFromKelviqPlanIdentifier(readStringField(planRecord, "identifier") || readStringField(planRecord, "name") || readStringField(object, "plan_identifier")) || "PRO";
	const statusRaw = readStringField(object, "status").toLowerCase();
	const cancelled = eventType === "subscription.cancelled" || [
		"cancelled",
		"canceled",
		"expired",
		"incomplete_expired",
		"paused",
		"unpaid"
	].includes(statusRaw);
	const periodEnd = toIso(object.end_date) || toIso(object.billing_period_end_time) || toIso(object.billingPeriodEndTime);
	const periodStart = toIso(object.start_date) || toIso(object.billing_period_start_time) || toIso(object.billingPeriodStartTime);
	const existing = (await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt)).limit(1)).at(0);
	if (!existing) return;
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.update(subscriptions).set({
		status: cancelled ? "cancelled" : "active",
		tier: tier.toLowerCase(),
		plan: tier,
		...periodStart ? { currentPeriodStart: periodStart } : {},
		...periodEnd ? { currentPeriodEnd: periodEnd } : {},
		metadata: JSON.stringify({
			...parseMaybeJson(existing.metadata),
			provider: "kelviq",
			kelviqSubscriptionId: readStringField(object, "id") || null,
			kelviqStatus: statusRaw || null,
			lastKelviqEventType: eventType,
			lastKelviqEventId: event.id ?? null,
			updatedAt: now
		}),
		updatedAt: now
	}).where(eq(subscriptions.id, existing.id));
	if (periodEnd) await syncSubscriptionPrefs(userId, tier, periodEnd);
	if (cancelled && periodEnd && new Date(periodEnd).getTime() <= Date.now()) await db.update(profiles).set({
		status: "FREE",
		updatedAt: now
	}).where(eq(profiles.userId, userId)).catch((error) => {
		console.error("[Kelviq Webhook] Failed to sync profile status", error);
	});
}
async function handleKelviqWebhook(request) {
	let rawBody = "";
	try {
		rawBody = await request.text();
	} catch {
		return new Response("Bad request body", { status: 400 });
	}
	const secret = process.env.KELVIQ_WEBHOOK_SECRET?.trim();
	if (!secret) {
		console.error("[Kelviq Webhook] KELVIQ_WEBHOOK_SECRET is not configured");
		return new Response("Webhook secret not configured", { status: 500 });
	}
	const headerRecord = Object.fromEntries(request.headers.entries());
	let event;
	try {
		event = (0, import_dist.validateEvent)(rawBody, headerRecord, secret);
	} catch (error) {
		if (error instanceof import_dist.WebhookVerificationError) {
			console.error("[Kelviq Webhook] Invalid signature rejected");
			await logBillingWebhook({
				provider: "kelviq",
				payload: rawBody,
				status: "signature_failed",
				errorMessage: "Signature verification failed"
			});
			return new Response("Invalid signature", { status: 403 });
		}
		console.error("[Kelviq Webhook] Failed to validate payload:", error);
		return new Response("Invalid payload", { status: 400 });
	}
	const eventId = String(event.id ?? headerRecord["webhook-id"]).trim() || null;
	if (eventId) {
		if ((await db.select({ id: billingWebhookLogs.id }).from(billingWebhookLogs).where(and(eq(billingWebhookLogs.provider, "kelviq"), eq(billingWebhookLogs.paymentId, eventId), eq(billingWebhookLogs.status, "success"))).limit(1)).length > 0) return Response.json({
			received: true,
			duplicate: true
		});
	}
	if (event.test === true) {
		await logBillingWebhook({
			paymentId: eventId,
			provider: "kelviq",
			payload: rawBody,
			status: "success",
			metadata: {
				type: event.type,
				test: true
			}
		});
		return Response.json({
			received: true,
			test: true
		});
	}
	const eventType = String(event.type ?? "").trim().toLowerCase();
	try {
		if (eventType === "checkout.completed") return await fulfillKelviqCheckout(event, rawBody);
		if (KELVIQ_SUBSCRIPTION_EVENTS.has(eventType)) await applyKelviqSubscriptionEvent(event, eventType);
		else if (eventType === "invoice.payment_failed") console.warn("[Kelviq Webhook] Invoice payment failed", {
			eventId: event.id,
			invoice: (event.data?.object ?? {}).id
		});
		else console.log("[Kelviq Webhook] Ignoring event type", {
			eventType,
			eventId: event.id
		});
	} catch (error) {
		console.error("[Kelviq Webhook] Processing failed:", error);
		await logBillingWebhook({
			paymentId: eventId,
			provider: "kelviq",
			payload: rawBody,
			status: "failed",
			errorMessage: error instanceof Error ? error.message : String(error),
			metadata: { type: event.type }
		});
		return Response.json({
			received: false,
			error: "processing_failed"
		}, { status: 500 });
	}
	await logBillingWebhook({
		paymentId: eventId,
		provider: "kelviq",
		payload: rawBody,
		status: "success",
		metadata: { type: event.type }
	});
	return Response.json({ received: true });
}
// src/routes/billing.notify.ts
var Route$61 = createFileRoute("/billing/notify")({ server: { handlers: {
	GET: () => new Response("*ok*", { status: 200 }),
	POST: ({ request }) => handleBlockBeeWebhook(request)
} } });
// src/routes/billing.success.tsx
var $$splitComponentImporter$34 = () => import("./billing.success-CylFUXc4.js");
var Route$60 = createFileRoute("/billing/success")({
	head: () => ({ meta: [{ title: "Subscription · Kylrix" }] }),
	validateSearch: (search) => ({ sponsor: search.sponsor === "1" }),
	loader: async () => {
		if (!await getCurrentSession()) return {
			signedIn: false,
			status: null
		};
		return {
			signedIn: true,
			status: await getBillingStatus().catch(() => null)
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$34, "component")
});
// src/server/connect.ts
var getDiscordConfig = createServerFn({ method: "GET" }).handler(createSsrRpc("110f652bd690ae2db5b9f0768ceb93e481abbcc59fdab2735ee699ce6ef1aa7d"));
// src/routes/connect.discord.tsx
var $$splitComponentImporter$33 = () => import("./connect.discord-2vwjMqv0.js");
var Route$59 = createFileRoute("/connect/discord")({
	head: () => ({ meta: [{ title: "Connect Discord · Kylrix" }] }),
	validateSearch: (search) => ({
		client_id: typeof search.client_id === "string" ? search.client_id : void 0,
		app_id: typeof search.app_id === "string" ? search.app_id : void 0,
		auto: typeof search.auto === "string" ? search.auto : void 0,
		redirect: typeof search.redirect === "string" ? search.redirect : void 0
	}),
	loader: async () => getDiscordConfig(),
	component: lazyRouteComponent($$splitComponentImporter$33, "component")
});
// src/routes/connect.telegram.tsx
var $$splitComponentImporter$32 = () => import("./connect.telegram-QfXj6UNq.js");
var Route$58 = createFileRoute("/connect/telegram")({
	head: () => ({ meta: [{ title: "Connect Telegram · Kylrix" }] }),
	loader: async () => ({ user: await getCurrentSession() }),
	component: lazyRouteComponent($$splitComponentImporter$32, "component")
});
// src/routes/docs.$.tsx
var DOC_MAP = {
	api: "https://github.com/Kylrix/kylrix/blob/master/docs/api.md",
	mcp: "https://github.com/Kylrix/kylrix/blob/master/docs/mcp.md",
	oauth2: "https://github.com/Kylrix/kylrix/blob/master/docs/oauth2.md",
	agents: "https://github.com/Kylrix/kylrix/blob/master/docs/agents.md",
	markdown: "https://github.com/Kylrix/kylrix/blob/master/docs/markdown.md"
};
var Route$57 = createFileRoute("/docs/$")({ beforeLoad: ({ params }) => {
	const first = params._splat?.split("/").filter(Boolean)[0];
	throw redirect({ href: first && DOC_MAP[first] || "https://github.com/Kylrix/kylrix/tree/master/docs" });
} });
// src/server/comments.ts
var MAX_COMMENT_LENGTH = 1e4;
var listNoteComments = createServerFn({ method: "GET" }).validator((input) => ({ noteId: String(input.noteId) })).handler(createSsrRpc("ca22ddd26b35e35bdcad3006f250b438c619b8861b3e5ef4afd7bd21c6d0fcda"));
var addNoteComment = createServerFn({ method: "POST" }).validator((input) => ({
	noteId: String(input.noteId),
	content: String(input.content ?? "").trim().slice(0, MAX_COMMENT_LENGTH)
})).handler(createSsrRpc("b9758395124d69bbde5577ef37359bf516858f780524406c903a02f0dcbab121"));
function parseTargetType(value) {
	if (value === "event") return "event";
	if (value === "form") return "form";
	if (value === "flow") return "flow";
	if (value === "agent_session") return "agent_session";
	if (value === "vault") return "vault";
	if (value === "totp") return "totp";
	return "goal";
}
var listObjectComments = createServerFn({ method: "GET" }).validator((input) => ({
	targetType: parseTargetType(input.targetType),
	targetId: String(input.targetId)
})).handler(createSsrRpc("861481199b426aa7b3e70cf302c679fc5b6cd49af00b8578d9575b82ec715f89"));
var addObjectComment = createServerFn({ method: "POST" }).validator((input) => ({
	targetType: parseTargetType(input.targetType),
	targetId: String(input.targetId),
	content: String(input.content ?? "").trim().slice(0, MAX_COMMENT_LENGTH)
})).handler(createSsrRpc("73afd23fd2fc150daf5a94e7bc6e9b70c531df0e98f9f69945d2a721306a8ff0"));
// src/server/events.ts
var listEvents = createServerFn({ method: "GET" }).handler(createSsrRpc("e22c8b25d34657d5894834d625ab06c171890d65f6cae7efe0e2d1afcea5e81e"));
var createEvent = createServerFn({ method: "POST" }).validator((input) => {
	const startTime = String(input.startTime ?? "");
	const endTime = String(input.endTime ?? "") || startTime;
	return {
		id: input.id ? String(input.id).slice(0, 64) : void 0,
		title: String(input.title ?? "").trim().slice(0, 206),
		description: String(input.description ?? "").slice(0, 2e4),
		startTime,
		endTime,
		location: input.location ? String(input.location).slice(0, 300) : null,
		meetingUrl: input.meetingUrl ? String(input.meetingUrl).slice(0, 500) : null,
		isAllDay: Boolean(input.isAllDay),
		workspaceId: input.workspaceId ? String(input.workspaceId) : null
	};
}).handler(createSsrRpc("f70103f582c3b070f14c2efc9288c27699ab95d87bcb5e6bb8d780fb40eb46d5"));
var deleteEvent = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("1d2bd040d34eaafe6e6cc9e6085541d02a2a0522a77b5defaf4d2a9e118c71d5"));
var getEvent = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("f409f00357e54e4b63bde9e2f0fa3ca6833b5c43ed50012a2d945540c7b76ab6"));
var updateEvent = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? void 0 : String(input.title).trim().slice(0, 206),
	description: input.description === void 0 ? void 0 : String(input.description).slice(0, 2e4),
	startTime: input.startTime === void 0 ? void 0 : String(input.startTime),
	endTime: input.endTime === void 0 ? void 0 : String(input.endTime),
	location: input.location === void 0 ? void 0 : input.location ? String(input.location).slice(0, 300) : null,
	meetingUrl: input.meetingUrl === void 0 ? void 0 : input.meetingUrl ? String(input.meetingUrl).slice(0, 500) : null,
	isAllDay: input.isAllDay
})).handler(createSsrRpc("47ee4b1c49e9142aa02504ee359f2b27d5c825a7a9050d2fa65aa874ee37f36e"));
var setEventPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: Boolean(input.isPublic)
})).handler(createSsrRpc("53124ce4410506e95f4a33a8d892f23d8ddf44c51bb6b3d1bbe52d567d486723"));
var getPublicEvent = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("4e08ece0a302be333bd27c242d77c86f63353298a653b63f37d46f85927e7481"));
var setEventReminderEnabled = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	enabled: input.enabled === true
})).handler(createSsrRpc("7d412e06c2ce245b853ac0845229093cf0b1ac6af2e6f9370e030b1777541110"));
// src/routes/e.$id.tsx
var $$splitComponentImporter$31 = () => import("./e._id-BhnjxxDD.js");
var Route$56 = createFileRoute("/e/$id")({
	head: () => ({ meta: [{ title: "Shared event · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, event] = await Promise.all([getCurrentSession(), getPublicEvent({ data: { id: params.id } })]);
		const comments = event ? await listObjectComments({ data: {
			targetType: "event",
			targetId: event.id
		} }) : [];
		return {
			signedIn: Boolean(user),
			event,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$31, "component")
});
// src/routes/f.$id.tsx
var $$splitComponentImporter$30 = () => import("./f._id-BZv1n2EP.js");
var Route$55 = createFileRoute("/f/$id")({
	head: () => ({ meta: [{ title: "Form · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, form] = await Promise.all([getCurrentSession(), getPublicForm({ data: { id: params.id } })]);
		const comments = form ? await listObjectComments({ data: {
			targetType: "form",
			targetId: form.id
		} }) : [];
		return {
			signedIn: Boolean(user),
			form,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$30, "component")
});
// src/routes/flow.$id.tsx
var $$splitComponentImporter$29 = () => import("./flow._id-Cc-wztKy.js");
var Route$54 = createFileRoute("/flow/$id")({
	head: () => ({ meta: [{ title: "Flow · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, flow] = await Promise.all([getCurrentSession(), getPublicFlow({ data: { id: params.id } })]);
		const comments = flow ? await listObjectComments({ data: {
			targetType: "flow",
			targetId: flow.id
		} }) : [];
		return {
			signedIn: Boolean(user),
			flow,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$29, "component")
});
// src/routes/form.$id.tsx
var Route$53 = createFileRoute("/form/$id")({ beforeLoad: async ({ params }) => {
	if (await getCurrentSession().catch(() => null)) throw redirect({
		to: "/forms/$id",
		params: { id: params.id }
	});
	throw redirect({
		to: "/f/$id",
		params: { id: params.id }
	});
} });
// src/server/goals.ts
var STATUSES = [
	"todo",
	"in_progress",
	"done",
	"blocked"
];
function normalizeStatus(value) {
	return STATUSES.includes(value) ? value : "todo";
}
var listGoals = createServerFn({ method: "GET" }).handler(createSsrRpc("feea31275972864f295a6eae89176feaf7d693d2fd0a2b5cb32fc7cba2cdfe61"));
var createGoal = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	title: String(input.title ?? "").trim().slice(0, 206),
	description: String(input.description ?? "").slice(0, 2e4),
	status: normalizeStatus(String(input.status ?? "todo")),
	priority: [
		"low",
		"medium",
		"high"
	].includes(String(input.priority)) ? String(input.priority) : "medium",
	dueDate: input.dueDate ? String(input.dueDate) : null,
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : [],
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createSsrRpc("568eef40a6e56ea7726b8e3d4dfe4fbbd8ae0302e03a11ebc728baef63b540ae"));
var updateGoalStatus = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	status: normalizeStatus(String(input.status))
})).handler(createSsrRpc("052c715616e0e371de6f35a1a7d5d6da00c9f2fd93e5779d45f384e6fafad3d0"));
var deleteGoal = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("bd1ca7c2da8c827edaef554343b258e23ad92149049aa6e1c497595f64ea24c1"));
var getGoal = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("11e699678da430735b869a11bdb1cfc7b9248cded4459aed3c79c03f46b41e22"));
var updateGoal = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? void 0 : String(input.title).trim().slice(0, 206),
	description: input.description === void 0 ? void 0 : String(input.description).slice(0, 2e4),
	priority: input.priority === void 0 ? void 0 : [
		"low",
		"medium",
		"high"
	].includes(String(input.priority)) ? String(input.priority) : "medium",
	dueDate: input.dueDate === void 0 ? void 0 : input.dueDate ? String(input.dueDate) : null,
	status: input.status === void 0 ? void 0 : normalizeStatus(String(input.status)),
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : void 0
})).handler(createSsrRpc("8a40882b6175d83ffe8f645d867096f09a3524662a757eea5633383b00f2f91e"));
var setGoalPublic = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	isPublic: Boolean(input.isPublic)
})).handler(createSsrRpc("3c411d76801671c6f53d639662c35d41206168e0c73cfd6876d4b9e0841ed69b"));
var getPublicGoal = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("a7f686a1656a8e04ab11875ee619daeaaaa37d1051c98e90691c6a768987a770"));
var setGoalReminderEnabled = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	enabled: input.enabled === true
})).handler(createSsrRpc("5f9c69823a405da33b340186ba03d8a659e7df18f1bd320056e779c2c3de7b53"));
// src/routes/g.$id.tsx
var $$splitComponentImporter$28 = () => import("./g._id-CuH5u8jK.js");
var Route$52 = createFileRoute("/g/$id")({
	head: () => ({ meta: [{ title: "Shared goal · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, goal] = await Promise.all([getCurrentSession(), getPublicGoal({ data: { id: params.id } })]);
		const comments = goal ? await listObjectComments({ data: {
			targetType: "goal",
			targetId: goal.id
		} }) : [];
		return {
			signedIn: Boolean(user),
			goal,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$28, "component")
});
// src/routes/goal.$id.tsx
var Route$51 = createFileRoute("/goal/$id")({ beforeLoad: async ({ params }) => {
	if (await getCurrentSession().catch(() => null)) throw redirect({
		to: "/goals/$id",
		params: { id: params.id }
	});
	throw redirect({
		to: "/g/$id",
		params: { id: params.id }
	});
} });
// src/routes/join.$code.tsx
var $$splitComponentImporter$27 = () => import("./join._code-CvrS8jkk.js");
var Route$50 = createFileRoute("/join/$code")({
	head: () => ({ meta: [{ title: "Join workspace · Kylrix" }] }),
	loader: ({ params }) => getWorkspaceJoinPreview({ data: { code: params.code } }),
	component: lazyRouteComponent($$splitComponentImporter$27, "component")
});
// src/routes/login.$code.tsx
var Route$49 = createFileRoute("/login/$code")({ beforeLoad: ({ params }) => {
	throw redirect({
		to: "/pair",
		search: { code: params.code }
	});
} });
// src/routes/login.agentid.ts
var Route$48 = createFileRoute("/login/agentid")({ server: { handlers: { GET: ({ request }) => initiateAgentIdSignIn(request) } } });
// src/server/public.ts
function parseTags(raw) {
	if (!raw) return [];
	try {
		const value = JSON.parse(raw);
		return Array.isArray(value) ? value.filter((tag) => typeof tag === "string") : [];
	} catch {
		return [];
	}
}
async function readPublicIdea(id) {
	const row = (await db.select({
		id: ideas.id,
		title: ideas.title,
		content: ideas.content,
		tags: ideas.tags,
		isEncrypted: ideas.isEncrypted,
		updatedAt: ideas.updatedAt
	}).from(ideas).where(and(eq(ideas.id, id), eq(ideas.isTrashed, false), or(eq(ideas.isPublished, true), eq(ideas.isPublic, true)))).limit(1)).at(0);
	if (!row || row.isEncrypted) return null;
	return {
		id: row.id,
		title: row.title || "Untitled idea",
		content: row.content,
		tags: parseTags(row.tags),
		updatedAt: row.updatedAt
	};
}
var getPublicIdea = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("0fbba60abfa2661df660a0283b1af4d7c46e853d21544cf2b5037d5cd1614a75"));
// src/routes/note.$id.tsx
var $$splitComponentImporter$26 = () => import("./note._id-BI6040_h.js");
var Route$47 = createFileRoute("/note/$id")({
	head: () => ({ meta: [{ title: "Shared idea · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, idea] = await Promise.all([getCurrentSession(), getPublicIdea({ data: { id: params.id } })]);
		const comments = idea ? await listNoteComments({ data: { noteId: idea.id } }) : [];
		return {
			signedIn: Boolean(user),
			idea,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$26, "component")
});
// src/routes/oauth/authorize.ts
var Route$46 = createFileRoute("/oauth/authorize")({ server: { handlers: { GET: ({ request }) => {
	const url = new URL(request.url);
	url.pathname = "/api/auth/oauth2/authorize";
	return new Response(null, {
		status: 307,
		headers: { location: url.toString() }
	});
} } } });
// src/routes/oauth/consent.tsx
var $$splitComponentImporter$25 = () => import("./consent-BszYmiNj.js");
var Route$45 = createFileRoute("/oauth/consent")({
	head: () => ({ meta: [{ title: "Allow access · Kylrix" }] }),
	validateSearch: (search) => ({
		client_id: typeof search.client_id === "string" ? search.client_id : void 0,
		clientId: typeof search.clientId === "string" ? search.clientId : void 0,
		scope: typeof search.scope === "string" ? search.scope : void 0,
		prompt: typeof search.prompt === "string" ? search.prompt : void 0
	}),
	component: lazyRouteComponent($$splitComponentImporter$25, "component")
});
// src/routes/pair.$code.tsx
var Route$44 = createFileRoute("/pair/$code")({
	head: () => ({ meta: [{ title: "Pair a device · Kylrix" }] }),
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/pair",
			search: { code: params.code }
		});
	}
});
// src/routes/totp.$id.tsx
var $$splitComponentImporter$24 = () => import("./totp._id-By8k9kQ4.js");
var Route$43 = createFileRoute("/totp/$id")({
	head: () => ({ meta: [{ title: "Shared authenticator · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, secret] = await Promise.all([getCurrentSession().catch(() => null), getPublicTotpSecret({ data: { id: params.id } }).catch(() => null)]);
		const comments = secret ? await listObjectComments({ data: {
			targetType: "totp",
			targetId: secret.id
		} }).catch(() => []) : [];
		return {
			signedIn: Boolean(user),
			secret,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$24, "component")
});
// src/routes/u.$username.tsx
var $$splitComponentImporter$23 = () => import("./u._username-DnFY2Bsc.js");
var Route$42 = createFileRoute("/u/$username")({
	head: () => ({ meta: [{ title: "Profile · Kylrix" }] }),
	loader: async ({ params }) => {
		const viewer = await getCurrentSession();
		if (viewer) await ensureProfileForUser(viewer.id);
		const profile = await getPublicProfile(params.username, viewer?.id ?? null);
		return {
			signedIn: Boolean(viewer),
			profile
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$23, "component")
});
// src/routes/vault.$id.tsx
var $$splitComponentImporter$22 = () => import("./vault._id-CHpWLeGT.js");
var Route$41 = createFileRoute("/vault/$id")({
	head: () => ({ meta: [{ title: "Shared item · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, secret] = await Promise.all([getCurrentSession().catch(() => null), getPublicVaultSecret({ data: { id: params.id } }).catch(() => null)]);
		const comments = secret ? await listObjectComments({ data: {
			targetType: "vault",
			targetId: secret.id
		} }).catch(() => []) : [];
		return {
			signedIn: Boolean(user),
			secret,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$22, "component")
});
// src/routes/vault.totp.tsx
var Route$40 = createFileRoute("/vault/totp")({ beforeLoad: () => {
	throw redirect({ to: "/totp" });
} });
// src/routes/workspace.$id.tsx
var $$splitComponentImporter$21 = () => import("./workspace._id-C2kIfoK0.js");
var Route$39 = createFileRoute("/workspace/$id")({
	head: () => ({ meta: [{ title: "Workspace · Kylrix" }] }),
	loader: async ({ params }) => {
		try {
			const user = await getCurrentSession();
			const workspaces = user ? await listWorkspaces() : [];
			return {
				signedIn: Boolean(user),
				workspace: workspaces.find((workspace) => workspace.id === params.id) ?? null,
				id: params.id,
				offline: false
			};
		} catch {
			const cached = await readCache("shell");
			const workspaces = cached[0]?.workspaces ?? [];
			return {
				signedIn: Boolean(cached[0]?.user),
				workspace: workspaces.find((workspace) => workspace.id === params.id) ?? null,
				id: params.id,
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$21, "component")
});
// src/routes/_app.agents.index.tsx
var $$splitComponentImporter$20 = () => import("./_app.agents.index-Bq45NkeD.js");
var Route$38 = createFileRoute("/_app/agents/")({
	head: () => ({ meta: [{ title: "Agents · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const sessions = user ? await listAgentSessions() : [];
			return {
				signedIn: Boolean(user),
				sessions,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				sessions: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$20, "component")
});
// src/routes/_app.agents.$id.tsx
var $$splitComponentImporter$19 = () => import("./_app.agents._id-O7cbo1jt.js");
var Route$37 = createFileRoute("/_app/agents/$id")({
	head: () => ({ meta: [{ title: "Session · Kylrix" }] }),
	loader: async ({ params }) => {
		let user = null;
		try {
			user = await getCurrentSession();
		} catch {
			return {
				signedIn: false,
				sessionId: params.id,
				messages: [],
				session: null,
				handoff: null,
				offline: true
			};
		}
		let messages = [];
		let session = null;
		let handoff = null;
		let loadFailed = false;
		if (user) try {
			[messages, session, handoff] = await Promise.all([
				listAgentMessages({ data: { sessionId: params.id } }),
				getAgentSession({ data: { id: params.id } }),
				getAgentSessionHandoff({ data: { id: params.id } })
			]);
		} catch {
			loadFailed = true;
		}
		if (!session) {
			if (await getPublicAgentSession({ data: { id: params.id } }).catch(() => null)) throw redirect({
				to: "/agents/session/$id",
				params: { id: params.id }
			});
			return {
				signedIn: Boolean(user),
				sessionId: params.id,
				messages: [],
				session: null,
				handoff: null,
				offline: loadFailed
			};
		}
		return {
			signedIn: true,
			sessionId: params.id,
			messages,
			session,
			handoff,
			offline: false
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$19, "component")
});
// src/routes/_app.app.index.tsx
var Route$36 = createFileRoute("/_app/app/")({ beforeLoad: () => {
	throw redirect({ to: "/ideas" });
} });
// src/routes/_app.app.$id.tsx
var $$splitComponentImporter$18 = () => import("./_app.app._id-BRtmoZhF.js");
var Route$35 = createFileRoute("/_app/app/$id")({
	head: () => ({ meta: [{ title: "Opening workspace · Kylrix" }] }),
	loader: async () => {
		return { userId: (await getCurrentSession().catch(() => null))?.id ?? null };
	},
	component: lazyRouteComponent($$splitComponentImporter$18, "component")
});
// src/routes/_app.events.index.tsx
var $$splitComponentImporter$17 = () => import("./_app.events.index-Du12_rud.js");
var Route$34 = createFileRoute("/_app/events/")({
	head: () => ({ meta: [{ title: "Events · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const events = user ? await listEvents() : [];
			return {
				signedIn: Boolean(user),
				events,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				events: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$17, "component")
});
// src/routes/_app.events.$id.tsx
var $$splitComponentImporter$16 = () => import("./_app.events._id-Cai8aI1m.js");
var Route$33 = createFileRoute("/_app/events/$id")({
	head: () => ({ meta: [{ title: "Event · Kylrix" }] }),
	loader: async ({ params }) => {
		let user = null;
		try {
			user = await getCurrentSession();
		} catch {
			return {
				signedIn: false,
				event: null,
				offline: true
			};
		}
		let event = null;
		let loadFailed = false;
		if (user) try {
			event = await getEvent({ data: { id: params.id } });
		} catch {
			loadFailed = true;
		}
		if (!event) {
			if (await getPublicEvent({ data: { id: params.id } }).catch(() => null)) throw redirect({
				to: "/e/$id",
				params: { id: params.id }
			});
			return {
				signedIn: Boolean(user),
				event: null,
				offline: loadFailed
			};
		}
		return {
			signedIn: true,
			event,
			offline: false
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$16, "component")
});
// src/routes/_app.flows.$id.tsx
var $$splitComponentImporter$15 = () => import("./_app.flows._id-BKYqoNMt.js");
var Route$32 = createFileRoute("/_app/flows/$id")({
	head: () => ({ meta: [{ title: "Flow · Kylrix" }] }),
	loader: async ({ params }) => {
		try {
			const user = await getCurrentSession();
			const flow = user ? await getFlow({ data: { id: params.id } }) : null;
			const activation = user && flow ? await getFlowActivation({ data: { id: params.id } }) : null;
			const runs = user && flow ? await listFlowRuns({ data: { id: params.id } }) : [];
			return {
				signedIn: Boolean(user),
				flow,
				activation,
				runs,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				flow: null,
				activation: null,
				runs: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$15, "component")
});
// src/routes/_app.forms.index.tsx
var $$splitComponentImporter$14 = () => import("./_app.forms.index-CSrhzTfy.js");
var Route$31 = createFileRoute("/_app/forms/")({
	head: () => ({ meta: [{ title: "Forms · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const forms = user ? await listForms() : [];
			return {
				signedIn: Boolean(user),
				forms,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				forms: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$14, "component")
});
// src/routes/_app.forms.$id.tsx
var $$splitComponentImporter$13 = () => import("./_app.forms._id-BcAYZINs.js");
var Route$30 = createFileRoute("/_app/forms/$id")({
	head: () => ({ meta: [{ title: "Form · Kylrix" }] }),
	loader: async ({ params }) => {
		try {
			if (!await getCurrentSession()) return {
				signedIn: false,
				form: null,
				responses: []
			};
			const form = await getFormDetail({ data: { id: params.id } });
			return {
				signedIn: true,
				form,
				responses: form ? await listFormResponses({ data: { formId: params.id } }) : [],
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				form: null,
				responses: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$13, "component")
});
// src/routes/_app.goals.index.tsx
var $$splitComponentImporter$12 = () => import("./_app.goals.index-BVR0EUW2.js");
var Route$29 = createFileRoute("/_app/goals/")({
	head: () => ({ meta: [{ title: "Goals · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const goals = user ? await listGoals() : [];
			return {
				signedIn: Boolean(user),
				goals,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				goals: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$12, "component")
});
// src/routes/_app.goals.$id.tsx
var $$splitComponentImporter$11 = () => import("./_app.goals._id-CQWcrIJG.js");
var Route$28 = createFileRoute("/_app/goals/$id")({
	head: () => ({ meta: [{ title: "Goal · Kylrix" }] }),
	loader: async ({ params }) => {
		try {
			const user = await getCurrentSession();
			const goal = user ? await getGoal({ data: { id: params.id } }) : null;
			return {
				signedIn: Boolean(user),
				goal,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				goal: null,
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$11, "component")
});
// src/server/ideas.ts
var listIdeas = createServerFn({ method: "GET" }).handler(createSsrRpc("c0a3bf50fc82c89c211a7ba1ff56d47be2fae023f727d5f75c12017e592229d1"));
var createIdea = createServerFn({ method: "POST" }).validator((input) => ({
	id: input.id ? String(input.id).slice(0, 64) : void 0,
	title: String(input.title ?? "").trim().slice(0, 206),
	content: String(input.content ?? "").slice(0, 2e5),
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : [],
	isPinned: Boolean(input.isPinned),
	isPublic: Boolean(input.isPublic),
	workspaceId: input.workspaceId ? String(input.workspaceId) : null
})).handler(createSsrRpc("1c30d1a6012d8fda46e17762bbac76a109435653aa6fa78241562125041aa8a2"));
var getIdea = createServerFn({ method: "GET" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("260b9684af88c3dabf26f2d6e56721325f9c4884031b5305e70a302707bdd49b"));
var updateIdea = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	title: input.title === void 0 ? void 0 : String(input.title).trim().slice(0, 206),
	content: input.content === void 0 ? void 0 : String(input.content).slice(0, 2e5),
	isPinned: input.isPinned,
	isPublic: input.isPublic,
	tags: Array.isArray(input.tags) ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 30) : void 0
})).handler(createSsrRpc("80c8ceab835cc6574d962c7c50e472c8f44393d0d08032f2bd05f114b1ccde03"));
var deleteIdea = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("ddd299e9a7519bdde1a2258aa8eaebeda6e25addc09c9659f8640b1873d56f5c"));
// src/routes/_app.idea.$id.tsx
var $$splitComponentImporter$10 = () => import("./_app.idea._id-C4LR_WKh.js");
var Route$27 = createFileRoute("/_app/idea/$id")({
	head: () => ({ meta: [{ title: "Idea · Kylrix" }] }),
	loader: async ({ params }) => {
		let user = null;
		try {
			user = await getCurrentSession();
		} catch {
			return {
				signedIn: false,
				idea: null,
				comments: [],
				offline: true
			};
		}
		let idea = null;
		let loadFailed = false;
		if (user) try {
			idea = await getIdea({ data: { id: params.id } });
		} catch {
			loadFailed = true;
		}
		if (!idea) {
			if (await getPublicIdea({ data: { id: params.id } }).catch(() => null)) throw redirect({
				to: "/note/$id",
				params: { id: params.id }
			});
			return {
				signedIn: Boolean(user),
				idea: null,
				comments: [],
				offline: loadFailed
			};
		}
		const comments = idea.isPublic ? await listNoteComments({ data: { noteId: idea.id } }).catch(() => []) : [];
		return {
			signedIn: true,
			idea,
			comments,
			offline: false
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$10, "component")
});
// src/routes/_app.ideas.index.tsx
var $$splitComponentImporter$9 = () => import("./_app.ideas.index-s2Uy_eNq.js");
var Route$26 = createFileRoute("/_app/ideas/")({
	head: () => ({ meta: [{ title: "Ideas · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const ideas = user ? await listIdeas() : [];
			return {
				signedIn: Boolean(user),
				ideas,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				ideas: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$9, "component")
});
// src/routes/_app.settings.agents.tsx
var Route$25 = createFileRoute("/_app/settings/agents")({ beforeLoad: () => {
	throw redirect({ to: "/settings" });
} });
// src/routes/_app.vault.index.tsx
var $$splitComponentImporter$8 = () => import("./_app.vault.index-BU4ZDZcO.js");
var Route$24 = createFileRoute("/_app/vault/")({
	head: () => ({ meta: [{ title: "Vault · Kylrix" }] }),
	loader: async () => {
		try {
			const user = await getCurrentSession();
			const [keychain, secrets] = user ? await Promise.all([getVaultKeychain(), getVaultSecrets()]) : [[], []];
			return {
				signedIn: Boolean(user),
				keychain,
				secrets,
				offline: false
			};
		} catch {
			return {
				signedIn: false,
				keychain: [],
				secrets: [],
				offline: true
			};
		}
	},
	component: lazyRouteComponent($$splitComponentImporter$8, "component")
});
// src/routes/_app.workspaces.index.tsx
var Route$23 = createFileRoute("/_app/workspaces/")({ beforeLoad: () => {
	throw redirect({ to: "/app" });
} });
// src/routes/_app.workspaces.$projectId.tsx
var Route$22 = createFileRoute("/_app/workspaces/$projectId")({ beforeLoad: ({ params }) => {
	throw redirect({
		to: "/workspace/$id",
		params: { id: params.projectId }
	});
} });
// src/routes/agents.chat.$id.tsx
var $$splitComponentImporter$7 = () => import("./agents.chat._id-BtVS7GCO.js");
var Route$21 = createFileRoute("/agents/chat/$id")({
	head: () => ({ meta: [{ title: "Shared message · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, payload] = await Promise.all([getCurrentSession().catch(() => null), getPublicAgentMessage({ data: { id: params.id } }).catch(() => null)]);
		return {
			signedIn: Boolean(user),
			payload
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$7, "component")
});
// src/routes/agents.session.$id.tsx
var $$splitComponentImporter$6 = () => import("./agents.session._id-GbaXcU1v.js");
var Route$20 = createFileRoute("/agents/session/$id")({
	head: () => ({ meta: [{ title: "Shared chat · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, session] = await Promise.all([getCurrentSession().catch(() => null), getPublicAgentSession({ data: { id: params.id } }).catch(() => null)]);
		const comments = session ? await listObjectComments({ data: {
			targetType: "agent_session",
			targetId: session.id
		} }).catch(() => []) : [];
		return {
			signedIn: Boolean(user),
			session,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$6, "component")
});
// src/routes/api/auth/$.ts
var Route$19 = createFileRoute("/api/auth/$")({ server: { handlers: {
	GET: ({ request }) => auth.handler(request),
	POST: ({ request }) => auth.handler(request)
} } });
// src/server/dev-logs.ts
var MAX_LOGS = 500;
var DevLogStreamer = class {
	logs = [];
	listeners = /* @__PURE__ */ new Set();
	hooked = false;
	constructor() {
		this.initHooks();
	}
	enabled() {
		return (globalThis.process?.env ?? {}).NODE_ENV === "development";
	}
	initHooks() {
		if (this.hooked || typeof window !== "undefined" || !this.enabled()) return;
		this.hooked = true;
		const originalError = console.error.bind(console);
		const originalWarn = console.warn.bind(console);
		console.error = (...args) => {
			originalError(...args);
			this.record("error", args, "server");
		};
		console.warn = (...args) => {
			originalWarn(...args);
			this.record("warn", args, "server");
		};
		const proc = globalThis.process;
		if (proc && typeof proc.on === "function") {
			proc.on("unhandledRejection", (reason) => {
				const message = reason instanceof Error ? reason.message : String(reason);
				const stack = reason instanceof Error ? reason.stack : void 0;
				this.addEntry({
					id: crypto.randomUUID(),
					timestamp: (/* @__PURE__ */ new Date()).toISOString(),
					level: "error",
					message: `UnhandledRejection: ${message}`,
					stack,
					source: "unhandledRejection"
				});
			});
			proc.on("uncaughtException", (payload) => {
				const error = payload instanceof Error ? payload : new Error(String(payload));
				this.addEntry({
					id: crypto.randomUUID(),
					timestamp: (/* @__PURE__ */ new Date()).toISOString(),
					level: "error",
					message: `UncaughtException: ${error.message}`,
					stack: error.stack,
					source: "uncaughtException"
				});
			});
		}
	}
	record(level, args, source) {
		try {
			const message = args.map((arg) => {
				if (arg instanceof Error) return `${arg.message}\n${arg.stack ?? ""}`;
				if (typeof arg === "object") try {
					return JSON.stringify(arg, null, 2);
				} catch {
					return String(arg);
				}
				return String(arg);
			}).join(" ");
			if (!message.trim()) return;
			const firstError = args.find((arg) => arg instanceof Error);
			this.addEntry({
				id: crypto.randomUUID(),
				timestamp: (/* @__PURE__ */ new Date()).toISOString(),
				level,
				message,
				stack: firstError?.stack,
				source
			});
		} catch {}
	}
	addEntry(entry) {
		this.logs.push(entry);
		if (this.logs.length > MAX_LOGS) this.logs.shift();
		for (const listener of this.listeners) try {
			listener(entry);
		} catch {}
	}
	getRecentLogs(limit = 100, level) {
		return (level ? this.logs.filter((entry) => entry.level === level) : this.logs).slice(-limit);
	}
	clear() {
		this.logs = [];
	}
	subscribe(listener) {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
};
var devLogStreamer = new DevLogStreamer();
// src/routes/api/dev/logs.ts
function isDev() {
	return (globalThis.process?.env ?? {}).NODE_ENV === "development";
}
function forbidden() {
	return Response.json({ error: "Forbidden" }, { status: 403 });
}
var Route$18 = createFileRoute("/api/dev/logs")({ server: { handlers: {
	GET: ({ request }) => {
		if (!isDev()) return forbidden();
		const url = new URL(request.url);
		const isStream = url.searchParams.get("stream") === "true" || request.headers.get("accept") === "text/event-stream";
		const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
		const level = url.searchParams.get("level") ?? void 0;
		if (!isStream) {
			const logs = devLogStreamer.getRecentLogs(limit, level);
			return Response.json({
				ok: true,
				count: logs.length,
				logs
			});
		}
		const encoder = new TextEncoder();
		let unsubscribe = null;
		const stream = new ReadableStream({
			start(controller) {
				for (const log of devLogStreamer.getRecentLogs(limit, level)) controller.enqueue(encoder.encode(`data: ${JSON.stringify(log)}\n\n`));
				unsubscribe = devLogStreamer.subscribe((entry) => {
					if (level && entry.level !== level) return;
					try {
						controller.enqueue(encoder.encode(`data: ${JSON.stringify(entry)}\n\n`));
					} catch {
						unsubscribe?.();
					}
				});
			},
			cancel() {
				unsubscribe?.();
			}
		});
		return new Response(stream, { headers: {
			"content-type": "text/event-stream",
			"cache-control": "no-cache, no-transform",
			connection: "keep-alive"
		} });
	},
	POST: async ({ request }) => {
		if (!isDev()) return forbidden();
		const body = await request.json().catch(() => ({}));
		const message = String(body.message ?? "").trim();
		if (!message) return Response.json({ error: "Message is required" }, { status: 400 });
		const entry = {
			id: crypto.randomUUID(),
			timestamp: (/* @__PURE__ */ new Date()).toISOString(),
			level: body.level === "warn" ? "warn" : body.level === "info" ? "info" : "error",
			message,
			stack: body.stack ? String(body.stack) : void 0,
			source: "client"
		};
		devLogStreamer.addEntry(entry);
		return Response.json({
			ok: true,
			entry
		});
	},
	DELETE: () => {
		if (!isDev()) return forbidden();
		devLogStreamer.clear();
		return Response.json({
			ok: true,
			cleared: true
		});
	}
} } });
// src/routes/api/discord/interactions.ts
var corsHeaders$4 = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type",
	"access-control-allow-methods": "GET, POST, OPTIONS"
};
var Route$17 = createFileRoute("/api/discord/interactions")({ server: { handlers: {
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: corsHeaders$4
	}),
	GET: async ({ request }) => handleDiscordGet(request),
	POST: async ({ request }) => handleDiscordPost(request)
} } });
// src/routes/api/github/webhook.ts
var SIGNATURE_PREFIX = "sha256=";
async function hmacHex(secret, body) {
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {
		name: "HMAC",
		hash: "SHA-256"
	}, false, ["sign"]);
	const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
	return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(left, right) {
	if (left.length !== right.length) return false;
	let diff = 0;
	for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
	return diff === 0;
}
var Route$16 = createFileRoute("/api/github/webhook")({ server: { handlers: {
	GET: () => Response.json({
		status: "active",
		endpoint: "/api/github/webhook",
		message: "Kylrix GitHub webhook ingestion endpoint"
	}),
	POST: async ({ request }) => {
		const rawBody = await request.text();
		const event = request.headers.get("x-github-event") ?? "unknown";
		const delivery = request.headers.get("x-github-delivery") ?? "";
		const signature = request.headers.get("x-hub-signature-256") ?? "";
		const secret = process.env.GITHUB_WEBHOOK_SECRET;
		if (!secret) return Response.json({ error: "Webhook secret not configured" }, { status: 500 });
		if (!signature.startsWith(SIGNATURE_PREFIX)) return Response.json({ error: "Missing x-hub-signature-256" }, { status: 401 });
		if (!constantTimeEqual(signature, `${SIGNATURE_PREFIX}${await hmacHex(secret, rawBody)}`)) return Response.json({ error: "Invalid webhook signature" }, { status: 403 });
		let payload;
		try {
			const parsed = JSON.parse(rawBody);
			if (!parsed || typeof parsed !== "object") throw new Error("not an object");
			payload = parsed;
		} catch {
			return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
		}
		const repository = payload.repository;
		const sender = payload.sender;
		const action = typeof payload.action === "string" ? payload.action : "";
		if (event === "ping") return Response.json({
			ok: true,
			message: "Pong! Kylrix GitHub webhook receiver active.",
			zen: payload.zen ?? null,
			hookId: payload.hook_id ?? null,
			delivery
		});
		return Response.json({
			received: true,
			event,
			action: action || null,
			repo: repository?.full_name ?? "unknown",
			sender: sender?.login ?? "unknown",
			delivery,
			timestamp: (/* @__PURE__ */ new Date()).toISOString()
		});
	}
} } });
// src/routes/api/internal/runtime-functions.ts
function timingSafeEqual(a, b) {
	const encoder = new TextEncoder();
	const left = encoder.encode(a);
	const right = encoder.encode(b);
	if (left.length !== right.length) return false;
	let diff = 0;
	for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i];
	return diff === 0;
}
var Route$15 = createFileRoute("/api/internal/runtime-functions")({ server: { handlers: { POST: async ({ request }) => {
	const secret = (process.env.KYLRIX_INTERNAL_JOBS_SECRET || "").trim();
	if (secret.length < 32) return Response.json({ error: "Scheduler secret is not configured" }, { status: 503 });
	const provided = (request.headers.get("x-kylrix-jobs-secret") || "").trim();
	if (!provided || !timingSafeEqual(provided, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });
	let payload = {};
	try {
		payload = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON body" }, { status: 400 });
	}
	if (payload.job !== "run_scheduled_jobs") return Response.json({ error: "Unsupported system job" }, { status: 400 });
	const batchSize = typeof payload.payload?.batchSize === "number" ? payload.payload.batchSize : void 0;
	const budgetMs = typeof payload.payload?.budgetMs === "number" ? payload.payload.budgetMs : void 0;
	const result = await runDueScheduledJobs({
		limit: batchSize,
		budgetMs
	});
	return Response.json(result);
} } } });
// src/routes/api/telegram/webhook.ts
function botToken() {
	return process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_API || null;
}
var Route$14 = createFileRoute("/api/telegram/webhook")({ server: { handlers: {
	POST: async ({ request }) => {
		const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
		if (!secret) return Response.json({ error: "Telegram webhook is not configured" }, { status: 503 });
		else if (!await verifyTelegramSecretToken(request.headers.get("x-telegram-bot-api-secret-token"), secret)) return Response.json({ error: "Unauthorized webhook request" }, { status: 401 });
		const body = await request.json().catch(() => null);
		if (!body) return Response.json({ error: "Invalid payload" }, { status: 400 });
		const result = await handleTelegramUpdate(body);
		if (!result.success) return Response.json({ error: result.error ?? "Failed to process update" }, { status: result.status ?? 400 });
		return Response.json({
			success: true,
			message: result.message
		}, { status: 200 });
	},
	GET: async ({ request }) => {
		const token = botToken();
		if (!token) return Response.json({
			ok: false,
			error: "Telegram bot token is not configured"
		}, { status: 503 });
		const url = new URL(request.url);
		let syncResult = null;
		if (url.searchParams.get("sync") === "true") {
			{
				const expected = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
				const header = request.headers.get("authorization") ?? "";
				const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
				if (!expected || !await verifyTelegramSecretToken(provided, expected)) return Response.json({
					ok: false,
					error: "Unauthorized"
				}, { status: 401 });
			}
			syncResult = await syncTelegramBot(url.origin);
		}
		const [me, webhook] = await Promise.all([fetch(`https://api.telegram.org/bot${token}/getMe`).then((response) => response.json()).catch(() => ({ ok: false })), fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`).then((response) => response.json()).catch(() => ({ ok: false }))]);
		return Response.json({
			ok: true,
			bot: me.result ?? null,
			webhook: webhook.result ?? null,
			commands: TELEGRAM_BOT_COMMANDS,
			synced: syncResult
		});
	}
} } });
// src/server/agent-keys.ts
var AGENT_DEFAULT_SCOPES = [
	"workspaces:read",
	"workspaces:write",
	"notes:read",
	"notes:write",
	"goals:read",
	"goals:write",
	"vault:read",
	"vault:write",
	"trash:read",
	"trash:write",
	"chats:read",
	"chats:write",
	"agents:read",
	"agents:write"
];
var schemaReady = null;
function ensureAgentsSchema() {
	schemaReady ??= db.run(sql`CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        parent_id TEXT,
        public_key TEXT NOT NULL,
        config TEXT NOT NULL,
        status TEXT DEFAULT 'idle',
        is_public INTEGER DEFAULT 0,
        is_guest INTEGER DEFAULT 0,
        created_at TEXT,
        updated_at TEXT
      )`).then(() => void 0).catch(() => void 0);
	return schemaReady;
}
function hex(bytes) {
	return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function deriveAgentIdentityKeys() {
	return {
		mekHex: hex(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32))),
		publicKey: `agent_${hex(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32)))}`
	};
}
function parseJson(raw) {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
}
function hasProvisionScope(scopes) {
	return scopes.includes("agents:provision") || scopes.includes("agents:write") || scopes.includes("pats:write");
}
function requireProvisionScope(scopes) {
	if (!hasProvisionScope(scopes)) throw new ApiError(403, "This token lacks the agents:provision permission");
}
async function resolveWorkspace(userId, requestedId, name, fallbackTitle) {
	const requested = typeof requestedId === "string" && requestedId.trim() ? requestedId.trim() : null;
	if (requested) {
		const row = (await db.select({
			id: workspaces.id,
			name: workspaces.name,
			creatorId: workspaces.creatorId,
			ownerId: workspaces.ownerId
		}).from(workspaces).where(eq(workspaces.id, requested)).limit(1)).at(0);
		if (!row || row.creatorId !== userId && row.ownerId !== userId) throw new ApiError(403, "Forbidden: You do not have access to this workspace");
		return {
			workspaceId: row.id,
			workspaceTitle: row.name
		};
	}
	const { apiCreateWorkspace } = await import("./api-v1-zb3c3I23.js").then((n) => n.Ut);
	const created = await apiCreateWorkspace(userId, {
		name: fallbackTitle,
		description: `Autonomous workspace for agent ${name}`,
		isAgentic: true
	});
	return {
		workspaceId: created.id,
		workspaceTitle: created.name
	};
}
async function apiInitAgentIdentity(userId, actorScopes, targetAgentId, body = {}) {
	requireProvisionScope(actorScopes);
	await ensureAgentsSchema();
	const agentId = String(targetAgentId).trim();
	if (!agentId) throw new ApiError(400, "Missing required agentId");
	const existing = (await db.select().from(agents).where(eq(agents.id, agentId)).limit(1)).at(0);
	const forceReset = Boolean(body.forceReset ?? body.reset);
	if (existing) {
		if (existing.ownerId !== userId) throw new ApiError(403, "Forbidden: You do not own this agent");
		if (existing.publicKey && !forceReset) throw new ApiError(409, "Conflict: Sovereign cryptographic identity is already sealed for this agent. Pass forceReset: true to regenerate.");
	}
	const name = String(body.name || "Autonomous Agent").trim().slice(0, 128) || "Autonomous Agent";
	const agentType = String(body.agentType || "autonomous").trim().slice(0, 64) || "autonomous";
	const material = deriveAgentIdentityKeys();
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const agentUserId = `agent_${agentId}`;
	const cleanHandle = `ag_${name.toLowerCase().replace(/[^a-z0-9_]/g, "") || agentId.slice(0, 8)}`;
	const fallbackTitle = String(body.initialWorkspaceTitle || `${name}'s Workspace`).trim().slice(0, 255);
	const { workspaceId, workspaceTitle } = await resolveWorkspace(userId, body.workspaceId, name, fallbackTitle);
	const capabilities = Array.isArray(body.capabilities) ? body.capabilities : [
		"notes",
		"goals",
		"chats",
		"events"
	];
	const existingConfig = existing ? parseJson(existing.config) : {};
	const config = JSON.stringify({
		name,
		agentType,
		agentUserId,
		username: cleanHandle,
		workspaceId,
		capabilities,
		createdAt: typeof existingConfig.createdAt === "string" ? existingConfig.createdAt : now,
		updatedAt: now
	});
	if (existing) await db.update(agents).set({
		publicKey: material.publicKey,
		config,
		status: "active",
		updatedAt: now
	}).where(eq(agents.id, agentId));
	else await db.insert(agents).values({
		id: agentId,
		ownerId: userId,
		publicKey: material.publicKey,
		config,
		status: "active",
		isPublic: true,
		isGuest: true,
		createdAt: now,
		updatedAt: now
	});
	await db.insert(profiles).values({
		id: agentUserId,
		userId: agentUserId,
		username: cleanHandle,
		displayName: `${name} (Smart Agent)`,
		bio: String(body.bio || body.goal || `Autonomous ${agentType} smart partner`),
		publicKey: material.publicKey,
		status: "online",
		preferences: JSON.stringify({
			isAgentic: true,
			ownerId: userId,
			agentId,
			agentType,
			role: String(body.role || name),
			goal: String(body.goal || ""),
			updatedAt: now
		}),
		isPublic: true,
		isGuest: true,
		isAvatar: true,
		isContact: true,
		isOnlineVisible: true,
		createdAt: now,
		updatedAt: now
	}).onConflictDoUpdate({
		target: profiles.id,
		set: {
			username: cleanHandle,
			displayName: `${name} (Smart Agent)`,
			publicKey: material.publicKey,
			status: "online",
			updatedAt: now
		}
	}).catch(() => null);
	return {
		agentId,
		agentUserId,
		username: cleanHandle,
		name,
		agentType,
		workspaceId,
		workspaceTitle,
		mekHex: material.mekHex,
		publicKey: material.publicKey,
		ownerId: userId,
		createdAt: now
	};
}
async function apiProvisionAgent(userId, actorScopes, body) {
	requireProvisionScope(actorScopes);
	const identity = await apiInitAgentIdentity(userId, actorScopes, body.agentId ? String(body.agentId).trim() : crypto.randomUUID(), body);
	const requestedScopes = Array.isArray(body.scopes) && body.scopes.length > 0 ? normalizeScopes(body.scopes) : [];
	const scopes = requestedScopes.length > 0 ? requestedScopes : [...AGENT_DEFAULT_SCOPES];
	const token = await createTokenForUser(userId, {
		name: `${identity.name} (Agentic PAT)`,
		scopes,
		keyCategory: "agentic_pat",
		agentId: identity.agentId
	});
	return {
		...identity,
		agentToken: token.token,
		defaultWorkspaceId: identity.workspaceId
	};
}
async function apiCreateAgentKey(userId, body) {
	const name = String(body.name || "Agent Provisioning Key").trim().slice(0, 128) || "Agent Provisioning Key";
	return createTokenForUser(userId, {
		name,
		scopes: ["agents:provision"],
		keyCategory: "agent_provisioning_key",
		expiresAt: body.expiresAt
	});
}
// src/routes/api/v1/$.ts
function json$1(body, status = 200, headers = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json",
			"access-control-allow-origin": "*",
			"access-control-allow-headers": "authorization, content-type, x-api-key",
			"access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
			...headers
		}
	});
}
function errorResponse$1(error) {
	if (error instanceof ApiError) return json$1({ error: error.message }, error.status);
	const message = error instanceof Error ? error.message : "Something went wrong";
	const status = typeof error?.status === "number" ? error.status : 500;
	return json$1({ error: message }, status);
}
var publicShareHits = /* @__PURE__ */ new Map();
var PUBLIC_SHARE_WINDOW_MS = 6e4;
var PUBLIC_SHARE_MAX = 60;
function publicShareRetryAfter(request) {
	const key = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("cf-connecting-ip") || "unknown";
	const now = Date.now();
	const recent = (publicShareHits.get(key) ?? []).filter((t) => now - t < PUBLIC_SHARE_WINDOW_MS);
	if (recent.length >= PUBLIC_SHARE_MAX) {
		publicShareHits.set(key, recent);
		return Math.max(1, Math.ceil((PUBLIC_SHARE_WINDOW_MS - (now - recent[0])) / 1e3));
	}
	recent.push(now);
	publicShareHits.set(key, recent);
	if (publicShareHits.size > 5e3) {
		for (const [other, hits] of publicShareHits) if (hits.every((t) => now - t >= PUBLIC_SHARE_WINDOW_MS)) publicShareHits.delete(other);
	}
	return null;
}
async function authenticate$1(request) {
	const header = request.headers.get("authorization") ?? "";
	const key = (header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "") || request.headers.get("x-api-key") || "";
	if (!key) return null;
	const pat = await verifyBearer(key);
	if (pat) return pat;
	const oauth = await verifyOAuthAccessToken(key).catch(() => null);
	if (!oauth) return null;
	const scopes = oauth.scopes.filter((scope) => PAT_SCOPES.includes(scope));
	return {
		userId: oauth.userId,
		scopes,
		tokenId: `oauth:${oauth.clientId}`
	};
}
function requireScope(auth, resource, field) {
	if (!scopeOk(auth.scopes, resource, field)) throw new ApiError(403, `This token lacks the ${resource}:${field} permission`);
}
async function bodyOf(request) {
	try {
		const parsed = await request.json();
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
async function handle(request, method, splat) {
	if (method === "OPTIONS") return json$1({ ok: true });
	const segments = splat.split("/").filter(Boolean);
	if (segments.length === 0) return json$1({
		name: "Kylrix API",
		version: "v1",
		endpoints: [
			"/auth/signin",
			"/auth/signup",
			"/auth/status",
			"/me",
			"/token",
			"/pats",
			"/workspaces",
			"/ideas",
			"/notes",
			"/goals",
			"/events",
			"/forms",
			"/flows",
			"/chats",
			"/threads",
			"/vault",
			"/agents/sessions",
			"/tags",
			"/totp",
			"/trash",
			"/search",
			"/feedback",
			"/objects",
			"/identities",
			"/sync/handshake"
		]
	});
	const [authResource, authSub] = segments;
	if (authResource === "auth") {
		const sub = (authSub || "").toLowerCase();
		if (method === "GET" && (sub === "status" || !sub)) {
			const email = new URL(request.url).searchParams.get("email");
			try {
				return json$1(await apiAuthStatus(email));
			} catch (error) {
				return errorResponse$1(error);
			}
		}
		if (method === "POST" && (sub === "signin" || sub === "login")) try {
			return json$1(await apiSignIn(await bodyOf(request)));
		} catch (error) {
			return errorResponse$1(error);
		}
		if (method === "POST" && (sub === "signup" || sub === "register")) try {
			return json$1(await apiSignUp(await bodyOf(request)), 201);
		} catch (error) {
			return errorResponse$1(error);
		}
		return json$1({ error: "Auth endpoint not found" }, 404);
	}
	if (segments[0] === "feedback" && segments.length === 1 && method === "POST") {
		const clientKey = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("cf-connecting-ip") || "unknown";
		const optionalActor = request.headers.get("authorization") ? await authenticate$1(request).catch(() => null) : null;
		try {
			return json$1(await apiSubmitFeedback(await bodyOf(request), optionalActor?.userId ?? null, clientKey), 201);
		} catch (error) {
			return errorResponse$1(error);
		}
	}
	if (method === "GET" && segments[2] && (segments[0] === "vault" && segments[1] === "public" || segments[0] === "public" && segments[1] === "vault")) {
		const url = new URL(request.url);
		const format = url.searchParams.get("format");
		try {
			const result = await apiGetPublicVaultItem(segments.slice(2).join("/"), {
				shareKey: url.searchParams.get("shareKey") ?? request.headers.get("x-share-key"),
				format,
				pure: url.searchParams.get("pure") === "1" || url.searchParams.get("pure") === "true"
			});
			if (format === "env" && request.headers.get("accept")?.includes("text/plain")) return new Response(typeof result.envText === "string" ? result.envText : "", { headers: {
				"content-type": "text/plain; charset=utf-8",
				"access-control-allow-origin": "*"
			} });
			return json$1(result);
		} catch (error) {
			return errorResponse$1(error);
		}
	}
	if (segments[0] === "pairing") {
		const sub = (segments[1] ?? "").toLowerCase();
		if (method === "POST" && sub === "request") try {
			const baseUrl = new URL(request.url).origin;
			return json$1({
				ok: true,
				data: await requestPairing(await bodyOf(request), baseUrl)
			});
		} catch (error) {
			return errorResponse$1(error);
		}
		if (method === "GET" && sub === "verify") {
			const code = new URL(request.url).searchParams.get("code") ?? "";
			if (!code) return json$1({
				ok: false,
				error: {
					code: "bad_request",
					message: "Pairing code is required"
				}
			}, 400);
			try {
				const session = await lookupPairingByUserCode(code);
				return json$1({
					ok: true,
					data: session ? {
						found: true,
						session
					} : { found: false }
				});
			} catch (error) {
				return errorResponse$1(error);
			}
		}
		if (method === "POST" && sub === "approve") try {
			const body = await bodyOf(request);
			const code = String(body.code ?? body.userCode ?? "").trim();
			const action = body.action === "deny" ? "deny" : "approve";
			if (!code) return json$1({
				ok: false,
				error: {
					code: "bad_request",
					message: "userCode is required"
				}
			}, 400);
			const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
			const bearer = session ? null : await authenticate$1(request).catch(() => null);
			const userId = session?.user.id ?? bearer?.userId ?? null;
			if (!userId && action === "approve") return json$1({
				ok: false,
				error: {
					code: "unauthorized",
					message: "Sign in on this browser to authorize this client, then approve again."
				}
			}, 401);
			return json$1({
				ok: true,
				data: await decidePairing({
					userCode: code,
					userId: userId ?? "anonymous",
					action,
					grantedScopes: body.grantedScopes
				})
			});
		} catch (error) {
			return errorResponse$1(error);
		}
		if (method === "POST" && sub === "exchange") try {
			const body = await bodyOf(request);
			const result = await exchangePairingDeviceCode(String(body.device_code ?? body.deviceCode ?? "").trim());
			if (result.status === "authorization_pending") return json$1({
				ok: false,
				error: {
					code: "authorization_pending",
					message: "Authorization pending user approval"
				}
			}, 428);
			if (result.status === "expired") return json$1({
				ok: false,
				error: {
					code: "expired_token",
					message: result.error
				}
			}, 400);
			if (result.status === "access_denied") return json$1({
				ok: false,
				error: {
					code: "access_denied",
					message: result.error
				}
			}, 403);
			return json$1({
				ok: true,
				data: {
					access_token: result.token,
					token_type: "Bearer",
					user_id: result.userId,
					scopes: result.scopes
				}
			});
		} catch (error) {
			return errorResponse$1(error);
		}
		return json$1({
			ok: false,
			error: {
				code: "not_found",
				message: "Not found"
			}
		}, 404);
	}
	if (method === "GET") {
		const publicNoteId = (segments[0] === "notes" || segments[0] === "ideas") && segments[1] === "public" ? segments[2] : segments[0] === "public" && (segments[1] === "notes" || segments[1] === "ideas") ? segments[2] : null;
		if (publicNoteId) {
			const retryAfter = publicShareRetryAfter(request);
			if (retryAfter !== null) return new Response(JSON.stringify({
				ok: false,
				error: {
					code: "rate_limited",
					message: "Too many requests. Wait a few minutes and try again.",
					retry_after_sec: retryAfter
				}
			}), {
				status: 429,
				headers: {
					"content-type": "application/json",
					"access-control-allow-origin": "*",
					"retry-after": String(retryAfter)
				}
			});
			const idea = await readPublicIdea(publicNoteId);
			if (!idea) return json$1({
				ok: false,
				error: {
					code: "not_found",
					message: "Idea not found"
				}
			}, 404);
			return json$1({
				ok: true,
				data: idea
			});
		}
	}
	const auth$1 = await authenticate$1(request);
	if (!auth$1) return json$1({ error: "Missing or invalid token" }, 401);
	const [resource, id] = segments;
	try {
		if (resource === "me" && method === "GET") {
			requireScope(auth$1, "profile", "read");
			return json$1(await apiProfile(auth$1.userId, auth$1));
		}
		if ((resource === "export" || resource === "export-data") && !id) {
			if (method === "GET" || method === "POST") {
				requireScope(auth$1, "profile", "read");
				if (method === "POST") await bodyOf(request);
				return json$1(await exportAccountDataForUser(auth$1.userId));
			}
		}
		if (resource === "tools") return json$1({
			ok: false,
			error: {
				code: "gone",
				message: "Use REST resource routes (e.g. POST /api/v1/ideas). Tool execution is not a public API."
			}
		}, 410);
		if (resource === "objects" && !id && method === "GET") {
			requireScope(auth$1, "objects", "read");
			const url = new URL(request.url);
			const limitParam = Number(url.searchParams.get("limit"));
			return json$1(await apiListObjects(auth$1.userId, {
				limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0,
				workspaceId: url.searchParams.get("workspaceId")
			}));
		}
		if (resource === "identities" && !id && method === "GET") {
			requireScope(auth$1, "profile", "read");
			return json$1(await apiListIdentities(auth$1.userId));
		}
		if (resource === "billing" && id === "status" && method === "GET") {
			requireScope(auth$1, "billing", "read");
			return json$1(await apiBillingStatus(auth$1.userId));
		}
		if (resource === "billing" && (id === "checkout" || id === "pay") && method === "POST") {
			requireScope(auth$1, "billing", "write");
			const email = await resolveBillingEmail(auth$1.userId);
			if (!email) throw new ApiError(400, "Account email missing");
			const body = await bodyOf(request);
			const text = (key) => typeof body[key] === "string" && body[key].trim() ? String(body[key]).trim() : null;
			return json$1(await startCheckoutForUser({
				id: auth$1.userId,
				email
			}, {
				planId: String(body.planId ?? ""),
				method: String(body.method ?? ""),
				months: typeof body.months === "number" ? body.months : null,
				countryCode: text("countryCode") ?? "US",
				couponId: text("couponId"),
				giftRecipientId: text("giftRecipientId"),
				giftRecipientName: text("giftRecipientName"),
				giftMessage: text("giftMessage")
			}));
		}
		if (resource === "billing" && (id === "coupon" || id === "claim" || id === "redeem") && method === "POST") {
			requireScope(auth$1, "billing", "write");
			const body = await bodyOf(request);
			return json$1(await claimCouponForUser(auth$1.userId, String(body.couponId ?? "")));
		}
		if (resource === "sync" && id === "account" && method === "POST") {
			requireScope(auth$1, "profile", "read");
			return json$1(await apiSyncAccount(auth$1.userId, await bodyOf(request)));
		}
		if (resource === "sync" && (!id || id === "handshake") && (method === "GET" || method === "POST")) {
			requireScope(auth$1, "profile", "read");
			return json$1(await apiSyncHandshake(auth$1.userId, auth$1.tokenId));
		}
		if (resource === "collaborators" && !id) {
			const url = new URL(request.url);
			const resourceType = url.searchParams.get("resourceType");
			const resourceId = url.searchParams.get("resourceId");
			if (method === "GET") {
				requireScope(auth$1, "collaborators", "read");
				if (resourceType && resourceId) return json$1(await apiListResourceCollaborators(auth$1.userId, resourceType, resourceId));
				return json$1(await apiListSharedWithMe(auth$1.userId));
			}
			if (method === "POST") {
				requireScope(auth$1, "collaborators", "write");
				return json$1(await apiInviteCollaborator(auth$1.userId, await bodyOf(request)), 201);
			}
			if (method === "PATCH") {
				requireScope(auth$1, "collaborators", "write");
				return json$1(await apiRespondCollaborator(auth$1.userId, await bodyOf(request)));
			}
			if (method === "DELETE") {
				requireScope(auth$1, "collaborators", "write");
				return json$1(await apiRemoveCollaborator(auth$1.userId, await bodyOf(request)));
			}
		}
		if (resource === "workspaces" || resource === "projects") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "workspaces", "read");
				return json$1(await apiListWorkspaces(auth$1.userId));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "workspaces", "write");
				return json$1(await apiCreateWorkspace(auth$1.userId, await bodyOf(request)), 201);
			}
			if (id && (segments[2] === "objects" || segments[2] === "attach") && !segments[3]) {
				if (method === "POST") {
					requireScope(auth$1, "workspaces", "write");
					requireScope(auth$1, "objects", "write");
					return json$1(await apiAttachWorkspaceObject(auth$1.userId, id, await bodyOf(request)), 201);
				}
			}
			if (id && segments[2] === "collaborators") {
				const targetId = segments[3];
				if (method === "GET" && !targetId) {
					requireScope(auth$1, "workspaces", "read");
					return json$1(await apiListWorkspaceCollaborators(auth$1.userId, id));
				}
				if (method === "POST" && !targetId) {
					requireScope(auth$1, "workspaces", "write");
					return json$1(await apiAddWorkspaceCollaborator(auth$1.userId, id, await bodyOf(request)), 201);
				}
				if (method === "DELETE" && targetId) {
					requireScope(auth$1, "workspaces", "write");
					return json$1(await apiRemoveWorkspaceCollaborator(auth$1.userId, id, targetId));
				}
			}
			if (id && !segments[2]) {
				if (method === "GET") {
					requireScope(auth$1, "workspaces", "read");
					return json$1(await apiGetWorkspace(auth$1.userId, id));
				}
				if (method === "PATCH") {
					requireScope(auth$1, "workspaces", "write");
					return json$1(await apiUpdateWorkspace(auth$1.userId, id, await bodyOf(request)));
				}
				if (method === "DELETE") {
					requireScope(auth$1, "workspaces", "write");
					return json$1(await apiDeleteWorkspace(auth$1.userId, id));
				}
			}
		}
		if (resource === "threads") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "chats", "read");
				const url = new URL(request.url);
				const limitParam = Number(url.searchParams.get("limit"));
				return json$1(await apiListThreads(auth$1.userId, {
					limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0,
					parentKind: url.searchParams.get("parentKind"),
					parentId: url.searchParams.get("parentId")
				}));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "chats", "write");
				return json$1(await apiEnsureThread(auth$1.userId, await bodyOf(request)));
			}
			if (method === "GET" && id && !segments[2]) {
				requireScope(auth$1, "chats", "read");
				return json$1(await apiGetThread(auth$1.userId, id));
			}
			if (id && segments[2] === "messages" && method === "GET") {
				requireScope(auth$1, "chats", "read");
				const limitParam = Number(new URL(request.url).searchParams.get("limit"));
				return json$1(await apiListThreadMessages(auth$1.userId, id, Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 100));
			}
			if (id && segments[2] === "messages" && method === "POST") {
				requireScope(auth$1, "chats", "write");
				return json$1(await apiSendThreadMessage(auth$1.userId, id, await bodyOf(request)), 201);
			}
		}
		if (resource === "tags") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "tags", "read");
				return json$1(await apiListTags(auth$1.userId));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "tags", "write");
				return json$1(await apiCreateTag(auth$1.userId, await bodyOf(request)), 201);
			}
			if (method === "DELETE" && id) {
				requireScope(auth$1, "tags", "write");
				return json$1(await apiDeleteTag(auth$1.userId, id));
			}
		}
		if (resource === "search" && method === "GET") {
			requireScope(auth$1, "objects", "read");
			const query = new URL(request.url).searchParams.get("q") ?? "";
			return json$1(await apiSearch(auth$1.userId, query));
		}
		if (resource === "ideas" || resource === "notes") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "notes", "read");
				const url = new URL(request.url);
				const limitParam = Number(url.searchParams.get("limit"));
				return json$1(await apiListIdeas(auth$1.userId, {
					workspaceId: url.searchParams.get("workspaceId"),
					limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0
				}));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "notes", "write");
				return json$1(await apiCreateIdea(auth$1.userId, await bodyOf(request)), 201);
			}
			if (id && method === "GET") {
				requireScope(auth$1, "notes", "read");
				return json$1(await apiGetIdea(auth$1.userId, id));
			}
			if (id && method === "PATCH") {
				requireScope(auth$1, "notes", "write");
				return json$1(await apiUpdateIdea(auth$1.userId, id, await bodyOf(request)));
			}
			if (id && method === "DELETE") {
				requireScope(auth$1, "notes", "write");
				return json$1(await apiDeleteIdea(auth$1.userId, id));
			}
		}
		if (resource === "goals") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "goals", "read");
				const url = new URL(request.url);
				const limitParam = Number(url.searchParams.get("limit"));
				return json$1(await apiListGoals(auth$1.userId, {
					workspaceId: url.searchParams.get("workspaceId"),
					status: url.searchParams.get("status") ?? void 0,
					limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0
				}));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "goals", "write");
				return json$1(await apiCreateGoal(auth$1.userId, await bodyOf(request)), 201);
			}
			if (id && method === "GET") {
				requireScope(auth$1, "goals", "read");
				return json$1(await apiGetGoal(auth$1.userId, id));
			}
			if (id && method === "PATCH") {
				requireScope(auth$1, "goals", "write");
				return json$1(await apiUpdateGoal(auth$1.userId, id, await bodyOf(request)));
			}
			if (id && method === "DELETE") {
				requireScope(auth$1, "goals", "write");
				return json$1(await apiDeleteGoal(auth$1.userId, id));
			}
		}
		if (resource === "chats") {
			if (!id && method === "GET") {
				requireScope(auth$1, "chats", "read");
				const limitParam = Number(new URL(request.url).searchParams.get("limit"));
				return json$1(await apiListChats(auth$1.userId, { limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0 }));
			}
			if (!id && method === "POST") {
				requireScope(auth$1, "chats", "write");
				return json$1(await apiCreateChat(auth$1.userId, await bodyOf(request)), 201);
			}
			if (id && !segments[2] && method === "GET") {
				requireScope(auth$1, "chats", "read");
				return json$1(await apiGetChat(auth$1.userId, id));
			}
			if (id && segments[2] === "messages" && method === "GET") {
				requireScope(auth$1, "chats", "read");
				const url = new URL(request.url);
				const channelId = url.searchParams.get("channelId") ?? void 0;
				const limitParam = Number(url.searchParams.get("limit"));
				return json$1(await apiListChatMessages(auth$1.userId, id, channelId, Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0));
			}
			if (id && segments[2] === "messages" && method === "POST") {
				requireScope(auth$1, "chats", "write");
				return json$1(await apiSendChatMessage(auth$1.userId, id, await bodyOf(request)), 201);
			}
			if (id && segments[2] === "channels" && !segments[3] && method === "GET") {
				requireScope(auth$1, "chats", "read");
				return json$1(await apiListChatChannels(auth$1.userId, id));
			}
			if (id && segments[2] === "channels" && !segments[3] && method === "POST") {
				requireScope(auth$1, "chats", "write");
				return json$1(await apiCreateChatChannel(auth$1.userId, id, await bodyOf(request)), 201);
			}
			if (id && segments[2] === "channels" && segments[3] && method === "PATCH") {
				requireScope(auth$1, "chats", "write");
				return json$1(await apiRenameChatChannel(auth$1.userId, id, segments[3], await bodyOf(request)));
			}
			if (id && segments[2] === "channels" && segments[3] && method === "DELETE") {
				requireScope(auth$1, "chats", "write");
				return json$1(await apiDeleteChatChannel(auth$1.userId, id, segments[3]));
			}
		}
		if (resource === "forms") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "forms", "read");
				const url = new URL(request.url);
				const limitParam = Number(url.searchParams.get("limit"));
				return json$1(await apiListForms(auth$1.userId, {
					workspaceId: url.searchParams.get("workspaceId"),
					limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0
				}));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "forms", "write");
				return json$1(await apiCreateForm(auth$1.userId, await bodyOf(request)), 201);
			}
			if (id && segments[2] === "responses" && method === "GET") {
				requireScope(auth$1, "forms", "read");
				return json$1(await apiListFormResponses(auth$1.userId, id));
			}
			if (id && method === "GET") {
				requireScope(auth$1, "forms", "read");
				return json$1(await apiGetForm(auth$1.userId, id));
			}
			if (id && method === "PATCH") {
				requireScope(auth$1, "forms", "write");
				return json$1(await apiUpdateForm(auth$1.userId, id, await bodyOf(request)));
			}
			if (id && method === "DELETE") {
				requireScope(auth$1, "forms", "write");
				return json$1(await apiDeleteForm(auth$1.userId, id));
			}
		}
		if (resource === "agents") {
			const [, sub, agentId, leaf] = segments;
			const canProvision = auth$1.scopes.includes("agents:provision") || scopeOk(auth$1.scopes, "agents", "write") || scopeOk(auth$1.scopes, "pats", "write");
			const isAgentActor = Boolean(auth$1.agentId) || auth$1.category === "agent_enclave_token";
			if (sub === "keys" && !agentId && method === "POST") {
				if (isAgentActor) throw new ApiError(403, "Agent tokens cannot mint provisioning keys");
				if (!canProvision) throw new ApiError(403, "This token lacks the agents:provision permission");
				const body = await bodyOf(request);
				if (body.keyCategory === "agent_enclave_token" || body.aetEnvelope !== void 0) throw new ApiError(400, "Agent keys are created in Settings, not over this endpoint");
				return json$1(await apiCreateAgentKey(auth$1.userId, body), 201);
			}
			if (sub === "provision" && !agentId && method === "POST") {
				if (isAgentActor) throw new ApiError(403, "Agent tokens cannot provision agents");
				if (!canProvision) throw new ApiError(403, "This token lacks the agents:provision permission");
				return json$1(await apiProvisionAgent(auth$1.userId, auth$1.scopes, await bodyOf(request)), 201);
			}
			if (sub && segments[2] === "identity" && !leaf && method === "POST") {
				if (isAgentActor) throw new ApiError(403, "Agent tokens cannot provision agent identities");
				if (!canProvision) throw new ApiError(403, "This token lacks the agents:provision permission");
				return json$1(await apiInitAgentIdentity(auth$1.userId, auth$1.scopes, sub, await bodyOf(request)), 201);
			}
			if (sub === "sessions" && !agentId) {
				if (method === "GET") {
					requireScope(auth$1, "agents", "read");
					const url = new URL(request.url);
					const limitParam = Number(url.searchParams.get("limit"));
					return json$1(await apiListAgentSessions(auth$1.userId, {
						scope: url.searchParams.get("scope") ?? void 0,
						workspaceId: url.searchParams.get("workspaceId"),
						harness: url.searchParams.get("harness"),
						limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0
					}));
				}
				if (method === "POST") {
					requireScope(auth$1, "agents", "write");
					return json$1(await apiCreateAgentSession(auth$1.userId, await bodyOf(request)), 201);
				}
			}
			if (sub === "sessions" && agentId && !leaf) {
				if (method === "GET") {
					requireScope(auth$1, "agents", "read");
					return json$1(await apiGetAgentSession(auth$1.userId, agentId));
				}
				if (method === "PATCH") {
					requireScope(auth$1, "agents", "write");
					return json$1(await apiUpdateAgentSession(auth$1.userId, agentId, await bodyOf(request)));
				}
				if (method === "DELETE") {
					requireScope(auth$1, "agents", "write");
					return json$1(await apiDeleteAgentSession(auth$1.userId, agentId));
				}
			}
			if (sub === "sessions" && agentId && leaf === "messages") {
				if (method === "GET") {
					requireScope(auth$1, "agents", "read");
					return json$1(await apiListAgentMessages(auth$1.userId, agentId));
				}
				if (method === "POST") {
					requireScope(auth$1, "agents", "write");
					return json$1(await apiPostAgentMessage(auth$1.userId, agentId, await bodyOf(request)), 201);
				}
			}
			if (sub === "harness" && !agentId && method === "POST") {
				requireScope(auth$1, "agents", "write");
				return json$1(await apiCreateHarnessSession(auth$1.userId, await bodyOf(request)), 201);
			}
			if (sub === "sessions" && agentId && leaf === "mirror" && method === "POST") {
				requireScope(auth$1, "agents", "write");
				return json$1(await apiAppendHarnessMirror(auth$1.userId, agentId, await bodyOf(request)));
			}
			if (sub === "sessions" && agentId && leaf === "checkpoints") {
				if (method === "GET") {
					requireScope(auth$1, "agents", "read");
					const url = new URL(request.url);
					const sinceRaw = url.searchParams.get("since_seq") ?? url.searchParams.get("sinceSeq") ?? url.searchParams.get("since");
					const limitRaw = Number(url.searchParams.get("limit"));
					return json$1(await apiListAgentCheckpoints(auth$1.userId, agentId, {
						sinceSeq: sinceRaw ? Number(sinceRaw) : null,
						limit: limitRaw > 0 ? limitRaw : void 0
					}));
				}
				if (method === "POST") {
					requireScope(auth$1, "agents", "write");
					return json$1(await apiCreateAgentCheckpoint(auth$1.userId, agentId, await bodyOf(request)), 201);
				}
			}
			if (sub === "sessions" && agentId && leaf === "brief" && method === "GET") {
				requireScope(auth$1, "agents", "read");
				return json$1(await apiGetAgentBrief(auth$1.userId, agentId));
			}
			if (sub === "resume" && !agentId && method === "GET") {
				requireScope(auth$1, "agents", "read");
				const url = new URL(request.url);
				const sinceRaw = url.searchParams.get("since_seq") ?? url.searchParams.get("sinceSeq");
				return json$1(await apiResumeAgentSession(auth$1.userId, {
					sessionId: url.searchParams.get("sessionId") ?? url.searchParams.get("session_id") ?? url.searchParams.get("id"),
					repo: url.searchParams.get("repo"),
					workspaceId: url.searchParams.get("workspaceId"),
					sinceSeq: sinceRaw ? Number(sinceRaw) : null
				}));
			}
		}
		if (resource === "flows") {
			if (id === "installations" && !segments[2] && method === "GET") {
				requireScope(auth$1, "flows", "read");
				return json$1((await FlowInstallService.listForInstaller(auth$1.userId)).map((row) => ({
					id: row.id,
					flowId: row.flowId,
					scopeKey: row.scopeKey,
					createdAt: row.createdAt
				})));
			}
			if (id && segments[2] === "installations" && !segments[3]) {
				if (method === "POST") {
					if (!auth$1.scopes.includes("flows:install") && !scopeOk(auth$1.scopes, "flows", "write")) throw new ApiError(403, "This token lacks the flows:install permission");
					const body = await bodyOf(request);
					return json$1(await FlowInstallService.install(auth$1.userId, id, normalizeScope(body.scope)));
				}
				if (method === "DELETE") {
					requireScope(auth$1, "flows", "write");
					const matches = (await FlowInstallService.listForInstaller(auth$1.userId)).filter((row) => row.flowId === id);
					for (const row of matches) await FlowInstallService.revoke(row.id, auth$1.userId);
					return json$1({
						success: true,
						flowId: id,
						revoked: matches.length
					});
				}
			}
			if (id && segments[2] === "bindings" && !segments[3]) {
				if (method === "GET") {
					requireScope(auth$1, "flows", "read");
					return json$1((await FlowBindingService.listForUser(auth$1.userId)).filter((row) => row.flowId === id));
				}
				if (method === "PUT" || method === "PATCH" || method === "DELETE") {
					requireScope(auth$1, "flows", "write");
					const body = await bodyOf(request);
					let scopeType = "user";
					let scopeKey = "user";
					if (body.entityKind && body.entityId) {
						scopeType = "object";
						scopeKey = objectScopeKey(String(body.entityKind), String(body.entityId));
					} else if (body.workspaceId) {
						scopeType = "workspace";
						scopeKey = workspaceScopeKey(String(body.workspaceId));
					}
					if (method === "DELETE") {
						await FlowBindingService.remove({
							userId: auth$1.userId,
							flowId: id,
							scopeType,
							scopeKey
						});
						return json$1({
							success: true,
							flowId: id,
							scopeType,
							scopeKey
						});
					}
					let surfaces;
					if (Array.isArray(body.surfaces)) {
						surfaces = body.surfaces.filter((value) => value === "web" || value === "mcp" || value === "api");
						if (surfaces.length === 0) return json$1({
							success: false,
							error: "At least one surface (web, mcp, api) required"
						});
					}
					const config = body.config && typeof body.config === "object" ? body.config : void 0;
					return json$1({
						success: true,
						data: await FlowBindingService.upsert({
							userId: auth$1.userId,
							flowId: id,
							scopeType,
							scopeKey,
							enabled: typeof body.enabled === "boolean" ? body.enabled : void 0,
							surfaces,
							config
						})
					});
				}
			}
			if (id && segments[2] === "run" && !segments[3] && method === "POST") {
				requireScope(auth$1, "flows", "write");
				const body = await bodyOf(request);
				const result = await runServerFlow({
					userId: auth$1.userId,
					surface: "api",
					flowId: id,
					trigger: "manual",
					kind: body.kind ? String(body.kind) : void 0,
					id: body.id ? String(body.id) : void 0,
					workspaceId: body.workspaceId ? String(body.workspaceId) : null
				});
				if (!result.ran) return json$1({
					success: false,
					error: result.reason || "Flow did not run"
				});
				return json$1({
					success: true,
					flowId: id
				});
			}
			if (!id && method === "GET") {
				requireScope(auth$1, "flows", "read");
				const limitParam = Number(new URL(request.url).searchParams.get("limit"));
				return json$1(await apiListFlows(auth$1.userId, { limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0 }));
			}
			if (!id && method === "POST") {
				requireScope(auth$1, "flows", "write");
				return json$1(await apiCreateFlow(auth$1.userId, await bodyOf(request)), 201);
			}
			if (id && segments[2] === "publish" && method === "POST") {
				requireScope(auth$1, "flows", "write");
				return json$1(await apiPublishFlow(auth$1.userId, id, await bodyOf(request)));
			}
			if (id && method === "GET") {
				requireScope(auth$1, "flows", "read");
				return json$1(await apiGetFlow(auth$1.userId, id));
			}
			if (id && method === "PATCH") {
				requireScope(auth$1, "flows", "write");
				return json$1(await apiUpdateFlow(auth$1.userId, id, await bodyOf(request)));
			}
			if (id && method === "DELETE") {
				requireScope(auth$1, "flows", "write");
				return json$1(await apiDeleteFlow(auth$1.userId, id));
			}
		}
		if (resource === "events") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "events", "read");
				const url = new URL(request.url);
				const limitParam = Number(url.searchParams.get("limit"));
				return json$1(await apiListEvents(auth$1.userId, {
					workspaceId: url.searchParams.get("workspaceId"),
					limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0
				}));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "events", "write");
				return json$1(await apiCreateEvent(auth$1.userId, await bodyOf(request)), 201);
			}
			if (id && method === "GET") {
				requireScope(auth$1, "events", "read");
				return json$1(await apiGetEvent(auth$1.userId, id));
			}
			if (id && method === "PATCH") {
				requireScope(auth$1, "events", "write");
				return json$1(await apiUpdateEvent(auth$1.userId, id, await bodyOf(request)));
			}
			if (id && method === "DELETE") {
				requireScope(auth$1, "events", "write");
				return json$1(await apiDeleteEvent(auth$1.userId, id));
			}
		}
		if (resource === "vault") {
			const url = new URL(request.url);
			const mek = resolveMek(request.headers.get("x-mek"));
			const masterPassword = request.headers.get("x-master-password");
			const sealed = url.searchParams.get("sealed") === "1" || url.searchParams.get("sealed") === "true";
			const workspaceId = url.searchParams.get("workspaceId") ?? void 0;
			const format = url.searchParams.get("format");
			const pure = url.searchParams.get("pure") === "1" || url.searchParams.get("pure") === "true";
			const limitParam = Number(url.searchParams.get("limit"));
			const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0;
			if ((id === "unlock" || id === "mek") && !segments[2]) {
				if (method === "GET" || method === "POST") {
					requireScope(auth$1, "vault", "read");
					const body = method === "POST" ? await bodyOf(request) : {};
					const password = masterPassword || (typeof body.masterPassword === "string" ? body.masterPassword : null) || (typeof body.password === "string" ? body.password : null);
					return json$1(await apiUnlockVault(auth$1.userId, password));
				}
			}
			if (id === "keychain" && segments[2] === "status" && !segments[3] && method === "GET") {
				requireScope(auth$1, "vault", "read");
				return json$1(await apiVaultKeychainStatus(auth$1.userId));
			}
			if (!id) {
				if (method === "GET") {
					requireScope(auth$1, "vault", "read");
					return json$1(await apiListVaultItems(auth$1.userId, {
						limit,
						workspaceId,
						mek,
						sealed
					}));
				}
				if (method === "POST") {
					requireScope(auth$1, "vault", "write");
					return json$1(await apiCreateVaultItem(auth$1.userId, await bodyOf(request), { mek }), 201);
				}
			}
			if (id && id !== "unlock" && id !== "mek" && id !== "keychain" && !segments[2]) {
				if (method === "GET") {
					requireScope(auth$1, "vault", "read");
					return json$1(await apiGetVaultItem(auth$1.userId, id, {
						mek,
						sealed,
						format,
						pure
					}));
				}
				if (method === "PATCH" || method === "PUT") {
					requireScope(auth$1, "vault", "write");
					return json$1(await apiUpdateVaultItem(auth$1.userId, id, await bodyOf(request), { mek }));
				}
				if (method === "DELETE") {
					requireScope(auth$1, "vault", "write");
					return json$1(await apiDeleteVaultItem(auth$1.userId, id));
				}
			}
		}
		if (resource === "totp") {
			const url = new URL(request.url);
			const mek = resolveMek(request.headers.get("x-mek"));
			const sealed = url.searchParams.get("sealed") === "1" || url.searchParams.get("sealed") === "true";
			const workspaceId = url.searchParams.get("workspaceId") ?? void 0;
			const limitParam = Number(url.searchParams.get("limit"));
			if (!id && method === "GET") {
				requireScope(auth$1, "vault", "read");
				return json$1(await apiListTotp(auth$1.userId, {
					mek,
					sealed,
					limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0
				}));
			}
			if (!id && method === "POST") {
				requireScope(auth$1, "vault", "write");
				return json$1(await apiCreateTotp(auth$1.userId, await bodyOf(request), {
					mek,
					workspaceId
				}), 201);
			}
			if (id && method === "GET") {
				requireScope(auth$1, "vault", "read");
				return json$1(await apiGetTotp(auth$1.userId, id, {
					mek,
					sealed
				}));
			}
			if (id && method === "PATCH") {
				requireScope(auth$1, "vault", "write");
				return json$1(await apiUpdateTotp(auth$1.userId, id, await bodyOf(request), { mek }));
			}
			if (id && method === "DELETE") {
				requireScope(auth$1, "vault", "write");
				return json$1(await apiDeleteTotp(auth$1.userId, id));
			}
		}
		if (resource === "trash") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "trash", "read");
				const limitParam = Number(new URL(request.url).searchParams.get("limit"));
				return json$1(await listTrashForUser(auth$1.userId, Number.isFinite(limitParam) && limitParam > 0 ? limitParam : void 0));
			}
			if (method === "POST" && (id === "restore" || id === "purge")) {
				requireScope(auth$1, "trash", "write");
				const body = await bodyOf(request);
				if (!isTrashKind(body.kind)) throw new ApiError(400, "Unknown trash item kind");
				const itemId = String(body.id ?? "");
				if (!itemId) throw new ApiError(400, "Missing item id");
				return json$1(id === "restore" ? await restoreTrashItemForUser(auth$1.userId, body.kind, itemId) : await purgeTrashItemForUser(auth$1.userId, body.kind, itemId));
			}
		}
		if (resource === "pats") {
			if (method === "GET" && !id) {
				requireScope(auth$1, "pats", "read");
				return json$1(await listTokensForUser(auth$1.userId));
			}
			if (method === "POST" && !id) {
				requireScope(auth$1, "pats", "write");
				try {
					const body = await bodyOf(request);
					if (body.keyCategory === "agent_enclave_token" || body.aetEnvelope !== void 0) throw new ApiError(400, "Agent keys are created in Settings, not over this endpoint");
					return json$1(await createTokenForUser(auth$1.userId, body), 201);
				} catch (error) {
					if (error instanceof ApiError) throw error;
					throw new ApiError(400, error instanceof Error ? error.message : "Could not create token");
				}
			}
			if (method === "DELETE" && id) {
				requireScope(auth$1, "pats", "write");
				return json$1(await revokeTokenForUser(auth$1.userId, id));
			}
		}
		if (resource === "token") {
			const tokenMe = async () => {
				const pat = await getOwnedToken(auth$1.userId, auth$1.tokenId);
				if (!pat) return {
					auth: "pat",
					userId: auth$1.userId,
					patId: auth$1.tokenId,
					scopes: auth$1.scopes,
					catalog: scopeCatalog(),
					note: "This token has no owned row; use a kyl_pat_ token for self-service."
				};
				return {
					auth: "pat",
					userId: auth$1.userId,
					patId: auth$1.tokenId,
					scopes: auth$1.scopes,
					pat,
					catalog: scopeCatalog()
				};
			};
			if (method === "GET" && !id) return json$1(await tokenMe());
			if (method === "GET" && id === "enclave") {
				if (auth$1.category !== "agent_enclave_token" || auth$1.tokenId.startsWith("oauth:")) throw new ApiError(403, "This endpoint requires an agent key");
				return json$1(await getEnclaveEnvelopeForPat(auth$1.userId, auth$1.tokenId), 200, { "cache-control": "no-store" });
			}
			if ((method === "GET" || method === "POST" || method === "PATCH") && id === "scopes") {
				if (method === "GET") return json$1({ scopes: scopeCatalog() });
				const body = await bodyOf(request);
				const mode = body.mode === "grant" ? "grant" : "replace";
				return json$1(await updateTokenScopesForUser(auth$1.userId, auth$1.tokenId, body.scopes ?? body.grant ?? body.add, mode));
			}
			if (method === "DELETE" && !id) {
				await revokeTokenForUser(auth$1.userId, auth$1.tokenId);
				return json$1({ success: true });
			}
		}
		return json$1({ error: "Not found" }, 404);
	} catch (error) {
		return errorResponse$1(error);
	}
}
var Route$13 = createFileRoute("/api/v1/$")({ server: { handlers: {
	GET: ({ request, params }) => handle(request, "GET", params._splat ?? ""),
	POST: ({ request, params }) => handle(request, "POST", params._splat ?? ""),
	PATCH: ({ request, params }) => handle(request, "PATCH", params._splat ?? ""),
	DELETE: ({ request, params }) => handle(request, "DELETE", params._splat ?? ""),
	OPTIONS: () => handle(new Request("http://localhost/"), "OPTIONS", "")
} } });
// src/routes/api/v1/mcp.ts
var Route$12 = createFileRoute("/api/v1/mcp")({ server: { handlers: {
	GET: ({ request }) => mcpDiscovery(request),
	OPTIONS: () => mcpPreflight(),
	POST: ({ request }) => mcpRpc(request)
} } });
// src/routes/api/webhooks/kelviq.ts
var Route$11 = createFileRoute("/api/webhooks/kelviq")({ server: { handlers: {
	GET: () => new Response("Kelviq webhook endpoint active", { status: 200 }),
	POST: ({ request }) => handleKelviqWebhook(request)
} } });
// src/routes/billing.coupon.$id.tsx
var $$splitComponentImporter$5 = () => import("./billing.coupon._id-BBsqxaSS.js");
var Route$10 = createFileRoute("/billing/coupon/$id")({
	head: () => ({ meta: [{ title: "Access pass · Kylrix" }] }),
	loader: async ({ params }) => {
		const user = await getCurrentSession();
		return {
			user,
			coupon: user ? await inspectCoupon({ data: { couponId: params.id } }).catch(() => null) : null
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$5, "component")
});
// src/routes/billing.kelviq.notify.ts
var Route$9 = createFileRoute("/billing/kelviq/notify")({ server: { handlers: {
	GET: () => new Response("Kelviq webhook endpoint active", { status: 200 }),
	POST: ({ request }) => handleKelviqWebhook(request)
} } });
// src/routes/totp.$id.$.tsx
var $$splitComponentImporter$4 = () => import("./totp._id._-DVth-_G0.js");
var Route$8 = createFileRoute("/totp/$id/$")({
	head: () => ({ meta: [{ title: "Shared authenticator · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, secret] = await Promise.all([getCurrentSession().catch(() => null), getPublicTotpSecret({ data: { id: params.id } }).catch(() => null)]);
		const comments = secret ? await listObjectComments({ data: {
			targetType: "totp",
			targetId: secret.id
		} }).catch(() => []) : [];
		return {
			signedIn: Boolean(user),
			secret,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$4, "component")
});
// src/routes/vault.$id.$.tsx
var $$splitComponentImporter$3 = () => import("./vault._id._-DckFtE0h.js");
var Route$7 = createFileRoute("/vault/$id/$")({
	head: () => ({ meta: [{ title: "Shared item · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, secret] = await Promise.all([getCurrentSession().catch(() => null), getPublicVaultSecret({ data: { id: params.id } }).catch(() => null)]);
		const comments = secret ? await listObjectComments({ data: {
			targetType: "vault",
			targetId: secret.id
		} }).catch(() => []) : [];
		return {
			signedIn: Boolean(user),
			secret,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$3, "component")
});
// src/routes/vault.totp.$id.tsx
var $$splitComponentImporter$2 = () => import("./vault.totp._id-iGKQlLgt.js");
var Route$6 = createFileRoute("/vault/totp/$id")({
	head: () => ({ meta: [{ title: "Shared authenticator · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, secret] = await Promise.all([getCurrentSession().catch(() => null), getPublicTotpSecret({ data: { id: params.id } }).catch(() => null)]);
		const comments = secret ? await listObjectComments({ data: {
			targetType: "totp",
			targetId: secret.id
		} }).catch(() => []) : [];
		return {
			signedIn: Boolean(user),
			secret,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter$2, "component")
});
// src/routes/workspace.$id.$inviteCode.tsx
var $$splitComponentImporter$1 = () => import("./workspace._id._inviteCode-BDw-TTQP.js");
var Route$5 = createFileRoute("/workspace/$id/$inviteCode")({
	head: () => ({ meta: [{ title: "Join workspace · Kylrix" }] }),
	loader: async ({ params }) => {
		const preview = await getWorkspaceJoinPreview({ data: { code: params.inviteCode } }).catch(() => null);
		return preview && preview.workspaceId === params.id ? preview : null;
	},
	component: lazyRouteComponent($$splitComponentImporter$1, "component")
});
// src/routes/api/v1/mcp/messages.ts
var corsHeaders$3 = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "*",
	"access-control-allow-methods": "POST, OPTIONS"
};
var unsupported = () => new Response(JSON.stringify({
	jsonrpc: "2.0",
	id: null,
	error: {
		code: -32e3,
		message: "The legacy SSE transport is retired. POST JSON-RPC directly to /api/v1/mcp."
	}
}), {
	status: 410,
	headers: {
		...corsHeaders$3,
		"content-type": "application/json"
	}
});
var Route$4 = createFileRoute("/api/v1/mcp/messages")({ server: { handlers: {
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: corsHeaders$3
	}),
	POST: unsupported,
	GET: unsupported,
	DELETE: unsupported
} } });
// src/routes/api/v1/oauth/token.ts
var corsHeaders$2 = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type",
	"access-control-allow-methods": "POST, OPTIONS"
};
var Route$3 = createFileRoute("/api/v1/oauth/token")({ server: { handlers: {
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: corsHeaders$2
	}),
	POST: async ({ request }) => {
		const url = new URL(request.url);
		url.pathname = "/api/auth/oauth2/token";
		return auth.handler(new Request(url, {
			method: "POST",
			headers: request.headers,
			body: await request.text()
		}));
	}
} } });
// src/routes/api/v1/oauth/userinfo.ts
var corsHeaders$1 = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type",
	"access-control-allow-methods": "GET, POST, OPTIONS"
};
var Route$2 = createFileRoute("/api/v1/oauth/userinfo")({ server: { handlers: {
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: corsHeaders$1
	}),
	GET: ({ request }) => {
		const url = new URL(request.url);
		url.pathname = "/api/auth/oauth2/userinfo";
		return auth.handler(new Request(url, { headers: request.headers }));
	},
	POST: async ({ request }) => {
		const url = new URL(request.url);
		url.pathname = "/api/auth/oauth2/userinfo";
		return auth.handler(new Request(url, {
			method: "POST",
			headers: request.headers,
			body: await request.text()
		}));
	}
} } });
// src/server/vectorize.ts
var CLOUDFLARE_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID ?? "59242241c3c3cb486f3d201d0d89fe6f";
var CLOUDFLARE_VECTORIZE_INDEX = process.env.CLOUDFLARE_VECTORIZE_INDEX ?? "kylrix-vectorize";
var EMBEDDING_MODEL = "@cf/baai/bge-small-en-v1.5";
function apiToken() {
	const token = process.env.CLOUDFLARE_API_TOKEN;
	if (!token) throw new Error("CLOUDFLARE_API_TOKEN is not configured");
	return token;
}
async function generateEmbedding(text) {
	const url = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${EMBEDDING_MODEL}`;
	const response = await fetch(url, {
		method: "POST",
		headers: {
			authorization: `Bearer ${apiToken()}`,
			"content-type": "application/json"
		},
		body: JSON.stringify({ text: [text] })
	});
	if (!response.ok) throw new Error(`Workers AI embedding failed (${response.status}): ${await response.text()}`);
	const vector = (await response.json()).result?.data;
	if (!Array.isArray(vector) || !Array.isArray(vector[0])) throw new Error("Invalid embedding vector returned from Workers AI");
	return vector[0];
}
async function upsertVectors(vectors) {
	const url = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/vectorize/v2/indexes/${CLOUDFLARE_VECTORIZE_INDEX}/insert`;
	const ndjson = vectors.map((vector) => JSON.stringify(vector)).join("\n");
	const response = await fetch(url, {
		method: "POST",
		headers: {
			authorization: `Bearer ${apiToken()}`,
			"content-type": "application/x-ndjson"
		},
		body: ndjson
	});
	if (!response.ok) throw new Error(`Vectorize insert failed (${response.status}): ${await response.text()}`);
	return { count: (await response.json()).result?.count ?? vectors.length };
}
async function queryVectorize(vector, topK = 5, metadataFilter) {
	const url = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/vectorize/v2/indexes/${CLOUDFLARE_VECTORIZE_INDEX}/query`;
	const response = await fetch(url, {
		method: "POST",
		headers: {
			authorization: `Bearer ${apiToken()}`,
			"content-type": "application/json"
		},
		body: JSON.stringify({
			vector,
			topK,
			returnValues: false,
			returnMetadata: "all",
			...metadataFilter ? { filter: metadataFilter } : {}
		})
	});
	if (!response.ok) throw new Error(`Vectorize query failed (${response.status}): ${await response.text()}`);
	return ((await response.json()).result?.matches ?? []).map((match) => ({
		id: match.id ?? "",
		score: match.score ?? 0,
		metadata: match.metadata
	}));
}
async function searchSemantic(queryText, topK = 5, metadataFilter) {
	return queryVectorize(await generateEmbedding(queryText), topK, metadataFilter);
}
// src/routes/api/v1/search/semantic.ts
var corsHeaders = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type, x-api-key",
	"access-control-allow-methods": "GET, POST, OPTIONS"
};
function json(body, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			...corsHeaders,
			"content-type": "application/json"
		}
	});
}
function errorResponse(error) {
	const message = error instanceof Error ? error.message : "Semantic search failed";
	const status = typeof error?.status === "number" ? error.status : 500;
	return json({
		ok: false,
		error: message
	}, status);
}
async function authenticate(request) {
	const header = request.headers.get("authorization") ?? "";
	const key = (header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "") || request.headers.get("x-api-key") || "";
	if (!key) return null;
	const pat = await verifyBearer(key);
	if (pat) return pat;
	const oauth = await verifyOAuthAccessToken(key).catch(() => null);
	if (!oauth) return null;
	const scopes = oauth.scopes.filter((scope) => PAT_SCOPES.includes(scope));
	return {
		userId: oauth.userId,
		scopes,
		tokenId: `oauth:${oauth.clientId}`
	};
}
var Route$1 = createFileRoute("/api/v1/search/semantic")({ server: { handlers: {
	OPTIONS: () => new Response(null, {
		status: 204,
		headers: corsHeaders
	}),
	GET: async ({ request }) => {
		try {
			const auth = await authenticate(request);
			if (!auth) return json({
				ok: false,
				error: "Missing or invalid token"
			}, 401);
			if (!scopeOk(auth.scopes, "notes", "read")) throw Object.assign(/* @__PURE__ */ new Error("This token lacks the notes:read permission"), { status: 403 });
			const url = new URL(request.url);
			const query = (url.searchParams.get("q") ?? "").trim();
			const topK = Math.min(Math.max(Number.parseInt(url.searchParams.get("topK") ?? "5", 10) || 5, 1), 50);
			if (!query) return json({
				ok: false,
				error: "Query parameter \"q\" is required"
			}, 400);
			return json({
				ok: true,
				query,
				matches: (await searchSemantic(query, topK, { userId: { $eq: auth.userId } })).filter((match) => match.id.startsWith(`${auth.userId}:`))
			});
		} catch (error) {
			return errorResponse(error);
		}
	},
	POST: async ({ request }) => {
		try {
			const auth = await authenticate(request);
			if (!auth) return json({
				ok: false,
				error: "Missing or invalid token"
			}, 401);
			if (!scopeOk(auth.scopes, "notes", "write")) throw Object.assign(/* @__PURE__ */ new Error("This token lacks the notes:write permission"), { status: 403 });
			const body = await request.json().catch(() => ({}));
			const id = typeof body.id === "string" ? body.id.trim() : "";
			const text = typeof body.text === "string" ? body.text : "";
			if (!id || !text) return json({
				ok: false,
				error: "Both \"id\" and \"text\" are required"
			}, 400);
			const metadata = body.metadata && typeof body.metadata === "object" ? body.metadata : {};
			const vector = await generateEmbedding(text);
			return json({
				ok: true,
				indexed: (await upsertVectors([{
					id: `${auth.userId}:${id}`,
					values: vector,
					metadata: {
						...metadata,
						userId: auth.userId
					}
				}])).count,
				id
			});
		} catch (error) {
			return errorResponse(error);
		}
	}
} } });
// src/routes/vault.totp.$id.$.tsx
var $$splitComponentImporter = () => import("./vault.totp._id._-DG5n6FWp.js");
var Route = createFileRoute("/vault/totp/$id/$")({
	head: () => ({ meta: [{ title: "Shared authenticator · Kylrix" }] }),
	loader: async ({ params }) => {
		const [user, secret] = await Promise.all([getCurrentSession().catch(() => null), getPublicTotpSecret({ data: { id: params.id } }).catch(() => null)]);
		const comments = secret ? await listObjectComments({ data: {
			targetType: "totp",
			targetId: secret.id
		} }).catch(() => []) : [];
		return {
			signedIn: Boolean(user),
			secret,
			comments
		};
	},
	component: lazyRouteComponent($$splitComponentImporter, "component")
});
// src/routeTree.gen.ts
var IndexRoute = Route$97.update({
	id: "/",
	path: "/",
	getParentRoute: () => Route$98
});
var AppRoute = Route$96.update({
	id: "/_app",
	getParentRoute: () => Route$98
});
var AgentidRoute = Route$95.update({
	id: "/agentid",
	path: "/agentid",
	getParentRoute: () => Route$98
});
var DocsRoute = Route$94.update({
	id: "/docs",
	path: "/docs",
	getParentRoute: () => Route$98
});
var LoginRoute = Route$93.update({
	id: "/login",
	path: "/login",
	getParentRoute: () => Route$98
});
var McpRoute = Route$92.update({
	id: "/mcp",
	path: "/mcp",
	getParentRoute: () => Route$98
});
var PairRoute = Route$91.update({
	id: "/pair",
	path: "/pair",
	getParentRoute: () => Route$98
});
var PricingRoute = Route$90.update({
	id: "/pricing",
	path: "/pricing",
	getParentRoute: () => Route$98
});
var PrivacyPolicyRoute = Route$89.update({
	id: "/privacy-policy",
	path: "/privacy-policy",
	getParentRoute: () => Route$98
});
var RefundPolicyRoute = Route$88.update({
	id: "/refund-policy",
	path: "/refund-policy",
	getParentRoute: () => Route$98
});
var RobotsDottxtRoute = Route$87.update({
	id: "/robots.txt",
	path: "/robots.txt",
	getParentRoute: () => Route$98
});
var SignInRoute = Route$86.update({
	id: "/sign-in",
	path: "/sign-in",
	getParentRoute: () => Route$98
});
var SitemapDotxmlRoute = Route$85.update({
	id: "/sitemap.xml",
	path: "/sitemap.xml",
	getParentRoute: () => Route$98
});
var TermsOfServiceRoute = Route$84.update({
	id: "/terms-of-service",
	path: "/terms-of-service",
	getParentRoute: () => Route$98
});
var DotwellKnownAgentDotjsonRoute = Route$83.update({
	id: "/.well-known/agent.json",
	path: "/.well-known/agent.json",
	getParentRoute: () => Route$98
});
var DotwellKnownAiPluginDotjsonRoute = Route$82.update({
	id: "/.well-known/ai-plugin.json",
	path: "/.well-known/ai-plugin.json",
	getParentRoute: () => Route$98
});
var DotwellKnownJwksDotjsonRoute = Route$81.update({
	id: "/.well-known/jwks.json",
	path: "/.well-known/jwks.json",
	getParentRoute: () => Route$98
});
var DotwellKnownOauthAuthorizationServerRoute = Route$80.update({
	id: "/.well-known/oauth-authorization-server",
	path: "/.well-known/oauth-authorization-server",
	getParentRoute: () => Route$98
});
var DotwellKnownOauthProtectedResourceRoute = Route$79.update({
	id: "/.well-known/oauth-protected-resource",
	path: "/.well-known/oauth-protected-resource",
	getParentRoute: () => Route$98
});
var DotwellKnownOpenidConfigurationRoute = Route$78.update({
	id: "/.well-known/openid-configuration",
	path: "/.well-known/openid-configuration",
	getParentRoute: () => Route$98
});
var AppEventsRoute = Route$77.update({
	id: "/events",
	path: "/events",
	getParentRoute: () => AppRoute
});
var AppFlowsRoute = Route$76.update({
	id: "/flows",
	path: "/flows",
	getParentRoute: () => AppRoute
});
var AppFormsRoute = Route$75.update({
	id: "/forms",
	path: "/forms",
	getParentRoute: () => AppRoute
});
var AppGoalsRoute = Route$74.update({
	id: "/goals",
	path: "/goals",
	getParentRoute: () => AppRoute
});
var AppSearchRoute = Route$73.update({
	id: "/search",
	path: "/search",
	getParentRoute: () => AppRoute
});
var AppSettingsRoute = Route$72.update({
	id: "/settings",
	path: "/settings",
	getParentRoute: () => AppRoute
});
var AppSponsorRoute = Route$71.update({
	id: "/sponsor",
	path: "/sponsor",
	getParentRoute: () => AppRoute
});
var AppTagsRoute = Route$70.update({
	id: "/tags",
	path: "/tags",
	getParentRoute: () => AppRoute
});
var AppTotpRoute = Route$69.update({
	id: "/totp",
	path: "/totp",
	getParentRoute: () => AppRoute
});
var AppTrashRoute = Route$68.update({
	id: "/trash",
	path: "/trash",
	getParentRoute: () => AppRoute
});
var AppVaultRoute = Route$67.update({
	id: "/vault",
	path: "/vault",
	getParentRoute: () => AppRoute
});
var ApiDiscordRoute = Route$66.update({
	id: "/api/discord",
	path: "/api/discord",
	getParentRoute: () => Route$98
});
var ApiHealthRoute = Route$65.update({
	id: "/api/health",
	path: "/api/health",
	getParentRoute: () => Route$98
});
var ApiMcpRoute = Route$64.update({
	id: "/api/mcp",
	path: "/api/mcp",
	getParentRoute: () => Route$98
});
var ApiSyncBeaconRoute = Route$63.update({
	id: "/api/sync-beacon",
	path: "/api/sync-beacon",
	getParentRoute: () => Route$98
});
var BillingCheckoutRoute = Route$62.update({
	id: "/billing/checkout",
	path: "/billing/checkout",
	getParentRoute: () => Route$98
});
var BillingNotifyRoute = Route$61.update({
	id: "/billing/notify",
	path: "/billing/notify",
	getParentRoute: () => Route$98
});
var BillingSuccessRoute = Route$60.update({
	id: "/billing/success",
	path: "/billing/success",
	getParentRoute: () => Route$98
});
var ConnectDiscordRoute = Route$59.update({
	id: "/connect/discord",
	path: "/connect/discord",
	getParentRoute: () => Route$98
});
var ConnectTelegramRoute = Route$58.update({
	id: "/connect/telegram",
	path: "/connect/telegram",
	getParentRoute: () => Route$98
});
var DocsSplatRoute = Route$57.update({
	id: "/$",
	path: "/$",
	getParentRoute: () => DocsRoute
});
var EIdRoute = Route$56.update({
	id: "/e/$id",
	path: "/e/$id",
	getParentRoute: () => Route$98
});
var FIdRoute = Route$55.update({
	id: "/f/$id",
	path: "/f/$id",
	getParentRoute: () => Route$98
});
var FlowIdRoute = Route$54.update({
	id: "/flow/$id",
	path: "/flow/$id",
	getParentRoute: () => Route$98
});
var FormIdRoute = Route$53.update({
	id: "/form/$id",
	path: "/form/$id",
	getParentRoute: () => Route$98
});
var GIdRoute = Route$52.update({
	id: "/g/$id",
	path: "/g/$id",
	getParentRoute: () => Route$98
});
var GoalIdRoute = Route$51.update({
	id: "/goal/$id",
	path: "/goal/$id",
	getParentRoute: () => Route$98
});
var JoinCodeRoute = Route$50.update({
	id: "/join/$code",
	path: "/join/$code",
	getParentRoute: () => Route$98
});
var LoginCodeRoute = Route$49.update({
	id: "/$code",
	path: "/$code",
	getParentRoute: () => LoginRoute
});
var LoginAgentidRoute = Route$48.update({
	id: "/agentid",
	path: "/agentid",
	getParentRoute: () => LoginRoute
});
var NoteIdRoute = Route$47.update({
	id: "/note/$id",
	path: "/note/$id",
	getParentRoute: () => Route$98
});
var OauthAuthorizeRoute = Route$46.update({
	id: "/oauth/authorize",
	path: "/oauth/authorize",
	getParentRoute: () => Route$98
});
var OauthConsentRoute = Route$45.update({
	id: "/oauth/consent",
	path: "/oauth/consent",
	getParentRoute: () => Route$98
});
var PairCodeRoute = Route$44.update({
	id: "/$code",
	path: "/$code",
	getParentRoute: () => PairRoute
});
var TotpIdRoute = Route$43.update({
	id: "/totp/$id",
	path: "/totp/$id",
	getParentRoute: () => Route$98
});
var UUsernameRoute = Route$42.update({
	id: "/u/$username",
	path: "/u/$username",
	getParentRoute: () => Route$98
});
var VaultIdRoute = Route$41.update({
	id: "/vault/$id",
	path: "/vault/$id",
	getParentRoute: () => Route$98
});
var VaultTotpRoute = Route$40.update({
	id: "/vault/totp",
	path: "/vault/totp",
	getParentRoute: () => Route$98
});
var WorkspaceIdRoute = Route$39.update({
	id: "/workspace/$id",
	path: "/workspace/$id",
	getParentRoute: () => Route$98
});
var AppAgentsIndexRoute = Route$38.update({
	id: "/agents/",
	path: "/agents/",
	getParentRoute: () => AppRoute
});
var AppAgentsIdRoute = Route$37.update({
	id: "/agents/$id",
	path: "/agents/$id",
	getParentRoute: () => AppRoute
});
var AppAppIndexRoute = Route$36.update({
	id: "/app/",
	path: "/app/",
	getParentRoute: () => AppRoute
});
var AppAppIdRoute = Route$35.update({
	id: "/app/$id",
	path: "/app/$id",
	getParentRoute: () => AppRoute
});
var AppEventsIndexRoute = Route$34.update({
	id: "/",
	path: "/",
	getParentRoute: () => AppEventsRoute
});
var AppEventsIdRoute = Route$33.update({
	id: "/$id",
	path: "/$id",
	getParentRoute: () => AppEventsRoute
});
var AppFlowsIdRoute = Route$32.update({
	id: "/$id",
	path: "/$id",
	getParentRoute: () => AppFlowsRoute
});
var AppFormsIndexRoute = Route$31.update({
	id: "/",
	path: "/",
	getParentRoute: () => AppFormsRoute
});
var AppFormsIdRoute = Route$30.update({
	id: "/$id",
	path: "/$id",
	getParentRoute: () => AppFormsRoute
});
var AppGoalsIndexRoute = Route$29.update({
	id: "/",
	path: "/",
	getParentRoute: () => AppGoalsRoute
});
var AppGoalsIdRoute = Route$28.update({
	id: "/$id",
	path: "/$id",
	getParentRoute: () => AppGoalsRoute
});
var AppIdeaIdRoute = Route$27.update({
	id: "/idea/$id",
	path: "/idea/$id",
	getParentRoute: () => AppRoute
});
var AppIdeasIndexRoute = Route$26.update({
	id: "/ideas/",
	path: "/ideas/",
	getParentRoute: () => AppRoute
});
var AppSettingsAgentsRoute = Route$25.update({
	id: "/agents",
	path: "/agents",
	getParentRoute: () => AppSettingsRoute
});
var AppVaultIndexRoute = Route$24.update({
	id: "/",
	path: "/",
	getParentRoute: () => AppVaultRoute
});
var AppWorkspacesIndexRoute = Route$23.update({
	id: "/workspaces/",
	path: "/workspaces/",
	getParentRoute: () => AppRoute
});
var AppWorkspacesProjectIdRoute = Route$22.update({
	id: "/workspaces/$projectId",
	path: "/workspaces/$projectId",
	getParentRoute: () => AppRoute
});
var AgentsChatIdRoute = Route$21.update({
	id: "/agents/chat/$id",
	path: "/agents/chat/$id",
	getParentRoute: () => Route$98
});
var AgentsSessionIdRoute = Route$20.update({
	id: "/agents/session/$id",
	path: "/agents/session/$id",
	getParentRoute: () => Route$98
});
var ApiAuthSplatRoute = Route$19.update({
	id: "/api/auth/$",
	path: "/api/auth/$",
	getParentRoute: () => Route$98
});
var ApiDevLogsRoute = Route$18.update({
	id: "/api/dev/logs",
	path: "/api/dev/logs",
	getParentRoute: () => Route$98
});
var ApiDiscordInteractionsRoute = Route$17.update({
	id: "/interactions",
	path: "/interactions",
	getParentRoute: () => ApiDiscordRoute
});
var ApiGithubWebhookRoute = Route$16.update({
	id: "/api/github/webhook",
	path: "/api/github/webhook",
	getParentRoute: () => Route$98
});
var ApiInternalRuntimeFunctionsRoute = Route$15.update({
	id: "/api/internal/runtime-functions",
	path: "/api/internal/runtime-functions",
	getParentRoute: () => Route$98
});
var ApiTelegramWebhookRoute = Route$14.update({
	id: "/api/telegram/webhook",
	path: "/api/telegram/webhook",
	getParentRoute: () => Route$98
});
var ApiV1SplatRoute = Route$13.update({
	id: "/api/v1/$",
	path: "/api/v1/$",
	getParentRoute: () => Route$98
});
var ApiV1McpRoute = Route$12.update({
	id: "/api/v1/mcp",
	path: "/api/v1/mcp",
	getParentRoute: () => Route$98
});
var ApiWebhooksKelviqRoute = Route$11.update({
	id: "/api/webhooks/kelviq",
	path: "/api/webhooks/kelviq",
	getParentRoute: () => Route$98
});
var BillingCouponIdRoute = Route$10.update({
	id: "/billing/coupon/$id",
	path: "/billing/coupon/$id",
	getParentRoute: () => Route$98
});
var BillingKelviqNotifyRoute = Route$9.update({
	id: "/billing/kelviq/notify",
	path: "/billing/kelviq/notify",
	getParentRoute: () => Route$98
});
var TotpIdSplatRoute = Route$8.update({
	id: "/$",
	path: "/$",
	getParentRoute: () => TotpIdRoute
});
var VaultIdSplatRoute = Route$7.update({
	id: "/$",
	path: "/$",
	getParentRoute: () => VaultIdRoute
});
var VaultTotpIdRoute = Route$6.update({
	id: "/$id",
	path: "/$id",
	getParentRoute: () => VaultTotpRoute
});
var WorkspaceIdInviteCodeRoute = Route$5.update({
	id: "/$inviteCode",
	path: "/$inviteCode",
	getParentRoute: () => WorkspaceIdRoute
});
var ApiV1McpMessagesRoute = Route$4.update({
	id: "/messages",
	path: "/messages",
	getParentRoute: () => ApiV1McpRoute
});
var ApiV1OauthTokenRoute = Route$3.update({
	id: "/api/v1/oauth/token",
	path: "/api/v1/oauth/token",
	getParentRoute: () => Route$98
});
var ApiV1OauthUserinfoRoute = Route$2.update({
	id: "/api/v1/oauth/userinfo",
	path: "/api/v1/oauth/userinfo",
	getParentRoute: () => Route$98
});
var ApiV1SearchSemanticRoute = Route$1.update({
	id: "/api/v1/search/semantic",
	path: "/api/v1/search/semantic",
	getParentRoute: () => Route$98
});
var VaultTotpIdSplatRoute = Route.update({
	id: "/$",
	path: "/$",
	getParentRoute: () => VaultTotpIdRoute
});
var AppEventsRouteChildren = {
	AppEventsIdRoute,
	AppEventsIndexRoute
};
var AppEventsRouteWithChildren = AppEventsRoute._addFileChildren(AppEventsRouteChildren);
var AppFlowsRouteChildren = { AppFlowsIdRoute };
var AppFlowsRouteWithChildren = AppFlowsRoute._addFileChildren(AppFlowsRouteChildren);
var AppFormsRouteChildren = {
	AppFormsIdRoute,
	AppFormsIndexRoute
};
var AppFormsRouteWithChildren = AppFormsRoute._addFileChildren(AppFormsRouteChildren);
var AppGoalsRouteChildren = {
	AppGoalsIdRoute,
	AppGoalsIndexRoute
};
var AppGoalsRouteWithChildren = AppGoalsRoute._addFileChildren(AppGoalsRouteChildren);
var AppSettingsRouteChildren = { AppSettingsAgentsRoute };
var AppSettingsRouteWithChildren = AppSettingsRoute._addFileChildren(AppSettingsRouteChildren);
var AppVaultRouteChildren = { AppVaultIndexRoute };
var AppRouteChildren = {
	AppEventsRoute: AppEventsRouteWithChildren,
	AppFlowsRoute: AppFlowsRouteWithChildren,
	AppFormsRoute: AppFormsRouteWithChildren,
	AppGoalsRoute: AppGoalsRouteWithChildren,
	AppSearchRoute,
	AppSettingsRoute: AppSettingsRouteWithChildren,
	AppSponsorRoute,
	AppTagsRoute,
	AppTotpRoute,
	AppTrashRoute,
	AppVaultRoute: AppVaultRoute._addFileChildren(AppVaultRouteChildren),
	AppAgentsIdRoute,
	AppAppIdRoute,
	AppIdeaIdRoute,
	AppWorkspacesProjectIdRoute,
	AppAgentsIndexRoute,
	AppAppIndexRoute,
	AppIdeasIndexRoute,
	AppWorkspacesIndexRoute
};
var AppRouteWithChildren = AppRoute._addFileChildren(AppRouteChildren);
var DocsRouteChildren = { DocsSplatRoute };
var DocsRouteWithChildren = DocsRoute._addFileChildren(DocsRouteChildren);
var LoginRouteChildren = {
	LoginCodeRoute,
	LoginAgentidRoute
};
var LoginRouteWithChildren = LoginRoute._addFileChildren(LoginRouteChildren);
var PairRouteChildren = { PairCodeRoute };
var PairRouteWithChildren = PairRoute._addFileChildren(PairRouteChildren);
var ApiDiscordRouteChildren = { ApiDiscordInteractionsRoute };
var ApiDiscordRouteWithChildren = ApiDiscordRoute._addFileChildren(ApiDiscordRouteChildren);
var TotpIdRouteChildren = { TotpIdSplatRoute };
var TotpIdRouteWithChildren = TotpIdRoute._addFileChildren(TotpIdRouteChildren);
var VaultIdRouteChildren = { VaultIdSplatRoute };
var VaultIdRouteWithChildren = VaultIdRoute._addFileChildren(VaultIdRouteChildren);
var VaultTotpIdRouteChildren = { VaultTotpIdSplatRoute };
var VaultTotpRouteChildren = { VaultTotpIdRoute: VaultTotpIdRoute._addFileChildren(VaultTotpIdRouteChildren) };
var VaultTotpRouteWithChildren = VaultTotpRoute._addFileChildren(VaultTotpRouteChildren);
var WorkspaceIdRouteChildren = { WorkspaceIdInviteCodeRoute };
var WorkspaceIdRouteWithChildren = WorkspaceIdRoute._addFileChildren(WorkspaceIdRouteChildren);
var ApiV1McpRouteChildren = { ApiV1McpMessagesRoute };
var rootRouteChildren = {
	IndexRoute,
	AppRoute: AppRouteWithChildren,
	AgentidRoute,
	DocsRoute: DocsRouteWithChildren,
	LoginRoute: LoginRouteWithChildren,
	McpRoute,
	PairRoute: PairRouteWithChildren,
	PricingRoute,
	PrivacyPolicyRoute,
	RefundPolicyRoute,
	RobotsDottxtRoute,
	SignInRoute,
	SitemapDotxmlRoute,
	TermsOfServiceRoute,
	DotwellKnownAgentDotjsonRoute,
	DotwellKnownAiPluginDotjsonRoute,
	DotwellKnownJwksDotjsonRoute,
	DotwellKnownOauthAuthorizationServerRoute,
	DotwellKnownOauthProtectedResourceRoute,
	DotwellKnownOpenidConfigurationRoute,
	ApiDiscordRoute: ApiDiscordRouteWithChildren,
	ApiHealthRoute,
	ApiMcpRoute,
	ApiSyncBeaconRoute,
	BillingCheckoutRoute,
	BillingNotifyRoute,
	BillingSuccessRoute,
	ConnectDiscordRoute,
	ConnectTelegramRoute,
	EIdRoute,
	FIdRoute,
	FlowIdRoute,
	FormIdRoute,
	GIdRoute,
	GoalIdRoute,
	JoinCodeRoute,
	NoteIdRoute,
	OauthAuthorizeRoute,
	OauthConsentRoute,
	TotpIdRoute: TotpIdRouteWithChildren,
	UUsernameRoute,
	VaultIdRoute: VaultIdRouteWithChildren,
	VaultTotpRoute: VaultTotpRouteWithChildren,
	WorkspaceIdRoute: WorkspaceIdRouteWithChildren,
	AgentsChatIdRoute,
	AgentsSessionIdRoute,
	ApiAuthSplatRoute,
	ApiDevLogsRoute,
	ApiGithubWebhookRoute,
	ApiInternalRuntimeFunctionsRoute,
	ApiTelegramWebhookRoute,
	ApiV1SplatRoute,
	ApiV1McpRoute: ApiV1McpRoute._addFileChildren(ApiV1McpRouteChildren),
	ApiWebhooksKelviqRoute,
	BillingCouponIdRoute,
	BillingKelviqNotifyRoute,
	ApiV1OauthTokenRoute,
	ApiV1OauthUserinfoRoute,
	ApiV1SearchSemanticRoute
};
var routeTree = Route$98._addFileChildren(rootRouteChildren)._addFileTypes();
// src/router.tsx
var router_exports = /* @__PURE__ */ __exportAll({ getRouter: () => getRouter });
function getRouter() {
	return createRouter({
		routeTree,
		scrollRestoration: true,
		defaultPreload: "intent",
		defaultPreloadStaleTime: 0
	});
}
export { Route$62 as $, Link as $t, Route$45 as A, restoreTrashItem as At, Route$54 as B, useLoginDrawer as Bt, Route$35 as C, Route$73 as Ct, Route$41 as D, Route$90 as Dt, Route$39 as E, Route$86 as Et, deleteGoal as F, Route$96 as Ft, setEventPublic as G, X as Gt, Route$56 as H, authClient as Ht, setGoalPublic as I, createLocalStore as It, addNoteComment as J, KeyRound as Jt, setEventReminderEnabled as K, UserRound as Kt, setGoalReminderEnabled as L, readCache as Lt, Route$50 as M, exportAccountData as Mt, Route$52 as N, importAccountData as Nt, Route$42 as O, Route$91 as Ot, createGoal as P, Route$94 as Pt, Route$60 as Q, createLucideIcon as Qt, updateGoal as R, writeCache as Rt, Route$34 as S, cancelMyScheduledJob as St, Route$38 as T, Route$76 as Tt, createEvent as U, Logo as Ut, Route$55 as V, AuthForm as Vt, deleteEvent as W, LogoMark as Wt, Route$58 as X, FingerprintPattern as Xt, addObjectComment as Y, GitBranch as Yt, Route$59 as Z, Bot as Zt, Route$29 as _, Route$72 as _t, Route$7 as a, createVaultKeychain as at, Route$32 as b, unlinkIdentity as bt, Route$20 as c, deleteVaultSecret as ct, Route$26 as d, updateVaultSecret as dt, useNavigate as en, approvePairing as et, Route$27 as f, Route$70 as ft, Route$28 as g, getRouter, resolveBadgeForAmount as gt, updateIdea as h, createSponsorshipCheckout as ht, Route$6 as i, createTotpSecret as it, Route$47 as j, startCheckout as jt, Route$43 as k, purgeTrashItem as kt, Route$21 as l, setTotpSecretPublic as lt, deleteIdea as m, SPONSOR_BADGE_DEFINITIONS as mt, Route as n, Route$68 as nt, Route$8 as o, createVaultSecret as ot, createIdea as p, Route$71 as pt, updateEvent as q, ShieldCheck as qt, Route$5 as r, Route$69 as rt, Route$10 as s, deleteTotpSecret as st, router_exports as t, useParams as tn, verifyPairing as tt, Route$24 as u, setVaultSecretPublic as ut, Route$30 as v, getBillingStatus as vt, Route$37 as w, searchAll as wt, Route$33 as x, updateProfileDetails as xt, Route$31 as y, revokeAuthorizedApp as yt, updateGoalStatus as z, Route$97 as zt };
