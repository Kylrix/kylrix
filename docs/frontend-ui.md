# Frontend Architecture, Design System & Overlay Mechanics

This document details the Next.js 15 App Router architecture, OpenBricks UI design system, color palette, navigation routing, drawer overlay suppression rules, and local-first guest fallbacks.

---

## 🎨 OpenBricks Design System & Color Palette

Kylrix features a unified tactile visual hierarchy:

- **Primary Brand Color:** `#6366F1` (Indigo accent)
- **Background Surfaces:**
  - Pitch Black: `#000000` (Primary background)
  - Deep Muted Ash: `#161412` / `#0A0908` (Card & overlay surfaces)
- **Status & Marker Colors:** Accent colors (emerald for completed goals, amber for high urgency, rose for deleted/destructive) are reserved exclusively for functional indicators.
- **Item Outlines:** List items, picker rows, conversation rows, message bubbles, inputs, and primary-left-sidebar links use the universal resting outline intensity (`--ob-border`, matching message bubbles at 30% white-alpha in dark). When an item is selected, its outline/highlight switches to the application primary color (`--ob-primary`). Never color a component's interior surface the same as its exterior/background: use a distinct surface or primary-tinted highlight so nested items stay visually separated.

### OpenBricks Is a Grammar, Not a Stencil

OpenBricks invariants — opaque surfaces, pure white text, the official fonts, `--ob-*` tokens, white-alpha borders, and the native sidebar model — are the **floor**, not a template to stamp onto every element. The failure mode is rigid literalism: applying a rule to everything until every surface has the same border, every label is a chip, every container is a nested card, and every action has equal visual weight. The result technically satisfies the checklist while looking cramped, noisy, and ugly.

Avoid the anti-pattern:

- **Do not put a card inside a card inside a card.** Use one surface for a group and spacing, dividers, or subtle rails for its parts. A border should mark a real boundary, not decorate every row.
- **Do not make every text element a display heading or every metadata value a chip.** Establish hierarchy: one display title per view, quiet body copy, mono uppercase labels for secondary metadata, and accent chips only where they carry state or count meaning.
- **Do not give every action the same emphasis.** Primary actions get the accent fill; secondary actions stay ghost/outline; destructive actions are separated. Redundant chrome (an Edit button plus a chevron plus a status dot on one small card) is noise.
- **Do not let a rigid layout grid crush usability.** A cramped 4-column icon grid can be worse than a horizontal pill tablist; full-width rows or two-column card shelves are choices driven by content, not uniformity. Center only truly lone items; wrapped rows keep the shelf's left edge.
- **Do not invent a new visual language when a shared primitive exists.** Forms, Ideas, Goals, and Feed should share `ObjectCard`, `SidebarChrome`, `ob-depth-card`/`ob-depth-chip`, and the same spacing rhythm. Start from the nearest existing OpenBricks screen before writing new classes.
- **Do not duplicate state.** If the list card already shows status and counts, the detail view should not repeat the same information three times in pill wrappers. Show each fact once, where it helps the decision.

Use the invariants with design judgment: choose the right primitive, subtract unnecessary borders and badges, preserve generous spacing, and keep the few high-value actions unmistakable. Every border, card, chip, and accent should earn its place. When restyling an existing feature, keep its local-first behavior and data flow intact; change the presentation grammar, not the engine.

---

## 🧭 Navigation & Unified Left Sidebar

The desktop navigation (`components/UnifiedLeftSidebar.tsx`) organizes primary workspace features into paired modules with distinct Lucide icons:

| Section | Icon | Route | Purpose |
|---|---|---|---|
| **Ideas & Forms** | `NotesIcon` / `FormsIcon` | `/app` & `/forms` | Ideas compose canvas & public form builder |
| **Goals & Events** | `GoalsIcon` / `EventsIcon` | `/goals` & `/events` | Goal milestones & calendar events |
| **Vault & TOTPs** | `VaultIcon` / `TotpIcon` | `/vault` & `/vault/totp` | Client-encrypted secrets & 2FA authenticator |
| **Settings** | `SettingsIcon` | `/settings` | Security, developer PATs, WebMCP & profile settings |

---

## 🪟 Overlay & Drawer Suppression Mechanics (`UnifiedBottomDrawer.tsx`)

Application drawers and modals are rendered globally through `UnifiedBottomDrawer.tsx` and controlled via `UnifiedDrawerContext`:

- **Desktop Overlay Suppression Rule:**
  To prevent duplicate or overlapping drawer popups on desktop screen widths (`isDesktop`), bottom drawer overlays are explicitly **suppressed** for sidebar-docked surfaces:
  - `share-context`
  - `share-note`
  - `access-control`
  - `ecosystem-send`
  - `new-chat`
  - `delete-confirm`
  - `delete-note`
  - `security-confirm`

  On desktop, these surfaces render within the `NativeSidebarBridge` panel instead of popping up as bottom sheets.

---

## 🚪 Auth Drawer & Guest Fallbacks

### Universal Auth Drawer
Kylrix **does not use a standalone `/login` route**. Authentication is invoked universally across all app surfaces via the global auth drawer (`open('login')` or `openDrawer('login')`).

### Unauthenticated Guest Fallbacks
To support zero-friction offline exploration for unauthenticated users:
- Vault credentials and TOTP secrets operate local-first and non-blocking without requiring sign-in.
- Unauthenticated writes store data in `LocalEngine` under guest keys:
  - `vault_credentials_guest`
  - `vault_totp_guest`
  - `f_totp_list_guest`
- Signing in later automatically merges guest local items into the authenticated user's encrypted Turso database space.

---

## 👤 Profile View & External Interoperability (`UnifiedProfileView.tsx`)

When viewing external user profiles (`/u/[username]`):
- **Direct Messaging:** Renders a 'Message' action button that opens `openUnifiedDrawer('new-chat', { recipientId, recipientName })` (or prompts login if unauthenticated).
- **GitHub Activity Tab:** Displays linked open-source contributions, commit frequency, and repository pull requests fetched via `getContributorStatusByUsernameAction`.
- **Normalized Profile Attributes:** Profiles extract and display avatar URL, banner URL, website, social handles, and E2E public keys from Turso SQLite `profiles` columns and metadata JSON.
