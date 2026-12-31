# Staff app

The staff side of The Olive Table: sign-in, the branch picker, the admin dashboard under
`/admin/dashboard/` and the kitchen workspace under `/admin/kitchen-dashboard/`. Every page works
in one selected branch and reads server-owned data through the admin endpoints of the backend
contract. Routes the backend serves go to it (`NEXT_PUBLIC_BACKEND_URL`); the rest are answered by
the in-browser mock server. Pages marked **backend only** (cash register, inventory, purchasing,
sales, audit log, invoices…) show a "needs the server" note in a mock-only build.

Settings (`/admin/dashboard/settings/*`) are covered separately in [settings.md](settings.md).

## Contents

- [Route index](#route-index)
- [Sign-in and branch selection](#sign-in-and-branch-selection)
- [Roles and permissions](#roles-and-permissions)
- [Admin shell](#admin-shell)
- [Home](#home)
- [Tables](#tables)
- [Waiter ordering at the table](#waiter-ordering-at-the-table)
- [Requests](#requests)
- [Orders](#orders)
- [Menu](#menu)
- [Reservations](#reservations)
- [Staff: shifts and attendance](#staff-shifts-and-attendance)
- [Payments](#payments)
- [Refunds & cancellations](#refunds--cancellations)
- [Cash register](#cash-register)
- [Expenses](#expenses)
- [Reports](#reports)
- [Sales report](#sales-report)
- [Inventory](#inventory)
- [Purchasing](#purchasing)
- [Profit & loss](#profit--loss)
- [Kitchen report](#kitchen-report)
- [Activity log](#activity-log)
- [QR codes](#qr-codes)
- [Kitchen workspace](#kitchen-workspace)
- [Endpoint index](#endpoint-index)
- [Related](#related)

## Route index

All routes are static pages under `src/app/admin/`. Dynamic values (table number, view, days) are
read from the query string, so new tables or days never need a new build.

| Route                                       | Page                                                | Main component                        |
| ------------------------------------------- | --------------------------------------------------- | ------------------------------------- |
| `/admin/login/`                             | Staff sign-in                                       | `admin/AdminLogin`                    |
| `/admin/select-branch/`                     | Branch picker                                       | `admin/AdminSelectBranch`             |
| `/admin/dashboard/`                         | Home (waiter home)                                  | `admin/home/AdminHome`                |
| `/admin/dashboard/tables/`                  | Floor plan (`?floor=`)                              | `admin/tables/FloorPlan`              |
| `/admin/dashboard/tables/view/?table=5`     | One table                                           | `admin/tables/TableDetail`            |
| `/admin/dashboard/tables/history/?table=5`  | One table's past orders                             | `admin/tables/TableHistory`           |
| `/admin/dashboard/tables/qr/`               | QR code sheet                                       | `admin/tables/qr/TableQrCodes`        |
| `/admin/dashboard/requests/`                | Waiter and bill requests                            | `admin/requests/RequestsBoard`        |
| `/admin/dashboard/requests/history/`        | Past requests                                       | `admin/requests/RequestHistory`       |
| `/admin/dashboard/orders/`                  | Today's orders (`?view=`)                           | `admin/orders/OrdersBoard`            |
| `/admin/dashboard/orders/ready/`, `unpaid/` | Orders, opened on that view                         | `admin/orders/OrdersBoard`            |
| `/admin/dashboard/orders/history/`          | Orders on past days                                 | `admin/orders/OrderHistory`           |
| `/admin/dashboard/menu/`                    | Menu and availability                               | `admin/menu/MenuBoard`                |
| `/admin/dashboard/reservations/`            | Reservations (`?day=`)                              | `admin/reservations/...Board`         |
| `/admin/dashboard/reservations/history/`    | Past bookings                                       | `admin/reservations/...History`       |
| `/admin/dashboard/team/`                    | Staff › Rota                                        | `admin/team/RotaPlanner`              |
| `/admin/dashboard/team/attendance/`         | Staff › Attendance                                  | `admin/team/Attendance`               |
| `/admin/dashboard/team/requests/`           | Staff › Requests                                    | `admin/team/RotaRequests`             |
| `/admin/dashboard/payments/`                | Today's payments (`?view=`)                         | `admin/payments/PaymentsBoard`        |
| `/admin/dashboard/payments/history/`        | Payment history                                     | `admin/payments/PaymentHistory`       |
| `/admin/dashboard/payments/invoices/`       | Invoices & credit notes                             | `admin/payments/InvoiceList`          |
| `/admin/dashboard/refunds/`                 | Refunds & cancellations                             | `admin/refunds/RefundsPage`           |
| `/admin/dashboard/cash/`                    | Cash register (`?tab=history`)                      | `admin/cash/CashRegister`             |
| `/admin/dashboard/expenses/`                | Expenses (`?from=&to=`)                             | `admin/expenses/Expenses`             |
| `/admin/dashboard/reports/`                 | Reports                                             | `admin/reports/ReportsHub`            |
| `/admin/dashboard/sales/`                   | Sales report (`?from=&to=&view=`)                   | `admin/sales/SalesReportPage`         |
| `/admin/dashboard/profit-loss/`             | Profit & loss (`?from=&to=&food=`, backend only)    | `admin/profitLoss/ProfitLossPage`     |
| `/admin/dashboard/kitchen-times/`           | Kitchen report (`?from=&to=&station=`, or `?view=`) | `admin/kitchenTimes/KitchenTimesPage` |
| `/admin/dashboard/inventory/`               | Inventory                                           | `admin/inventory/Inventory`           |
| `/admin/dashboard/purchasing/`              | Purchasing                                          | `admin/purchasing/Purchasing`         |
| `/admin/dashboard/audit/`                   | Audit log                                           | `admin/audit/AuditLog`                |
| `/admin/dashboard/settings/*`               | Settings                                            | see [settings.md](settings.md)        |
| `/admin/kitchen-dashboard/`                 | Kitchen board                                       | `kitchen/board/KitchenBoard`          |
| `/admin/kitchen-dashboard/print-desk/`      | Print desk (backend only)                           | `kitchen/printDesk/PrintDesk`         |
| `/admin/kitchen-dashboard/stock/`           | Kitchen stock                                       | `kitchen/stock/KitchenStock`          |
| `/admin/kitchen-dashboard/activity/`        | Kitchen activity                                    | `kitchen/activity/KitchenActivity`    |

Component paths are relative to [`src/components/`](../src/components/). Link builders for these
routes (`tablePath`, `tableHistoryPath`, `floorPath`, `ordersPath`, `orderHistoryPath`,
`paymentsPath`, `paymentHistoryPath`, `salesPath`, `reservationsPath`, `reservationHistoryPath`,
`qrCodesPath`, `settingsPath`) live in [`src/lib/adminNav.ts`](../src/lib/adminNav.ts); fixed
entry points (`ADMIN_PATHS`) are in [`src/lib/adminBranches.ts`](../src/lib/adminBranches.ts).
Page titles come from `adminMetadata.ts` and `kitchenMetadata.ts` beside the route layouts. The
old `settings/rota/`, `settings/shifts/` and `team/time-sheet/` addresses only point to their new
place (`MovedTo`).

## Sign-in and branch selection

### Sign-in

- **Route:** `/admin/login/`, component
  [`AdminLogin`](../src/components/admin/AdminLogin.tsx); form schema in
  [`src/lib/adminLogin.ts`](../src/lib/adminLogin.ts).
- **Endpoint:** `POST /admin/sessions` with `{ identity, password }`. The identity is an email
  address or a mobile number in international form; the client checks only its shape.
- The server never says which part was wrong (401 `invalid_credentials`).
- A staff member signing in with a password an admin gave them (new, or reset) chooses their own,
  twice, before going on ([`NewPasswordStep`](../src/components/admin/NewPasswordStep.tsx)).
- On success the session is stored by [`src/lib/adminAuth.ts`](../src/lib/adminAuth.ts)
  (`olive.admin.session.v1` in localStorage) and the staff member lands via `adminLanding`:
  straight in their branch when they work at one, otherwise on the branch picker.
- After an idle sign-out (see [Idle sign-out](#idle-sign-out)) the sign-in page says why, and the
  same person goes back to the page they were on.
- Backend only: right after signing in, someone without a PIN is offered one, once per person on a
  device ([The PIN lock](#the-pin-lock)). While people are locked on the device, this page shows
  their names first.
- **Demo account (mock only):** [`src/api/mock/demoAdmin.ts`](../src/api/mock/demoAdmin.ts)
  defines the single account the mock signs in. It manages `blr-indiranagar` (Udyog Vihar,
  Gurgaon) and `ktm-thamel` (Thamel, Kathmandu). While the mock API is on, `useDemoAdminAccount`
  loads this module lazily and the login page offers **Use demo account**, which fills the form.
  With `NEXT_PUBLIC_API_MOCK=false` the module is never loaded.
- Mock sessions last 12 hours (`ADMIN_SESSION_HOURS` in
  [`src/api/mock/rules.ts`](../src/api/mock/rules.ts)). Against the backend, a sign-in in use is
  renewed every 30 minutes (`SessionRenewal`, `POST /admin/sessions/current/renew`), up to a day
  after signing in.

### Branch picker

- **Route:** `/admin/select-branch/`, component
  [`AdminSelectBranch`](../src/components/admin/AdminSelectBranch.tsx) with `BranchGrid`,
  `BranchCard` and `AdminTopBar`. A card shows the branch's photo (Settings › Restaurant info),
  or its short name's first letter.
- **Endpoint:** `GET /admin/branches`: only the branches this account works at, each with the
  staff member's `permissions` there.
- The last-used branch is listed first (`sortAdminBranches`); a search field appears from five
  branches (`BRANCH_SEARCH_MIN`, `filterAdminBranches`).
- Picking a branch stores its id (`olive.admin.branch.v1`) and opens the dashboard; someone
  whose role doesn't include Home moves on to where they start (`landingFor`: the kitchen, else
  their first page).

### Access guard

[`AdminAccess`](../src/components/admin/AdminAccess.tsx) wraps every staff page. It computes a
decision with the pure function `adminAccess` in
[`src/lib/adminBranches.ts`](../src/lib/adminBranches.ts) and renders a fallback until the
decision is `allow`.

| Situation                                          | Decision                              |
| -------------------------------------------------- | ------------------------------------- |
| Signed out, or `GET /admin/branches` answered 401  | Sign out, redirect to `/admin/login/` |
| Branch picker, admin manages exactly one branch    | Select it, redirect to the dashboard  |
| Dashboard or kitchen, selected branch is managed   | Allow                                 |
| Dashboard or kitchen, one branch, none selected    | Select it and stay                    |
| Dashboard or kitchen, several branches, none valid | Redirect to the branch picker         |
| Branch list failed (not 401), a branch is selected | Allow (keep working)                  |

`adminPage` treats both `/admin/dashboard/` and `/admin/kitchen-dashboard/` as branch workspaces,
so they are guarded the same way. What a signed-in staff member may open inside a branch is
decided by their role (next section).

## Roles and permissions

Staff get a role (Settings › Staff & roles, see [settings.md](settings.md#staff--roles)); a role
is a set of permissions, held per branch. `GET /admin/branches` sends the staff member's
`permissions` at each branch, and `useAdminWorkspace().can(...permissions)` is true when they hold
any of them (`canAt` in
[`AdminWorkspace.tsx`](../src/components/admin/shell/AdminWorkspace.tsx)). A branch sent without
permissions (the mock) lets everything show; the server checks every action anyway.

- **Menu items:** each `ADMIN_NAV` item names the permissions that open it (`needs`); `navFor`
  shows only those the staff member can open (table below).
- **Pages:** `pageNeeds(pathname)` gives a page's permissions (its nav item's; the QR sheet needs
  `tables.manage`). A page opened by its link without them shows
  [`NoAccess`](../src/components/admin/shell/NoAccess.tsx), with a button to where they start. Home
  that isn't theirs (a cook, say) moves on to their landing page.
- **Buttons:** screens hide what the role can't do (for example Move table needs `tables.move`,
  Collect needs `payments.collect`, Give a discount needs `discounts.give`). Prices and costs in
  inventory and purchasing show only to those who may see them.
- **Settings:** each settings page needs its own permission (see
  [settings.md](settings.md#page-index)).
- **Kitchen:** each kitchen page needs its own (`kitchenNav`: Dashboard and Activity
  `kitchen.update`, Stock `menu.availability.update`).
- **Optional modules:** when inventory is switched off for the restaurant (Settings › Modules),
  the server drops every `inventory.*` and `purchase.*` permission, so Inventory and Purchasing
  disappear.

## Admin shell

Every `/admin/dashboard/` route renders inside
[`AdminShell`](../src/components/admin/shell/AdminShell.tsx), mounted once by
[`src/app/admin/dashboard/layout.tsx`](../src/app/admin/dashboard/layout.tsx) so it persists
across page changes. Every page embeds `common` without the staff screens' words (the `admin*`,
`platform` and `devSetup` keys); each staff layout and page adds the ones it shows with
`<WithStaffCopy>`, so staff copy in `common` uses one of those prefixes and is listed in
`STAFF_COPY` (see architecture.md › Build-time prefetch).

### Structure

- [`WorkspaceGate`](../src/components/admin/shell/WorkspaceGate.tsx) = `AdminAccess` +
  `Workspace` (+ `SessionRenewal`). It is shared with the kitchen shell, in a file of its own so
  the kitchen's pages don't load the office menu and top bar.
- `Workspace` resolves the selected branch from `GET /admin/branches` and its region rules from
  `GET /branches`, then provides `AdminWorkspace`. During a failed refresh of the admin's
  branches, the `GET /branches` entry stands in.
- `ShellFrame` renders the navigation, the header and the page:
  - [`Sidebar`](../src/components/admin/shell/Sidebar.tsx) from 1024px, with the menu, the
    branch status control, switch branch, and always in view at the foot My account and Lock.
  - [`ShellHeader`](../src/components/admin/shell/ShellHeader.tsx): on phones the brand mark,
    branch name, status control, a Menu shortcut and the avatar (opens More); from 1024px the page
    title, the Menu shortcut, the status control and the branch's local time.
  - **Back arrow:** a page below a section (a table, its history, QR codes, order, payment,
    invoice, booking and request history, a settings page) has no back row of its own. It renders
    `<ShellBack href label />` from
    [`ShellBack.tsx`](../src/components/admin/shell/ShellBack.tsx) and the header draws an arrow
    ("Back to All tables"): before the title from 1024px, in place of the brand mark on phones.
    Pages in the menu show no arrow; one the menu leaves out shows the way back to where it's
    opened (`parentFor`: Sales to Reports).
  - [`MobileNav`](../src/components/admin/shell/MobileNav.tsx): the bottom tab bar below 1024px
    and its More sheet (`MobileNavMore`).
- [`useShellActions`](../src/components/admin/shell/useShellActions.ts): sign out (back to the
  login page) and switch branch (the picker).

### Navigation

One list, `ADMIN_NAV` in [`src/lib/adminNav.ts`](../src/lib/adminNav.ts), drives both layouts,
in the order staff see it: grouped by the work it's for and, in each group, the most used first.
Each person sees only the pages their role opens (`navFor`).

**The short menu** (2026-12-30): an owner has 13 items for the 20 pages. A page that belongs to
another (`PARENTS`) is opened from there and leaves the menu (`menuFor`), for whoever can open
both; someone who can open only the inner page keeps it in the menu. No page, address or
permission changed, and search finds every page, by its old name too (`adminShell.nav.about`).

| Page                                               | Opened from                                             |
| -------------------------------------------------- | ------------------------------------------------------- |
| Refunds & cancellations                            | the switch at the top of Payments (`PageSwitch`)        |
| Purchases                                          | the switch at the top of Stock                          |
| Sales, Profit & loss, Kitchen report, Activity log | [Reports](#reports); Sales also from Home's Taken today |
| Requests (owners only)                             | Home: the counters, and All requests by Needs you now   |

- The item a page is opened from stays marked (`shownNavId`, `aria-current="true"`) and counts what
  waits on the pages inside it: an owner's Home counts the requests.
- **Owners** (`isOwner`): whoever may manage the branch's staff, so an Admin of one branch too.
  Everyone else keeps Requests in the menu: they answer them all day.
- **Sidebar** (1024px and up): Home, then each group under a small heading (**Service**,
  **Money**, **Manage**; `navGroups`, empty groups left out), and Settings. All 13 fit a 1440 × 900
  screen. Always in view at the foot: the signed-in admin's name, which opens **My account** (their
  PIN, Change password, Sign out), and **Lock**.
- **Phone** (below 1024px): the bottom bar holds the role's first four pages in that order
  (`splitTabs`: a waiter's Home, Tables, Orders, Requests; a cashier's Payments, Cash
  register…), an owner's Home, Orders, Payments, Reports (`OWNER_TABS`), never Settings, then
  More. **More** is a sheet: the admin's name and branch (status, Switch branch) at the top, Lock
  screen, the rest of the menu as icon tiles with their badges, and **My account** (Edit tabs, the
  PIN, Change password, Sign out). **Edit tabs** (2026-12-11,
  `EditTabsDialog`): tick up to four pages for the bar; the rest stay in More. Kept on this phone
  per signed-in person (`olive.phone-tabs.v1`, by staff id), so two people sharing a tablet keep
  their own; a page the person can no longer open drops out and the role's next page fills the
  gap; the bar keeps nav order; **Back to default** undoes it. **Change password** (beside Sign
  out in My account and the kitchen's account menu: back 2026-12-22, audit M23, T17;
  `components/admin/ChangePasswordDialog`): the current
  password, then the new one twice (PATCH /admin/sessions/current/password); this device stays
  signed in, every other one is signed out. A forgotten password: a manager resets a staff
  member's (Settings › Staff), the platform console an owner's (client page › Owners). A new
  client's owner (the platform's New client) chooses their own at first sign-in, like anyone
  given a password by someone else; demo logins from Dev setup keep theirs.

`activeNavId` maps a pathname to its item (sub-pages such as `orders/history/` count as Orders).
Labels are `common › adminShell.nav.<id>` (plain words: Stock, Purchases, Activity log — also each page's title); group headings `adminShell.nav.groups.<group>`.

| Group   | Item                    | Shown with (any of)                                                          | Badge                                        |
| ------- | ----------------------- | ---------------------------------------------------------------------------- | -------------------------------------------- |
|         | Home                    | `orders.view`                                                                |                                              |
| Service | Tables                  | `orders.view`                                                                |                                              |
| Service | Orders                  | `orders.view`                                                                | ready to serve                               |
| Service | Requests                | `orders.view`                                                                | waiter calls + bill requests + kitchen notes |
| Service | Reservations            | `reservations.manage`                                                        |                                              |
| Service | Kitchen                 | `kitchen.update` (links to the kitchen workspace)                            |                                              |
| Money   | Payments                | `payments.collect`, `reports.view`                                           |                                              |
| Money   | Cash register           | `cash.manage`, `cash.review`                                                 |                                              |
| Money   | Refunds & cancellations | `refunds.give`, `orders.cancel`, `reports.view`                              |                                              |
| Money   | Expenses                | `expenses.manage`                                                            |                                              |
| Manage  | Menu                    | `menu.manage`, `menu.availability.update`                                    |                                              |
| Manage  | Stock                   | `inventory.view`, `.manage`, `.adjust`, `.wastage`, `.count`                 | low + out + expiring + expired               |
| Manage  | Purchases               | `purchase.view`, `.manage`, `.approve`, `.receive`, `.pay`                   |                                              |
| Manage  | Staff                   | `rota.plan`, `reports.view`, `attendance.fix`                                | time off and swaps waiting                   |
| Manage  | Reports                 | `reports.view`, `profit.view`, `audit.view`, `cash.review`, `inventory.view` |                                              |
| Manage  | Sales                   | `reports.view`                                                               |                                              |
| Manage  | Profit & loss           | `profit.view` (plan feature `expenses`)                                      |                                              |
| Manage  | Kitchen report          | `reports.view` (plan feature `kitchenActivity`)                              |                                              |
| Manage  | Activity log            | `audit.view`                                                                 |                                              |
|         | Settings                | `branch.settings.manage`, `tables.manage`, `branches.manage`, `staff.manage` |                                              |

Floor badge counts come from `GET /admin/branches/:branchId/service/summary` (2026-12-11, audit
Phase 4: the board's counts and what the alerts need, not the whole board); the stock badge from
the inventory alerts.

### The restaurant's package

What the branch's restaurant has (`AdminBranch.features`, `.plan`; restaurant-backend › ADR-051)
shapes the shell, from [`src/lib/adminPlan.ts`](../src/lib/adminPlan.ts):

- **Hidden pages:** a page whose feature the package leaves out (`NAV_FEATURES`: Orders and
  Payments → ordering; Reservations; Stock and Purchases → inventory; Staff →
  shifts; Sales → reports; Expenses and Profit & loss → expenses; Activity log) is hidden from the
  nav and the phone bar for everyone (`offFeature`, `navFor(can, isOff)`); opened by its link, it
  goes back to where they start. Settings pages with a `feature` (Offers, Pickup, Delivery) are
  hidden from Settings the same way, and My plan lists only the features included.
- **Order types:** takeaway and delivery the package leaves out are hidden from Settings › Ways
  to order and Ways to pay, and from the order-type chips on Orders, Order history and the
  kitchen board (`planModes`, `planModeFilters`), and from the branch picker's cards. Guests' checkout and phone orders already
  lose them: GET /branches turns the mode off without the feature.
- **Reservations:** without it, besides the Reservations page, Home's New booking and Arriving
  soon, a table's Book, the deposit look-up when collecting, and the role form's "Manage
  reservations" tick are hidden (`isOff('reservations')`, `groupsFor` › `PERMISSION_FEATURES`;
  a role keeps the permission for when it's back).
- **Inventory:** without it, besides Stock and Purchases, the menu's Recipe button, the kitchen
  Stock page's Use first and ingredients (wastage, deliveries, counts) and the low-stock alerts
  are hidden, even for a role that still holds inventory permissions.
- **Offers:** without it, Settings › Offers is hidden and the server sends guests and the order
  pad no offers or codes; Home doesn't ask for them, so Offers today never shows.
- **Promo codes** (part of offers, in no package until the platform owner adds it): without it,
  guests' carts have no code box and the server ignores codes (GET /branches › `promoCodes:
false`) and Settings › Offers has no Promo codes tab; the codes are kept for when it's back.
- **Order tracking** (part of ordering, in no package until added): without it, guests see no
  order status, steps or Track order (GET /branches › `orderTracking: false`). Staff screens
  are unchanged.
- **Refunds:** without it, besides the Refunds page, a payment's Refund button is hidden; the
  Refunds figures (Payments' today strip and history, the history's Refunds view, the sales
  report's Refunds tile and refunds by dish) show only when the days had some, from before.
- **Discounts:** without it, the collect screen's Discount panel and the role form's discount
  limit are hidden; the sales report's Discounts tile (without offers too) and its staff
  discounts line (offers and promo code lines likewise, by offers) show only when there were some.
- **Waiter requests:** without it, besides the Requests page, Home's Waiter calls and Bill
  requests counters are hidden (the others fill the row); guests get no Call waiter or Ask for
  bill (GET /branches › `waiterRequests: false`). Kitchen messages still reach Home's queue.
- **Assign waiter:** without it, Tables' Assign waiters and a table's waiter line are hidden, and
  the server sends no table's waiter (sections kept for when it's back).
- **Sales report:** without it, Sales is hidden and the server drops `reports.*` permissions;
  the Sales register (Payments › History and Invoices) stays, for `cash.review` too.
- **Role form:** a permission whose feature the package leaves out is hidden (`PERMISSION_FEATURES`:
  give refunds, give discounts, assign waiters, manage reservations, view reports, view the
  activity log, plan the rota and fix attendance); the role keeps it for when it's back.
- **Banner** (`PlanBanner`, above every page): the trial or plan ending within 15 days, in grace
  (the date management locks), ended, or paused.
- **Ended or paused:** pages the plan no longer allows show `PlanEnded` (the server answers
  `403 plan_locked`); taking orders, the kitchen, bills and the cash register keep working while
  ended.
- **Limits:** `PlanLimitNote` ("Staff logins: 4 of 5 on your Basic package") on Staff, Floor plan
  (areas and tables, counted on the draft) and Menu; Add waits at the limit (`usePlanRoom`), and
  a `403 plan_limit` toast says what the package allows (`usePlanRefusal`), also on the Sales
  report further back than the package's history.
- **Shifts:** the clock-in widgets don't call the shifts API without the feature.
- **Settings › My plan** (owners): the package, its end, limits and use, and what's included.

### AdminWorkspace context

[`AdminWorkspace.tsx`](../src/components/admin/shell/AdminWorkspace.tsx) exposes
`useAdminWorkspace()` to every page inside the shell (it throws outside it):

- `branch`: the selected branch as `GET /admin/branches` reports it (id, names, city, `status`,
  `statusUntil`, time zone, locale, `permissions`, fiscal years).
- `region`: the full `Branch` from `GET /branches` (currency, taxes, tables, modes).
- `money` and `clock`: formatters built from the region (`createMoney`, `createClock`). Pages use
  these for every amount and time, never hard-coded formats.
- `can`: whether the staff member holds any of the given permissions here.
- `canSwitch`: the admin manages more than one branch.

### Branch status control

[`BranchStatusControl`](../src/components/admin/shell/BranchStatusControl.tsx) shows the branch
status as a button in the sidebar, the header and the kitchen bar. It opens a "Taking orders?"
dialog.

- **Open:** take orders normally.
- **Pause:** stop new guest orders for 15, 30, 45, 60 or 90 minutes; it ends by itself.
- **Closed:** closed for the rest of today; it opens again at the next day's opening time.
- **Endpoint:** `PATCH /admin/branches/:branchId/status`. The response carries `statusUntil`.
- `useSetBranchStatus` invalidates the admin branch list and `GET /branches`. Guests'
  ordering pages poll `GET /branches/:branchId/status` every 60 s, so they see the change
  within a minute.
- While paused or closed, guest orders, rounds and payments for new food are refused with 409
  `ordering_unavailable`. Waiters can still take orders at the table.
- Mock: the change is stored in `olive.mock.branchStatus.v1` and applied over the branch data by
  [`src/api/mock/branchStatus.ts`](../src/api/mock/branchStatus.ts).

### Idle sign-out

Staff screens are often shared tablets, so
[`IdleSignOut`](../src/components/admin/shell/IdleSignOut.tsx), mounted by `AdminShell` only,
signs the device out after 30 minutes nobody used a staff screen (`IDLE_LIMIT_MS` in
[`src/lib/idleSignOut.ts`](../src/lib/idleSignOut.ts)). A minute before, "Still there?" offers
Stay signed in or Sign out now. Use on any staff tab of the device counts (shared through
localStorage). The kitchen display is left out on purpose: while a kitchen page is open and on
screen it counts as use every minute (`useKitchenKeepAlive`), so an admin tab beside it can't sign
the kitchen out.

**Back to the same page** (2026-12-25): the automatic sign-out keeps where they were on the device
(`keepPlace`: the staff member's id, the branch, the page with its query). When the same person
signs in within 6 hours (`PLACE_KEPT_MS`) and still works at that branch, `adminLanding` takes them
straight there, past the branch picker. Anyone else starts as usual. Signing out by hand keeps
nothing, and opening any staff screen forgets it.

### The PIN lock

Backend only (API ADR-130; built 2026-12-30). Someone with a 4-digit PIN is **locked** where they
would be signed out for being idle, and can lock at once with **Lock screen** (the sidebar, or More
on a phone; without a PIN it asks for one first). The server then refuses everything from that
sign-in but the PIN and signing out.

- **The locked screen** ([`LockScreen`](../src/components/admin/LockScreen.tsx)) shows in the page's
  place (`AdminAccess`), so the same person's PIN brings every tab back where it was. Several people
  signed in on the device: their names first; one: the keypad at once. Someone else's page loads
  from scratch (`loadStaffPage`), so nothing of the last person is left; other open tabs start afresh
  on their Home, a kitchen tab on the kitchen screen.
- **On the device** ([`src/lib/adminAuth.ts`](../src/lib/adminAuth.ts)): one open session at most;
  locked ones are set aside in `olive.admin.locked.v1` with their branch and page.
- **Without internet** the screen locks at once and the server is told when it's back
  ([`src/api/staffLock.ts`](../src/api/staffLock.ts)); opening it needs the server.
- **Wrong PINs:** the fifth in a row ends that sign-in; the sign-in page opens with the email filled
  in, and goes back to the page they were on.
- **Setting it** ([`PinDialog`](../src/components/admin/PinDialog.tsx)): **Set a PIN** / **Change
  PIN** beside Lock screen, with the password; an easy one (1111, 1234) is refused
  ([`src/lib/staffPin.ts`](../src/lib/staffPin.ts)). **Remove PIN**: signed out when idle again.
- **Not for** the platform's logins, or the kitchen screen: it never locks by itself, and kitchen
  staff aren't offered a PIN. Locking an admin tab locks a kitchen tab of the same browser too.

### The search box

**Search** in the bar of every admin page (not the kitchen's), or Ctrl+K / Cmd+K, finds things in
this branch (API ADR-131; built 2026-12-30). On a phone under 480 px, Menu beside it is its icon alone.

- **Found on the device** ([`src/lib/staffSearch.ts`](../src/lib/staffSearch.ts)): tables by number,
  dishes by name (for who has the Menu page), and every page, setting and report the person may open,
  by its name, then by the words for what it's about, then by each word typed ("add table"). A
  setting opens its page on it: the same list as Find a setting on the Settings page
  ([settings.md](settings.md#overview-menu-and-find-a-setting)).
- **Found by the server** (`POST …/search`, after a 300 ms pause, from 2 characters; not in the mock):
  orders, by an invoice's number too, and bookings.
- [`SearchWindow`](../src/components/admin/shell/SearchWindow.tsx) shows five of each at most. Arrow
  keys move, Enter opens the first. An order opens over the page, in the dialog of Orders › History
  ([`StaffSearch`](../src/components/admin/shell/StaffSearch.tsx)); the rest go to their page.
  Reservations and its History open a booking from `?booking=`, Menu is searched from `?dish=`;
  `useAskedParam` takes both out of the address at once, so a reload doesn't open them again.
- Without a connection it says orders and bookings couldn't be searched, never "nothing found".
  Nothing typed is remembered: devices are shared. Ctrl+K does nothing over an open dialog.

### Live updates and polling

Against the backend, the staff shells (`AdminShell`, and `KitchenBar` in the kitchen) keep the
branch's events open: `useBranchEvents` in [`src/api/liveEvents.ts`](../src/api/liveEvents.ts)
reads `GET /admin/branches/:branchId/events` (Server-Sent Events) with `fetch` and the bearer
token in the `Authorization` header, never in the address. Each event names what changed and
[`src/api/refreshAfter.ts`](../src/api/refreshAfter.ts) refreshes the queries that read it (every
mutation goes through the same list); `resync` (and every reconnect) refreshes everything.
Events are grouped (`groupEvents`, 2026-12-11): what arrives within 500 ms of the first is read
again once, so a round placed, claimed and started is one reload, not three. A
dropped stream reconnects after 3 s, doubling to 30 s. The mock has no events, so a mock-only
build only polls.

Polling stays as the safety net. The query options live in
[`src/api/queries.ts`](../src/api/queries.ts).

**Floor alerts** (`useServiceAlerts` in `components/admin/shell/useServiceAlerts.ts`, run by
`AdminShell`): when the service board shows something new (a guest's order or dishes added to one,
a round ready to serve or hand over, a waiter call, a bill request, a kitchen message), the device
plays a three-note chime
(`playChime('service')`, distinct from the kitchen's), vibrates where the browser can (Android;
iPhones don't allow it) and shows a toast naming it ("Table 6 · round 2 ready to serve"). What's
already there when a page opens doesn't alert. The bell in the bar switches it per device
(`olive.staff-alerts.v1`, on by default); browsers only play sound after a tap on the page, so
until then the bell pulses.
The toast stays 8 seconds (`SERVICE_ALERT_MS`) and has **Open** (2026-12-25): the table's page, the
ready orders for a takeaway, else Requests. On phones, More carries a dot while something waits
behind it.

**A guest's order** (API ADR-133) rings on every open staff screen: "New order at Table 5", "Table
5 ordered more", "New takeaway order BLR-014" (**Open** shows that order:
`/admin/dashboard/orders/?order=BLR-014`). One staff typed in doesn't. If nobody has started it 5
minutes later (`NOT_STARTED_MS`; for a later pickup, 5 minutes after cooking should start), it
rings once more: "Table 5's order is not started yet". Never once its kitchen slip is printed, by a
print desk or with **Print tickets**. The time is the server's, and the floor is read again 5
seconds after that (the server shares a reading that long), so a wrong clock or a computer that
slept doesn't ring for nothing. As for calls, a waiter with their own tables hears theirs, the
tables nobody covers, takeaway and delivery.

- Service, floor plan, table, today's orders and reservations: every 15 s
  (`BRANCH_SERVICE_REFRESH_MS`) and on window focus; while the events are connected only every
  60 s (`liveRefresh`, `LIVE_REFRESH_MS` in [`src/api/liveState.ts`](../src/api/liveState.ts)).
  Past days' orders are not polled.
- Stock alerts are read again every 60 s even while live (expiry has no event).
- Settings and floor layout: stale after 60 s, no polling. QR codes: stale after 10 minutes.
- Relative ages on screen ("3 min ago") re-render on their own timer (`useNow`, 20–30 s).

## Home

The waiter home: what needs a person now, in one place, by urgency. Each part shows only to staff
allowed to use it.

- **Route:** `/admin/dashboard/`.
- **Components:** [`src/components/admin/home/`](../src/components/admin/home/): `AdminHome`,
  `HomeHeader`, `ServiceCounters`, `ServiceQueue`, `QueueItemRow`, `FloorGlance`, `ArrivingSoon`,
  `SoldOutTonight`, `MyShift`, `MyRota`, `ShiftControl`, `useOwnShifts`, `useQueueActions`.
- **Logic:** [`src/lib/adminService.ts`](../src/lib/adminService.ts) (`serviceQueue`, optimistic
  updates `withoutRequest`, `withAcknowledged`, `withoutReadyRound`) and
  [`src/lib/adminHome.ts`](../src/lib/adminHome.ts).
- **Endpoints:** `GET /admin/branches/:branchId/service`, `…/tables`, `…/reservations` and the
  menu; `POST /admin/service-requests/:id/resolve`; `POST /admin/branches/:branchId/orders/:id/served`.

Behaviour:

- **Get ready for your first guests** (2026-12-11, `SetupChecklist`, for those with
  `branch.settings.manage`): what a new branch still needs, each line ticking itself from what the
  branch holds (`lib/setupChecklist`) and opening its page: dishes on the menu, payment QR codes
  (only where the branch takes a way to pay that can have one), the tax number (or tax off), a
  branch photo, more than one login (only for `staff.manage`; left out when the staff list can't
  be read), and Print the table QR codes (ticked by hand: printing leaves no trace). Shown while
  any line but the printing one is open; **Hide this list** hides it on this device
  (`olive.setup-checklist.v1`, per branch). No new requests: the settings, menu and staff reads
  the app already makes.
- **Header:** until when orders are taken, and quick actions (new order, new booking, sold out).
  **Mark sold out** (`SoldOutSheet`) opens a search over the branch's dishes; tapping one marks it
  sold out at once and closes the sheet (2026-12-25; before, it opened the availability dialog).
  The message has **Undo** and **Until…**, and a search that finds several offers them together
  (see [Availability](#availability)). A dish already off opens how it's off.
- **Counters** (waiter calls, bill requests, ready to serve, unpaid) each link to their page.
- **One queue**, oldest first, merges waiter calls, bill requests, the kitchen's messages and
  rounds ready to serve. Each row has one action: Done for a request or message, Mark served (or
  Handed over for takeaway) for food. A ready round lists its dishes ("1 × Chicken Momo, 1 × Veg
  Momo"); on an order of several rounds it says which ("Round 1 of 2 ready · Order KAT-005"),
  which rounds are still cooking ("Round 2 still cooking"), and its button is **Serve round 1**
  (2026-12-02; the service board's `readyRounds[].items` and `rounds`). With preparation stations
  each station's ready part is its own row, "Bar ready · Order KAT-005" with that station's
  dishes, and Mark served serves only that part (the alert toast: "Table 5 · Bar ready to
  serve"). Actions are optimistic:
  the item leaves at once and returns with an error toast if the server refuses. A row's age
  turns amber and then red as it waits.
- **A bill request carries its next step** (2026-12-25, `requests/BillActions`), on Home, Requests
  and the table's page: **Print bill** and **Collect ₹X** (the table's collect form). Collected
  there, or anywhere else (the order, the table, Payments), the request closes by itself once the
  bill it asked for is paid (since 2026-12-28, the server does it: API ADR-116). When
  a guest asks for only their own orders and more than one bill is open, neither shows (staff
  can't tell which bill is theirs): collect on the order's card.
- **Floor at a glance:** tables and seats taken, free and reserved, then every table as a tile
  in its state's colour with time seated and amount owed, tagged when it needs a look (seated
  with no order yet, a long wait for food, or "Paid N min ago · free it?" for a `paidSeated`
  table paid 20 minutes or more ago and never freed: `paidAt`, the last payment on its bills).
  Every paid table's tile has its own **Free** button (since 2026-12-25 at once, not after 20
  minutes; staff with `service.respond`): one tap, with Undo (see [Free table](#free-table)).
  All · Needs a look · Free narrow it.
- **Arriving soon:** bookings in the next two hours (and up to an hour late), with Seat. A party
  marked a no-show meanwhile stays for that hour ("No-show · 25 min late"), with Seat while its
  booked time runs (2026-12-25).
- **Offers today:** the offers on now and those starting later today (branch time), so waiters
  can tell guests: Now or the start time, the name, what it takes off what, the ways of ordering
  it's for, until when. For everyone; hidden when none today (`offersToday` in lib/promotions).
- **Not available tonight:** dishes sold out or off today; those who may change it tap one to
  bring it back.
- **Taken today** (2026-12-11, `TakenToday`): the money taken so far after refunds, online and in
  person: the server's day summary (`GET …/payments/history` for today, one row), the same
  numbers as the Payments strip. For those who can open Payments; **Payments** opens its
  Transactions. An owner (`isOwner`) has it first, above the counts.
- **My shift:** orders the staff member took, what they collected (without cash while they count
  an open drawer blind) and their tips today; shift in
  and out, and **My rota** (their week from the published rota, swaps and time off). An owner has
  these only while they work shifts: on shift now, or a shift, leave or a swap of theirs on the
  published rota (`useOwnShifts`). To start, they plan themselves a shift in Staff › Rota.
- "Today" is the branch's day in its own time zone.

## Tables

### Floor plan

- **Route:** `/admin/dashboard/tables/`; `?floor=<areaId>` keeps the open area.
- **Components:** [`src/components/admin/tables/`](../src/components/admin/tables/): `FloorPlan`,
  `FloorTabs`, `FloorLegendBar`, `TableCard`, `AssignWaitersDialog`. Logic in
  [`src/lib/adminTables.ts`](../src/lib/adminTables.ts).
- **Endpoint:** `GET /admin/branches/:branchId/tables`.

Behaviour:

- One tab per area; with a single area there are no tabs. Each tab shows how many tables are
  free and a red bell count for tables needing a waiter or the bill.
- The legend counts the open area's tables by group: available, reserved, occupied (seated,
  ordering and eating combined), needs waiter, wants bill, and out of service (shown only when
  there are any).
- A table card shows its number, seats and state. Reserved tables show for whom, when and the
  party size (or how late they are); taken tables show orders, amount due and time seated.
- Links to Reservations, QR codes and Edit floor plan (Settings) sit beside the tabs.
- **Assign waiters** (`tables.assign`): pick a waiter, then tap their tables; each tap is saved
  at once (`PATCH …/tables/sections`). Clear all (tapped twice) frees every table for the next
  shift. A table's page shows who covers it, with Take this table / Release for waiters.

Table status rules (server side):

- An order stays open until it is both served and paid.
- Paying isn't leaving: once every dine-in order at the table is served and paid, the table is
  `paidSeated` ("Paid · still seated", counted as Occupied) until staff tap **Free table**. A new
  order there takes it back to `ordering`. Booked guests seated after the last paid order make it
  `seated` instead. There is no automatic freeing yet.
- A table with no open order, no open request and nothing paid since it was last freed is
  `available`, or `reserved` from 60 minutes
  before a booking until 30 minutes after it (`HOLD_BEFORE_MINUTES`, `HOLD_AFTER_MINUTES` in
  [`src/lib/reservations.ts`](../src/lib/reservations.ts)), or `seated` once staff seat a booking.
- Otherwise the most urgent state wins: `needsWaiter`, `wantsBill`, `ordering`, `eating`.

### Table page

- **Route:** `/admin/dashboard/tables/view/?table=5` (build links with `tablePath`). One static
  page reads the number, so tables added in Settings open without a rebuild.
- **Component:** [`TableDetail`](../src/components/admin/tables/TableDetail.tsx) with
  `TableOrderCard`, `TableRequests`, `TableBookings`, `TableNoteCard`, `TableWaiterLine`,
  `TableCollectDialog`, `FreeTableDialog`, `MoveTableDialog` and `qr/TableQrDialog`.
- **Endpoint:** `GET /admin/branches/:branchId/tables/:table` (404 when no area has the table).

The page shows the area, seats and state; open orders (newest first), still to pay and time
seated; today's bookings with Seat; open requests with Done. Actions (each for staff whose role
allows it):

- **Take order / New order** opens the order pad (a new order is a separate bill). With exactly
  one order still to pay at the table, the top button is **Add round #A105** (2026-12-11), with
  **New order** beside it. Its review step
  shows the bill as the guest will see it (`calculateBill` and `billRows`); the send button
  carries that total. Dine-in offers on now (happy hour, read from `GET /branches/:id/promotions`)
  show as the server will apply them: a banner above the search ("Happy hour · 20% off Beverages
  till 7:00 PM", with a button to show that category), the offer price with the menu price struck
  through on each dish and line, and the discount on the bill.
- **Add round**, **Change** and **Collect** on each order card (see
  [Waiter ordering](#waiter-ordering-at-the-table)). Add round (a running tab: same bill, a new
  ticket for the kitchen) shows only while the order still has something to pay. Once it's paid
  in full the card and the order dialog offer **New order** instead: a new bill at the same table
  with the guest's name filled in, so a paid bill is never reopened.
- **Each order is its own bill:** Add round puts dishes on the same order's bill, **New order**
  starts a separate bill; each order card has its own Collect.
- **Collect from the whole table** (`TableCollectDialog`): pays every order at the table with
  something due, at any point of the meal (`POST .../tables/:table/payment`), on the shared
  collect form (see [Payments](#payments)). With more than one unpaid order the button reads
  **Pay all together · ₹…** (one guest paying every bill; the bills stay separate).
- **Print bill** (2026-12-25) beside Collect: every bill still to pay at the table, or its paid
  orders while one is still open. The order window has it too.
- **Mark served** (2026-12-25) on an order card with a round ready, shown at once; **Serve all**
  when more than one order is ready.
- **Move table** (`tables.move`, `MoveTableDialog`): every free table in service, by area, as
  tiles. The guests' orders, calls, note and phones go with them
  (`POST …/tables/:table/move { to }`) and the page follows them. A table taken meanwhile is
  refused (409 `table_occupied`). Seated booked guests can't move to a table booked before
  their booking ends: "Table 3 is booked for Asha at 8:15 PM…" (409 `table_taken`, ADR-114).
  Their booking and its advance go with them, whether or not they have ordered (2026-12-29, ADR-127).
  Merging two parties is not supported.
- **Guest note** (`TableNoteCard`): tags (VIP, allergy, birthday, regular, high chair) and a
  line, with who wrote it; cleared when the table is freed. An allergy also shows on the
  kitchen's tickets.
- **Reserve** opens the booking form for this table.
- **QR code** (`tables.qr` or `tables.manage`): the table's printable card, read on its own
  (`GET …/tables/:table/qr`, recorded in the audit log), so a waiter can replace a torn sticker
  without seeing every table's link.
- **Order history** opens `tables/history/?table=5`: the table's orders over the days picked
  (the last 30 without, up to a year back), counted (orders, billed, average bill, cancelled),
  filtered and searched; each opens in full (`GET .../orders?from=&to=&table=`).

Order cards show the order number and the day's token.

### Free table

- Shown when the table is neither available, reserved nor out of service (so also on a
  `paidSeated` table, which keeps it taken until staff free it). On a paid table **Free table** and
  **Free and mark clean** are the page's main buttons; **Free** is also on every paid table's home
  tile and floor plan card.
- **One tap, with Undo** (2026-12-25, `useFreeWithUndo` in `FreeTableButton.tsx`): a paid table with
  no open order is freed 5 seconds after the tap (`FREE_UNDO_MS`); **Undo** in that time sends
  nothing, also from another page. Closing or reloading the browser within the 5 seconds leaves the
  table as it was. Anything owing or still cooking opens the dialog instead. Seating the next booked
  party there within the 5 seconds sends the Free first (`freeFirst`), so they aren't taken for the
  party that left.
- **Collect and free** (2026-12-25): with a bill open, the dialog offers "Collect ₹X and free": the
  collect form, then the table is freed. If only the payment went through, the message says so.
- Freeing closes the waiter calls and bill requests still open there (API ADR-116); the kitchen's
  messages stay.
- [`FreeTableDialog`](../src/components/admin/tables/FreeTableDialog.tsx) states what is still
  unpaid (it stays on the Orders page) and calls `POST .../tables/:table/free`.
- The table becomes available; earlier orders and requests are left out of its state. Freeing
  ends every guest session at the table, so the next scan starts a new visit. The guest note is
  cleared, and a seated booking seated before the table was freed leaves its **Bookings today**
  list (with its note): the party has gone, though the booking itself stays Seated. The mock
  stores a freed timestamp per table.
- **It can be booked again at once** (2026-12-29, API ADR-128), for the rest of that party's time
  too: a new booking, a changed one, a booked party moving there, or taking the table out of
  service. A party on two tables keeps the one not freed; a booking still to come keeps its table.
- **Needs cleaning (2026-12-09, user's rules):** with Settings › Ways to order › **Cleaning
  tables** (on for every branch), a freed table (and the table guests
  move away from) is `cleaning`: amber, "Needs cleaning · Waiting N min", counted as "N to
  clean" on the home's floor, neither free nor busy. **Mark clean** (`CleanTableButton`, staff
  who free tables, `service.respond`) under its home tile and on its page: `POST
…/tables/:table/clean`, then available. Guests who sit there first (an order, a QR scan, a
  request, a seated booking, a move) are served all the same: it counts as cleaned. Booking
  form: for a booking within the hour such a table says **Being cleaned** and isn't Best fit
  (still pickable); Move table offers it; New order lists it. With the setting on, the Free
  dialog also offers **Free and mark clean** (2026-12-11): frees, then marks clean, in one tap.

### Out-of-service tables

A table is taken out of service in Settings › Floor plan (`disabled: true` in the floor layout).

- It stays on the plan with its number and QR code, shown as Out of service on the Tables page and
  its own page (which links to the floor plan settings).
- Take order and Reserve are hidden on its page.
- Guest sessions, guest orders and payments, waiter orders and bookings at that table are refused
  with 409 `table_disabled` ([`src/api/mock/tableService.ts`](../src/api/mock/tableService.ts),
  `assertTableInService`). Takeaway still works for guests who scan it.
- It cannot be taken out of service while it has an open bill today or a booking still to come
  (409 `table_in_use` on `PATCH .../floors`).

## Waiter ordering at the table

For guests who do not order on their phone.

- **Component:** [`src/components/admin/orderPad/`](../src/components/admin/orderPad/):
  `OrderPad` (menu → choose → review), `PadMenu`, `PadChoose`, `PadReview`, `PhoneDetails`,
  `PhoneOrderButton`, and for a counter sale `CounterSaleButton`, `CounterCheckout`,
  `CounterPayment` and `CounterStrip`. Logic in [`src/lib/orderPad.ts`](../src/lib/orderPad.ts) and
  [`src/lib/counterSale.ts`](../src/lib/counterSale.ts).
- **Opened from:** the table page, the home's New order and the order dialog on the Orders page;
  **Phone order** on the home and the Orders page (staff with `orders.take`, at a branch with
  takeaway or delivery on); **Counter sale** beside it (staff with `orders.take` and
  `payments.collect`, where the package has takeaway; backend only).
- **Station tickets** (backend only, 2026-12-07): the review step's **Print tickets on this
  device when I send** (kept on the device, `usePadPrint`, off by default) prints each station's
  slip (KOT, BOT…) of what's sent: a new order or round (NEW), a phone order, or a round changed
  (CHANGED / CANCELLED only at the stations whose dishes changed). On, the request carries
  `printHere: true`, so the server marks those slips printed as it saves them and no kitchen
  screen or print desk prints them too. Off, the success toast offers **Print tickets** instead
  (claimed; a slip another device already printed comes out marked COPY). Printed by the shell's
  `TicketPrintProvider` (`admin/shell/TicketPrints.tsx`, `lib/ticketPrinting.ts › jobSlips`), so
  it prints after the pad closes.
- The pad's menu has search and category chips (both kept while a dish is chosen), and one tap
  adds a dish (2026-12-25): each size has its own button, and only dishes with choice groups open
  `PadChoose` first. Tapping the dish's name opens it for add-ons, things to leave out and quick
  notes, as guests have.
- **Send** is on the dish list, **Review** beside it (2026-12-25). A phone order still goes through
  the review, as does an order with a dish the server refused. **Same again** adds the order's last
  round, naming any dish it had to leave out.
- A tap beside the pad no longer loses dishes; closing it with dishes on asks first.
- The review collects the guest name (new orders), quantities and a kitchen note.
- New orders are dine-in, paid at the counter, without a guest session; the timeline records
  "Taken by <name>". Prices use the offers active now and the branch's taxes.
- A round can be changed only while the kitchen has not finished it (received or preparing;
  `editableRound` in [`src/lib/adminOrders.ts`](../src/lib/adminOrders.ts)). Anything paid beyond
  the new total is refunded. To remove everything, cancel the order instead.
- **Repeat guests** (2026-12-28): the pad asks a caller's number first, and New reservation asks it
  before the name. Once it's complete, a guest the branch knows shows as a card
  ([`src/components/admin/guests/`](../src/components/admin/guests/)): "Sita · 4 orders · last on
  12 Dec 2026". **Use details** fills the name, and the last delivery address or the usual party,
  only where staff haven't typed or picked anything; **Same as last order** puts those dishes on the
  pad at today's prices, naming any it leaves out. An address outside today's delivery areas isn't
  filled in, and the card says so. Changing the number takes back what the first one brought in,
  unless it was changed since ([`src/lib/knownGuest.ts`](../src/lib/knownGuest.ts)). **Ask the caller
  for the address; don't read it out to them**: anyone can claim to call from a number. A guest's own
  orders count only once a real code has confirmed the number, so until texts start the card knows
  only those whose phone order or booking staff took (API ADR-119).
- **Phone order:** Takeaway or Delivery (asked when the branch has both), then the pad. The
  review asks the customer's mobile and name (the branch's mobile rules), the pickup time (as
  soon as possible or a slot) or the address in an area the branch delivers to (its fee on the
  bill, the minimum order shown), and the payment: at pickup / cash on delivery, or **Paid now**,
  which opens Collect payment for the order straight after. The same rules as a guest's order;
  the server's refusals (pickup time gone, area not served, below minimum, closed) are worded in
  a toast. The order shows a **Phone** tag in the Orders list, and its pickup or delivery section
  has **Call <number>** (`customerPhone`, staff only).
- **Counter sale** (built 2026-12-30; backend only, API ADR-132): a walk-in buys at the counter, one
  customer after another, each in a few taps: the dishes, **Take payment**, **Collect**.
  - It asks nothing: no name, number or pickup time. A name can be given on the review, else it's
    "Walk-in". It's priced as takeaway, and sold even while takeaway is switched off or the branch
    is closed; a sold-out dish still isn't.
  - **Paid first, then made.** Take payment opens the usual payment form over the pad
    (`CounterPayment`, on an unsaved order: `counterDraft`), and the sale is saved with its payment
    in one request (`POST …/orders/counter`). Until then nothing is saved and nothing reaches the
    kitchen; closing the payment leaves the dishes. The amount on screen is sent with it: if a price
    changed meanwhile, nothing is taken and the new amount shows (409 `bill_changed`).
  - **Kitchen makes it** or **Give it now**, above the payment button, kept on the device
    (`useCounterGive`, Kitchen makes it at first). Given at once, the order is finished as it's
    paid, its stock is taken, and the kitchen gets no ticket; needs `service.respond`.
  - Once saved, the pad clears for the next customer and a strip in its header (`CounterStrip`)
    says what to tell this one: "Token 12 · Rs 450 paid · Change Rs 50", with **Print receipt**. The
    token is on the kitchen's ticket too, and large on the printed bill until it's handed over.
  - **Save unpaid**, on the review: for a discount, a business bill or someone who pays later. The
    kitchen gets it and the usual payment opens, with everything it has.
  - A sale that costs nothing is saved with **Finish · nothing to pay**.
  - Sent again after a lost answer, it's sold once (the pad's key). If a dish, a note, the way it's
    given or the payment was changed in between, or that sale was cancelled, the pad says which sale
    was saved and what was taken (409 `entry_changed`), and clears.
  - In the Orders list it has a **Counter** tag (`order.counter`). Not yet handed over, its next step
    is **Collect** while unpaid, then **Handed over** at any time, even before the kitchen marks it
    ready (`canHandOver`, `nextAction`). Its dishes change as a phone order's do, with no minimum.
    In the Sales report it counts as Takeaway.
- **Number not confirmed** (2026-12-23, T18): before texts start, a guest's takeaway or delivery
  whose number no code confirmed says **Number not confirmed** in the Orders list, in the order
  (under **Call <number>**: call first if unsure) and on the kitchen's ticket
  (`phoneUnconfirmed`, staff only). The guest's checkout is refused with a message when the
  number (or visit) already has 2 unpaid takeaway or delivery orders open, or too many came from
  one connection in an hour.
- **Changing a phone order** (2026-12-02), from its pop-up (Orders page): **Change** opens the pad
  on its dishes while the kitchen hasn't started and the bill isn't fully paid (the mode's offers
  and minimum, a delivery's area); **Edit details** (`EditOrderDetails`, loaded on first use)
  changes the name, number, pickup time or address until it's picked up or delivered, sending
  only what changed (`detailsChanges`); a new area's fee re-prices the bill.
- Sold-out dishes are refused (422 `item_unavailable`), and so are dishes taken off the menu, sent
  without a size or with too many add-ons: the pad names them on its review, to take off or choose
  again, and a dish taken off the menu while the pad is open comes off it, named; a disabled
  dine-in mode gives 409 `mode_unavailable`; an out-of-service table gives 409 `table_disabled`.

## Requests

- **Route:** `/admin/dashboard/requests/`; past requests on `requests/history/`.
- **Components:** [`src/components/admin/requests/`](../src/components/admin/requests/):
  `RequestsBoard`, `RequestCard`, `RequestHistory`, `useRequestText`. Logic in
  [`src/lib/adminRequests.ts`](../src/lib/adminRequests.ts).
- **Endpoints:** `GET /admin/branches/:branchId/service`;
  `POST /admin/service-requests/:id/acknowledge`; `POST /admin/service-requests/:id/resolve`;
  `GET …/service-requests/history`.

Behaviour:

- **Ready to serve** first (filter "Ready to serve"): the food and drinks the kitchen or bar has
  ready, as on Home's Needs you now (`serviceQueue` ready items, my tables first; "Bar ready ·
  Order …", Mark served).
- Filter by kind: all, ready, waiter, bill, kitchen (with counts). Kitchen messages
  (`kind: 'kitchen'`: running late, an item unavailable, a question, with an optional note) come
  from the kitchen board about an order and name it, its table or mode and who sent it
  (`useRequestText › kitchenText`).
- **Waiting** (oldest first) offers On my way and Done; **On the way** shows who has it, with Done;
  **Done** lists requests resolved in the last 30 minutes with who handled them and how fast.
- On my way records `acknowledgedBy`; the first person to claim it stays. The guest's waiter and
  bill screens show who is coming (they poll their requests every 15 s).
- Done is idempotent; the request leaves the guest's pending list.
- **History:** pick the days (up to 31, back a year) and the kind; a summary (how many, done, not
  answered, average answer time), then each request with who answered and how fast.

## Orders

- **Routes:** `/admin/dashboard/orders/` (today) with `?view=`; `orders/ready/` and
  `orders/unpaid/` open on those views (the home counters link there); `orders/history/` for past
  days.
- **Components:** [`src/components/admin/orders/`](../src/components/admin/orders/):
  `OrdersBoard`, `OrderHistory`, `OrderListItem`, `OrderDetailDialog`, `OrderSummary`,
  `OrderActionViews` (`CancelOrderView`), `PaymentBadge`; collecting uses the shared
  `CollectFields`. The dialog's Rush, Add items, Change items, **Print tickets** (today's station
  slips of every round not cancelled, marked COPY, not claimed; backend only, `orders.take` or
  `kitchen.update`) and Cancel order are small buttons
  sharing one row (icon above the label under 560px). Cancel order stays on a delivery that
  counts as delivered only because its time passed and is unpaid (`deliveredByClock`: refused at
  the door), here and in Refunds › Cancel an order. Logic in
  [`src/lib/adminOrders.ts`](../src/lib/adminOrders.ts).
- **Endpoints:** `GET /admin/branches/:branchId/orders` (today's orders in the branch's time zone,
  newest first, or `?from=&to=` for past days); `POST /admin/branches/:branchId/orders/:id/served`;
  `POST .../orders/:id/payment`; `POST .../orders/:id/cancel`; `PATCH .../orders/:id/rush`; plus
  the order pad endpoints.

Status views (`ORDER_VIEWS`, selected by `?view=`):

| View        | Contains                          |
| ----------- | --------------------------------- |
| `active`    | Orders not finished (the default) |
| `ready`     | Status `ready`                    |
| `unpaid`    | Not cancelled, amount due > 0     |
| `completed` | Finished and not cancelled        |
| `cancelled` | Cancelled                         |
| `all`       | Everything today                  |

Behaviour:

- Totals (orders, sales, still to collect), a mode filter (dine-in, takeaway, delivery) and
  search by order number, guest name or table.
- Rows, cards and the order popup show the order number (`UDY-001`) and the day's token. The
  popup's bill (`OrderSummary`) is collapsible: the total, with ⌄ to open every charge
  (`BillSummary` with `collapsible`). With Preparation stations, when an order's dishes go to
  more than one station, each dish shows its station in brackets ("Masala Chai (Bar)",
  `useDishStation`, from `item.station`, none = the main kitchen) in the order popup, the
  Orders rows and the Collect payment bill; the popup also shows how far each station is with
  each round ("Kitchen · Preparing", "Bar · Ready", from `round.stations`). The guest's bill,
  invoices and the printed bill don't show stations.
- Each row shows its one next action (`nextAction`): Mark served, Handed over (takeaway) or
  Collect (finished with money due). An order of several rounds shows each round's state
  ("Round 1 · Ready", "Round 2 · Preparing") instead of one status, and a round ready while a
  later one cooks gets **Serve round 1** (`readyRoundOf`; only that round is marked served).
- The order dialog offers Mark served, Collect payment, Add items and Change (dine-in), **Rush**
  (the kitchen takes it first; pressed again it is removed) and Cancel while the order is not
  finished. With several rounds, a ready round is outlined in green with its own **Serve round N**
  in its heading (no Mark served for the whole order).
- **Collect payment in person:** the shared collect form (see [Payments](#payments)).
- **Collect and hand over** (2026-12-25): on a ready takeaway still to pay, "Collect ₹X and hand
  over" does both; **Collect only** takes just the money.
- **Cancel with a reason** (`orders.cancel`): one of `outOfStock`, `guestLeft`, `kitchenIssue`,
  `duplicate`, `other` (`CANCELLATION_REASONS` in `src/config/masters/orders.ts`). Every open
  round is cancelled with `cancelledBy: 'restaurant'`; anything already paid starts a refund; the
  guest's order page shows the reason. Refused with 409 `order_closed` once served, picked up,
  delivered or cancelled.
- **History** (`orders/history/`): quick ranges (7 days to a year) or any From–To up to a year,
  back two years (This FY and Last FY too). Totals summed on the server (sales, completed and
  cancelled, average bill, still to collect, by order type), then every order under its day,
  30 at a time, searchable and filtered, with an Excel export. An unpaid order can still be
  collected from there.

## Menu

- **Route:** `/admin/dashboard/menu/` (also a shortcut in the shell header on every page).
- **Components:** [`src/components/admin/menu/`](../src/components/admin/menu/): `MenuBoard`,
  `MenuDishRow`, `AvailabilityDialog`, `CategoriesDialog`, `ChangePrices`, `DishEditor`, `Switch`,
  `SearchSuggestionsDialog`, `CartSuggestionsPanel`, and the editor sections in
  [`menu/editor/`](../src/components/admin/menu/editor/). Logic in
  [`src/lib/adminMenu.ts`](../src/lib/adminMenu.ts).
- **Endpoints:** `GET /branches/:id/menu`; under `/admin/branches/:branchId/menu/`:
  `PATCH dishes/:slug/availability`, `POST dishes`, `PATCH dishes/:slug`, `DELETE dishes/:slug`,
  `PATCH prices`, `PATCH categories/:categoryId/order`, `PATCH categories`, `POST images`, and the
  suggestion settings.

### Many prices at once

**More › Change prices** opens the whole menu; **Change prices** above a narrowed list (a category,
a search, a state) opens those dishes. For `menu.manage` (`ChangePrices`, sums in
[`src/lib/menuPrices.ts`](../src/lib/menuPrices.ts)).

- **How much:** +5%, +10%, +15%, or Other: raise or lower by a percentage or an amount, rounded to
  1, 5 or 10 (5 to start with when every price ends in 0 or 5). Always from the price on the menu,
  so pressed twice it counts once. Rounding never turns a price the other way; a change too small
  to show says so.
- **The list:** every dish and size, old price beside a box with the new one. A typed price stays
  when the percentage changes; emptied, it goes back. A dish or a category unticked stays as it is.
- **Checks:** a price that moves by more than half is marked, and Save asks once more. A meal that
  says what it saves gets a reminder. Closing with unsaved prices asks first.
- **Save** changes all of them or none. If someone changed one meanwhile, the window says which
  and what it costs now, and keeps what was typed. Afterwards **Put the old prices back** works
  until the window is closed.
- **Not touched:** add-ons, choices, offers with a fixed price, orders already placed.
- **A round changed later** (Change items) keeps what was ordered at its price and offer, happy hour
  too; only more of a dish, or something new, takes today's. The pad says "Ordered at ₹299. Now
  ₹399." or "2 at ₹299, 1 at ₹399" under the dish, and its total is the bill's
  ([`src/lib/keptPrices.ts`](../src/lib/keptPrices.ts), API ADR-124).
- The dish editor sends the prices it opened with: one changed meanwhile is shown in its box, the
  other edits stay, and staff save again.

### Availability

- Filter by state (all, available, sold out, off today) with counts; search; pick a category.
- The switch marks a dish sold out, or puts it back, in one tap (2026-12-25, `useSoldOut`). The
  message has **Undo** (the dish as it was) and, once sold out, **Until…**, which opens the
  availability dialog at a time; it stays 6 seconds (`CHOICE_TOAST_MS`).
- The words beside the switch open `AvailabilityDialog`: sold out, sold out until a time (guests
  read "Back 8:30 PM"; it returns by itself at `until`), or off today (returns the next branch
  day). Dishes with sizes can have individual sizes switched off.
- **Several at once** (2026-12-25, `SeveralDishes`): with the list narrowed by a search, a category
  or a state, **Mark N sold out** and **Put N back** open those dishes, all ticked, for now or the
  rest of today. Each goes out as its own request, four at a time (`useSetAvailabilities`); any the
  server refuses are named and shown as they were.
- With inventory on, a dish whose ingredient runs out is taken off by itself.
- Guests see changes within a minute (menu refetch interval 60 s). Orders containing an
  unavailable dish or size are refused.

### Dish editor

`DishEditor` adds or edits a dish in folding sections; a section with a problem opens itself on
save.

- Basics and picture (checked, fitted to 1080 px and compressed by `prepareImage`, with a 192 px
  thumbnail, then uploaded via `POST .../images`; a refusal says why).
- Price, or two or more sizes with names, prices and on/off. Each size has a Vegetarian /
  Non-vegetarian switch ("Clear Soup": Veg / Chicken), the dish's mark until changed.
- Choice groups (a meal's slots, a spice level): two or more choices, the first is the default,
  optionally limited to some sizes.
- Add-ons (free or priced, per size), leave-outs and quick kitchen notes.
- Details: highlights, spice, prep time, serves, allergens, meal contents. A prep time is one
  time or a range in minutes ("15 min", "12–15 min", up to 240), tidied on save
  (`tidyPrepTime` in [`src/lib/prepTime.ts`](../src/lib/prepTime.ts)); the kitchen plans by it.
- Availability. An existing dish can be removed (it also leaves curated lists).
- With inventory on, a Recipe button opens the dish's recipe (see [Inventory](#inventory)).

### Order and categories

- With a category selected, Reorder moves its dishes; `PATCH .../categories/:categoryId/order`
  takes exactly the category's slugs.
- Categories renames and reorders categories. Adding a category is not supported in the static
  build (guest category pages are generated at build time).

### Suggestions

`SearchSuggestionsDialog` has two tabs. **Search**: what guests see on the search screen before
they type; staff pin dishes and add their own words (shown first), and with "Fill from orders" on
the rest are what's ordered most. **Cart** (`CartSuggestionsPanel`): "Goes well with your order",
on or off, the categories its dishes come from, staff's pins, and a preview for any dish.

## Reservations

- **Route:** `/admin/dashboard/reservations/` with `?day=YYYY-MM-DD` (today by default); past
  days on `reservations/history/`.
- **Components:** [`src/components/admin/reservations/`](../src/components/admin/reservations/):
  `ReservationsBoard`, `DayStrip`, `DayCalendar`, `ReservationRow`, `ReservationDialog`,
  `ReservationEditor`, `AdvanceFields`, `TablePicker`, `BookingRulesDialog`, `DepositDialog`, `RemindersPanel`,
  `RemindActions`, `ReservationHistory`, `useReservationStatus`, `useReservationText`. Rules in
  [`src/lib/reservations.ts`](../src/lib/reservations.ts), shared with the mock server.
- **Endpoints:** `GET`, `POST /admin/branches/:branchId/reservations`;
  `PATCH .../reservations/:id`; `PATCH .../reservations/:id/status`.

Behaviour:

- Day tiles for today and tomorrow, plus a calendar for any day up to 60 days ahead
  (`MAX_DAYS_AHEAD`). The day is summarised (bookings, guests, seated, next arrival).
- Filters: upcoming (a no-show whose booked time still runs too, with Seat: it may yet turn up),
  seated, closed (cancelled and no-show), all; plus search.
- The booking form takes guest name, mobile, party size (1–20), day, time (15-minute steps),
  duration (60, 90, 120, 150 or 180 minutes; default 90) and a note (≤ 200 chars). Party size and
  time are buttons (2026-12-25): 1 to 8 with **9+** for the rest (`PartyPicker`), and the day's
  hours, then the quarters of the hour picked (`TimePicker`). A new booking opens on the day the
  page shows, and another day keeps the time picked when that day offers it.
- **The table is chosen by itself** for a new booking (2026-12-25): the best fit, which follows the
  party, the time and the length until staff tap a table of their own; "Use T…" goes back to it. If
  somebody books it first, the next best is chosen and a message says so. A booking made from a
  table's page, or one being changed, keeps its own tables.
- The booking form (`ReservationEditor`, also Home's New booking) is a wide popup on desktop
  (about 980px, from 1024px): guest, when, advance and note on the left, the table picker on the
  right; one column (a sheet) below that. A summary line (name · party · day and time · tables ·
  advance) sits beside Save. Name and mobile sit one under the other (full width); the seats
  bar with "Use T…" (the suggested tables) sits above the tables, not under them.
  Like every form popup, a tap outside or a swipe down doesn't close it; only the close button
  (or Esc) does (see `Dialog` in architecture.md).
- **Advance** (`AdvanceFields`, optional, new bookings only, backend only like Record deposit):
  amount, method chips (the branch's at-table methods, cash by default), a "Use {amount}" tap when
  the booking rules ask for one, for the party's size or the guest's past no-shows
  (`useGuestNoShows`; never filled in by itself), Show QR, and proof photos for anything but cash.
  Saved after the booking (`POST …/reservations/:id/deposit`); if that fails the booking stays and a
  toast says to record the advance from the booking. **Change** on a booking whose advance is held
  shows its amount to change (how it was paid stays; more than 0, giving it all back is cancelling):
  `PATCH …/reservations/:id/deposit`; cash moves the difference in or out of the drawer.
- `TablePicker` blocks tables already booked at that time, fades tables that are too small (still
  allowed) and marks the smallest free table that fits, or the fewest close together, as Best fit
  (`suggestTables` adds up seats instead of trying every set, so a big party in a big room doesn't
  slow the form). For a booking within the hour, tables with guests at them now (eating, waiting,
  needing a waiter, or paid and still seated) say "Guests at it now" and aren't suggested; they can
  still be picked, since the guests may leave. Bookings later in the day ignore who sits there now.
- Overlapping a booked or seated booking returns 409 `table_taken` with the clashing booking.
  Back-to-back bookings are fine. A seated booking holds only the tables its party still sits at
  (`tablesHeld`): one staff have freed is offered again.
- Status changes: seat (booked, from an hour before; or a no-show that came late, while its
  booked time still runs and the tables are free, ADR-113), no-show (booked, after its time),
  cancel (booked), restore (from cancelled or no-show, before its time only; a kept advance is
  held again, a refunded one stays refunded). The window shows Restore only where it can work. Two people changing one booking at once: the second sees "This booking has
  changed meanwhile" and the list refreshes. Seating makes the table `seated` on the plan.
  A booking left unseated past the branch's grace time becomes a no-show by itself; if the
  party turns up while their time still runs, staff seat them from the booking.
- **Booking rules** (`BookingRulesDialog`): when a late party becomes a no-show, when a deposit is
  asked (party size, past no-shows), how much a head, and how long before the booking a
  cancellation is still refunded.
- **Deposits** (`DepositDialog`): staff record the guest's advance (cash, UPI or card, proof photos
  for UPI and card, shown on the booking afterwards; "deleted after 90 days" once gone); cash goes
  into the open cash register. The amount starts at what the booking rules ask, past no-shows
  included (2026-12-25). Once the party is seated it's a balance across their bills at any of the
  booking's tables ("Use booking deposit R1001: −₹314 (₹1,686 left for the party's other bills)"),
  applied once all used; a late cancel or no-show keeps it. What's left once they've paid
  (once the table is freed it isn't offered to the next guests, ADR-127)
  (`DepositLeft`, on the table page when nothing is due there, and on the booking): **Refund ₹…**
  (cash out of the drawer) or **Keep it** (`POST …/reservations/:id/deposit/settle`). Those two take
  one tap once the party has paid a bill (`paidSince`; the booking window knows it from the advance
  being used) or has left. Before that (2026-12-29: just seated, nothing ordered) it says the advance
  comes off their bill, and **Refund or keep it** asks first, with **Not yet** to go back, as after
  either the advance can't be used on their bill; a double tap answers nothing (`DOUBLE_TAP_MS`).
- **Reminders** (`RemindersPanel`): parties booked in the next 24 hours with a number, each
  reminded on WhatsApp or by SMS in a tap; reminded ones say so.
- **History:** past days (the last 30 without, up to a year back), counted (bookings, seated,
  showed up, no-shows, cancelled), filtered and searched, with Excel.
- Mock: bookings are stored in `olive.mock.reservations.v1`; under `npm run dev` a branch starts
  with sample bookings ([`src/api/mock/demoReservations.ts`](../src/api/mock/demoReservations.ts)).

## Staff: shifts and attendance

The menu's **Staff** (formerly Team, then Shifts & attendance; `team/`), three tabs in
[`TeamFrame`](../src/components/admin/team/TeamFrame.tsx), each for whoever may open it. Staff
who manage staff get a shortcut to Settings › Staff & roles. Backend only.

- **Rota** (`rota.plan`, `RotaPlanner`): a week, Monday to Sunday, person by person; tap a day
  to plan a shift (a shift type or own hours), each person's weekly hours (warned over the limit)
  and how many are on each day. One next step at a time: Copy last week, Publish, Publish
  changes, Send on WhatsApp. On a phone, one day at a time. Copy last week leaves days of approved
  leave empty and says how many shifts it left out (`copyOutcome`).
- **Attendance** (`reports.view`, `staff.manage` or `attendance.fix`): who came and when, against
  the published rota, today or over a range; what needs a look first (a missing shift out,
  someone absent), then every shift. With `attendance.fix`: Fix times and Add a shift, each change
  shown as Edited. Excel.
- **Requests** (`rota.plan`, `RotaRequests`): time off and swaps waiting for an answer, then
  swaps still with a colleague, then what was answered in the last 30 days. An approved swap
  moves the shift on the rota. Leave on days the person is planned has a tick, on to start with:
  **Also take them off those days (3 shifts)**; it says when open swap requests go too. Shifts that
  have started stay (API ADR-118).

Staff shift in and out from Home (My shift) or the kitchen bar's shift button.

## Payments

- **Routes:** `/admin/dashboard/payments/` (today, live) with `?view=transactions` or
  `?view=refunds` (To collect is the default); `payments/history/` for any days;
  `payments/invoices/` for tax invoices and credit notes.
- **Components:** [`src/components/admin/payments/`](../src/components/admin/payments/):
  `PaymentsBoard`, `TodayStrip`, `MethodBreakdown`, `DueCard`, `LedgerRow`, `CollectDialog`,
  `CollectFields`, `PaymentPartsFields`, `DiscountPanel`, `BusinessBuyer`, `ProofPicker`,
  `RefundDialog`, `PaymentOrderDialog`, `PaymentHistory`, `InvoiceList`, `InvoiceDoc`,
  `PaymentPrint` (print hooks), `PaymentDocs` (the printed bill and day report, `PrintHead`),
  `paymentsExport`. Logic in
  [`src/lib/adminPayments.ts`](../src/lib/adminPayments.ts) and
  [`src/lib/refundItems.ts`](../src/lib/refundItems.ts).
- **Endpoints:** `GET /admin/branches/:branchId/orders`, `…/payments/history` for today (today's money) and the
  service's bill requests; `POST .../orders/:id/payment`; `POST .../tables/:table/payment`;
  `POST .../orders/:id/refund`; `POST/DELETE .../orders/:id/discounts`;
  `PATCH/DELETE .../orders/:id/buyer`; `GET .../payments/history`; `GET .../invoices`.

### Today

- **Today strip:** To collect (every bill still open, with what's from earlier days) and Taken
  today (after refunds); under them online, in person, tips, refunds and what was left off bills.
  **Day report** (print) and **Excel** at the top. Today's money counts each payment when it was
  taken, whatever day the order was placed.
- By payment method, with the cash taken.
- **To collect:** one row per order with money due (a New order at a table is a separate bill),
  dine-in ones with their table (`dueGroups`); bills whose guests asked first (a guest's
  request on their own session's orders, else on every order at the table). A table with several
  bills has **Pay all N at Table T together** (2026-12-25), its table's collect form.
- **To hand back** (2026-12-23, T23, audit M6, ADR-107), first in To collect: money an order's
  change gave back to a guest who paid in person (the kitchen's "can't make", a cancellation, a
  cheaper bill), however old (`useHandBacks`). **Hand back** (`HandBacks.tsx`) asks the way it
  went, starting on the way the guest paid (cash first, then the branch's ways in person); cash
  needs the drawer open. Until then it's in no drawer, and payment rows say "To hand back"
  (`refundState`). For staff who collect payments or give refunds.
- **Transactions:** every payment and refund today, filterable by channel and method, searchable.
- **Refunds:** today's refunds.
- Each order opens with its payments, to collect, refund or print.

### Collecting

One collect screen everywhere (`CollectScreen`): the Payments page (`CollectDialog`), the order
dialog (Orders, Unpaid) and the table page (`TableCollectDialog`). Laid out like a till: from
860px wide, the bill on the left (`BillBreakdown`: each item, every charge, the total, then paid
so far and due now) with **Bill options** under it, and the payment on the right
(`CollectFields`: what to collect, how they paid, cash and change); on a phone one column, the
payment first (the bill behind View bill), then the bill options. The bill options are icon
tiles — Discount, Write off part of the bill, Business invoice — each opening its form under them, one at a
time. Print bill is the receipt icon beside Collect. Every dialog shows a "More below" pill
while there's more under the fold and it hasn't been scrolled (tap: scrolls down).

- **The amount shown is the amount taken** (2026-12-23, T20, audit M3): the form sends what
  it shows as due (and, for a table, which orders). If a round or a discount landed while it was
  open, nothing is taken: "The bill changed while this was open. ₹X is due now: check it and
  collect again." The form stays open and shows the new amount.
- **How it was paid:** the branch's ways to pay staff, cash first. For cash, Cash received starts
  at the exact amount (following the bill until staff type; a guest paying exactly is one tap on
  Collect); staff type what the guest handed over (or tap a round note) and see the change; the change can be kept as a tip ("Keep ₹20
  as tip"). UPI and card take optional proof photos (`ProofPicker`).
- **Show QR** (`ShowQrButton`): a way paid by scanning (eSewa, Khalti, Fonepay, UPI) with a QR in
  Settings › Payment QR codes shows "Show eSewa QR"; it opens the QR full screen on white with the
  amount, for the guest to scan. eSewa and Khalti without their own show the Fonepay QR. Also on
  each split row (its amount) and a booking's deposit. When the whole amount is paid that way the
  QR screen has **Paid · Collect ₹X** (2026-12-25), so there's no going back to press Collect.
  On a takeaway it takes the money only; handing over stays its own step.
- **Split payment** (`PaymentPartsFields`): part cash, part UPI or card; the last row takes the
  remaining balance so they always add up. **Split evenly** ÷2 ÷3 ÷4 (2026-12-25) makes that many
  equal parts, each with its own way of paying.
- **Write off part of the bill** (waive; named "Leave unpaid" before 3c, which read like "collect later"; `LeaveCard`): an amount, or a round amount to take, with why (`noChange`,
  `regular`, `complaint`, `other`; `WAIVE_REASONS`). It shows as "Left off bills". Anyone may
  leave off small change (up to 10); more follows the role's discount limit, counted with the
  discounts given by hand on that bill (a table paid together is one bill). Beyond it the server
  refuses, nothing is taken, and staff see what they may leave off and to ask a manager
  (`usePaymentText › waiveLimit`; 2026-12-23, T14, audit H5).
- **Give a discount** (`discounts.give`, `DiscountPanel`): off the whole bill or one item, a
  percentage or an amount, with a reason (regular guest, sorry for the trouble, staff meal,
  manager's choice, other). It comes off before service charge and taxes; bills show it as
  "Discount (reason)". Above the role's discount limit the server refuses and a manager gives it.
  A second discount counts on what the first left, on a dish as on the bill: never more than it costs.
- **A round changed after that** (2026-12-29, API ADR-125): a dish's discount stays with the plates
  it was given on. The pad says "50% discount" (or "50% discount on 1" when more are ordered, at
  full price) and counts it in the total; when the change takes the dish off, "The discount on Dal
  Makhani comes off." The activity log names it. A discount or promo code on the whole bill isn't
  in the pad's amount, and the pad says so.
- **A dish sold out since** (2026-12-29, API ADR-126) stays when its round is changed, at its price:
  "Not available now. You can keep what was ordered, or take it off." + stops at what was ordered.
  A dish removed from the menu still comes off, and the pad names it.
- **Business customer** (`BusinessBuyer`): registered name, GSTIN or PAN and address for the tax
  invoice, set before payment.
- **Cash needs an open register:** while the cash register is closed, cash is refused
  (409 `register_closed`); the form says so and offers Open register (`cash.manage`), right under
  the amount so it's seen on a phone without scrolling (2026-12-30; after a split payment's ways,
  by Collect). Since audit
  Phase 3c it opens the drawer right there on the collect form (`cash/OpenDrawerFields`, the same
  fields as the Cash page: amount, notes, the last count), so the payment being taken isn't lost;
  cash unlocks once it's open. UPI and card still work.
- **Print receipt from the message (audit 3c):** every "collected" message (an order, a table, the
  order dialog's Collect) has **Print receipt** for the orders just paid, as the server answered.
  The printer lives in the shell (`shell/ReceiptPrints.tsx`, loaded once a collect form opens),
  so it still prints after the form has closed.
- **Fix how it was paid (audit 3c, backend ADR-073):** in Payments › an order › Payments on this
  order, a payment taken in person has **Fix how it was paid** (`PaymentFix`): the branch's ways
  as buttons, one tap saves (`PATCH …/orders/:id/payments/:seq`). Only the way changes, never
  the amount; the cash drawer follows. Shown to managers (`cash.review`), and to others for 15
  minutes after a payment (the server checks it was theirs). Refused once its drawer is closed.
  Recorded in the audit log ("Changed how ₹303 on #A105 was paid · Card → Cash").
- A seated party's booking deposit can be used against the bill: what's left of it (a balance
  across the party's bills), up to the bill.
- **Advances on Payments (2026-12-09, user's rule: "it's part of the money"):** an advance counts
  on the day it was taken, under the way the guest paid: a row "Card · booking advance ·
  Booking advance R1004 · Table 17" in Transactions (not openable), in Taken today and By payment
  method; what's left given back is a refund row ("Advance left over, given back"). The part of a
  bill it paid shows as "Card · from advance" with "Counted when the advance was taken" and isn't
  counted again (no "Booking deposit" method any more). Same in History, the day report, Excel
  and the Sales report (`historyLines.ts › moneyLines`, `usePaymentText › lineMethod`).

### Refunds

`RefundDialog` (`refunds.give`): on an order that stands, up to what is paid and not yet refunded.

- **Why:** `complaint`, `wrongItem`, `overcharged`, `goodwill`, `other`.
- **Which dishes:** required for Complaint and Wrong item, optional for the rest
  (`REFUND_NEEDS_ITEMS`), so reports can take the refund off sales by dish. Only dishes served on
  rounds not cancelled, less what earlier refunds named, can be picked.
- **How much:** what those dishes came to, everything refundable, or part of it.
- A note for the day report (≤ 200 chars).
- **How it goes back** (2026-12-23, T22, audit M4, ADR-106): staff choose. Online (only when the
  order was paid online) goes back through the payment partner (`started`); cash comes out of the
  drawer (`done`), which needs the register open; another way the branch takes in person (UPI,
  card, eSewa, Fonepay) is `done` at once and comes off that way's total at the close and in the
  reports, never the drawer. It starts on the way the guest last paid (`refundWays`; cash when
  that way isn't offered). 409 `nothing_to_refund` when nothing is refundable. Refund rows say
  what they were for ("For: 1× Butter Chicken (Full)").
- **It stays given** (2026-12-23, T21, audit M5): a later change to the bill (a dish the kitchen
  can't make, a round added to a bill paid in part, the guest's change) never asks for it again.
  What goes back then is what the change took off, so the money given back and the credit notes
  agree. The server's "paid so far" (`payment.paid`) counts it as settled.
- **A bill discounted to nothing** (2026-12-23, T21, audit M7) is settled: nothing to collect, not
  in Unpaid. While nothing was paid on it, the order's own dialog lists its discounts, each with
  Take off (`isFreeBill`); taken off, the bill is due again. Cancelling it doesn't need the
  package's refunds.

### History and invoices

- **Payment history** (`payments/history/`): quick ranges (7 days to a year) or any From–To up
  to a year, back two years, This FY and Last FY. A summary summed on the server (net taken,
  online, in person, tips, refunds, cash), then All or Refunds, every payment and refund under its
  day, 50 at a time, searchable by paid channel and method; tapping one opens its order in the
  Payments page's pop-up to look at and print (`AuditBill`, loaded on first open). Excel. A
  **Sales register** button downloads every tax invoice and credit note as CSV (days shown, This
  FY or Last FY).
- **Invoices & credit notes** (`payments/invoices/`, from Payment history): the invoices and
  credit notes issued on the days picked (31 days at most, back seven years), all or one kind,
  newest first, 50 at a time: under a longer list, how many are shown and **Show more**. View
  opens one exactly as issued (`InvoiceDoc`: seller with GSTIN or PAN, SAC and FSSAI, the Nepali
  date in Nepal, buyer, items, every charge); the first print is the original, later ones say
  "Copy of original – n", and each print is recorded. Backend only.

### Counting the drawer blind

While a cash drawer is open, staff without `cash.review` or `reports.view` (Cashier, Waiter) get the
day's money without cash, here, in Payments and on Home (backend ADR-121; the server decides:
`summary.cashHidden`). The totals say "without cash", "Cash shows after the drawer is counted and
closed" stands where the cash was, and the day report, Excel and day totals wait for the close. Every
payment still lists its amount. Days before the drawer was opened, and packages without the cash
register, show everything.

### Printing and export

- **Printing** (`usePaymentPrint` in
  [`PaymentPrint`](../src/components/admin/payments/PaymentPrint.tsx)): a bill for an order or a
  table, or the day report for the day. The bill shows the brand, branch, phone and tax
  registration number (GSTIN or PAN), bill number, date, guest, each order's items, every
  charge as the guest's bill lists them (`billRows`), the total, paid and due, and the payments
  taken; once invoiced, the invoice details. It is titled "Receipt" once paid, "Bill of supply"
  in India without tax, else "Bill". The print page has no margin (`@page { margin: 0 }`), so
  browsers leave out their own header and footer; the tab's title names a saved PDF ("Bill
  UDY-001").
- **Day report:** summary, by payment method, every payment and refund (with tip, what was left
  and why, staff, reason) and what's still to collect.
- **Excel:** payments and refunds, one row each (`paymentsExport.ts`).

## Refunds & cancellations

- **Route:** `/admin/dashboard/refunds/` (`refunds.give`, `orders.cancel` or `reports.view`).
- **Components:** [`src/components/admin/refunds/`](../src/components/admin/refunds/):
  `RefundsPage`, `OrderPicker`. Logic in [`src/lib/refundsReport.ts`](../src/lib/refundsReport.ts).
- **Endpoints:** `GET …/orders?from=&to=`, the payments, and
  `POST …/orders/:id/refunds/:seq/received`.

Behaviour:

- **Refund an order** and **Cancel an order** at the top: pick the order, then the same windows
  Orders and Payments use.
- Ranges: Today, Last 7 days, This month, Pick days.
- **Money given back** (refunds on the day they were given; in person and online), compared with
  the same number of days just before: up to the same time while today is among the days, and the
  tile says so. **Cancelled** (on the day of the order): whole orders,
  rounds, and dishes that ran out.
- **Online refunds on the way:** every one from the last 30 days that hasn't reached the guest;
  **Guest got it** marks it received; after 7 days it is marked late ("check with the bank").
- Every refund and cancellation by day, with All / Refunds / Cancellations, a search, and More
  filters (reason, who did it). A row opens its order.

## Cash register

- **Route:** `/admin/dashboard/cash/` (`cash.manage` or `cash.review`). Backend only.
- **Components:** [`src/components/admin/cash/`](../src/components/admin/cash/): `CashRegister`,
  `CashAmountField`, `CashCounter`, `CashMoveDialog`, `CloseRegisterDialog`, `CashSessionDialog`,
  `SessionRow`, `CashDayEnd` (a day), `CashReports` (History), `CashPrint` (close report, History
  print and Excel), `useWaysLabel`. Logic in [`src/lib/cashRegister.ts`](../src/lib/cashRegister.ts).
- **Endpoints:** under `/admin/branches/:branchId/cash-register`: `GET`, `POST open`,
  `POST movements`, `POST close`, `GET sessions/:id`, `POST sessions/:id/check`,
  `GET days/:day`, `POST days/:day/sign-off`, `GET report`, `PATCH limit`.

One drawer per branch. Each time it's opened and closed is named by when it was used ("2 Dec
2026 · 9:05 AM – 10:10 PM", `useDrawerName`), not "Drawer #12": the running number only shows as
a reference ("Reference no. 12" in the details, "Ref" on the printed report and in Excel). Two tabs (simplified 2026-12-01: amount first, one close screen, End of
day and Reports merged into History):

- **Today:** closed, **Open the drawer**: type the cash in it (**Count notes instead** opens the
  note-by-note counter; **Same as last close** in one tap). Open, who opened it and when (warned
  when left open from an earlier day), what should be in the drawer (reviewers only: the close
  count is blind for the rest) with **How it adds up** folded under it, **Add cash** and **Take
  cash out** (with a reason) side by side, one wide **Close drawer**, and **Cash in and out**, open
  (2026-12-04): one list, newest first, of orders paid or refunded in cash ("Order #A105 · Table 5",
  with any tip; reviewers only, a cashier counting blind sees "3 orders paid or refunded in
  cash") and the cash added or taken out by hand. The **Cash at start** row shows the opening
  balance with **Edit** (`EditFloatDialog`: the right amount, why required; then "Changed by
  Asha · was ₹200 · typo"). Each hand entry but a booking's deposit has **Edit** (the add dialog
  prefilled; then "Edited by Asha · was ₹500") and **Reverse** (the open drawer only): a dialog
  asks why (required); the entry stays, struck through with who reversed it and why, and no
  longer counts (`ReverseMoveDialog`, loaded on first use). Edit, Reverse and the opening
  balance's Edit need `cash.manage` **and** `cash.review` (ADR-067: a correction is a manager's;
  waiters open, take cash, pay in and out, and close). The printed close report
  lists the same entries. Under it, **Today so far** (`CashDayEnd` without `onBack`) once a drawer has closed
  today: did the cash match, the cash during the day, card and the other ways, today's drawers
  (all folded) and **Sign off today** (`cash.review`, once every drawer is closed).
- **Closing** (`CloseRegisterDialog`), one screen: the cash in the drawer (an amount, or notes),
  the other ways' totals folded under it (optional, named by the branch's methods: "Card and UPI",
  "Card and Fonepay", via `useWaysLabel`), then **Check my count**. A match closes at once; a
  difference shows short or extra and needs what happened (or Count again); each count refused
  this way is in the audit log as typed, even if the dialog is then closed (2026-12-23, T24,
  ADR-108: "Counted the cash drawer wrong at closing"). Card and the other ways include bookings'
  advances taken or given back by them while the drawer was open. Once closed, the
  dialog says how it came out with **Print close report** (Z-report: how it adds up, counted,
  difference, what happened, card and the other ways, cash added/taken out, notes counted,
  cashier and manager signatures; `CashPrint` › `useCashPrint`) and **Done**. A closed drawer's
  details print it too.
- **History** (`CashReports`), a report: one filter (From / To; Last 7 / Last 30 days chips;
  **Allowed difference** for reviewers), four figures (total short, total extra, days with a
  difference, drawers to check: that one opens the drawers to check), then a **Days | Drawers**
  switch, both for the same dates. **Days:** a table (date, drawers, should be, counted, result,
  status); a row opens the day in full (`CashDayEnd` with `onBack`: status, did the cash match,
  card and the other ways, its drawers, **Sign off the day**), and back keeps the view.
  **Drawers:** every drawer closed in the dates (`report.sessions`), with a **Cashier** picker (that
  person's drawers, short, extra and net on one line) and **Only drawers to check**; a row opens
  the drawer (Mark as checked). On phones the rows are cards. **Excel** (Summary, Days, Drawers,
  Cashiers; amounts as numbers: `useCashExport`) and **Print** (the print dialog also saves a PDF)
  for the dates.

Cash payments and cash refunds need the drawer open (see [Collecting](#collecting)), where the
package has the **Cash register** feature (`cashRegister`, 2026-12-02: not in Basic; the platform
owner can tick it for any client). Without it the page, its menu link and the `cash.*`
permissions are hidden, and Collect takes cash with no drawer.

### Petty cash

**Take cash out › Bought something** asks what it bought: an expense category (what this drawer pays
for most first) or **Food for the kitchen**. A category makes an expense paid from the drawer, today,
in the same step (`CashMoveDialog`, backend ADR-122), so it counts in Profit & loss and nobody types
it again; who was paid and a note are optional. For everyone who runs the drawer; they see only the
names, and a manager corrects or cancels it in Expenses. Where stock counts the food, food stays cash
taken out and the dialog says to add it in Purchases; without Inventory it's an expense (Food). A
package without Expenses keeps **Bought supplies**, cash taken out only.

## Expenses

What the restaurant pays for besides stock: rent, electricity, salaries, repairs. Sidebar **Money ›
Expenses** (`expenses.manage`: Admin and Manager by default), where the package has the **Expenses**
feature (`expenses`). Backend only.

- **Route:** `/admin/dashboard/expenses/`, with `?from=&to=` (this month without; a Nepali month where
  the branch shows the Nepali calendar). Components:
  [`src/components/admin/expenses/`](../src/components/admin/expenses/). Rules of the form and the
  months: [`src/lib/expenses.ts`](../src/lib/expenses.ts). Wording: `common › adminExpenses`.
- **The page:** This month, Last month, any From–To (up to a year, two years back) and the financial years, all within the package's History days (so is the day of a new expense; Last month shows only when all of it can be seen); what was spent, by category and by how it was paid (a tap narrows everything to it, totals
  too); then the expenses under their day. **Excel** (Summary, Expenses, Cancelled; every expense)
  and **Print** (what the page has read; the totals are always whole).
- **Adding** (`ExpenseFormDialog`): how much (paisa too), what for, how it was paid, the day (today, or
  up to a year back), paid to, one photo of the bill; its number, the tax on it and a note under
  "more". Where the package has stock, the form says food goes in Purchases. Sent with an entry id,
  so a retry records it once.
- **Last month's costs again** (2026-12-24, `RepeatCard`, `RepeatDialog`; rules in
  [`src/lib/repeatExpenses.ts`](../src/lib/repeatExpenses.ts)): while the page shows one month (this
  one so far, or a past one whole), a card names what the month before had and this one doesn't:
  "Paid in Mangsir, not yet in Poush: Salaries, Rent and Electricity". **Add them** lists each with
  that month's amount, way and day of the month (never after today). Staff tick what was paid and
  change what differs; nothing is recorded without a tick.
  - **Already there** goes by category and who was paid, however the name is typed; without a name, by
    the closest amount. A category paid once is there once it has anything. One that may be the same
    under another name is pointed out on its row.
  - **Bought often** (gas, milk: on more than two days that month) doesn't bring up the card, and
    waits behind a button in the list.
  - **Cash from the drawer** is for today, out of the drawer open now, and the list says how much; in
    a past month it starts as other cash.
  - **Not copied:** the bill's number and photo, and the note ("Mangsir rent"), which one tap brings
    back. The tax keeps its share of a changed amount.
  - **Saving** adds each as its own expense, one after another. One refused stays with why, and saving
    again sends only what's left, as the same entries.
  - **Hide** puts the card away for that month on this device. It isn't there either when the month
    before isn't all within the package's History days, or the month shown began over a year ago.
- **Cash from the drawer** (offered with the Cash register feature): takes the cash out of the open
  drawer in the same step, in whole amounts; with the drawer closed it's refused. The cash register
  lists it as "Expense" with **See expenses** and no Edit or Reverse: it changes with the expense.
- **Correcting and cancelling** (`ExpenseDetailsDialog`): while the drawer is open it follows; once it
  closed, the amount and the way are locked. Cancelling asks why: the expense stays, crossed out, and
  leaves every total; its cash goes back only into a drawer still open. Nothing is deleted, and every
  step is in the activity log.
- **Categories** (`CategoriesDialog`): twelve to start with, shared by the restaurant's branches; add,
  rename, hide.
- **Photos** are deleted after the restaurant's time for keeping proof photos (90 days unless changed).
- **[Profit & loss](#profit--loss)** counts each one on its day, under its category.

## Reports

Every report in one place (2026-12-25, called All reports until 2026-12-30), so nobody has to know
which page keeps which: **Reports** in the menu, the only item for them. The reports with a page of
their own (Sales, Profit & loss, Kitchen report, Activity log) have an arrow back to it.

- **Route:** `/admin/dashboard/reports/`. **Component:**
  [`ReportsHub`](../src/components/admin/reports/ReportsHub.tsx). Wording in
  `common › adminReports`. It reads nothing from the server.
- **Groups:** Sales and money (Sales, Profit & loss, Payment history, Invoices & credit notes, Cash
  register, Expenses, Refunds & cancellations, Order history), Kitchen (Kitchen report, Wastage),
  Stock (Every stock change, Where stock went, Stock charts, Deliveries), Staff (Attendance, Request
  history, Activity log) and Bookings (Reservation history).
- **Only links:** each report keeps its own page, address and rules, and is still where it was
  (Payments › History, Stock › Reports…).
- **Who sees what:** each report shows to staff its own page opens for, where the package has it
  (`reportsFor` in [`src/lib/reports.ts`](../src/lib/reports.ts)); a group with none is left out.
  Waiters and the kitchen don't have the page: their pages keep their own History.
- **A new report:** one entry in `REPORTS`, and its name and line in `adminReports.items`.
- Nobody starts on this page: `landingFor` and `adminHomeFor` go to a page of their own.

## Sales report

The manager's report: **Reports › Sales**, also from Home's Taken today (`reports.view`). Backend only.

- **Route:** `/admin/dashboard/sales/` with `?from=&to=` (the last 7 days without) and
  `?view=branches` for every branch side by side (`salesPath`).
- **Components:** [`src/components/admin/sales/`](../src/components/admin/sales/):
  `SalesReportPage`, `ReportSections` (the report's body), `KpiTiles`, `ColumnChart`, `MeterList`, `DishRanking`, `MoneyStatement`,
  `BranchComparison`, `useSalesExport`, `useSalesPdf`. Logic in
  [`src/lib/salesReport.ts`](../src/lib/salesReport.ts) (presets, buckets, day parts, ticks) and
  [`src/lib/salesExport.ts`](../src/lib/salesExport.ts) (the workbook). Wording in
  `common › adminSales`.
- **Endpoints:** `GET /admin/branches/:branchId/reports/sales?from=&to=` and
  `GET …/reports/sales/branches?from=&to=`.

How it counts:

- A sale counts on the day the order was placed (branch time); money (payments, refunds) on the
  day it moved.
- Cancelled orders are left out of sales and named on one line ("3 cancelled (₹1,200), not
  counted in sales").
- Refunds means refunds staff gave (complaint, wrong item, goodwill…), not cancellations.
- Up to 366 days at a time, back 730 days (`SALES_LIMITS`).

The page, top to bottom:

- **Presets:** Today, Yesterday, Last 7 days, Last 30 days, This month, Last month, This FY and
  Last FY (when the branch has fiscal years, Nepal's converted from Bikram Sambat), Pick dates.
- **Showing** and **Compared with** boxes: the days picked, and the same number of days just
  before. An ⓘ explains that Compared with is picked for you, only for the ▲ up / ▼ down on each
  figure.
- **Up to the same time:** while today is among the days, the days before stop at the same time of
  day, and the page, print and Excel say so ("the previous day, up to 2:00 PM"). Side by side, each
  branch goes by its own clock (`useSpanBefore`; API ADR-117). Finished days compare whole.
- **KPI tiles**, each with its change: Net sales (after discounts, before VAT and service
  charge), Orders (not counting cancelled), Average bill (VAT included), Discounts (offers, promo
  codes, staff discounts), Refunds (by staff; more is shown as bad news).
- **Sales by day:** net sales per day, with the average, best and quietest day; weeks after 45
  days and months after 190 (`grainOf`). Tap a column to open that day (or week, or month) on its
  own.
- **Busiest hours** by net sales, the peak named, and **Through the day**: morning, lunch,
  afternoon, dinner, late night (`DAY_PARTS`).
- **By order type** (dine-in, takeaway, delivery) and **By payment method** (money received,
  with what was refunded).
- **Best sellers:** rank by sales or quantity, top 10, "Show all"; **Sold least**: dishes on the
  menu that sold least or not at all (with "Added …" for new dishes). **Categories** by sales.
- **Insights** (advanced report, 2026-12-03; `SalesInsights`): **Staff performance** (a card per
  person: orders taken, sales, average bill, collected, tips, discounts and refunds given,
  cancellations; the guests' own QR/online orders last); **Busiest times** (weekday × hour grid
  shaded by sales, the peak named, a square opens its numbers); **Cancellations** (by reason, by
  who, dishes that couldn't be made, food cooked then cancelled); **Profit per dish** (with
  Inventory: what the kitchen really used, at that day's cost, against menu-price sales; food
  cost % against the branch's target, dishes by best or lowest margin, portions not costed yet,
  dishes without a recipe).
- **Money summary** (`MoneyStatement`), to the paisa for the accountant: dishes at menu prices,
  offers, promo codes, staff discounts, net sales, service charge, each tax, delivery fees, round
  off, other adjustments, total billed; then money in: payments received, refunds by reason, net
  received, and what was left off bills. **Refunds by dish**, with "Not linked to a dish" for
  goodwill, overcharged and older refunds. A **Sales register** button downloads the tax
  invoices and credit notes for the days as CSV.
- **All branches** (shown only to staff who see reports at more than one branch): each branch in
  its own currency against the period before (net sales, orders, average bill, best seller), with
  **Open report**. Amounts in different currencies are never added together.
- **Excel:** a multi-sheet workbook (report, summary, by day with the Nepali date, by hour, order
  types, payment methods, dishes, categories, money summary, then staff, busiest times,
  cancellations and profit per dish when the report has them, and branches when compared).
- **PDF:** one click, the report drawn at A4 width and laid on A4 pages with page numbers
  (jsPDF). **Print:** the browser's print of the same sheet.

## Inventory

- **Route:** `/admin/dashboard/inventory/` (any `inventory.*` permission). Backend only, and
  only while inventory is on for the restaurant (Settings › Modules).
- **Components:** [`src/components/admin/inventory/`](../src/components/admin/inventory/):
  `Inventory`, `TodayTab`, `StockTab`, `RecipesTab`, `UsageTab`, `LedgerTab`, `DashboardTab`,
  `IngredientsTab`, `CountsTab`, `TransfersTab`, the dialogs, and `setup/` (Get started). Logic in
  [`src/lib/inventory.ts`](../src/lib/inventory.ts), `inventorySetup.ts`,
  `inventoryPlanning.ts`, `inventoryWeek.ts` and `recipeTemplates.ts`.

Rules (server side): stock is used when the kitchen starts cooking, and put back on the
kitchen's undo; a dish goes sold out by itself when an ingredient reaches zero; stock may go below
zero, so service is never blocked; costs are a weighted average. Costs and values show only to
`inventory.manage` or `reports.view`.

Tabs:

- **Get started** (first screen while nothing is tracked): tick ingredients from a ready list
  or add your own, starting amounts, recipes (warn levels set themselves: see Stock).
- **Today:** what needs someone now (out, past its date, running low, running out soon,
  ingredients that cost more than before, dishes stock can't make and what's short, today's few items to count, orders the kitchen never started with Mark all as made), four daily jobs (Stock arrived, Record wastage, Count
  stock, Correct a number) and this week in three numbers, with a WhatsApp share. Record wastage
  takes up to five photos of what's thrown away (optional), shown on the ledger's wastage rows
  and kept like proof photos (Settings › Proof photos).
- **Stock:** Stock list (every item by category with level bars, filters with counts and days
  left; an item opens its amount, worth, recent changes, expiry batches and settings),
  Ingredients, Stock counts (blind counts a manager applies, each item compared with the stock
  when it was counted; today's few items go in by themselves; printable count sheet) and Other
  branches (transfers: send, then the receiver confirms). **Apply count** with a big difference and
  no reason opens the list on those items and names them (2026-12-25).
- **Recipes:** what each dish uses (per size, add-on and choice), food cost against a goal,
  templates for common dishes (Nepali ones for branches in Nepal), "Price went up" tags, and
  **When stock runs out**: hide the dish, keep it and warn on Today, or nothing.
- **Links:** `?tab=` opens a tab (`stockTabPath`); `?tab=reports&report=&from=&to=` a report on those days
  (`stockReportPath`), up to 92 at a time.
- **Reports:** Wastage, Every stock change (the ledger, CSV), Where stock went (usage: actual
  against recipes, wastage, missing; food cost), Charts (the dashboard: stock value, wastage by
  reason, most used, price moves; every branch side by side for admins of several). Each figure
  of Where stock went and Charts has an ⓘ with one plain sentence on what it is
  (`adminInventory.tips`; the bubble moves to stay on a phone's screen).

**Saves don't wait for the lists** (2026-12-25): a window (wastage, a correction, starting amounts,
a delivery, a transfer, a batch made) closes, and **Next** in a count goes on, as soon as the server
has it; the lists load again behind it. What stays on screen with its button (a write-off, a batch
edited) still waits, so it can't be pressed on old numbers.

**Inventory Basic and Advanced** (2026-12-14, package feature `inventoryAdvanced`, part of
`inventory`): Basic keeps the daily work (items, opening stock, warn levels, wastage, corrections,
today's few items and chosen-item counts, suppliers, orders, deliveries, recipes and plate costs,
sold-out modes, wastage and the ledger). Advanced adds expiry dates and batches, prepared items
(Made here), sending transfers, counting everything or a category, order approvals and their
settings, purchase returns, price-rise alerts, the food cost goal, Where stock went, Charts,
CSV exports and adding a supplier to other branches. Without it those are hidden (and refused by the server); what was kept stays: items
already tracking expiry or made here keep working (no date needed), stock on its way from
another branch still arrives (Other branches opens from Today), returns and counts stay
readable, and no order waits for approval (one left waiting can be sent).

Batches and expiry: items with "Track expiry dates" take an expiry on every delivery; expired
batches are written off with one tap, never automatically.

## Purchasing

- **Route:** `/admin/dashboard/purchasing/` (`purchase.view`, `.manage`, `.approve`, `.receive` or
  `.pay`); `?tab=payments` opens on Payments, `?tab=receipts&from=&to=` on those days' deliveries
  (`deliveriesPath`, up to 92 days). Backend only, and only while inventory is on.
- **Components:** [`src/components/admin/purchasing/`](../src/components/admin/purchasing/):
  `Purchasing`, `TodayTab`, `OrdersTab`, `OrderEditor`, `OrderDialog`, `ReceiptsTab`,
  `ReceiveDialog`, `ReceiptDialog`, `AcceptPriceButton`, `PriceNote`, `SuppliersTab`,
  `SupplierDialog`, `SettingsDialog`, `OrderPrint`, `useSendOrder`, `PaymentsTab`,
  `SupplierAccountDialog`, `PaySupplierDialog`, `AccountForms`, `usePaymentsExcel`. Logic in [`src/lib/purchasingFlow.ts`](../src/lib/purchasingFlow.ts),
  [`src/lib/purchasingToday.ts`](../src/lib/purchasingToday.ts) and
  [`src/lib/supplierPayments.ts`](../src/lib/supplierPayments.ts).

Tabs:

- **Today:** until buying is set up, four steps (ingredients in Inventory, a supplier, what they
  sell, a first order). Then cards: running low by supplier (one tap makes the order with quantities
  filled in), to approve, to send, arriving today, late, or sent without a day (Receive; "no day
  set", after the dated ones, since 2026-12-25), delivered prices to check, bills to pay (late or
  within a week). "All caught up" when nothing waits.
- **Orders:** every order as a card with its progress (placed, sent, arrived) and one next step:
  Approve, **Send on WhatsApp** (which also marks it sent), Receive. Views: to do, on the way,
  done, all; search. A new order shows the supplier's items with stock, last price and a suggested
  quantity, with what's low already filled in (what's on order counts, so nothing is ordered
  twice); "New supplier" and "New ingredient" add one on the spot. **Print** lays the order out on
  A4 (prices only for staff who see them).
- **Deliveries:** receiving starts from the order as a checklist, every item ticked as ordered: pick
  the order, then Save. Only differences are typed (more than ordered is pointed out), and the bill
  photo is one tap. The orders are read afresh each time (`useOrdersToReceive`): until they're in
  the window says it's looking, and offers Try again when they can't be read, so "No orders are on
  the way" is only said when it's true (2026-12-25). Delivered prices to look at first, then
  deliveries with badges (price to confirm, refused, returned, bill photo), then **returns** to
  suppliers. The kitchen receives deliveries too (`purchase.receive`), without prices: ordered items
  take the order's prices, anything else waits for a manager.
- **Prices to check** (Today and Deliveries, `purchase.manage`; 2026-12-29, API ADR-129): prices to
  confirm, and those further above the expected one than the branch's price warning.
  - **Accept price** (`AcceptPriceButton`, on the row and in the delivery) says a raised one is right:
    one tap, with Undo, and no amount changes. Corrected by someone just before, it isn't accepted
    and the list shows the new price. A double tap accepts one: the next item has then just moved up
    under the finger (`DOUBLE_TAP_MS` from the server's answer).
  - A price typed from the bill by someone who buys isn't asked about again: while they type,
    `PriceNote` says how far above the expected one it is. From double on it's asked about all the
    same, as that's often a typing mistake.
  - The delivery keeps "Up from … · accepted by …, and when", and its badge "Price went up" turns
    from red to blue. An item ordered without a price has nothing to compare with.
- **Suppliers:** cards with call and WhatsApp; Details and What they sell (searchable, pack,
  price, preferred supplier). With Inventory Advanced, Details has **Add to other branches**
  (`CopySupplierDialog`): tick branches in the same currency where you manage buying; the
  supplier goes there with what they sell at the same prices (one of the same name there keeps
  its details and gets what's missing). Not shown when no branch qualifies.
- **Payments** (`purchase.pay`: Admin and Manager by default): what each supplier is owed.
  - **Starting:** a card says what it does and asks from which day (today by default, up to a year
    back). Deliveries since are bills to pay; earlier ones count as paid, and what was still owed
    then is typed on the supplier ("Owed from before"). The day can change until the first payment.
  - **The tab:** to pay, late, due in 7 days and paid ahead; then the suppliers, late ones first,
    with what was bought and paid this or last month. **Excel** has the suppliers as they stand now
    and the payments of that month.
  - **A supplier:** the open bills and everything so far (deliveries, returns, payments). A bill opens
    its delivery, where **Bill details** takes the paper's total (tax, transport, rounding), the day
    to pay, number and date; stock keeps the items' prices. Receiving a delivery asks for the
    total and day too, once started.
  - **Paying:** tick bills (their sum fills the amount) or type an amount, which pays the oldest
    first; how, the day, a cheque's number, a note. More than what's owed is saved only once ticked
    as meant; it comes off the next bill. Cash from the drawer needs it open, and the register shows
    "Supplier payment" with no Edit or Reverse.
  - A wrong payment is **cancelled** with why, never changed: it stays in the list, crossed out.
- **Settings** (from the page head, `purchase.approve`): whether orders need approval (off by
  default; every order, or those above an amount) and how far above the expected price a
  delivered one is flagged.

## Profit & loss

What the branch earned, what food and running costs took, and what was left (2026-12-24,
restaurant-backend › ADR-115). **Reports › Profit & loss** (`profit.view`: the owner's Admin
role only, until it's ticked for another role), where the package has **Expenses**. Backend only.

- **Route:** `/admin/dashboard/profit-loss/` with `?from=&to=` (last month without) and
  `&food=used|bought` (`profitLossPath`).
- **Components:** [`src/components/admin/profitLoss/`](../src/components/admin/profitLoss/):
  `ProfitLossPage` (days, compare, Excel, PDF, print), `ProfitLossReport` (the tiles, the statement,
  the checks and how it's counted; the same on paper), `useProfitLossText` (words and links),
  `useProfitLossExport` (the workbook). Rules in [`src/lib/profitLoss.ts`](../src/lib/profitLoss.ts):
  months, the statement's lines, the checks. Wording in `common › adminProfitLoss`.
- **Endpoint:** `GET /admin/branches/:branchId/reports/profit-loss?from=&to=&food=`, asked twice: the
  days, then the months before counted the same way.
- **Days:** Last month, This month, This FY, Last FY or Pick dates, with arrows to the month before and
  after; Nepali months where the branch uses them. Whole months are compared with as many before; days
  that run up to today aren't, as rent and salaries may not be in, and the page says so.
- **The statement:** income to its total, food cost to gross profit, running costs by category, then
  net profit or **Net loss**, each with its share of income and the months before. A line that was
  nothing both times is left out. A line opens the page it comes from on the same days, where staff may
  open that page and it can show those days (stock, deliveries and bookings: 92 at a time, a year back).
- **Food** is counted as used or as bought; the page picks by how much of the sales recipes cover, says
  which it is, and one tap shows the other.
- **No profit without costs:** until food and running costs both have something recorded, it says "No
  figure yet" and what to record.
- **Check these first** (`profitChecks`): only what applies, each with a link to the page that fixes it:
  nothing recorded for a cost, only small costs paid from the drawer, a month still running, a cost the month before had, food cost under half
  the branch's target, deliveries without a price, dishes without a recipe and ingredients without a
  cost (food used), cash paid out by hand, unpaid bills, the drawer's difference.
- **On paper:** print and PDF as in Sales, the statement on one page when it fits and cut only between
  rows (`data-pdf-rows`, `layoutPages`' `cuts`). Excel has the amounts as numbers.

## Kitchen report

How the kitchen did, for managers (`reports.view`, plan feature `kitchenActivity`), on one page
since 2026-12-25 (Kitchen times until then, at the same address):

- **Times by day** (the page as it opens; 2026-12-17, ADR-091): how long the kitchen took on any
  days. Backend only.
- **Today so far** (`?view=today`): the kitchen's own [Activity](#kitchen-workspace) page, live
  (`KitchenDay`), so a manager doesn't need the kitchen's screens for it.
- **Wastage**, for staff who see it: Stock › Reports › Wastage in one tap.

Times by day:

- **Route:** `/admin/dashboard/kitchen-times/` with `?from=&to=` (the last 7 days without) and
  `&station=<id>`.
- **Components:** [`src/components/admin/kitchenTimes/`](../src/components/admin/kitchenTimes/):
  `KitchenTimesPage` (the views, days, station) and `KitchenTimesReport` (the sections), with the
  Sales report's presets, charts and styles. Logic in [`src/lib/kitchenReport.ts`](../src/lib/kitchenReport.ts).
  Wording in `common › adminKitchenTimes`.
- **Endpoint:** `GET /admin/branches/:branchId/reports/kitchen?from=&to=&station=`.
- **Headline**, each against the days just before (with today, up to the same time, as Sales): order
  to ready (and within how long 9 in 10 were), wait to start, cooking, late tickets (share, and by how long), tickets.
- **By day** (weeks after 45 days, months after 190; tap one to open it), **busiest hours** by
  tickets, **by station** (with preparation stations) and the **slowest dishes** beside the menu's
  prep time.
- **What counts:** a ticket is one round, on the day it was ordered. Late is what the board showed
  as late. Tickets never marked ready (or more than 4 hours after) are named on the page and left
  out of the times, as are cancelled ones. A takeaway for a later slot counts only for late tickets
  and cooking.

## Activity log

- **Route:** `/admin/dashboard/audit/` (`audit.view`: admins; managers only when an owner adds it
  to their role). Backend only.
- **Component:** [`src/components/admin/audit/`](../src/components/admin/audit/): `AuditLog`,
  `useAuditText`, `settingsChanges` (a settings change field by field), `AuditBill` (View bill).
- **Endpoints:** `GET /admin/branches/:branchId/audit` and `…/audit/export.csv`.

Who did what at the branch, newest first: cancellations, refunds, discounts, write-offs, prices,
settings, staff and roles, sign-ins, invoices, expenses, supplier
payments. Filter by days (today without any; up to 92, back
seven years), area (Orders & bills, Tables, Invoices, Cash drawer, Expenses, Supplier payments,
Menu prices, Settings, Staff & roles) and person. Each entry is a sentence with why and the particulars, linking to its table.
100 at a time; the filtered days download as CSV. Entries can't be changed.

- **View bill:** an entry about an order (refunds, discounts, cancellations, left-off amounts,
  invoices) has View bill. The order is read only then (`GET …/orders/:id`, `useBranchOrder`) and
  opens in the Payments page's order pop-up (`PaymentOrderDialog`, without Collect and Refund):
  items, bill, every payment and refund, Print. The pop-up's code downloads the first time.
- **Settings changes:** each field that changed, in plain words, before → after ("Tax & bill ›
  Service charge: 5% → 10%", "Opening hours › Dine-in › Monday: 11:00–23:00 → Closed", "Delivery
  zones › Sector 18: Added"); five at a time, then Show all. The server records every changed
  section in full (the Wi-Fi password only as changed). Older entries recorded only some
  sections, so they may list fewer details.
- **Table moves:** the Move screen asks why (Guest asked, More people came, Too hot, cold or
  noisy, Table needed for a booking, Other) and takes a note; the entry shows both and the
  orders that moved. Moves made before this have no reason.

## QR codes

- **Route:** `/admin/dashboard/tables/qr/` (`tables.manage`); one table's card is also available
  from its page (`tables.qr` or `tables.manage`).
- **Components:** [`src/components/admin/tables/qr/`](../src/components/admin/tables/qr/):
  `TableQrCodes`, `QrCard`, `PrintSheet`, `TableQrDialog`, `useQrDownload`, `useOrigin`. Link
  logic in [`src/lib/tableQr.ts`](../src/lib/tableQr.ts).
- **Endpoints:** `GET /admin/branches/:branchId/tables/qr-codes`; one table's
  `GET …/tables/:table/qr`. New codes: `POST` either (backend only, `tables.manage`).

Behaviour:

- Cards by area; select some or all and print on A4, two cards across. Each card shows the
  restaurant, the table number, the QR code (SVG), "Scan to order & pay", and area and branch.
- Download one code as a PNG (`table-5-qr.png`).
- The server returns a relative `path` (`/?branch=<id>&table=<n>&qr=<token>`); the page prefixes
  the site's own origin, so codes printed from the live site open it.
- The backend signs the token and refuses a dine-in scan with a wrong one (403 `qr_invalid`).
  The mock token (`t<n>.<hash>`, `mockQrToken`) is deterministic and unsigned.
- **New code** on each card and **New codes for all tables** beside the selection (backend only,
  `tables.manage`; `NewQrDialog` asks first): the printed code stops working at once (ADR-067),
  for a code that was copied or photographed. The toast says to print and replace it; the
  activity log records it (`table.qrRenewed`). A floor-plan save keeps a table's new code.

## Kitchen workspace

A separate full-width workspace for the kitchen display, using the same staff sign-in and
selected branch as the admin dashboard.

- **Routes:** `/admin/kitchen-dashboard/` (board; `?station=<id>` sets this screen's station: a
  preparation station with `prepStations`, else a menu category), `print-desk/` (backend only),
  `stock/`, `activity/`; navigation in [`src/lib/kitchenNav.ts`](../src/lib/kitchenNav.ts).
- **Shell:** [`KitchenShell`](../src/components/kitchen/shell/KitchenShell.tsx) wraps the pages in
  `WorkspaceGate` (same guard and `AdminWorkspace` as the admin shell), in the device's theme,
  then [`KitchenBar`](../src/components/kitchen/shell/KitchenBar.tsx): brand, branch and its
  status control (so the kitchen can pause ordering), the kitchen pages, a link back to the admin
  dashboard, local time, the shift button (`KitchenShift`: shift in and out, the week's rota),
  the new-ticket sound on or off, Screen settings, full screen (`useFullscreen`) and the account
  menu. The bar keeps the branch's events open (`useBranchEvents`, see
  [Live updates and polling](#live-updates-and-polling)).
- **Stays signed in:** the kitchen has no idle sign-out, and while a kitchen page is open and on
  screen it keeps the device's sign-in in use (`useKitchenKeepAlive`).
- **Theme:** light or dark, dark by default (less glare at the pass), chosen per device in Screen
  settings (`useKitchenTheme`, localStorage `olive.kitchen-theme.v1`, synced across tabs). The
  colours are tokens in [`kitchenTheme.module.css`](../src/components/kitchen/kitchenTheme.module.css)
  (`.light`, `.dark`); dialogs opened from the kitchen take the same class.
- **Data:** no kitchen data of its own.
  [`useKitchenTickets`](../src/components/kitchen/useKitchenTickets.ts) reads
  `GET /admin/branches/:branchId/orders` (polled every 15 s, 60 s while events are connected) and
  the branch menu for stations (a dish's category) and prep times.

### Screen settings

[`KitchenSettingsDialog`](../src/components/kitchen/shell/KitchenSettingsDialog.tsx): each
kitchen screen keeps its own (a wall screen and a station tablet differ), in localStorage
`olive.kitchen-prefs.v1` ([`useKitchenPrefs`](../src/components/kitchen/shell/useKitchenPrefs.ts)).
It also lists the keyboard and bump-bar keys.

| Pref        | Default | Effect                                                                  |
| ----------- | ------- | ----------------------------------------------------------------------- |
| `sound`     | on      | A chime when a ticket comes in (with a test button)                     |
| `reminders` | on      | A softer chime every minute while a ticket has waited in New over 2 min |
| `awake`     | on      | Keeps the screen from dimming (Screen Wake Lock, `useWakeLock`)         |
| `textSize`  | medium  | Tickets scaled 0.9 / 1 / 1.15 / 1.3 (`TEXT_SCALE`)                      |
| `autoPrint` | off     | Prints each new ticket as a KOT                                         |
| `station`   | `all`   | The station this screen shows (see below), or `pass`                    |

The chimes are made in the browser ([`kitchenSound.ts`](../src/components/kitchen/shell/kitchenSound.ts),
Web Audio, no sound file). Browsers allow sound only after a touch, so the audio context resumes
on the first tap anywhere (`useSoundUnlock`). The wake lock is asked for again when the tab comes
back. A station gone from the menu shows everything.

### Board

- **Component:** [`src/components/kitchen/board/`](../src/components/kitchen/board/):
  `KitchenBoard`, `TicketCard`, `TicketItem`, `TicketTimer`, `BoardStats`, `AllDayList`,
  `KitchenMessageDialog`, `CantMakeDialog`, `KotPrint`, `useTicketActions`, `useBoardKeyboard`,
  `useConnection`, `useWaitingReminder`. Logic in
  [`src/lib/kitchenBoard.ts`](../src/lib/kitchenBoard.ts).
- **Endpoints:** `PATCH /admin/branches/:branchId/orders/:id/rounds/:round/status` with
  `{ status, back? }`; `PATCH …/rounds/:round/items/:position/plated`;
  `POST …/orders/:id/messages`.

Rules:

- Every round of every order today is a ticket (`kitchenTickets`); an order without rounds is one
  round. Three lanes: New, Cooking, Ready. From 1024px they are three **equal fixed columns**, each
  scrolling on its own, so a busy lane never squeezes the others. Below 1024px there are two tabs
  (2026-12-25, `NARROW_LANES`): **New & cooking**, one list, so a ticket keeps its place when it's
  started (each says New or Cooking, and the tab how many are new), and **Ready**. In each lane
  (`laneTickets`): a ticket just cancelled first (it stays where the kitchen last saw it for 5
  minutes, `CANCELLED_SHOW_MS`), then rush orders, then the rest oldest first.
- Due time (`ticketDueAt`): takeaway at its pickup time; delivery within the branch's delivery
  `prepMinutes`, or the slowest dish's prep time if longer; dine-in when its slowest dish is done
  (the menu's `prepTime`, read by `prepMinutes` in [`src/lib/prepTime.ts`](../src/lib/prepTime.ts):
  a range's longest), `DINE_IN_TARGET_MINUTES` (18) when no dish says. A takeaway for a later
  slot is marked scheduled until `prepMinutes` before it (`isScheduled`).
- Urgency (`ticketUrgency`): late in red, due soon in amber; a ready ticket waiting more than
  `READY_WAIT_MINUTES` (5) is late.
- Start cooking and Mark ready (Hand to rider for delivery) update optimistically
  (`withKitchenStep`) and offer **Undo** in a toast for a few seconds. A ready ticket has
  **Recall** back to Cooking. Both send `back: true`. Steps are idempotent and keep the first
  person who marked them. Guest tracking and the waiters' Ready to serve follow. A second step
  forward on the same ticket within 0.7 seconds is a double tap, and ignored (`DOUBLE_TAP_MS`): on a
  tablet Mark ready takes the place of Start cooking.
- **Offline tap queue** ([`src/lib/kitchenOutbox.ts`](../src/lib/kitchenOutbox.ts),
  [`useKitchenOutbox`](../src/components/kitchen/useKitchenOutbox.ts)): every kitchen tap (a step,
  a recall, a plated tick) goes into a queue kept on the device and shows on the board at once.
  Taps are sent in order, one at a time, and retried every few seconds and as soon as the device
  is back online, surviving a reload. A banner says how many are waiting to send. A tap the
  server refuses (the order was cancelled or served meanwhile) is dropped with a message; taps over
  2 hours old are dropped too. Sending one twice does no harm.
- **Plated ticks:** tapping an item ticks it off; saved on the order (`useSetPlated`), so every
  kitchen screen shows it.
- **Stations and the pass:** a screen set to one station lists only its dishes (others are
  counted) and offers **My dishes done**, which ticks that station's dishes on the ticket as
  plated ("Your dishes are done – waiting on other stations"). A screen set to **Pass** shows
  whole tickets with each station's progress (`stationProgress`, "2/3") and "All dishes done –
  ready for the pass"; the pass still marks the ticket ready by hand.
- **Preparation stations** (plan feature `prepStations`, backend only): the stations are the
  branch's own (Kitchen, Bar, Coffee counter…, Settings › Kitchen stations) and each item goes to
  the one the server stamped on it (`item.station`, none = the main kitchen). A screen set to a
  station shows each ticket in the lane of **its part** (`ticketAtStation`, from
  `round.stations`), lists only its dishes ("+1 item at another station"), and Start / Ready step
  only its part (`station` in the kitchen step, through the outbox); the round's status follows
  the parts on the server. It chimes and auto-prints only for tickets with its dishes, and the
  KOT holds only those. On **All stations** a round still being made at more than one station
  shows a card per station (`ticketsByStation`, key `A105:2@bar`), each in its own part's lane
  with its own dishes, ticket number and Start / Ready (so the Bar's drinks stay in New while the
  Kitchen cooks); once every part is ready it's one card again. The Pass keeps whole tickets.
  Without the feature, stations are menu categories as above.
  Someone given stations in Settings › Staff (`branch.stations` from `GET /admin/branches`,
  `restricted` in `useKitchenTickets`) picks only among those: no All stations or Pass, and a
  saved or `?station=` station not theirs opens their first one. The server refuses the rest (403
  `forbidden`, `reason: 'station'`). A change by the owner reaches an open screen when the branch
  list is next read (sign-in, a reload, coming back to the tab).
- **Can't make an item** (`CantMakeDialog`): how many, and whether the dish goes off the menu too
  (on to start with). It comes off the guest's bill and the waiters are told; or the whole order is
  cancelled as out of stock.
- **Rush:** a waiter marks an order rush from its Orders popup (`useSetRush`); the ticket is
  flagged and goes first in its lane.
- **Message the waiters** (`KitchenMessageDialog`, `useSendKitchenMessage`): running late, an
  item unavailable or a question, with an optional note (80 characters). It lands on the
  Requests board and the home queue as a `kitchen` request.
- **Large ticket:** a ticket opens large in a dialog from its place in the header, with its
  buttons and Print.
- **KOT print** ([`KotPrint`](../src/components/kitchen/board/KotPrint.tsx), `useKotPrint`):
  kitchen order tickets 80 mm wide, black on white, one after another with a cut between; where
  it goes, the token and quantities large; no prices. No page margin, so the browser adds no
  header or footer. From a ticket's Print, the `P` key, or every new ticket with `autoPrint`.
- **Station tickets** (2026-12-07, `lib/kitchenBoard.ts › slipsFor / changeSlips /
ticketLabels`): each slip is one station's dishes, headed by the station ("Bar order") and its
  number as the station calls it ("BOT 11"; one kitchen: "Kitchen order", "KOT 23"), from
  `round.tickets` and the station's ticket name. A station's screen prints its own; **All
  stations** or the **Pass** prints one slip per station, so one printer still gives the bar its
  own. The card shows the numbers beside the token ("KOT 23 · BOT 11"). A waiter's change prints
  **CHANGED** (Taken off / Added / Now on this ticket) and a cancel **CANCELLED**, only at the
  stations whose dishes changed (`useArrivals` keeps each ticket's dishes to compare); a station
  left with none of its dishes prints CANCELLED. Change and cancel chimes and announcements are
  only for this screen's dishes. All of it prints only where `autoPrint` is on; a change seen
  only after a reload prints nothing. Auto-print claims each slip first
  (`board/useSlipPrinter.ts`, `POST …/orders/tickets/claim`), so a slip a print desk or another
  screen already printed doesn't print again; a cook's own Print tap prints as it is. If the
  claim can't be sent (offline) the slips print anyway.

### Print desk

- **Route:** `/admin/kitchen-dashboard/print-desk/` (kitchen nav, `kitchen.update`, backend only:
  `KitchenNavItem.backend`).
- **Component:** [`PrintDesk`](../src/components/kitchen/printDesk/PrintDesk.tsx), helpers in
  [`src/lib/ticketPrinting.ts`](../src/lib/ticketPrinting.ts).
- A device beside a printer (a bar with no screen, a counter) prints the station slips of the
  stations it's set to (**Prints for**: All stations, or one or more; someone given stations
  prints only theirs), kept on the device (`useKitchenPrefs › deskPrint / deskStations`), off
  until **Print tickets on this device** is turned on (then it shows how many are waiting).
- `waitingSlips` gives every round not yet served whose slip at a chosen station isn't printed at
  its version (`round.printing`): NEW, CHANGED (with Added / Taken off when this desk printed the
  slip before, else the dishes now), CANCELLED (printed, then cancelled or left with nothing).
  Each is claimed once per visit and printed if granted, so after a reload or lost connection it
  prints what it missed today, oldest first, and never what another device printed.
- **Printed here**: this visit's slips, newest first, each with **Print again** (marked COPY).
  **Test print** prints a sample slip. **Printer set-up**: default printer, Chrome
  `--kiosk-printing` for no print dialog, keep the page open.
- Slips print one dialog at a time (`useKotPrint` queues what comes while the dialog is open).
- **Keyboard and bump bar** (`useBoardKeyboard`): ↑ ↓ (or ← →) and 1–9 pick a ticket in the
  order shown, Enter moves it on, Backspace takes the last step back, F opens it large, P prints
  it, Esc clears the pick. Keys in a field or with a dialog open are left alone.
- **New tickets** chime (`sound`), print (`autoPrint`) and are flagged New for a moment; a
  ticket left in New over 2 minutes chimes every minute (`useWaitingReminder`, `reminders`).
- **Connection** (`useConnection`), beside the tools: offline (no network), stale (reads failing,
  or without events nothing new for 45 s) or live.
- Filters by order type, station and search. The all-day list adds up dishes still to cook across
  New and Cooking tickets, grouped by station (shown in a panel below 1280px).
- Mock: until marked, the mock kitchen's own timing applies (started at 2 min, ready at 18 min,
  served 4 min after ready; [`src/api/mock/kitchen.ts`](../src/api/mock/kitchen.ts)). The mock has
  no events, no plated ticks shared between screens and no kitchen messages.

### Tickets

[`TicketItem`](../src/components/kitchen/board/TicketItem.tsx) renders each line as a cook reads
it, using [`src/lib/kitchenItems.ts`](../src/lib/kitchenItems.ts) (`kitchenItem`, `stockIssue`):

- **Allergy flag:** an allergen named in the kitchen note, an item's note or the table's guest
  note ("peanut", "gluten", "dairy", or "allergy" itself) flags the ticket above everything else,
  listing the allergens (`allergensIn`; whole words, so "nutmeg" is not "nut").
- Quantity, dish and size; a meal's picks one per line; other choices with their group name when
  not the default; add-ons; leave-outs highlighted; the guest's note; no prices.
- A warning when the dish has since gone off the menu (sold out, off today, or its size off).
- The ticket header shows where it goes and the day's token in large type, the minutes waited,
  then the order and round, guest or waiter origin, due time, a Rush badge and the kitchen note.
  With a station chosen, other stations' items are counted, not listed.

### Activity

- **Route:** `/admin/kitchen-dashboard/activity/`.
- **Components:** [`src/components/kitchen/activity/`](../src/components/kitchen/activity/):
  `KitchenActivity`, `HourChart`, `TopDishes`, `ActivityFeed`. Logic in
  [`src/lib/kitchenActivity.ts`](../src/lib/kitchenActivity.ts).
- Today's numbers (tickets, finished, items cooked, average and longest ticket, ready on time,
  cancelled), tickets by hour in the branch's time zone, the most-ordered dishes, and a feed of
  every ticket event (received, started, ready, served, cancelled) with who marked it. The feed
  filters by event kind and searches by order, table, guest, dish or staff. Past days: Reports ›
  [Kitchen report](#kitchen-report).

### Stock

- **Route:** `/admin/kitchen-dashboard/stock/` (`menu.availability.update`), component
  [`KitchenStock`](../src/components/kitchen/stock/KitchenStock.tsx).
- Every dish by station with its availability. It reuses the Menu page's dish rows, one-tap switch,
  several at once and `AvailabilityDialog`, without editing, on
  `PATCH .../menu/dishes/:slug/availability`.
- With inventory on (`KitchenIngredients`, `UseFirst`): what's low or out, **Use these first**
  (dates today, tomorrow or past, to write off), Record wastage (`inventory.wastage`), Receive a
  delivery (`purchase.receive`) and Start or carry on a stock count (`inventory.count`). The
  kitchen sees quantities, never costs or prices.

## Endpoint index

All admin endpoints take `Authorization: Bearer <token>` and answer 401 `unauthorized` without a
valid session and 403 `forbidden` for a branch the admin does not manage or a permission their
role lacks. Full request and response shapes are in [api-contract.md](api-contract.md) and
[`src/api/contracts/`](../src/api/contracts/) (re-exported by `src/api/contracts.ts`); the
calls are in [`src/api/endpoints/`](../src/api/endpoints/); backend-only routes are listed in
[`src/api/backend.ts`](../src/api/backend.ts); mock handlers are in
[`src/api/mock/handlers/`](../src/api/mock/handlers/).

| Endpoint                                                         | Used by                   | Mock handler file   |
| ---------------------------------------------------------------- | ------------------------- | ------------------- |
| `POST /admin/sessions`                                           | Sign-in                   | `adminSessions`     |
| `DELETE /admin/sessions/current`                                 | Sign-out                  | `adminSessions`     |
| `POST /admin/sessions/current/renew`                             | Session renewal           | backend only        |
| `POST, DELETE /admin/sessions/current/pin`                       | The PIN lock              | backend only        |
| `POST /admin/sessions/current/lock`, `/unlock`                   | The PIN lock              | backend only        |
| `GET /admin/branches`                                            | Guard, picker, shell      | `adminSessions`     |
| `PATCH /admin/branches/:id/status`                               | Branch status control     | `adminSessions`     |
| `GET /admin/branches/:id/service`                                | Home, Requests, Payments  | `adminService`      |
| `GET /admin/branches/:id/service/summary`                        | Bar badges and alerts     | `adminService`      |
| `POST /admin/service-requests/:id/acknowledge`                   | Requests                  | `adminService`      |
| `POST /admin/service-requests/:id/resolve`                       | Home, Requests, table     | `adminService`      |
| `POST /admin/branches/:branchId/orders/:id/served`               | Home, Orders              | `adminService`      |
| `GET /admin/branches/:id/tables`                                 | Floor plan, Home          | `adminTables`       |
| `GET /admin/branches/:id/tables/:table`                          | Table page                | `adminTables`       |
| `POST /admin/branches/:id/tables/:table/free`                    | Table page                | `adminTables`       |
| `POST /admin/branches/:id/tables/:table/move`                    | Table page                | backend only        |
| `PATCH`/`DELETE /admin/branches/:id/tables/sections`             | Assign waiters            | backend only        |
| `PATCH /admin/branches/:id/tables/:table/note`                   | Table page                | backend only        |
| `GET /admin/branches/:id/tables/qr-codes`                        | QR codes                  | `adminTables`       |
| `GET /admin/branches/:id/tables/:table/qr`                       | Table page                | backend only        |
| `POST /admin/branches/:id/tables/:table/orders`                  | Order pad                 | `adminOrders`       |
| `POST /admin/branches/:id/orders/phone`                          | Phone order               | `adminOrders`       |
| `POST /admin/branches/:id/orders/counter`                        | Counter sale              | backend only        |
| `POST /admin/branches/:id/tables/:table/payment`                 | Table page, Payments      | `adminOrders`       |
| `GET /admin/branches/:id/orders`                                 | Orders, Payments, kitchen | `adminOrders`       |
| `POST /admin/branches/:id/orders/:id/rounds`                     | Order pad                 | `adminOrders`       |
| `PATCH /admin/branches/:id/orders/:id/rounds/:r`                 | Order pad (change)        | `adminOrders`       |
| `POST /admin/branches/:id/orders/:id/payment`                    | Orders, Payments          | `adminOrders`       |
| `POST /admin/branches/:id/orders/:id/refund`                     | Payments, Refunds         | `adminOrders`       |
| `POST /admin/branches/:id/orders/:id/refunds/:seq/received`      | Refunds                   | backend only        |
| `POST /admin/branches/:id/orders/:id/cancel`                     | Orders, Refunds           | `adminOrders`       |
| `POST`/`DELETE /admin/branches/:id/orders/:id/discounts[/:d]`    | Collect                   | backend only        |
| `PATCH`/`DELETE /admin/branches/:id/orders/:id/buyer`            | Collect                   | backend only        |
| `GET /admin/branches/:id/payments/history`                       | Payment history           | backend only        |
| `GET /admin/branches/:id/invoices[/:id]`, `…/register.csv`       | Invoices, Sales           | backend only        |
| `GET /admin/branches/:id/reports/sales[/branches]`               | Sales report              | backend only        |
| `GET /admin/branches/:id/reports/profit-loss`                    | Profit & loss             | backend only        |
| `GET /admin/branches/:id/reports/kitchen`                        | Kitchen report            | backend only        |
| `/admin/branches/:id/cash-register/...`                          | Cash register             | backend only        |
| `GET /admin/branches/:id/audit`, `…/audit/export.csv`            | Audit log                 | backend only        |
| `PATCH /admin/branches/:id/orders/:id/rounds/:r/status`          | Kitchen board             | `kitchen`           |
| `PATCH /admin/branches/:id/orders/:id/rounds/:r/items/:p/plated` | Kitchen board             | backend only        |
| `PATCH /admin/branches/:id/orders/:id/rush`                      | Orders popup              | backend only        |
| `POST /admin/branches/:id/orders/:id/messages`                   | Kitchen board             | backend only        |
| `GET /admin/branches/:id/events` (SSE)                           | Admin shell, kitchen bar  | backend only        |
| `GET`/`POST /admin/branches/:id/reservations`                    | Reservations              | `adminReservations` |
| `PATCH /admin/branches/:id/reservations/:id[/status]`            | Reservations              | `adminReservations` |
| `/admin/branches/:id/menu/...`                                   | Menu, kitchen stock       | `adminMenu`         |
| `/admin/branches/:id/inventory/...`, `…/purchasing/...`          | Inventory, Purchasing     | backend only        |

The settings, floor layout, staff, roles and branch endpoints are listed in
[settings.md](settings.md).

## Related

- [README.md](README.md)
- [architecture.md](architecture.md)
- [conventions.md](conventions.md)
- [testing.md](testing.md)
- [guest-app.md](guest-app.md)
- [staff-app.md](staff-app.md)
- [settings.md](settings.md)
- [data-and-api.md](data-and-api.md)
- [api-contract.md](api-contract.md)
- [masters-and-config.md](masters-and-config.md)
- [how-to.md](how-to.md)
- [roadmap.md](roadmap.md)
