---
name: openbricks
description: Canonical OpenBricks design system for Kylrix UI. Use for visual work, layouts, colors, surfaces, typography, drawers, sidebars, and interaction safety.
---

# OpenBricks Design System (Canonical)

The single source of truth for all Kylrix UI design, styling, and interactivity patterns.

## 1. Surfaces, Chrome & Color Stack
- **Opaque Surfaces Only**: No gradients, frosted glass, or translucent backdrop blurs on product chrome.
- **Color Stack**:
  - **Panel / Container Background**: \`#161412\` (Canonical deep ash background for shells, pages, drawers, sidebars)
  - **Primary Components / Cards / Wells**: \`#000000\` (Pitch black for cards, input wells, interactive items)
  - **Component Border**: \`rgba(255, 255, 255, 0.18)\` to \`0.25\` (Crisp, solid high-contrast outlines)
  - **Text Color (STRICT)**: \`#FFFFFF\` (\`text-white\` only). Never use muted/gray text opacity (\`text-white/50\`). Differentiate hierarchy by font-size, weight (500 vs 800), and uppercase tracking.
- **Core Accent Hues**:
  - Indigo (Core/Primary): \`#6366F1\`
  - Amber (Social/Moments): \`#F59E0B\`
  - Purple (Flow/Automation): \`#A855F7\`
  - Emerald (Vault/Security): \`#10B981\`
  - Rose (Danger/Destructive): \`#EF4444\`

## 2. Typography & Copy Standards
- **Font Stack**: Headers use \`font-clash\`, body and settings use \`font-satoshi\`.
- **Layman-First Copy**: Prohibit technical buzzwords (E2EE, Entropy, Node, Nexus, Decentralized, Agentic) in user copy. Use clear plain terms: Secure, Private, System, Smart.

## 3. Responsive Chrome: Mobile Drawers vs Desktop Right Sidebars
- **Mobile**: Top/bottom sheets and drawers for actions. Object details use full-screen (\`100dvh\`) drawers.
- **Desktop**: Native **right sidebar** for details, actions, and secondary workflows. Never full-screen modals for details on desktop.
- **Global Unmount Policy**: Always conditionally render overlays (\`{isOpen && <Drawer />}\`). Set \`keepMounted: false\` and \`disablePortal: true\` on drawers to avoid stacking context traps and DOM click-blocking.
- **Object details go through \`useDynamicSidebar\`, never \`SectionContext.setActiveDetail\`**: the canonical rail is \`DynamicSidebar\` → \`NativeSidebarBridge\` → \`GlobalShell\` right aside (560px, pushes content). The legacy \`SectionContext\` grid renders details in a ~310px track and reserves empty panel columns beside it — this made vault secret details look broken (tiny column, mostly empty space, main content shoved left). Vault secrets now use \`openSidebar(<CredentialDetail inline/>, id, { hideHeader: true })\` on desktop and \`openOverlay\` on mobile; the \`'secret'\` case was removed from \`DetailSectionWrapper\` and stale persisted \`activeDetail: {type:'secret'}\` is nulled on restore.
- **Pick the rail at ≥768px, not ≥900px**: \`NativeSidebarBridge\` bridges dynamic content into the rail from 768px up, and \`GlobalShell\` stops mounting \`<Overlay />\` at ≥768px. Choosing \`openOverlay\` between 768–899 renders nothing (dead zone), so detail openers must compare \`window.innerWidth >= 768\`.
- **Never stack a host shell under a self-shelled surface**: \`LoginDrawer\` renders its own backdrop and switches bottom sheet ↔ right rail via \`matchMedia('(min-width: 768px)')\`. Hosts must return it bare (\`if (activeContent === 'login') return <LoginDrawer />;\` in \`UnifiedBottomDrawer\`) — wrapping it in a bottom \`Drawer\` made desktop show both a bottom sheet and a sidebar. \`NativeSidebarBridge\` already skips login via \`isUnifiedOverlayOnly\`. Apply the same rule to any future breakpoint-aware surface: exactly one owner of the shell.
- **A right sidebar must be a REAL sidebar (STRICT)**: On desktop, secondary surfaces (details, switchers, inspectors) mount through \`NativeSidebarMount\` (or \`useNativeSidebar().open\`) so \`GlobalShell\` renders the single native \`<aside>\`: fixed right, **starts below the topbar** (\`top: 96px\`), and **pushes** \`<main>\` by setting its right margin to the rail width. Never fake a sidebar with an MUI \`Drawer\`/\`variant="temporary"\` anchored right — that overlays the topbar and content, reads as a detached modal, and breaks the "part of the page" feel. \`components/layout/RightSidebar.tsx\` drawers are legacy for task/event details only; notifications and sponsor both mount through the native rail (\`NotificationDrawer nativeSidebar\` key \`topbar-notifications\`; \`SponsorSidebar\` key \`sponsor\`). New work goes through the native rail with a stable \`sidebarKey\` and a width from \`NATIVE_SIDEBAR_WIDTHS\`. Example: the workspace switcher (\`UnifiedLeftSidebar\` + \`WorkspaceSwitcherPanel\`, key \`workspace-switcher\`, \`compact\` width) — do not reintroduce a right-anchored Drawer for it.
- **Object context menus use the rail on desktop**: `components/ui/ContextMenu.tsx` renders the right-click/action menu as a stacked native rail layer (`NativeSidebarMount`, key `object-context-actions`, `compact` width) at ≥768px — no backdrop, no `position: fixed` panel. `ContextMenuPanel` supplies its own "Actions" header + Close. Mobile keeps the portal bottom sheet. Never reintroduce the old fixed `top-0 right-0` overlay that covered the topbar.
- **The native rail shell has no chrome**: \`GlobalShell\` renders only the panel content, so every rail surface MUST ship its own header with a visible close button wired to its local open state (\`NotificationContent\`, \`WorkspaceSwitcherPanel\`, \`SponsorSidebar\`). Without it, desktop users cannot dismiss the rail except by navigating away. Panels also drop their local state when \`activeKey\` moves to another surface, keeping trigger highlights truthful.

## 4. Plan Upgrade Patterns (Anti-SaaS)
- **Never Hide Features**: Show available Pro capabilities to free tier users.
- **On Attempt**: Trigger the upgrade drawer gracefully when clicking/toggling a Pro feature, rather than removing or disabling the button.

## 5. Right Sidebar Stacking (STRICT)
The right rail is a **stack of surfaces with memory**, not a single replaceable slot. An editor or conversation underneath must survive a detail/history panel opening above it — closing the panel returns to the exact prior surface, scroll position, draft and unsaved state intact.

- **`open` vs `push`**: `open(content, opts)` selects the base surface (replaces the stack below). `push(content, opts)` layers a surface **above** the current one; the surface underneath stays mounted (hidden, never unmounted). `swap` replaces only the top layer.
- **`back` vs `close` vs `dismiss`**: `back()` pops the top layer and restores the one underneath. `close(key?)` pops the top or removes a keyed layer **and everything above it**. `dismiss()` force-clears the whole stack (the only path that closes sticky surfaces).
- **Back / Cancel / X inside a stacked panel only pop that panel.** Never wire a child panel's dismiss control to the host's `onClose`/`dismiss` — that is the "Cancel closed everything" bug. The header X of a stacked layer must call its own back handler when a lower layer exists (`canGoBack` / `depth > 1`).
- **Mount through `NativeSidebarMount` with `stack`** for rail-owned layers and give every layer a **stable unique key** (`agentic-sessions`, `workspace-copilot-<id>`). Keys identify stack entries; reusing a host key for a child layer collapses the stack. Under the hood the provider renders every layer mounted with `display: none` on non-top layers, so drafts, chat state and editors never lose state on push/back.
- **In-surface views follow the same mental model.** A panel that toggles between chat and session history must keep both views alive and treat its Back/X as "return to the conversation", never "close the drawer".
- **Nested editor panels** (a selector opened from inside a drawer editor, e.g. the form editor's Ghost Fields) cannot reach the page-level rail because the owner drawer paints above it. Anchor the child panel to the right on desktop (≥768px, ~460px, full height) and as a bottom sheet on mobile, set it above the owner's z-index (child 1400 > editor 1300), keep the owner mounted underneath, and give it its own spaced header / scrollable body / sticky footer. Do not unmount or re-render the owner editor to show the child.

## 6. Layout & Glitch Prevention
- **Fluid layouts**: Use flexible grid/flex containers that adapt seamlessly without rigid fixed-width columns.
- **Container queries for rail-hosted content (STRICT)**: The right rail is 420–720px even on a 1440px desktop. Viewport breakpoints (`md:grid-cols-2`, `xl:grid-cols-3`) fire on screen width and crush rail content into unreadable columns — this hid every flow card inside the 560px Flows rail. Any component that can mount both in the rail and fullscreen must use `@container` on its scroll host plus `@*` grid variants (e.g. `grid-cols-1 @4xl:grid-cols-2 @6xl:grid-cols-3`).
- **Skeleton loading**: Minimal, non-jarring skeletons to prevent layout shift.
- **Glitch prevention**: Avoid infinite subscription re-trigger loops or GPU composite thrashing.

## 7. Theme Tokens & Light Mode (STRICT)
- **Two layers, one source of truth**: semantic tokens live as `--ob-*` CSS variables in `app/globals.css` (`:root` = dark, `html[data-theme="light"]` = light). `lib/theme/tokens.ts` mirrors the same values for JS consumers (icons, `sx`, `alpha`).
- **Dark bytes are frozen**: dark token values must stay byte-identical to the pre-light-mode palette (`#161412`, `#0A0908`, `#1C1917`, `#34322F`, white-alpha borders, …). Never "clean up" a dark value to make light mode easier; add a new token instead.
- **Theme flip is CSS-only**: `html[data-theme]` (+ `color-scheme`) is set before paint by the `kylrix-theme-bootstrap` script in `app/layout.tsx`, then kept in sync by `lib/theme-context` (`kylrix_theme_pref`, default `system`). `UserPreferencesSync` seeds the account preference once when absent and applies remote changes from the `user_settings` realtime channel.
- **Hardcoded utilities are remapped, not rewritten**: `app/light.css` (scoped `html[data-theme="light"]`) is the adapter layer for `.text-white*`, `.bg-white*`, `.border-white*`, arbitrary dark hexes, `stone/zinc/neutral` ramps and dark alert tints. When adding a new hardcoded dark surface/hexture class, add its light override there in the same pass.
- **`sx` colors go through translation**: `lib/theme/tokens.ts` `resolveSxColor` maps exact surface/text/border hexes and white `rgba()` to `var(--ob-*)`, plus a shorthand pass for `border: '1px solid #161412'`. Unknown brand accents pass through untouched; white text on brand accent fills is forced back to `var(--ob-on-primary)`.
- **Brand fills keep white labels**: solid indigo/emerald/amber/red/pink fills (and the indigo→pink gradient CTAs) re-assert white text in light mode. Never let the light text inversion put dark ink on a saturated fill.
- **Prefer tokens in new code**: use `var(--ob-surface|surface-raised|panel|border|text|text-muted|link|warning)` or the semantic Tailwind aliases instead of new hex literals, so both themes stay correct without adapter rules.

