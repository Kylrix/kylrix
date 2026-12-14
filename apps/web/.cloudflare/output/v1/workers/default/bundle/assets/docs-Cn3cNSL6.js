import { $t as Link, Jt as KeyRound, Pt as Route, Qt as createLucideIcon, Ut as Logo } from "./router-CiT7hlJn.js";
import { t as Terminal } from "./terminal-DHZYvHFC.js";
import { t as SignInButton } from "./SignInButton-DRrwBNhx.js";
import { r as require_jsx_runtime } from "./useRouter-DWvO9hkB.js";
// ../../node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/book-open.mjs
var __iconData = {
	name: "book-open",
	size: 24,
	node: [["path", {
		d: "M12 5v16",
		key: "1f6ucr"
	}], ["path", {
		d: "M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z",
		key: "1hjely"
	}]]
};
__iconData.node;
var BookOpen = createLucideIcon(__iconData);
// src/routes/docs.tsx?tsr-split=component
var import_jsx_runtime = require_jsx_runtime();
var CURL_EXAMPLE = `curl https://your-kylrix-host/api/v1/ideas \\
  -H "Authorization: Bearer kyl_pat_..."`;
var MCP_EXAMPLE = `{
  "mcpServers": {
    "kylrix": {
      "url": "https://your-kylrix-host/api/mcp",
      "headers": { "Authorization": "Bearer kyl_pat_..." }
    }
  }
}`;
function Code({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
		className: "mt-2 overflow-x-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3 text-xs leading-5 text-[var(--ob-text)]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children })
	});
}
function Section({ icon, title, children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
			className: "flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]",
			children: [icon, title]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "mt-2 flex flex-col gap-2 text-sm leading-6 text-[var(--ob-text-muted)]",
			children
		})]
	});
}
function DocsPage() {
	const user = Route.useLoaderData();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
			className: "border-b border-[var(--ob-border)] bg-[var(--ob-panel)]",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Logo, {
					size: 24,
					to: "/"
				}), user ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/settings",
					className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]",
					children: "Settings"
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignInButton, { className: "rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" })]
			})
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
			className: "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-[11px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]",
						children: "Developers"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-1 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]",
						children: "Build on Kylrix"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-sm leading-6 text-[var(--ob-text-muted)]",
						children: "The API and MCP server use personal tokens. Create one in Settings → Developer, then send it as a bearer token. Each token can be limited to read-only or read/write per resource, and revoked at any time."
					})
				]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Section, {
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, { size: 15 }),
						title: "1. Create a token",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
							"Open",
							" ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/settings",
								className: "font-medium text-[var(--ob-primary)] hover:underline",
								children: "Settings"
							}),
							" ",
							"→ Developer, name the token, pick permissions, and copy it. The full token is shown once."
						] })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Section, {
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Terminal, { size: 15 }),
						title: "2. Call the REST API",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Base path is /api/v1. Supported resources today:" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
								className: "list-inside list-disc",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "POST /auth/signin · POST /auth/signup · GET /auth/status" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /me" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /workspaces · POST /workspaces" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /notes · POST /notes · GET/PATCH/DELETE /notes/:id (alias: /ideas)" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /goals · POST /goals · GET/PATCH/DELETE /goals/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /events · POST /events · GET/PATCH/DELETE /events/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /forms · POST /forms · GET/PATCH/DELETE /forms/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /forms/:id/responses" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /flows · POST /flows · GET/PATCH/DELETE /flows/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /vault · POST /vault · GET/PATCH/DELETE /vault/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /vault/public/:id (shared secret, optional shareKey)" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /vault/keychain/status · GET/POST /vault/unlock" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /totp · POST /totp · GET/PATCH/DELETE /totp/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /trash · POST /trash/restore · POST /trash/purge" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /chats · POST /chats · GET /chats/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET/POST /chats/:id/messages · GET/POST /chats/:id/channels" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "PATCH/DELETE /chats/:id/channels/:channelId" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET/POST /threads · GET /threads/:id · GET/POST /threads/:id/messages" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "POST /pairing/request · GET /pairing/verify · POST /pairing/approve · POST /pairing/exchange (device pairing for CLI and self-hosted nodes)" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /tags · POST /tags · DELETE /tags/:id · GET /search?q=" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /token · GET/POST /token/scopes · DELETE /token" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET/POST /pats · DELETE /pats/:id" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "POST /feedback (bug reports and feature requests)" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /objects · GET /identities · GET /sync/handshake · POST /sync/account" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /billing/status" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET/POST/PATCH/DELETE /collaborators (union sharing)" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /agents/sessions · POST /agents/sessions" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /agents/sessions/:id/messages · POST /agents/sessions/:id/messages" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "POST /agents/harness · POST /agents/sessions/:id/mirror" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET/POST /agents/sessions/:id/checkpoints · GET /agents/sessions/:id/brief" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "GET /agents/resume?repo=" })
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Code, { children: CURL_EXAMPLE })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Section, {
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BookOpen, { size: 15 }),
						title: "3. Connect an MCP client",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
							"Point Claude Code, Cursor, or any MCP client at /api/mcp and pass the same bearer token. The full catalog is exposed through ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: "tools/list" }),
							"; highlights include notes, goals, events, forms and responses, flows, chats and channels, discussion threads, vault metadata and unlock, agent sessions and checkpoints, workspaces, collaborators, tags, trash, token introspection, and account export."
						] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Code, { children: MCP_EXAMPLE })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Section, {
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(KeyRound, { size: 15 }),
						title: "Safety",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Tokens are stored as hashes, never in plain text. They inherit your account, so keep them out of public repositories and revoke anything you stop using. Vault and authenticator secrets are never readable through the API; they stay encrypted on your devices." })
					})
				]
			})]
		})]
	});
}
export { DocsPage as component };
