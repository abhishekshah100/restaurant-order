# Data and API layer

How data reaches the screens: the reference data in `public/api`, the in-browser mock server that
answers every server-owned endpoint, the transport that chooses between them, and the TanStack
Query hooks components use. The endpoint-by-endpoint contract for backend developers is in
[api-contract.md](api-contract.md).

## Contents

- [Overview](#overview)
- [Reference data](#reference-data)
- [Who answers each endpoint](#who-answers-each-endpoint)
- [Transport](#transport)
- [Early reads](#early-reads)
- [Configuration](#configuration)
- [Queries and read hooks](#queries-and-read-hooks)
- [Mutations](#mutations)
- [Build-time prefetch](#build-time-prefetch)
- [Mock server internals](#mock-server-internals)
- [Screen copy (content API)](#screen-copy-content-api)
- [Branches and regions](#branches-and-regions)
- [Connecting restaurant-backend, area by area](#connecting-restaurant-backend-area-by-area)
- [Switching to a real backend](#switching-to-a-real-backend)
- [Related](#related)

## Overview

All data goes through the API layer in [`src/api`](../src/api). Built with
`NEXT_PUBLIC_BACKEND_URL`, every server-owned endpoint goes to `restaurant-backend` (see
[Connecting restaurant-backend](#connecting-restaurant-backend-area-by-area)). Without it, two
sources stand in for the backend:

- **Reference data** (brand, branches, menus, promotions, floor plans, help topics, screen copy) is
  dummy JSON in [`public/api`](../public/api), served by the static site like real endpoints
  (`GET /api/branches.json`).
- **Server-owned data** (sessions, OTP, orders, payments, service requests, everything under
  `/admin`) comes from the in-browser mock server in [`src/api/mock`](../src/api/mock). It
  implements the backend contract in [`src/api/contracts.ts`](../src/api/contracts.ts) and returns
  exactly those shapes, for the endpoints it knows. The areas built on the backend only (cash
  register, invoices, audit log, reports, inventory, purchasing, staff and roles, shifts and
  rota) have no mock: their screens check `isBackendEnabled()` and say they need the server.

Components never call the transport. The layers are:

| Layer          | File                                                              | Role                                        |
| -------------- | ----------------------------------------------------------------- | ------------------------------------------- |
| Read hooks     | [`src/api/hooks.ts`](../src/api/hooks.ts)                         | `useMenu()`, `useOrder(id)`, …              |
| Write hooks    | [`src/api/mutations.ts`](../src/api/mutations.ts) › `mutations/*` | `useCreateOrder()`, …                       |
| Refresh list   | [`src/api/refreshAfter.ts`](../src/api/refreshAfter.ts)           | What each change makes out of date          |
| Query options  | [`src/api/queries.ts`](../src/api/queries.ts)                     | Query keys, `staleTime`, polling            |
| Endpoints      | [`src/api/endpoints.ts`](../src/api/endpoints.ts) › `endpoints/*` | One typed function per endpoint (`api`)     |
| Contract       | [`src/api/contracts.ts`](../src/api/contracts.ts) › `contracts/*` | Request, response and error types           |
| Transport      | [`src/api/client.ts`](../src/api/client.ts)                       | Backend, mock server or `fetch`; `ApiError` |
| Backend routes | [`src/api/backend.ts`](../src/api/backend.ts)                     | `BACKEND_ROUTES`: what the backend serves   |
| Mock server    | [`src/api/mock/server.ts`](../src/api/mock/server.ts)             | Routes and handlers                         |

The contract, the endpoints and the mutations are barrels: each re-exports one file per area
(`contracts/orders.ts`, `endpoints/cash.ts`, `mutations/menu.ts`…), so imports stay
`@/api/contracts`, `@/api/endpoints` and `@/api/mutations`. `endpoints.ts` spreads each area's
object into one `api = { ...staffApi, ...cashApi, …, ...reportsApi }`; the helpers they share
(`seg`, `searchOf`, `bearer`, the `inventory` and `purchasing` path prefixes) are in
`endpoints/shared.ts`. New code goes in the area file, never in the barrel.

```mermaid
flowchart TD
  C[Component] --> H[Hook<br/>hooks.ts / mutations.ts]
  H --> E[Typed endpoint<br/>endpoints.ts › api]
  E --> T[Transport<br/>client.ts › send]
  T --> M{NEXT_PUBLIC_API_MOCK<br/>not 'false'?}
  M -- no --> F[fetch<br/>API_BASE_URL/path + SUFFIX]
  M -- yes --> R{Mock owns<br/>method + path?<br/>server.ts › ROUTES}
  R -- yes --> HD[Handler<br/>mock/handlers/*]
  HD --> DB[(Web Storage<br/>mock/db.ts)]
  HD --> SD[Seed<br/>mock/seed.ts]
  SD -. staticGet .-> F
  R -- no --> F
  F --> J[public/api/*.json<br/>or the real backend]
```

## Reference data

Each file in `public/api` is one `GET` endpoint. The types in [`src/types`](../src/types) describe
each response.

| Endpoint                       | File                            | Type               |
| ------------------------------ | ------------------------------- | ------------------ |
| `GET /restaurant`              | `restaurant.json`               | `Restaurant`       |
| `GET /branches`                | `branches.json`                 | `Branch[]`         |
| `GET /branches/:id/menu`       | `branches/<id>/menu.json`       | `MenuData`         |
| `GET /branches/:id/promotions` | `branches/<id>/promotions.json` | `BranchPromotions` |
| `GET /branches/:id/floors`     | `branches/<id>/floors.json`     | `FloorPlanLayout`  |
| `GET /orders`                  | `orders.json`                   | `OrdersResponse`   |
| `GET /help`                    | `help.json`                     | `HelpTopics`       |
| `GET /content/<ns>`            | `content/<ns>.json`             | `ContentMap[ns]`   |

What each file holds:

- **`restaurant.json`**: the brand: name, `defaultBranchId` and social links (the mock's; guest
  screens show the branch's own name, tagline and links). Built-in page titles say "Restova" until
  the guest's outlet loads (`useBrandTitle` then puts the outlet's name in).
- **`branches.json`**: every location: name, address, contact, image, opening hours and weekly
  `schedule`, status, prep time, order modes, ordering rules, and the region rules
  (locale, currency, time zone, mobile rules, tax, payment methods, dietary marks). See
  [Branches and regions](#branches-and-regions).
- **`branches/<id>/menu.json`**: categories, dishes and curated lists (`chefsPicks`,
  `popularSearches`, `cartSuggestions`, `trendingTonight`, `popularAtTable`) in the branch's
  currency.
- **`branches/<id>/promotions.json`**: promo codes and automatic offers (for example happy hour).
- **`branches/<id>/floors.json`**: the areas in walking order, each with its tables and seats. It
  is the mock server's seed for the floor plan; staff screens read `GET /admin/branches/:id/tables`.
- **`orders.json`**: the mock server's seed only: `history` (the orders drawn in the designs, each
  with its `branchId`) and `riders` by branch. Screens never read it directly.
- **`help.json`**: the Payment help and Allergens & FAQs dialogs.
- **`content/*.json`**: screen copy, one namespace per area. See
  [Screen copy](#screen-copy-content-api).

The demo data has two branches: `blr-indiranagar` and `ktm-thamel`.

## Who answers each endpoint

With the mock on, [`server.ts`](../src/api/mock/server.ts) `ROUTES` decides. A request whose method
and path match a route goes to its handler; anything else falls through to `fetch`, which with the
default configuration reads the static file.

| Endpoint                                   | Answered by | Why                                     |
| ------------------------------------------ | ----------- | --------------------------------------- |
| `GET /branches`                            | Mock server | Staff settings, added branches, status  |
| `GET /branches/:id/menu`                   | Mock server | Staff menu changes (sold out, edits)    |
| `GET /branches/:id/promotions`             | Mock server | Added branches inherit their source's   |
| Every write, every `/admin/*` endpoint     | Mock server | Server-owned data                       |
| `GET /orders/:id`, session and table lists | Mock server | Server-owned data                       |
| `GET /restaurant`, `/help`, `/content/*`   | Static file | Pure reference data                     |
| Backend-only areas (cash, reports, …)      | Backend     | No mock; hidden or explained without it |
| `GET /branches/:id/floors`, `GET /orders`  | Static file | Read only as the mock server's seed     |

The three mock-owned reference endpoints build on the static files: the mock reads the published
JSON over HTTP with `staticGet` and layers staff changes on top. See
[Seed layering](#seed-layering).

## Transport

[`src/api/client.ts`](../src/api/client.ts) exposes the only functions that send requests:

| Function                         | Purpose                                             |
| -------------------------------- | --------------------------------------------------- |
| `apiGet<T>(path, init?)`         | GET and parse the JSON body                         |
| `apiPost<T>(path, body, init?)`  | POST a JSON body                                    |
| `apiPatch<T>(path, body, init?)` | PATCH a JSON body                                   |
| `apiDelete(path, init?)`         | DELETE; resolves with no body (204)                 |
| `staticGet<T>(path)`             | Mock only: GET over HTTP even while the mock is on  |
| `backendBlob(path, init?)`       | Backend only: a file's bytes (CSV, a private photo) |

- `path` is relative to the API base, for example `orders/A105`. `init` carries extra headers; the
  admin endpoints pass `Authorization: Bearer <token>` (see `bearer()` in `endpoints/shared.ts`).
- With `NEXT_PUBLIC_BACKEND_URL` set, `send()` first asks `isBackendRequest` (`backend.ts`):
  a route in `BACKEND_ROUTES` goes to the backend (`viaBackend`); anything else to the mock or
  the static files.
- With the mock on, `send()` dynamically imports `mock/server` on first use, so a backend build
  never loads it. Header names reach handlers in lower case.
- Any non-2xx response throws `ApiError` with `status`, `url`, the parsed `body`
  (`ApiErrorBody`) and a `code` getter for `body.error`.
- `isApiError(error, code)` narrows an unknown error to a specific contract code:

```ts
try {
  await verifyOtp.mutateAsync({ sessionId, phone, code });
} catch (error) {
  if (isApiError(error, 'otp_wrong_code')) showAttemptsLeft(error.body?.attemptsLeft);
}
```

The query client ([`src/api/queryClient.ts`](../src/api/queryClient.ts)) retries a failed query
once, but never on a 4xx `ApiError`. Defaults: `staleTime` 60 s, no refetch on window focus unless
a query opts in. The browser keeps one client for the life of the tab.

In the browser, `getQueryClient` also sets `notifyManager.setScheduler(queueMicrotask)`: cache
updates reach components in a microtask instead of one `setTimeout(0)` per flush. A page with
every dish subscribed (the menu: each dish card reads the branch's queries) makes thousands of
those flushes on load, and under Playwright's fake clock (`page.clock`) some were never run after
a navigation, so screens never showed the answer. Keep it when changing the client.

## Early reads

A device knows its outlet before the app runs: from the scanned link, the kept session or the
staff's chosen branch. So with a backend, every page's `<head>` has a small script
([`earlyReadsScript.ts`](../src/api/earlyReadsScript.ts), added in `app/layout.tsx`) that asks for
what the page starts with while the app's scripts still download:

| Pages                                              | Asked for early                                      |
| -------------------------------------------------- | ---------------------------------------------------- |
| Guest pages                                        | the outlet and its siblings, its rules, offers, menu |
| `/` and `/start/`                                  | the same; the menu only after a table's QR code      |
| `/admin/dashboard/…`, `/admin/kitchen-dashboard/…` | the staff member's branches, the chosen one's rules  |
| Others, or no outlet known, or the sign-in is over | nothing                                              |

`http()` in `client.ts` takes such an answer instead of asking again
([`earlyReads.ts`](../src/api/earlyReads.ts)): for the very same address and sign-in only, once,
and within 30 seconds. No answer (offline, too slow) means the app asks as usual, so a page works
the same without the script. If the address of one of these reads changes in the app
(`api/queries.ts`, `endpoints/branches.ts`), change it in the script too, or it's asked
for twice. The outlet is found as the app finds it (`knownBranchId`); `earlyReads.test.ts` compares
the two.

`readEarly` is turned into text and runs on its own: it can use the browser's functions and its
`setup` argument, nothing imported.

## Configuration

[`src/api/config.ts`](../src/api/config.ts) reads these at call time (Next inlines them at build
time), so tests can switch them.

| Variable                          | Default   | Effect                                         |
| --------------------------------- | --------- | ---------------------------------------------- |
| `NEXT_PUBLIC_BACKEND_URL`         | unset     | restaurant-backend (`…/v1`) for its routes     |
| `NEXT_PUBLIC_API_MOCK`            | on        | `"false"` sends every request to the backend   |
| `NEXT_PUBLIC_API_BASE_URL`        | `/api`    | Base of every request URL                      |
| `NEXT_PUBLIC_API_SUFFIX`          | `.json`   | Appended to every path; `""` for a backend     |
| `NEXT_PUBLIC_API_MOCK_LATENCY_MS` | `200-400` | Mock delay range in ms, or one number          |
| `NEXT_PUBLIC_ADMIN_DEMO`          | on in dev | `"false"` disables the demo floor and bookings |

`apiUrl(path)` builds `${API_BASE_URL}/${path}${API_SUFFIX}`, so `branches/blr-indiranagar/menu`
becomes `/api/branches/blr-indiranagar/menu.json` by default. The mock delay is stable per endpoint
(a hash of method and path within the range) so runs are repeatable; unit tests use `0`.

## Queries and read hooks

Query options live in [`queries.ts`](../src/api/queries.ts); hooks in
[`hooks.ts`](../src/api/hooks.ts) wrap them.

### Reference data

These use `useSuspenseQuery`, so `data` is never undefined. The cache is filled at build time (see
[Build-time prefetch](#build-time-prefetch)).

| Query                       | Key                              | Freshness         | Hook              |
| --------------------------- | -------------------------------- | ----------------- | ----------------- |
| `contentQuery(ns)`          | `['content', ns]`                | Infinity          | `useContent(ns)`  |
| `restaurantQuery()`         | `['restaurant']`                 | Infinity          | `useRestaurant()` |
| `branchesQuery()`           | `['branches']`                   | 60 s, polled 60 s | `useBranches()`   |
| `branchMenuQuery(id)`       | `['branches', id, 'menu']`       | 60 s              | `useMenu()`       |
| `branchPromotionsQuery(id)` | `['branches', id, 'promotions']` | 60 s              | `usePromotions()` |
| `branchFloorsQuery(id)`     | `['branches', id, 'floors']`     | 60 s              | none (mock seed)  |
| `orderHistoryQuery()`       | `['orders', 'history']`          | Infinity          | none (mock seed)  |
| `helpQuery()`               | `['help']`                       | Infinity          | `useHelpTopics()` |

- `branchesQuery` and `branchMenuQuery` also refetch on window focus: staff pause the branch or
  mark dishes sold out during service, and guests see it within a minute.
- Derived hooks: `useBranch()` (the active branch: the session's, else the brand default),
  `useRegion()` (`{ money, clock, mobile }` for the active branch) and `useBranchDataLoaded(id)`
  (true once a branch's config, menu and promotions have been read in this visit, so switching
  branch never suspends; the copy built into the page doesn't count).
- `useMenu()` returns a `MenuCatalog` (`lib/menu.ts › createMenuCatalog`) with lookups such as
  `getDish`, `dishesIn` and `searchDishes`; it is the same object until the menu data changes.

### Server-owned reads

These use `useQuery` and load on the client only (`pending` in the prerendered HTML, so hydration
never mismatches). Guest reads use `staleTime: 0` and refetch on mount and on window focus.
Calculations the server owns (delivery quote, promo quote) are read like queries.

| Query                                     | Key (prefix)                         | Polling             |
| ----------------------------------------- | ------------------------------------ | ------------------- |
| `orderQuery(id)`                          | `['orders', 'detail', id]`           | 30 s while `live`   |
| `sessionOrdersQuery(sessionId)`           | `['orders', 'session', sessionId]`   | 30 s while any live |
| `tableOrdersQuery(branch, table, on)`     | `['orders', 'table', branch, table]` | none                |
| `serviceRequestsQuery(sessionId)`         | `['service-requests', sessionId]`    | 15 s                |
| `deliveryQuoteQuery(branch, area, total)` | `['delivery-quote', …]`              | none (60 s fresh)   |
| `promoQuoteQuery(sessionId, code, lines)` | `['promo-quote', …]`                 | none (60 s fresh)   |

| Hook                             | Endpoint                              |
| -------------------------------- | ------------------------------------- |
| `useOrder(id)`                   | `GET /orders/:id`                     |
| `useSessionOrders(sessionId)`    | `GET /sessions/:id/orders`            |
| `useTableOrders(b, t, on)`       | `GET /tables/:branchId/:table/orders` |
| `useServiceRequests(id)`         | `GET /sessions/:id/service-requests`  |
| `useDeliveryQuote(area, total)`  | `POST /delivery/quote`                |
| `usePromoQuote(id, code, lines)` | `POST /promos/validate`               |

Each is idle (TanStack `skipToken`) until its inputs exist: no id, no session or no code means no
request.

### Staff reads

Staff queries take the admin token from `hooks/useAdminSession` and are idle while signed out or
without a branch. Keys end with the token, so another sign-in reads afresh. Floor queries share the
`['admin', 'service']` prefix, so invalidating it refreshes all of them.

| Hook                    | Key (prefix)                              | Polling       | Endpoint              |
| ----------------------- | ----------------------------------------- | ------------- | --------------------- |
| `useAdminBranches()`    | `['admin', 'branches', token]`            | none (60 s)   | `GET /admin/branches` |
| `useBranchService(id)`  | `['admin', 'service', id, token]`         | 15 s          | `…/service`           |
| `useFloorPlan(id)`      | `['admin', 'service', 'tables', …]`       | 15 s          | `…/tables`            |
| `useTableDetail(id, t)` | `['admin', 'service', 'table', …]`        | 15 s          | `…/tables/:table`     |
| `useBranchOrders(id)`   | `['admin', 'service', 'orders', …]`       | 15 s          | `…/orders`            |
| `useReservations(id)`   | `['admin', 'service', 'reservations', …]` | 15 s          | `…/reservations`      |
| `useFloorLayout(id)`    | `['admin', 'floor-layout', id, token]`    | none (60 s)   | `…/floors`            |
| `useBranchSettings(id)` | `['admin', 'settings', id, token]`        | none (60 s)   | `…/settings`          |
| `useTableQrCodes(id)`   | `['admin', 'qr-codes', id, token]`        | none (10 min) | `…/tables/qr-codes`   |
| `useTableQrCode(id, t)` | `['admin', 'qr-code', id, t, token]`      | none          | `…/tables/:table/qr`  |

More staff reads follow the same pattern, one hook each in `hooks.ts` (the backend-only ones are
idle in a mock build):

| Area            | Hooks                                                                                                                      | Key prefix                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| History         | `useOrderHistory`, `usePaymentHistory`, `useTodayPayments`, `useRequestHistory`, `useReservationHistory`, `useBranchOrder` | `['admin', 'service', …]`, `['admin', 'payment-history']`, `['admin', 'request-history']` |
| Invoices, audit | `useInvoices`, `useInvoice`, `useAuditLog`                                                                                 | `['admin', 'invoices']`, `['admin', 'audit']`                                             |
| Cash            | `useCashRegister`, `useCashDay`, `useCashReport`, `useCashSession`                                                         | `['admin', 'cash-register']`, `['admin', 'cash-session']`                                 |
| Reports         | `useSalesReport(id, range)`, `useSalesByBranch(id, range)` (60 s fresh, previous data kept)                                | `['admin', 'reports', …]`                                                                 |
| Inventory       | `useInventoryStock`, `useInventoryAlerts`, `useStockCounts`, `useRecipes`, `useIngredients`, …                             | `['admin', 'inventory', id, …]`                                                           |
| Purchasing      | `useSuppliers`, `usePurchaseOrders`, `useReceipts`, `usePriceChanges`, `usePurchaseReturns`, …                             | `['admin', 'purchasing', id, …]`                                                          |
| Team            | `useCurrentShift`, `useShifts`, `useRotaWeek`, `useMyRota`, `useRotaRequests`, `useAdminStaff`, `useAdminRoles`            | `['admin', 'shift' / 'rota' / 'staff' / 'roles']`                                         |
| Settings        | `useFeatures`, `useAdminOffers`, `useAdminSearchSuggestions`, `useAdminCartSuggestions`                                    | `['admin', …]`                                                                            |

`…` stands for `/admin/branches/:branchId`. Polled staff queries also refetch on window focus.
`useDemoAdminAccount()` exposes the mock's demo login to the sign-in page, and is always `null` with
the mock off.

## Mutations

Every write is a hook in [`src/api/mutations.ts`](../src/api/mutations.ts), a barrel over one file
per area in [`src/api/mutations/`](../src/api/mutations) (`guests`, `floor-service`,
`staff-orders`, `tables`, `shifts`, `reservations`, `menu`, `cash-register`, `purchasing`,
`inventory`, `settings`; `shared.ts` holds `requireToken`). Add a new hook to its area file, not
to the barrel.

### After a write: `refreshAfter`

Screens never refresh caches themselves. After a write, the hook names what changed and
[`src/api/refreshAfter.ts`](../src/api/refreshAfter.ts) reads again what that change makes out
of date ("after X, refresh Y"):

- `READS` names each saved read by its query-key prefix (`floor` is `['admin', 'service']`,
  `cashRegister` is `['admin', 'cash-register']`, `stock` is a branch's
  `['admin', 'inventory', branchId]`, `menu` is `['branches', id, 'menu']`…).
- `AFTER` maps each `Change` to the reads it touches. For example `paymentTaken` refreshes the
  floor, the guest's orders and requests, Payments › History, the cash register and session, and
  the invoices; `refundGiven` the same without the requests.
- `refreshAfter(client, change, branchId?)` invalidates them: only reads on screen are fetched
  again at once, the rest are marked stale.
- Live events from other devices use the same list (`ordersEvent`, `serviceEvent`,
  `menuEvent`, `stockEvent`, `resyncEvent`).

A new screen that shows money, stock or the floor adds its key to `READS` and to the changes
that touch it, once. Never call `invalidateQueries` or `refetch` from a page.

### Guest

| Hook                        | Endpoint                       | Change afterwards                          |
| --------------------------- | ------------------------------ | ------------------------------------------ |
| `useStartSession()`         | `POST /sessions`               | None; retried twice                        |
| `useUpdateSession()`        | `PATCH /sessions/:id`          | None                                       |
| `useSendOtp()`              | `POST /otp`                    | None                                       |
| `useVerifyOtp()`            | `POST /otp/verify`             | None                                       |
| `useValidatePromo()`        | `POST /promos/validate`        | Stores the quote as the cart's promo quote |
| `useCreatePayment()`        | `POST /payments`               | On error: see below                        |
| `useSimulatePayment()`      | `POST /payments/:id/simulate`  | Stores paid orders; `guestPaid`            |
| `useCreateOrder()`          | `POST /orders`                 | Stores the order; `guestOrder`             |
| `useAddRound()`             | `POST /orders/:id/rounds`      | Stores the order; `guestOrder`             |
| `useChangeOrder()`          | `PATCH /orders/:id`            | Stores the order; `guestOrder`             |
| `useCancelOrder()`          | `POST /orders/:id/cancel`      | Stores the order; `guestOrder`             |
| `useCreateServiceRequest()` | `POST /service-requests`       | Replaces that kind in the pending list     |
| `useCancelServiceRequest()` | `DELETE /service-requests/:id` | Optimistic removal; refetched on error     |

Error handling built into the hooks:

- `window_closed` or `order_closed` on a round, change or cancel refreshes `guestOrder`, so the
  screen shows the order as it now stands.
- A promo refusal (`PROMO_REFUSALS` in `lib/promotions`) on `POST /orders` or `POST /payments`
  refreshes `promoRefused`, so the cart explains why.
- `nothing_to_pay` on `POST /payments` refreshes `guestOrder`.

### Staff

| Area (file)                  | Hooks                                                                                                                                 | Change                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Floor (`floor-service.ts`)   | `useAcknowledgeRequest`, `useResolveRequest`                                                                                          | `requestHandled` (optimistic)                       |
|                              | `useMarkServed`                                                                                                                       | `served` (optimistic)                               |
|                              | `useSetRush`, `useCancelRound`, `useMarkUnavailable`, `useSendKitchenMessage`                                                         | `orderChanged`, `itemUnavailable`, `kitchenMessage` |
| Orders (`staff-orders.ts`)   | `useTakeTableOrder`, `useAddStaffRound`, `useEditStaffRound`, `useCancelByStaff`                                                      | `orderChanged`                                      |
|                              | `useCollectPayment`, `useCollectTablePayment`                                                                                         | `paymentTaken`                                      |
|                              | `useRefundOrder` / `useRefundReceived`                                                                                                | `refundGiven` / `refundReceived`                    |
|                              | `useGiveDiscount`, `useRemoveDiscount`, `useOrderBuyer`; `useUploadPaymentProof`                                                      | `discountChanged`, `orderBuyerChanged`; none        |
| Tables (`tables.ts`)         | `useFreeTable`, `useMoveTable`, `useAssignTables`, `useClearSections`, `useSetTableNote`                                              | `tableChanged`                                      |
|                              | `useUpdateFloors`                                                                                                                     | `floorPlanChanged`                                  |
| Bookings (`reservations.ts`) | `useSaveReservation`, `useSetReservationStatus`, `useMarkReminded`, `useSetReservationRules`                                          | `bookingChanged`                                    |
|                              | `useRecordDeposit`                                                                                                                    | `depositTaken`                                      |
| Menu (`menu.ts`)             | `useSetDishAvailability` (optimistic), `useSaveDish`, `useRemoveDish`, `useReorderDishes`, `useUpdateCategories`, `useCategoryChange` | `menuChanged`                                       |
|                              | `useSaveSearchSuggestions`, `useSaveCartSuggestions`; `useUploadDishImage`, `useUploadBranchImage`                                    | their own; none for images                          |
| Cash (`cash-register.ts`)    | `useOpenRegister`, `useMoveCash`, `useCloseRegister`, `useSignOffCashDay`, `useCheckCashSession`, `useSetCashLimit`                   | `cashChanged`                                       |
| Stock (`inventory.ts`)       | `useOpeningStock`, `useAdjustStock`, `useWasteStock`, `useStartCount`, `useSendTransfer`, … ; `useSaveRecipe`                         | `stockChanged`; `recipeChanged`                     |
| Purchasing (`purchasing.ts`) | `useSaveSupplier`, `useSavePurchaseOrder`, `usePurchaseOrderStep`, `useReceive`, `useCreatePurchaseReturn`, …                         | `purchasingChanged`                                 |
| Team (`shifts.ts`)           | `useShiftClock`, `useFixAttendance`; `useSaveRotaShift`, `useRotaWeekAction`, `useTimeOff`, `useShiftSwap`, …                         | `shiftChanged`; `rotaChanged`                       |
| Settings (`settings.ts`)     | `useUpdateBranchSettings`, `useCreateBranch`, `useRemoveBranch`                                                                       | `branchSetupChanged`                                |
|                              | `useSetBranchStatus`; `useSetFeatures`                                                                                                | `branchStatusChanged`; `featuresChanged`            |
|                              | `useSaveStaff`, `useRemoveStaff`, …; `useSaveRole`, `useRemoveRole`; `useSaveOffer`, `useRemoveOffer`                                 | `staffChanged`; `rolesChanged`; `offersChanged`     |
|                              | `useAdminLogin`, `useChangeOwnPassword`                                                                                               | None                                                |

- Kitchen steps (started, ready, plated) go through the kitchen's offline tap queue
  (`components/kitchen/useKitchenOutbox.ts`, `lib/kitchenOutbox`), which refreshes
  `kitchenStep` once each tap reaches the server.
- "Optimistic" mutations patch the cached data in `onMutate` and restore the previous value if the
  server refuses (`useOptimisticService` for the waiter queue, `useDismissTicket` on the kitchen's
  orders, `withAvailability` for the menu).
- A staff mutation called while signed out throws a local `ApiError(401, 'unauthorized')` without
  sending a request (`requireToken`).
- `branchOf(variables)` limits a refresh to the branch the write was for.

## Build-time prefetch

The static export has no runtime server, so [`src/api/server.ts`](../src/api/server.ts) reads the
same JSON from disk at build time (`readApiFile(endpoint)` reads `public/api/<endpoint>.json`).

- `prefetchAppData(client)` runs in `app/layout.tsx` and fills the cache with every content
  namespace, the restaurant and the branches. The root layout dehydrates it into every page, so
  it stays small.
- No branch's menu or promotions are built into the guest pages: with several restaurants on
  one site, the guest's outlet is known only in the browser (their saved session or QR link).
- The branches are stored with `updatedAt: 0`: already stale in the page, so the browser reads
  the live list and status once the page opens.
- The guest pages wait behind a loader (`OutletGate` in `context/GuestProviders.tsx`) until
  `GuestSessionProvider` has the guest's outlet: the server's branch list read, and the outlet's
  config, menu (on pages that show it) and promotions read in this visit
  (`useBranchDataLoaded`). A reload never shows another outlet's dishes or the dummy JSON. A
  guest who switches outlet sees the loader again until the new one is read.
- `prefetchHelp(client)` is used by the help layout only.
- `getContent(ns)` gives server code (metadata) a translator.
- `getDishSlugsServer()` and `getCategoryIdsServer()` return the union over every branch's menu for
  `generateStaticParams`; `getDishServer(slug)` and `getCategoryServer(id)` serve
  `generateMetadata` (default branch first).

## Mock server internals

[`server.ts`](../src/api/mock/server.ts) maps method and path to a handler. `handleMockRequest`
returns `null` for a route it does not own; otherwise it waits the configured latency, round-trips
the body through JSON (handlers and callers never share objects), and turns a thrown
`MockHttpError` (`fail(status, code, extras)` in [`context.ts`](../src/api/mock/context.ts)) into
an error response.

A handler receives a `MockContext` (`db`, `seed`, `now()`, `newId()`) and a `MockRequest`
(`params`, `body`, `headers`). Tests construct their own context with a fixed clock and ids.

### Database

[`db.ts`](../src/api/mock/db.ts) keeps one table per resource in `localStorage`, validated on every
read (a malformed table reads as empty). Without storage, a table lives in memory for the tab.
Orders and service requests keep the keys the app used before the mock existed, so a device's data
carries over. `MOCK_KEYS`:

| Table             | Storage key                   | Holds                                      |
| ----------------- | ----------------------------- | ------------------------------------------ |
| `sessions`        | `olive.mock.sessions.v1`      | Guest sessions                             |
| `otp`             | `olive.mock.otp.v1`           | OTP state per session                      |
| `orders`          | `olive.orders.v1`             | Orders placed on this device               |
| `payments`        | `olive.mock.payments.v1`      | Payment requests                           |
| `adminSessions`   | `olive.mock.adminSessions.v1` | Staff sessions issued                      |
| `branchStatus`    | `olive.mock.branchStatus.v2`  | Status staff set, by branch                |
| `serviceRequests` | `olive.service.v1`            | Waiter and bill requests                   |
| `tablesFreed`     | `olive.mock.tablesFreed.v1`   | When each table was freed                  |
| `menuChanges`     | `olive.mock.menu.v2`          | Staff dish and category changes, by branch |
| `reservations`    | `olive.mock.reservations.v1`  | Bookings, by branch                        |
| `floorLayouts`    | `olive.mock.floorLayouts.v1`  | Saved floor plans, by branch               |
| `branchSetup`     | `olive.mock.branches.v1`      | Branches changed, added and removed        |

Because the tables are in `localStorage`, staff pages in another tab of the same browser see the
guest's orders and requests. They do not cross devices: a table's bill knows only this device's
orders plus the drawn history, and order numbers are counted per device.

### Seed layering

[`seed.ts`](../src/api/mock/seed.ts) (`querySeed`) gives handlers the reference data a backend would
keep in its database. It reads the published JSON through the query cache (normally already
prefetched) and applies staff changes on top:

1. **Branches.** `branches.json` (read with `staticGet`), with `branchSetup` applied: saved
   branches replace their originals, added branches are appended, removed ones dropped
   (`branchConfigs()`).
2. **Today's hours.** `withSchedule` derives today's hours, last orders and closed days from each
   branch's weekly `schedule` in its time zone.
3. **Status.** `withStatus` applies the status staff set (`branchStatus`): paused until a time,
   closed for the day, or open.
4. **Tables.** A QR link's table must be on the saved floor plan; the staff branch picker shows
   how many tables it has (`tableCount`).

The result is what the mock's `GET /branches` returns. Other seeds:

- **Menu** (`menuData`): the published menu of the branch (or of the branch it was copied from)
  with `menuChanges` applied (`menuChanges.ts › applyMenuChanges`).
- **Promotions**: the published file of the branch or its source.
- **Floors**: the saved `floorLayouts` entry, else the published `floors.json`.
- **Orders**: `orders.json` as published (history and riders).
- **Order labels**: words written into new orders, from the content namespaces.

### Handlers

| File                            | Resource                                         |
| ------------------------------- | ------------------------------------------------ |
| `handlers/sessions.ts`          | Guest sessions                                   |
| `handlers/otp.ts`               | OTP send and verify                              |
| `handlers/orders.ts`            | Place, read and list orders                      |
| `handlers/orderChanges.ts`      | Rounds, changes, guest cancellations             |
| `handlers/orderPricing.ts`      | Line and fulfilment checks; delivery quote       |
| `handlers/payments.ts`          | Payment requests and the simulated partner       |
| `handlers/promos.ts`            | Promo validation; branch promotions              |
| `handlers/serviceRequests.ts`   | Guest waiter and bill requests                   |
| `handlers/adminSessions.ts`     | Staff sign-in, branch list, branch status        |
| `handlers/adminSettings.ts`     | Branch settings; create and remove branches      |
| `handlers/adminService.ts`      | Waiter home, acknowledge, resolve, served        |
| `handlers/adminTables.ts`       | Floor plan, table detail, QR codes, free, floors |
| `handlers/adminOrders.ts`       | Staff orders, rounds, payments, refunds, cancel  |
| `handlers/adminReservations.ts` | Bookings                                         |
| `handlers/adminMenu.ts`         | Menu edits; `GET /branches`, `GET …/menu`        |
| `handlers/kitchen.ts`           | Kitchen round status                             |

Shared rules live beside them: [`rules.ts`](../src/api/mock/rules.ts) (session 6 h, staff session
12 h, OTP `123456`, 3 attempts, 30 s resend, payment window 272 s, requests lapse after 30 min),
`kitchen.ts` (simulated kitchen timing), `promos.ts` (code checks and per-guest uses), `tab.ts`
(re-pricing a running order and settling its payment), `branchStatus.ts`, `menuChanges.ts`,
`tableService.ts` (out-of-service tables) and `orderBuilder.ts`.

### Development-only data

Under `npm run dev` only, `demoFloor.ts` adds sample orders and requests to the floor endpoints and
`demoReservations.ts` seeds sample bookings for a branch with none. Neither runs in a build or in
tests; `NEXT_PUBLIC_ADMIN_DEMO=false` disables them in development. `demoAdmin.ts` holds the demo
staff account the sign-in page offers while the mock is on.

## Screen copy (content API)

All on-screen text lives in `public/api/content/<namespace>.json`, one endpoint per area:
`common`, `home`, `menu`, `cart`, `checkout`, `orders`, `service`, `status` and `kitchen`
(`CONTENT_NAMESPACES` in `queries.ts`). Keys are nested by screen and typed from the JSON
(`ContentMap`), so a missing key is a compile error.

```tsx
const t = useContent('checkout');
t('verify.title'); // "Verify your number"
t('summary.eta', { time: prepTime }); // fills {time}
t.plural('itemCount', 3); // { one, other } -> "3 items"
t.rich('verify.sentTo', { b: (c) => <b>{c}</b> }, { phone }); // tags become elements
t.get('faq.items'); // raw lists and objects
```

- The translator is built by [`translator.ts`](../src/api/translator.ts) (`createTranslator`).
- Server code uses `const t = await getContent('orders')`.
- Unit tests wrap components in `TestProviders` ([`tests/apiState.tsx`](../tests/apiState.tsx)),
  which seeds every namespace from the same JSON.
- To change wording, edit the JSON. A backend can later serve the same shape per language.

## Branches and regions

Every rule that differs by place is data on the branch (`GET /branches`,
[`src/types/branch.ts`](../src/types/branch.ts)). No currency symbol, locale, time zone, dial code,
tax rate or payment method is hard-coded in `src`. Adding a region means adding a branch, its menu
file and any copy its keys name; `tests/unit/branches.test.ts` checks that every key the data names
exists.

| Concern          | Branch fields                                       | Consumed by                  |
| ---------------- | --------------------------------------------------- | ---------------------------- |
| Money            | `locale`, `localeFallback`, `currency`              | `lib/money.ts › createMoney` |
| Time             | `timezone`, `locale`                                | `lib/clock.ts › createClock` |
| Phone            | `mobile`                                            | `lib/phone.ts`, `PhoneInput` |
| Tax              | `tax`                                               | `lib/pricing.ts`             |
| Payments         | `payments` (`checkout`, `bill`, `atTable`)          | `lib/payments.ts`            |
| Dietary marks    | `dietary.marks`                                     | Filters and sidebar          |
| Hours and status | `schedule`, `status`, `statusUntil`, `modeStatus`   | `lib/branchHours`, headers   |
| Order modes      | `modes` (dine-in, takeaway, delivery zones, pickup) | Mode picker, checkout        |
| After ordering   | `ordering` (`dineInPayment`, `cancelWindowSeconds`) | Rounds, change window        |
| Region words     | `currency.nameKey`, `tax.invoiceKey`                | `hooks/useRegionCopy`        |

Tables are not on the branch: they come from its floor plan (Settings › Floor plan), and a table
out of service is `disabled` there. Components read the active branch with `useBranch()` and its
formatters with `useRegion()`; pure lib functions take a `Branch`, `Money` or `Clock` argument.
Dish cards read the branch's money, offers and whether guests can order from `DishCardProvider`
(`useDishCardShared`), not from `useBranch()` in each card. The price filter lives in the branch's
menu (`priceFilter`), and promo codes and offers in its promotions file.

## Connecting restaurant-backend, area by area

The backend (`restaurant-backend`) is built module by module. Set `NEXT_PUBLIC_BACKEND_URL`
(for example `http://localhost:4000/v1`, see `.env.example`) and the endpoints it already serves
go to it; everything else keeps using the mock server and the dummy JSON. Unset, the app runs on
the mock alone, exactly as before.

| Piece                                                      | Role                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------ |
| [`src/api/backend.ts`](../src/api/backend.ts)              | The routes the backend serves; add a module's routes as it lands   |
| [`src/api/client.ts`](../src/api/client.ts) › `viaBackend` | Unwraps the backend's envelope into the contract's shapes          |
| [`src/api/queryClient.ts`](../src/api/queryClient.ts)      | Retries no-answer and 5xx once; any `unauthorized` signs staff out |

**Responses.** The backend answers `{ "success": true, "data": … }` and
`{ "success": false, "error": { "code", "message", "details" } }`. The client returns `data`, and
turns an error into the same `ApiError` the mock throws: `code` is the contract's error code and
`body` carries its extras (`details.tables` becomes `body.tables`), so screens don't change.

**Failures.** A request that gets no answer (offline, unreachable, or over 15 s) is an `ApiError`
with `status` 0 (`isNetworkError`); queries retry it once, like a 5xx, and never a 4xx. A
non-JSON error page (a proxy's 502) is an `ApiError` without a code. `401 unauthorized` from any
request ends the staff session on this device and the admin guard sends them to sign in. Sign-out
also ends the session on the server (`DELETE /admin/sessions/current`).

**On the backend today: everything the app reads or changes**, the dummy reference JSON aside
(`GET /restaurant`, `/help`, `/content/*`, the drawn order history). Staff sign-in, branches,
settings, staff and roles, the floor plan, the menu, guests' sessions and codes, signed table
links, pricing and promotions, orders (placing, rounds, changes, cancellations, the bill), online
payments, waiter and bill requests, the kitchen, payments in person, refunds (with the dishes
they were for), manual discounts, table moves, tax invoices and credit notes, the audit log, the
cash register, shifts and the rota, inventory, purchasing, history pages and the Sales report.
`BACKEND_ROUTES` in `src/api/backend.ts` is the list; a route missing there stays on the mock.

**Orders are worded here.** The backend answers orders as data: what was chosen, ISO times,
codes (restaurant-backend › docs/decisions.md › ADR-018). One adapter turns them into the
screens' `Order` with the app's own words, as the mock wrote them: option lines from the
branch's menu, times on its clock, notes and payment names from content
([`orderAdapter.ts`](../src/api/orderAdapter.ts), applied per route:
[`adaptedRoutes.ts`](../src/api/adaptedRoutes.ts) says which,
[`backendAnswers.ts`](../src/api/backendAnswers.ts) does it and is only downloaded for those).
Screens, hooks and mutations read one shape
whichever server answers. An order's `sessionId` is the asking guest's own token only on orders
from their session (theirs to pay); the backend never shows another guest's.

**The guest's session as a cookie.** Reads the backend answers only to the guest who may see
them (one of their orders, their table's bill, a payment) add `?sessionId=` with the session
saved on the device ([`guestQuery.ts`](../src/api/guestQuery.ts)).

**One order for each checkout.** "Place order" sends an `idempotencyKey` kept on the device beside
the cart ([`orderKey.ts`](../src/lib/orderKey.ts)) until the order is placed or the cart is
emptied. When an answer never comes (a slow network), the guest is told to try again, and pressing
again, even after a reload, opens the order already placed. If the cart, note, address or payment
method changed meanwhile, the order opens as first sent and a message asks the guest to check it
and add anything missing. Until that press is answered, the running order found at the table isn't
offered for "Add to my order" (the same dishes would be made twice).

**One round, payment, refund or cash entry for each press** (restaurant-backend › ADR-092). "Add to
my order" uses the same key: pressed again it adds nothing, and until it's answered the cart stays
with that running order, even if its bill is paid meanwhile. A waiter's added round, an order's
payment (Payments board and order dialog), a refund and cash in or out carry an id made when the form
opens (`idempotencyKey`, `entryId`): pressed again in the same form they're recorded once; closed and
opened again, it's a new one. A whole table's payment has none: its repeat says nothing is left to
pay.

**Every endpoint goes to the backend.** A route missing from `api/backend.ts` used to stay on the
demo data without a sound, and the screen said it worked ("Mark made", audit H8).
`tests/unit/backendRoutes.test.ts` calls every endpoint function with stand-in values and fails
when its request isn't in the list (file downloads go straight to the backend). A round marked
made (Stock › not made) shows `madeAt`: staff can cancel it but not change it (`roundChangeable`).

**Table links are signed.** A dine-in session needs the `qr=` token from the link staff print
(Settings › Tables › QR codes). An edited or forged link is refused (`403 qr_invalid`) and the
guest lands on the start screen with a message (`lib/scan › refusedScan`); a table out of service
likewise (`409 table_disabled`). For hand-typed links in local testing, run the backend with
`QR_TOKEN_REQUIRED=false`.

**A device's clock can be wrong.** The screens compare a session's expiry and when a code can
be re-sent with the device's clock, so the backend's `startedAt`, `expiresAt`, `sentAt` and
`resendAt` are moved onto it by how far it is from the server's `Date` header
([`serverClock.ts`](../src/api/serverClock.ts)); clocks within 5 s are left alone. The server
still checks every session and code on its own clock.

**Live updates.** The staff shells keep the branch's events open
(`GET /admin/branches/:branchId/events`, Server-Sent Events, read with `fetch` so the token goes
in the `Authorization` header: [`liveEvents.ts`](../src/api/liveEvents.ts)). Each event
refreshes what it touches through `refreshAfter` (`orders` → `ordersEvent`, `service` →
`serviceEvent`, `menu` → `menuEvent`, `inventory` → `stockEvent`, `resync` → `resyncEvent`), and a
reconnect reads everything again. While connected,
the branch's pages poll only every 60 s ([`liveState.ts`](../src/api/liveState.ts) ›
`liveRefresh`) instead of 15 s; when the stream drops, polling carries on and it reconnects
after 3 s, doubling to 30 s. See [staff-app.md › Live updates and
polling](staff-app.md#live-updates-and-polling).

**Browser tests against the backend.** Build with `NEXT_PUBLIC_BACKEND_URL` and run with
`E2E_BACKEND=true`; the setup (port, database, test clock) is in
[testing.md › End-to-end tests against the backend](testing.md#end-to-end-tests-against-the-backend).

**The mock** answers only in the mock-only build (no `NEXT_PUBLIC_BACKEND_URL`): with the
backend set, every endpoint it served goes to the backend.

## Switching to a real backend

1. Implement the contract in [api-contract.md](api-contract.md) (types and JSDoc in
   [`contracts.ts`](../src/api/contracts.ts)), including the reference endpoints: `GET /restaurant`,
   `/branches`, `/branches/:id/menu`, `/branches/:id/promotions`, `/branches/:id/floors`, `/help`
   and `/content/<namespace>` with the same keys as `public/api/content/*.json`.
2. Set the environment and rebuild:

   ```sh
   NEXT_PUBLIC_API_MOCK=false
   NEXT_PUBLIC_API_BASE_URL=https://api.example.com
   NEXT_PUBLIC_API_SUFFIX=
   ```

   Every request then goes to `${NEXT_PUBLIC_API_BASE_URL}/<path>`, and the mock server is never
   loaded. The demo login disappears from the sign-in page.

3. Replace the simulated payment result: settle payments with the payment partner's webhook and
   have the app poll or subscribe for the payment's status instead of calling
   `POST /payments/:id/simulate`. That status read is not yet part of the contract.
4. In [`server.ts`](../src/api/server.ts), replace `readApiFile` with `apiGet` for build-time reads,
   or drop the build-time prefetch if pages become dynamic. Order pages already take any id
   (`?id=`).
5. Send real ISO `placedAt` timestamps on orders; `placedRelative` and its branch in
   [`adapters.ts`](../src/api/adapters.ts) can then be removed.
6. Issue signed QR tokens (`GET /admin/branches/:id/tables/qr-codes`) and verify them on
   `POST /sessions`; the mock's tokens are not signed.
7. Delete `src/api/mock`, `staticGet` and `useDemoAdminAccount` once nothing depends on them.

## Related

- [README](README.md)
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