## 8. True Sidebars vs Drawers (STRICT)
A **sidebar** is layout: it occupies space beside the page and the page narrows to make room. A **drawer/overlay** is a modal: it floats above the page behind a scrim and blocks interaction. Do not call something a sidebar if all it does is slide over content.

- **Push, don't cover (desktop)**: when the side sheet is open, reserve its width in the page layout (`margin-right` on the content frame equal to the panel width) and animate that margin with the same 300ms `cubic-bezier(0.16, 1, 0.3, 1)` curve as the panel's `translate-x`. Panel and content must move as one surface.
- **No scrim, no scroll lock on desktop**: a real sidebar leaves the page readable, scrollable, and clickable. The dimming backdrop and `body { overflow: hidden }` belong only to the mobile fullscreen sheet. Desktop content interaction is the proof that it is a sidebar and not a modal.
- **Sit below app chrome**: anchor the panel at `top: <topbar height>` (Kylrix: 88px in TanStack, 57px in Next) so the topbar stays visible and usable. A panel that starts at `top: 0` and covers the topbar is a modal.
- **Panel anatomy is three fixed bands**: pinned header (title/back/close) + scrollable body (`flex-1 min-h-0 overflow-y-auto`) + pinned footer (legal, actions). Never one `p-6` scroll surface where header and footer scroll away with the form.
- **Geometry**: desktop `w-[480px]`, `lg:w-[520px]`; square corners; 1px seam (`border-l` white-alpha or `#1C1A18`); deep directional shadow (`-12px 0 48px rgba(0,0,0,.55)`); `bg-[#161412]` shell. Mobile: fullscreen `inset-0`, `100dvh`, square, blocking.
- **Lifecycle**: keep the panel mounted through the exit transition (unmount ~300ms after `isOpen` flips false), slide with `translate-x-full`, and lock scroll only while the mobile sheet is open. `if (!isOpen) return null` kills the exit animation and reads as a pop-in dialog.
- **Examples**: the login rail, note/idea detail panels, and workspace copilot must all behave this way; the only overlay-style side surface is a nested editor that intentionally floats above the owning panel (section 5).

