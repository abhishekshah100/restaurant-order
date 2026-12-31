# Architecture

This page describes how The Olive Table web app is put together: the stack, the folder layout, the
layering rules, how data travels from an endpoint to a screen, where state lives and how one
codebase serves both the mobile and the desktop layout. Read it before your first change.

## Contents

- [System at a glance](#system-at-a-glance)
- [Tech stack](#tech-stack)
- [Folder structure](#folder-structure)
- [Rules of thumb](#rules-of-thumb)
- [How a request becomes a screen](#how-a-request-becomes-a-screen)
- [Build-time prefetch and hydration](#build-time-prefetch-and-hydration)
- [State management](#state-management)
- [Responsive strategy](#responsive-strategy)
- [Routes](#routes)
- [Which styles a page loads](#which-styles-a-page-loads)
- [Related](#related)

## System at a glance

The Olive Table is a QR-code ordering site for a restaurant brand with branches in India and Nepal.
It has four areas, all in one Next.js project:

- **Guest app** (`/`, `/menu`, `/cart`, `/checkout/*`, `/order*`, `/help*`): a guest scans the
  table's QR code, orders, pays and follows the order on their phone.
- **Staff admin** (`/admin/login`, `/admin/select-branch`, `/admin/dashboard/*`): the waiter home,
  floor plan, orders, requests, reservations, team (rota and attendance), menu, payments and
  invoices, refunds, the cash register, the Sales report, inventory, purchasing and the audit log.
- **Kitchen workspace** (`/admin/kitchen-dashboard/*`): the kitchen board, stock and activity.
- **Settings** (`/admin/dashboard/settings/*`): branch details, help page, hours, tax, payments,
  services, pickup, delivery, offers, floor plan, staff, roles, modules and branches.

The site is exported as static files, and every piece of data goes through an API layer. Built
with `NEXT_PUBLIC_BACKEND_URL`, server-owned data comes from `restaurant-backend` (the routes in
[`src/api/backend.ts`](../src/api/backend.ts)) and staff screens follow the branch's live events;
the brand, help and screen copy stay dummy JSON files. Without it, an in-browser mock server
answers the same contract.

```mermaid
flowchart LR
  subgraph Browser
    UI["Guest, admin and kitchen screens"]
    API["API layer (src/api)"]
    MOCK["Mock server (src/api/mock)"]
    WS[("Web Storage")]
  end
  STATIC[("Static files: out/ and out/api/*.json")]
  BACKEND[("restaurant-backend")]

  UI --> API
  API -- "mock on (default)" --> MOCK
  MOCK --> WS
  MOCK -- "reference data" --> STATIC
  API -- "requests the mock does not own" --> STATIC
  API -- "NEXT_PUBLIC_BACKEND_URL: routes in backend.ts, SSE events" --> BACKEND
```

## Tech stack

| Concern         | Choice                                                             |
| --------------- | ------------------------------------------------------------------ |
| Framework       | Next.js 16 (App Router), React 19                                  |
| Language        | TypeScript (`tsc` is the native TypeScript 7 compiler)             |
| Server data     | TanStack Query 5                                                   |
| Forms           | react-hook-form with zod (`@hookform/resolvers`)                   |
| Styling         | CSS Modules and design tokens; no UI framework, no Tailwind        |
| QR codes        | `qrcode`                                                           |
| PDFs            | `html2canvas` and `jsPDF`, loaded only when a PDF is asked for     |
| Spreadsheets    | Own writer, `lib/xlsx.ts` (no library)                             |
| Unit tests      | Vitest, jsdom, React Testing Library                               |
| End-to-end      | Playwright against the static export                               |
| Lint and format | ESLint (`eslint-config-next`), Prettier                            |
| Runtime         | Node.js 20.9 or later for tooling; no Node.js server in production |

Why a static export with no server:

- [`next.config.ts`](../next.config.ts) sets `output: 'export'` and `trailingSlash: true`. Every
  route is prerendered at build time to `out/`, which any static host can serve (`npm start` serves
  it with `serve`).
- The app talks to a typed contract ([`src/api/contracts.ts`](../src/api/contracts.ts)).
  `restaurant-backend` serves it; the in-browser mock server answers it in a build without
  `NEXT_PUBLIC_BACKEND_URL`. Which one answers is a build-time environment change, not a code
  change.
- Because there is no request-time server, nothing can depend on per-request rendering. Dynamic
  data (orders, sessions, live branch status) is read in the browser after hydration. What a page
  starts with is asked for sooner, by a small script in its `<head>`
  ([Early reads](data-and-api.md#early-reads)).
- `npm run build` is `next build`, then three small scripts over `out/`:
  [`fetch-next-page.mjs`](../scripts/fetch-next-page.mjs) (the menu's files download while a
  scanned `/` is still opening, Home's while someone signs in), `add-csp.mjs` and
  `drop-demo-pages.mjs` (leaves `/styleguide` out of a build against a server). A static site can't
  send its own headers, so `add-csp.mjs` writes a Content-Security-Policy `<meta>` into every page in
  `out/`: scripts only from the site and its own inline scripts (each allowed by its SHA-256),
  requests and images only to the site and the API's origin (`NEXT_PUBLIC_BACKEND_URL`, plus
  `CSP_EXTRA_ORIGINS`; error reports may also go to the `NEXT_PUBLIC_SENTRY_DSN` origin, requests
  only). [`vercel.json`](../vercel.json) adds what a meta tag can't say
  (`frame-ancestors`, `X-Frame-Options`, `nosniff`, referrer and permissions policies), lets
  devices keep `/_next/static` for a year (a file's name changes with its content) and
  publishes `out/` (`framework: null`, `outputDirectory: out`). zod runs `jitless`, so nothing
  needs `eval`.

The API is configured with `NEXT_PUBLIC_*` variables read at build time
([`src/api/config.ts`](../src/api/config.ts)):

| Variable                          | Default   | Purpose                                      |
| --------------------------------- | --------- | -------------------------------------------- |
| `NEXT_PUBLIC_BACKEND_URL`         | unset     | restaurant-backend (`…/v1`) for its routes   |
| `NEXT_PUBLIC_API_BASE_URL`        | `/api`    | Base URL of the API                          |
| `NEXT_PUBLIC_API_SUFFIX`          | `.json`   | Appended to every path; empty for a real API |
| `NEXT_PUBLIC_API_MOCK`            | on        | `false` sends every request over HTTP        |
| `NEXT_PUBLIC_API_MOCK_LATENCY_MS` | `200-400` | Mock response time: a range or one number    |

See [data-and-api.md](data-and-api.md) for the endpoints and [api-contract.md](api-contract.md)
for the backend contract.

## Folder structure

```text
src/
  app/          Routes only: thin pages and layouts that set metadata and render one view.
  components/
    ui/         Design-system primitives (Button, Chip, Dialog, Icon...). No business logic.
    layout/     SiteHeader, MobileHeader, BottomNav, CartBar, CheckoutSteps, page shells.
    home/ start/ menu/ cart/ checkout/ order/ service/ status/
                Guest screens, one folder per area.
    admin/      Staff pages: sign-in, branch picker, shell/ (AdminShell, WorkspaceGate, Sidebar,
                MobileNav, AdminWorkspace, IdleSignOut, SessionRenewal) and one folder per page
                (home, tables, orders, requests, reservations, team, menu, payments, refunds,
                cash, sales, inventory, purchasing, audit, orderPad, settings).
    kitchen/    Kitchen workspace: shell/, board/, stock/, activity/.
  api/          Data access: transport, query options, read hooks, the refresh list
                (refreshAfter.ts), backend routes (backend.ts), adapters, build-time helpers.
    contracts/  Request, response and error types, one file per area (barrel: contracts.ts).
    endpoints/  Typed endpoint functions, one file per area (combined in endpoints.ts › api).
    mutations/  Write hooks, one file per area (barrel: mutations.ts).
    mock/       In-browser mock server: router, handlers/ per resource, storage tables, seed
                data and the backend's rules.
  config/       masters/ (fixed code lists: order types, statuses, payment methods, tax types,
                units...) and regions.ts (per-country presets for phone, tax and payments).
  context/      React context providers for UI and device state.
  hooks/        Reusable client hooks (useCart, useTable, useMediaQuery, useCountdown...).
  lib/          Pure logic with no React and no data imports: pricing, money, clock, phone,
                cart reducer, menu catalog, orders, storage, admin page helpers, reports and
                exports (salesReport, salesExport, profitLoss, xlsx, pdfPages, refundItems).
                branchSettings/ is split by step behind the branchSettings.ts barrel.
  types/        Domain and API types (Branch, Restaurant, Dish, CartLine, Order...).
  styles/       tokens.css, globals.css, patterns.module.css.
  fonts/        Manrope (one file for every weight) and Newsreader .woff2 files, loaded with
                next/font/local.
public/
  api/          Dummy API responses: restaurant.json, branches.json, orders.json, help.json,
                branches/<id>/{menu,promotions,floors}.json, content/<namespace>.json.
tests/
  apiState.tsx  Fixtures and providers for unit tests.
  unit/         Vitest tests.
  e2e/          Playwright tests.
```

Notes on specific folders:

- **`src/api`** is the only code that knows about HTTP, query keys or the mock server. See
  [How a request becomes a screen](#how-a-request-becomes-a-screen).
- **Barrels.** `api/contracts.ts`, `api/endpoints.ts`, `api/mutations.ts` and
  `lib/branchSettings.ts` only gather their area files, so imports stay short
  (`@/api/contracts`). Add new code to the area file (`contracts/cash-register.ts`,
  `endpoints/cash.ts`, `mutations/cash-register.ts`), never to the barrel.
- **Guest pages load no staff code.** The bundler drops unused code per file, not per page, so a
  file that mixes guest and staff code ships all of it to guests. `api/hooks.ts` and
  `api/queries.ts` hold the guest reads and re-export the staff ones from `api/staffHooks.ts` and
  `api/staffQueries.ts` (import both from `@/api/hooks` / `@/api/queries` as before). Guest-side
  files call only the endpoint areas they need (`endpoints/guests`, `menu`, `legal`, `staff` for
  sign-in), never the whole `api` object. `package.json` marks only CSS as having side effects,
  so unused barrel files are left out. A new staff read goes in the staff files.
- **Popups load when they open.** A page imports its popups with `next/dynamic` (`ssr: false`,
  `LoadingSignal` while it downloads) and mounts one only while it's open (`{open && <X />}`), so
  a page doesn't download them up front. A helper a page needs from a popup's file goes in a
  `lib` file instead, or the page would load the popup anyway.
- **`src/api/mock`** stands in for the backend. Its storage keys are in `MOCK_KEYS`
  ([`src/api/mock/db.ts`](../src/api/mock/db.ts)). Nothing outside this folder keeps server data
  in storage.
- **`src/config/masters`** holds every fixed list as codes. Types in `src/types` derive from them,
  and their display words live in the content JSON. See
  [masters-and-config.md](masters-and-config.md).
- **`public/api`** is the dummy data. Editing these files changes what the app shows; they are
  also the fixtures for unit tests.

## Rules of thumb

These rules keep the layers independent. Code review enforces them.

1. **Pages are thin.** A file in `src/app` exports `generateMetadata` (copy from `getContent`), at
   most `generateStaticParams` and `dynamicParams`, and renders a single view component.
2. **Data comes from `src/api`.** Client components read with the hooks in
   [`src/api/hooks.ts`](../src/api/hooks.ts) and write with the hooks in
   [`src/api/mutations.ts`](../src/api/mutations.ts). Server code uses
   [`src/api/server.ts`](../src/api/server.ts). Nothing imports the API JSON directly; the one
   exception is [`src/app/global-error.tsx`](../src/app/global-error.tsx), which renders outside
   the providers. It bundles only
   [`src/app/global-error-copy.json`](../src/app/global-error-copy.json) (a copy of
   `common › error`, kept equal by `tests/unit/globalErrorCopy.test.ts`), because it is part of
   every page's JavaScript and the whole of `common` is large.
3. **No text in JSX.** Every user-visible and screen-reader string comes from the content API
   (`useContent` or `getContent`). ESLint enforces this. See [conventions.md](conventions.md).
4. **Logic lives in `src/lib` and hooks.** Components receive data and call callbacks. Price
   maths is in [`src/lib/pricing.ts`](../src/lib/pricing.ts), cart line descriptions in
   [`src/lib/cartLine.ts`](../src/lib/cartLine.ts), menu filtering and search in
   [`src/lib/menu.ts`](../src/lib/menu.ts).
5. **Region rules are data.** Currency, locale, time zone, taxes, phone rules and payment methods
   come from the branch record, never from code. `lib` functions take the branch, `Money` or
   `Clock` as arguments.
6. **After a write, name the change.** Mutations and live events call
   `refreshAfter(client, '<change>', branchId)` ([`src/api/refreshAfter.ts`](../src/api/refreshAfter.ts));
   a new screen adds its query key there once. Pages never refetch by hand.
7. **`'use client'` only where needed.** Components that use state, context or browser APIs are
   client components. Small presentational pieces (`DishCard`, `PriceSummary`, `Tag`) do not
   declare it themselves; they become client code when a client component imports them.

## How a request becomes a screen

Every screen follows the same path from route to data. The layers, top to bottom:

1. **Route** ([`src/app`](../src/app)): a thin server component. For example
   [`src/app/(guest)/menu/page.tsx`](<../src/app/(guest)/menu/page.tsx>) sets the title from
   `getContent('menu')` and renders `<MenuHome />`.
2. **View component** ([`src/components`](../src/components)): a client component that calls hooks
   and lays out primitives from `components/ui`.
3. **Read and write hooks**: `useMenu()`, `useBranch()`, `useOrder(id)`, `useContent(ns)` and
   the other reads in [`src/api/hooks.ts`](../src/api/hooks.ts); `useCreateOrder()`,
   `useAddRound()`, `useSetDishAvailability()` and the other writes in
   [`src/api/mutations.ts`](../src/api/mutations.ts). After a write, each mutation names its
   change to `refreshAfter`, which reads again what it makes out of date, so screens never refresh
   caches by hand.
4. **Query options** ([`src/api/queries.ts`](../src/api/queries.ts)): one `queryOptions` per
   resource with its key, fetcher, `staleTime` and polling interval.
5. **Typed endpoints** ([`src/api/endpoints.ts`](../src/api/endpoints.ts)): the `api` object, one
   typed function per server-owned endpoint, spread together from the area files in
   `endpoints/*`, with request and response types from
   [`src/api/contracts.ts`](../src/api/contracts.ts). Admin calls add a bearer token.
6. **Transport** ([`src/api/client.ts`](../src/api/client.ts)): `apiGet`, `apiPost`, `apiPatch`
   and `apiDelete`. With `NEXT_PUBLIC_BACKEND_URL` set, a route listed in `BACKEND_ROUTES`
   ([`src/api/backend.ts`](../src/api/backend.ts)) goes to the backend. Otherwise, with the mock
   on, the request goes to `handleMockRequest` in
   [`src/api/mock/server.ts`](../src/api/mock/server.ts). If the mock does not own the route, or
   the mock is off, it becomes a real `fetch` to `apiUrl(path)`. A non-2xx response throws
   `ApiError` carrying the server's error code.

```mermaid
flowchart TD
  R["Route: src/app/**/page.tsx"] --> V["View component: src/components/**"]
  V --> H["Read hooks: src/api/hooks.ts"]
  V --> M["Write hooks: src/api/mutations.ts"]
  H --> Q["Query options: src/api/queries.ts"]
  M --> E["Typed endpoints: src/api/endpoints.ts"]
  Q --> E
  Q -- "reference data" --> C
  E --> C["Transport: src/api/client.ts"]
  C -- "mock on and route owned" --> S["Mock server: src/api/mock/server.ts"]
  C -- "otherwise" --> F["fetch to NEXT_PUBLIC_API_BASE_URL"]
  S --> DB[("Web Storage tables: src/api/mock/db.ts")]
```

Reference data (restaurant, branches, menus, promotions, help, content) is fetched with `apiGet`
directly from `queries.ts`. Server-owned data (sessions, OTP, orders, payments, service requests
and every `admin/*` endpoint) goes through the `api` object.

A typical client component reads like this:

```tsx
'use client';

import { useContent, useMenu } from '@/api/hooks';

export function PopularDishes() {
  const t = useContent('menu');
  const menu = useMenu();
  // ...render with t('...') and menu.getDish(...)
}
```

## Build-time prefetch and hydration

The static pages are rendered with real data, so they show content before any JavaScript runs.

1. [`src/app/layout.tsx`](../src/app/layout.tsx) creates a query client (`makeQueryClient`) and
   calls `prefetchAppData` from [`src/api/server.ts`](../src/api/server.ts). That reads
   `public/api` from disk (`readApiFile`) and fills the cache with what every page needs: every
   content namespace, the restaurant and the branches (staff pages use their region rules too).
   `common` goes in without the staff screens' keys (`admin*`, `platform`, `devSetup`: about 95%
   of the file). A staff page carries only the words it can show:
   [`src/api/staffCopy.ts`](../src/api/staffCopy.ts) lists them by part (`STAFF_COPY`: signing
   in, the menu and top bar, Home, stock, settings...), and each staff layout or page wraps its
   content in `<WithStaffCopy part="...">`
   ([`src/app/WithStaffCopy.tsx`](../src/app/WithStaffCopy.tsx)), which builds that part's words
   into its HTML and joins them to those given above it
   ([`src/context/StaffCopyContext.tsx`](../src/context/StaffCopyContext.tsx)).
   `useContent('common')` reads them. `tests/unit/staffCopy.test.ts` follows every staff page's
   imports, windows loaded later included: it fails when a page can show a word it isn't given,
   when nothing uses a listed one, and when code outside the staff areas names a staff key. So new
   staff copy in common needs one of those prefixes and its place in the list.
   No branch's menu or promotions are built in: a guest's outlet is known only in the browser
   (their saved session), so the guest pages show a loader until it is read (step 3).
2. The layout passes `dehydrate(queryClient)` to `AppProviders`, which hands it to `QueryProvider`
   ([`src/api/QueryProvider.tsx`](../src/api/QueryProvider.tsx)). `HydrationBoundary` puts it in
   the browser's single query client.
3. The branches are stored with `updatedAt: 0`, so the browser refetches them once after the
   page opens (staff change branch status during service). The guest pages wait behind a loader
   (`OutletGate`) until `GuestSessionProvider` has the guest's outlet with its config, menu and
   promotions read in this visit, so a reload never shows another outlet's dishes.
4. Data needed by only one area is prefetched by that area's layout. For example
   [`src/app/(guest)/help/layout.tsx`](<../src/app/(guest)/help/layout.tsx>) calls `prefetchHelp`.
5. Dynamic routes list their pages at build time: `/menu/[category]` uses `getCategoryIdsServer`
   with `dynamicParams = false` (the categories are fixed). Dishes, which staff add at any time,
   have one page, `/dish/?slug=…`, read on the client (`lib/menu › dishHref`).

Because the reference data is always in the cache, the reference hooks use `useSuspenseQuery` and
never return `undefined`. Server-owned reads use `useQuery` and are pending until the first
response.

Providers come in two layers, so staff pages never load the guest's session or menu:

- `AppProviders` ([`src/context/AppProviders.tsx`](../src/context/AppProviders.tsx)), in the root
  layout, for every page: Query (outermost), then Toast.
- `GuestProviders` ([`src/context/GuestProviders.tsx`](../src/context/GuestProviders.tsx)), in
  the guest pages' layout (the `app/(guest)` route group; it adds nothing to the URLs):
  GuestSession, Cart, Checkout, Filters, Search, ServiceRequest, DishCard, QuickAdd, with
  `StartRedirect` inside them. Staff and kitchen pages (`app/admin`) sit outside the group.
- `DishCardProvider` ([`src/context/DishCardContext.tsx`](../src/context/DishCardContext.tsx))
  works out once what every dish card shares: the branch's `money`, the `offers` on now and
  whether guests can order (`canAdd`). Cards read it with `useDishCardShared()` instead of calling
  `useBranch()` and the offer hooks each, so a menu of many dishes doesn't hold hundreds of
  subscriptions or redraw every card on each status poll. New per-dish UI reads it too.
- **No measuring during hydration.** Reading a size (`offsetWidth`, `getBoundingClientRect`,
  even `document.fonts.ready`) in a mount effect makes the browser lay out the whole page inside
  React's hydration task, which on the menu is every dish. `Tabs` and `ExpandableText` measure in
  the next animation frame or in a ResizeObserver callback (it first reports after the browser's
  own layout), and read every size before writing any style. New components that measure do the
  same.
- **The menu home draws in two steps** (`MenuHome › useAllSections`): the chef's picks and the
  first two categories at once, the rest as a transition React splits into short pieces. It
  draws everything at once when the guest comes back in the same visit (so Back from a dish
  lands where they were), opens a `#section` link, or touches the screen or a key first (a tab
  tap jumps to a section that must exist). `tests/e2e/menu-sections.spec.ts` covers these.
  `content-visibility: auto` on the sections was tried and dropped: Back landed off by the
  guessed heights, and blocking time rose.

A new guest page goes under `src/app/(guest)/`; a new staff page under `src/app/admin/`.

## State management

State falls into three groups.

- **Server data** belongs to the backend. It is read and written only through `src/api` and held
  in the TanStack Query cache. Defaults (`makeQueryClient`): 60 s `staleTime`, one retry (none
  for a 4xx), no refetch on window focus unless a query opts in. Live queries poll:
  `orderQuery` every 30 s while the order is live, service requests and the admin service views
  every 15 s.
- **UI state** that several screens share lives in React context (`src/context`).
- **Device state** lives in Web Storage, always through
  [`src/lib/storage.ts`](../src/lib/storage.ts) (`readJSON`, `writeJSON`, `removeKey`), which
  never throws and validates every value before trusting it.

Anything that reads the browser (storage, the URL) or a server-owned endpoint loads after
hydration, so the prerendered HTML and the first client render match. Use `useHydrated()`
([`src/hooks/useHydrated.ts`](../src/hooks/useHydrated.ts)) to gate such rendering.

| State                       | Owner                                    | Persistence                          |
| --------------------------- | ---------------------------------------- | ------------------------------------ |
| Reference data, copy        | TanStack Query (`src/api/hooks.ts`)      | Memory, prefetched at build          |
| Orders, service requests    | TanStack Query (`useOrder`, ...)         | Memory, polled while live            |
| Cart                        | `CartContext` (`lib/cartReducer`)        | localStorage `olive.cart.v2`         |
| Guest session and table     | `GuestSessionContext`                    | localStorage `olive.session.v1`      |
| Checkout (name, phone, OTP) | `CheckoutContext`                        | sessionStorage `olive.checkout.v1`   |
| Waiter and bill requests    | `ServiceRequestContext` over query hooks | Server data                          |
| Restaurant status preview   | `useRestaurantStatus`                    | sessionStorage                       |
| Menu filters and sort       | `FiltersContext`                         | Memory                               |
| Search query                | `SearchContext`                          | `?q=` in the URL                     |
| Toasts                      | `ToastContext`                           | Memory                               |
| Staff session and branch    | `lib/adminAuth`, `AdminWorkspace`        | localStorage                         |
| Staff "last active" stamp   | `lib/idleSignOut`, `IdleSignOut`         | localStorage `olive.admin.active.v1` |
| Page an idle staff was on   | `lib/idleSignOut`, `IdleSignOut`         | localStorage `olive.admin.place.v1`  |

### Storage keys

The app's own device state is listed in `STORAGE_KEYS`
([`src/lib/storage.ts`](../src/lib/storage.ts)):

| Key                       | Storage | Holds                                            |
| ------------------------- | ------- | ------------------------------------------------ |
| `olive.cart.v2`           | local   | Cart lines, kitchen note, promo code, edit state |
| `olive.session.v1`        | local   | The guest session `POST /sessions` returned      |
| `olive.pending-scan.v1`   | session | A QR scan or outlet choice still being opened    |
| `olive.last-outlet.v1`    | local   | Outlet last visited: start screen's restaurant   |
| `olive.checkout.v1`       | session | Checkout details and the server's OTP state      |
| `olive.just-placed.v1`    | session | The order id just placed (confirmation page)     |
| `olive.addresses.v1`      | local   | Saved delivery addresses, per branch             |
| `olive.status-preview.v1` | session | The `?status=` preview for this tab              |
| `olive.kitchen-theme.v1`  | local   | The kitchen screen's theme: light or dark        |
| `olive.kitchen-prefs.v1`  | local   | The kitchen screen's own settings (sound, size…) |
| `olive.kitchen-outbox.v1` | local   | Kitchen taps waiting to reach the server         |
| `olive.staff-alerts.v1`   | local   | Floor staff alerts on this device: on or off     |

Staff keys are in [`src/lib/adminAuth.ts`](../src/lib/adminAuth.ts): `olive.admin.session.v1`
(the session from `POST /admin/sessions`), `olive.admin.locked.v1` (people locked on this device) and
`olive.admin.branch.v1` (the selected branch); `olive.admin.pinOffered.v1` (`lib/staffPin`) says who
answered the offer of a PIN;
the idle sign-out keeps its keys in [`src/lib/idleSignOut.ts`](../src/lib/idleSignOut.ts). The
mock server's tables use their own keys, listed in `MOCK_KEYS` in
[`src/api/mock/db.ts`](../src/api/mock/db.ts) (for example `olive.orders.v1`,
`olive.service.v1`, `olive.mock.sessions.v1`).

A few details that matter when you change these stores:

- The cart and checkout are saved together with the guest session id. A cart or checkout from
  another session is discarded.
- The cart syncs across tabs through the `storage` event, as do the guest session and the staff
  session.
- Cart readers should subscribe narrowly: `useDishLines(slug)` and `useDishQuantity(slug)` for one
  dish, `useCartActions()` for stable callbacks, `useCart()` only where the whole cart is shown.

### Staff sessions on shared devices

- **Idle sign-out.** After 30 minutes without activity (`IDLE_LIMIT_MS` in
  [`src/lib/idleSignOut.ts`](../src/lib/idleSignOut.ts)) staff are signed out, with a "Still there?"
  prompt a minute before. The "last active" stamp is shared across tabs through localStorage. The
  same person signing in again within 6 hours goes back to their page
  ([staff-app.md](staff-app.md#idle-sign-out)). `IdleSignOut` is mounted in `AdminShell` only: the
  kitchen display is never signed out for being idle, and an open, visible kitchen screen writes the
  stamp every minute (`useKitchenKeepAlive`) so an admin tab on the same device doesn't sign it out.
- **PIN lock.** Someone with a PIN is locked instead of signed out: the open session moves to
  `olive.admin.locked.v1`, every tab shows the locked screen, and the server refuses it until the PIN
  ([staff-app.md](staff-app.md#the-pin-lock)).
- **Renewal.** A sign-in in use is renewed every 30 minutes (`SessionRenewal` in
  `WorkspaceGate` → `POST /admin/sessions/current/renew`), up to the server's daily cap.

### Printing and PDFs

- **Print sheets.** A printable page (bill, KOT, QR codes, purchase order, stock count, Sales
  report) renders its sheet into `document.body` through a React portal marked
  `data-print-sheet`, adds a class such as `html.printing-sales` to `<html>`, and calls
  `window.print()`. That class's print rules hide every other child of `body`
  (`body > :not([data-print-sheet])`), and the class is removed on `afterprint`. The class,
  the print dialog and the clean-up come from one hook, `hooks/usePrintWhile` (the bill print,
  with its own print queue, does it in `PaymentPrint.tsx`; its sheets are in `PaymentDocs.tsx`).
- **PDFs.** Downloads such as the Sales report (`components/admin/sales/useSalesPdf.ts`) and
  payment prints load `html2canvas` and `jsPDF` with `import()` only when asked, draw each
  section to an image and lay them on A4 pages with `lib/pdfPages › layoutPages`; one marked
  `data-pdf-rows` (Profit & loss) is cut only between its table's rows. Phones get the
  share sheet, computers a download (`lib/saveFile`).
- **Spreadsheets.** Excel exports use `lib/xlsx` (`toXlsx` for one sheet, `toXlsxBook` for
  several, `downloadXlsx`); CSV from the server goes through `lib/saveFile › downloadFile`.

See [guest-app.md](guest-app.md) for guest sessions, the cart and checkout in detail, and
[staff-app.md](staff-app.md) for the admin session and workspace.

## Responsive strategy

There is one codebase and one set of routes. The mobile layout applies below 1024px and the web
layout from 1024px. There are no separate mobile and desktop pages.

| Technique                | How                                                   | Used for                        |
| ------------------------ | ----------------------------------------------------- | ------------------------------- |
| One DOM, CSS rearranges  | Mobile rules first, then `@media (min-width: 1024px)` | Dish rows, cart lines, checkout |
| Two variants, one hidden | Global `.hide-mobile` and `.hide-desktop` classes     | Headers, copy that differs      |
| Behaviour by media query | `useMediaQuery()` from `src/hooks/useMediaQuery.ts`   | Tablet cart slide-over, dialogs |

- Breakpoints are documented at the top of [`src/styles/tokens.css`](../src/styles/tokens.css):
  360, 768, 1024 and 1280px. `min-width` queries use the bare value; `max-width` queries end in
  `.98` (for example `max-width: 1023.98px`) so ranges never overlap.
- Each view renders both headers, `SiteHeader` (desktop) and `MobileHeader` (mobile); each hides
  itself on the other side of 1024px.
- `useMediaQuery` returns `false` during prerender and hydration. Use it only for behaviour, never
  for markup the server renders.
- The tablet range (768 to 1023px) uses the mobile layout with a two-column dish list. Tapping the
  cart bar there opens `CartSlideOver` instead of navigating to `/cart`.
- Dialogs use one component, `Dialog` in `components/ui/Dialog`, with a `presentation` prop:
  `sheet`, `modal`, `adaptive` (sheet below 1024px, modal from 1024px; the default) or `panel`
  (slide-over). It handles the focus trap, Escape, scrim click, scroll lock and focus return.
  A dialog holding a field to type in (a form) isn't closed by a tap outside or a swipe down,
  so typing isn't lost; only its close button or Escape close it. Search boxes, ticks, choices
  and dropdowns don't count, so pickers and confirmations still close on a tap outside.
  `closeOnOutside` overrides either way.
- The staff shell shows a sidebar from 1024px and an app bar with a bottom tab bar below it.

## Routes

Every route is prerendered. Order pages and a table's admin page are single static pages that read
an id from the query string on the client, so any id the API returns opens without a rebuild.
Link to them only through `orderPath(id, page)` ([`src/lib/orders.ts`](../src/lib/orders.ts)) and
`tablePath(table)` ([`src/lib/adminNav.ts`](../src/lib/adminNav.ts)).

```mermaid
flowchart LR
  ROOT["/ (welcome or start)"] --> GUEST
  subgraph GUEST["Guest app"]
    MENU["/menu, /menu/[category], /dish/?slug=, /search"]
    CART["/cart"]
    CHECKOUT["/checkout/details, verify, payment, processing"]
    ORDER["/order, /order/track, /order/confirmed, /orders"]
    HELP["/help and /help/*"]
  end
  LOGIN["/admin/login"] --> SELECT["/admin/select-branch"]
  SELECT --> DASH
  subgraph DASH["/admin/dashboard (AdminShell)"]
    HOME["home, tables, orders, requests"]
    MORE["reservations, team, menu, payments, refunds, cash"]
    MGR["sales, inventory, purchasing, audit"]
    SETTINGS["settings/*"]
  end
  SELECT --> KITCHEN
  subgraph KITCHEN["/admin/kitchen-dashboard (KitchenShell)"]
    BOARD["board, stock, activity"]
  end
```

### Guest routes

| Route                              | View component                          |
| ---------------------------------- | --------------------------------------- |
| `/`                                | `home/Home` (welcome, or state screens) |
| `/start`                           | `start/StartView`                       |
| `/menu`                            | `menu/MenuHome`                         |
| `/menu/[category]`                 | `menu/CategoryView`                     |
| `/dish` (`?slug=…&edit=<lineKey>`) | `menu/DishPage` → `menu/DishDetail`     |
| `/search` (`?q=`)                  | `menu/SearchView`                       |
| `/cart`                            | `cart/CartView`                         |
| `/checkout/details`                | `checkout/DetailsStep`                  |
| `/checkout/verify`                 | `checkout/VerifyStep`                   |
| `/checkout/payment`                | `checkout/PaymentStep`                  |
| `/checkout/processing`             | `checkout/ProcessingStep`               |
| `/order/confirmed?id=`             | `order/OrderConfirmed`                  |
| `/order?id=`                       | `order/OrderDetails`                    |
| `/order/track?id=`                 | `order/OrderTracking`                   |
| `/orders`                          | `order/MyOrders`                        |
| `/help`                            | `service/HelpView`                      |
| `/help/bill`                       | `service/BillRequestView`               |
| `/help/bill/pay`                   | `service/PayBillView`                   |
| `/privacy`, `/terms`               | `legal/LegalPage`                       |
| `/help/waiter-requested`           | `service/WaiterRequested`               |
| `/help/bill-requested`             | `service/BillRequested`                 |
| `/styleguide`                      | `app/styleguide/Styleguide`             |

All checkout steps sit under [`src/app/(guest)/checkout/layout.tsx`](<../src/app/(guest)/checkout/layout.tsx>),
which wraps them in `OrderingGate`: while ordering is closed, paused or offline the restaurant
state screen replaces the step. The quick-add dialog and the request-waiter dialog are not routes;
they open from `QuickAddContext` and `useServiceRequest().openRequest('waiter')`.

### Staff routes (`/admin/*`)

Every `/admin/dashboard/*` page renders inside `AdminShell`
([`src/app/admin/dashboard/layout.tsx`](../src/app/admin/dashboard/layout.tsx)), which performs
the access check (signed in and a branch selected) and draws the navigation from
[`src/lib/adminNav.ts`](../src/lib/adminNav.ts). Page titles come from `adminMetadata.ts`.

| Route                                           | View component                                               |
| ----------------------------------------------- | ------------------------------------------------------------ |
| `/admin/login`                                  | `admin/AdminLogin`                                           |
| `/admin/select-branch`                          | `admin/AdminSelectBranch`                                    |
| `/admin/dashboard`                              | `admin/home/AdminHome` (waiter home)                         |
| `/admin/dashboard/tables` (`?floor=`)           | `admin/tables/FloorPlan`                                     |
| `/admin/dashboard/tables/view?table=`           | `admin/tables/TableDetail`                                   |
| `/admin/dashboard/tables/history?table=`        | `admin/tables/TableHistory`                                  |
| `/admin/dashboard/tables/qr`                    | `admin/tables/qr/TableQrCodes`                               |
| `/admin/dashboard/requests` (`/history`)        | `admin/requests/RequestsBoard`, `RequestHistory`             |
| `/admin/dashboard/orders` (`/ready`, `/unpaid`) | `admin/orders/OrdersBoard`                                   |
| `/admin/dashboard/orders/history`               | `admin/orders/OrderHistory`                                  |
| `/admin/dashboard/reservations` (`/history`)    | `admin/reservations/ReservationsBoard`, `ReservationHistory` |
| `/admin/dashboard/team`                         | `admin/team/RotaPlanner`                                     |
| `/admin/dashboard/team/attendance`              | `admin/team/Attendance`                                      |
| `/admin/dashboard/team/requests`                | `admin/team/RotaRequests`                                    |
| `/admin/dashboard/menu`                         | `admin/menu/MenuBoard`                                       |
| `/admin/dashboard/payments`                     | `admin/payments/PaymentsBoard`                               |
| `/admin/dashboard/payments/history`             | `admin/payments/PaymentHistory`                              |
| `/admin/dashboard/payments/invoices`            | `admin/payments/InvoiceList`                                 |
| `/admin/dashboard/refunds`                      | `admin/refunds/RefundsPage`                                  |
| `/admin/dashboard/cash`                         | `admin/cash/CashRegister`                                    |
| `/admin/dashboard/expenses`                     | `admin/expenses/Expenses`                                    |
| `/admin/dashboard/reports`                      | `admin/reports/ReportsHub` (every report, by group)          |
| `/admin/dashboard/sales` (`?view=branches`)     | `admin/sales/SalesReportPage`                                |
| `/admin/dashboard/profit-loss`                  | `admin/profitLoss/ProfitLossPage`                            |
| `/admin/dashboard/kitchen-times`                | `admin/kitchenTimes/KitchenTimesPage`                        |
| `/admin/dashboard/inventory`                    | `admin/inventory/Inventory`                                  |
| `/admin/dashboard/purchasing`                   | `admin/purchasing/Purchasing`                                |
| `/admin/dashboard/audit`                        | `admin/audit/AuditLog`                                       |
| `/admin/dashboard/settings`                     | `admin/settings/SettingsHome`                                |
| `/admin/dashboard/settings/branch`              | `admin/settings/details/BranchDetailsEditor`                 |
| `/admin/dashboard/settings/hours`               | `admin/settings/hours/OpeningHoursEditor`                    |
| `/admin/dashboard/settings/tax`                 | `admin/settings/tax/TaxEditor`                               |
| `/admin/dashboard/settings/payments`            | `admin/settings/payments/PaymentMethodsEditor`               |
| `/admin/dashboard/settings/services`            | `admin/settings/services/ServicesEditor`                     |
| `/admin/dashboard/settings/pickup`              | `admin/settings/pickup/PickupEditor`                         |
| `/admin/dashboard/settings/delivery`            | `admin/settings/delivery/DeliveryZonesEditor`                |
| `/admin/dashboard/settings/floor-plan`          | `admin/settings/floorPlan/FloorPlanEditor`                   |
| `/admin/dashboard/settings/branches`            | `admin/settings/branches/BranchesManager`                    |
| `/admin/dashboard/settings/help-page`           | `admin/settings/help/HelpPageEditor`                         |
| `/admin/dashboard/settings/offers`              | `admin/settings/offers/OffersManager`                        |
| `/admin/dashboard/settings/staff`               | `admin/settings/staff/StaffManager`                          |
| `/admin/dashboard/settings/roles`               | `admin/settings/roles/RolesManager`                          |
| `/admin/dashboard/settings/modules`             | `admin/settings/ModulesSettings`                             |

Old links land on their new pages through `admin/team/MovedTo`: `settings/rota` and
`settings/shifts` (now under Team) and `team/time-sheet` (now Attendance). Each nav item shows
only to staff whose role holds one of its permissions (`needs` in `ADMIN_NAV`).

The settings pages share one layout,
[`settings/layout.tsx`](../src/app/admin/dashboard/settings/layout.tsx), which renders
`SettingsFrame`. See [staff-app.md](staff-app.md) and [settings.md](settings.md).

### Kitchen routes (`/admin/kitchen-dashboard/*`)

The kitchen layout renders `KitchenShell`, which reuses the admin access check and selected
branch through `WorkspaceGate` and draws its tabs from
[`src/lib/kitchenNav.ts`](../src/lib/kitchenNav.ts). Any signed-in staff account can open it;
role-based routing is planned (see [roadmap.md](roadmap.md)).

| Route                               | View component                     |
| ----------------------------------- | ---------------------------------- |
| `/admin/kitchen-dashboard`          | `kitchen/board/KitchenBoard`       |
| `/admin/kitchen-dashboard/stock`    | `kitchen/stock/KitchenStock`       |
| `/admin/kitchen-dashboard/activity` | `kitchen/activity/KitchenActivity` |

Errors: [`src/app/error.tsx`](../src/app/error.tsx) and
[`src/app/global-error.tsx`](../src/app/global-error.tsx) show a "Something went wrong" screen
with a retry action instead of a blank page.

## Which styles a page loads

Each page loads its own styles and the shared ones, not every page's: `experimental.cssChunking:
'graph'` in [`next.config.ts`](../next.config.ts) (Turbopack). A page takes about 80 KB of styles
instead of 350 (before compression).

The files can load in another order than the code imports them, and between two rules of the same
strength the later file wins. Where a component sets a property that a shared part it's placed on,
or a class it `composes`, sets too, name the class twice (`.change.change { … }`), so its rule wins
in any order. The shared buttons, windows, icons and boxes load first on every page but sign-in and
the legal pages, so a class passed to one of those is safe as it is.

## Related

- [Documentation index](README.md)
- [Architecture](architecture.md)
- [Conventions](conventions.md)
- [Testing](testing.md)
- [Guest app](guest-app.md)
- [Staff app](staff-app.md)
- [Settings](settings.md)
- [Data and API](data-and-api.md)
- [API contract](api-contract.md)
- [Masters and config](masters-and-config.md)
- [How-to guides](how-to.md)
- [Roadmap](roadmap.md)