## 9. Right-Click Context Menu & Depth (TanStack port)
- **Never show the browser menu**: `ContextMenuProvider` suppresses native `contextmenu` globally (document capture) and resolves our own dynamic menu. Right-click/long-press on an object card opens that object's menu; right-clicking selected text, media, sidebar, topbar, or empty route space resolves selection → image → navigation hub → topbar → route actions → quick actions, and always opens the right sidebar on desktop or bottom sheet on mobile.
- **Desktop rail vs mobile sheet**: ≥768px pushes/updates native sidebar layer `object-context-actions` (`compact`, no backdrop, below topbar, pushes content). <768px renders a portal bottom sheet with scrim + drag handle. Mobile never uses right sidebars; native mobile sidebars are fullscreen. Closes on Escape, outside pointerdown, route change, layer removal, or breakpoint cross.
- **Long-press parity**: card surfaces use `ContextMenuTarget` / `useLongPress` (480ms) and swallow the ensuing click; hooks must be called in a component, never inside `.map`.
- **Depth utilities**: `.ob-depth-card`, `.ob-depth-rail`, `.ob-depth-sidebar`, `.ob-depth-chip` in `context-menu.css` (with light-theme overrides) give opaque layered rims and directional shadows. Cards (black) sit on the ash canvas with lift on hover; tags use full black cards with accent tiles, never background-colored pills.
- **Share status icon**: every object card keeps a 32px share status control visible (active accent tint, inactive white/40, copied check) that toggles sharing and copies the public URL; see `tanstack-port` skill for per-kind URLs and pending offline paths.

