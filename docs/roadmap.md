# Roadmap and status

Where the project stands: what is built, what comes next, what must change before production, and
the known issues. Read this before planning new work.

## Contents

- [Delivery status](#delivery-status)
- [Next up](#next-up)
- [Planned later](#planned-later)
- [Before production](#before-production)
- [Known issues](#known-issues)
- [Defined but not yet used](#defined-but-not-yet-used)

## Delivery status

The guest app, the staff app, the kitchen and Settings are built, and the app runs against
`restaurant-backend`: every server-owned endpoint is in
[`src/api/backend.ts`](../src/api/backend.ts). A build without `NEXT_PUBLIC_BACKEND_URL` still
runs on the in-browser mock server, but only for the guest and floor screens (see
[Known issues](#known-issues)). Production runs on Vercel (web), Render (API), Neon (PostgreSQL)
and Upstash (Redis).

| Area                      | Status      | Documentation                                                                 |
| ------------------------- | ----------- | ----------------------------------------------------------------------------- |
| Guest app                 | Done        | [guest-app.md](guest-app.md)                                                  |
| Staff app (waiter)        | Done        | [staff-app.md](staff-app.md)                                                  |
| Kitchen workspace         | Done        | [staff-app.md](staff-app.md#kitchen-workspace)                                |
| Settings                  | Done        | [settings.md](settings.md)                                                    |
| Master values             | Done        | [masters-and-config.md](masters-and-config.md)                                |
| Roles and permissions     | Done        | [settings.md](settings.md#staff--roles)                                       |
| Cash register             | Done        | [staff-app.md](staff-app.md#cash-register)                                    |
| Expenses                  | Done        | [staff-app.md](staff-app.md#expenses)                                         |
| Supplier payments         | Done        | [staff-app.md](staff-app.md#purchasing)                                       |
| Promo code screen         | Done        | [settings.md](settings.md#promo-codes) (released 2026-12-17)                  |
| Kitchen report            | Done        | [staff-app.md](staff-app.md#kitchen-report)                                   |
| Profit and loss           | In progress | [staff-app.md](staff-app.md#profit--loss) (step 1 of 4 built)                 |
| Refunds and cancellations | Done        | [staff-app.md](staff-app.md#refunds--cancellations)                           |
| Shifts and attendance     | Done        | [staff-app.md](staff-app.md#staff-shifts-and-attendance)                      |
| Inventory                 | Done        | [staff-app.md](staff-app.md#inventory)                                        |
| Purchasing                | Done        | [staff-app.md](staff-app.md#purchasing)                                       |
| Tax invoices (GST / VAT)  | Done        | [staff-app.md](staff-app.md#payments)                                         |
| Audit log                 | Done        | [staff-app.md](staff-app.md#activity-log)                                     |
| Sales report              | Done        | [staff-app.md](staff-app.md#sales-report)                                     |
| Other reports             | Not started | [Next up](#next-up)                                                           |
| Manager home              | Deferred    | [Planned later](#planned-later)                                               |
| Real backend              | Connected   | [data-and-api.md](data-and-api.md#connecting-restaurant-backend-area-by-area) |
| Live updates (SSE)        | Done        | [staff-app.md](staff-app.md#live-updates-and-polling)                         |
| Order history by date     | Done        | [staff-app.md](staff-app.md#orders)                                           |
| Kitchen hold and fire     | Planned     | [Planned later](#planned-later)                                               |
| Preparation stations      | Done        | [settings.md](settings.md#kitchen-stations)                                   |
| Payment gateway, SMS OTP  | Not started | [Before production](#before-production)                                       |

Delivery history, by phase:

- **1–5:** tooling and design system; menu, search, food detail; cart and checkout; tracking, My
  orders, Help; restaurant states (closed, paused, offline), responsive and accessibility pass.
- **G1–G4:** branches and regions (per-branch currency, tax, phone and payment rules); the
  backend-ready API layer and mock server; order modes (dine-in, takeaway, delivery); running
  orders with rounds and the change / cancel window; promotions (promo codes, happy hour).
- **A1–A14:** staff sign-in and branch picker, the admin shell, floor plan and table pages, waiter
  ordering, Requests, Orders, Menu and the dish editor, branch status (pause / close), QR codes,
  Reservations, Payments, Settings › Floor plan and out-of-service tables.
- **K1–K2:** the kitchen workspace: ticket board, activity, stock.
- **S1–S2:** Settings: branch details and region, opening hours, tax and service charge, payment
  methods, services, delivery zones, pickup, branches.
- **Masters:** centralised master values in `src/config/masters`.
- **Backend:** every area moved to `restaurant-backend` (sign-in, branches and settings, menu,
  sessions and OTP, signed table links, pricing and promotions, orders, payments, requests,
  floor views, bookings); orders adapted to the screens' shape (`orderAdapter`). Branch API as
  data: `GET /branches` in brief, `GET /branches/:id/config` for the rules, times worded on screen.
- **History:** orders by date (Orders and Payments From / To, `?from=&to=`, up to 90 days back
  and 31 long); a table's Order history; Payments, Requests and Reservations history.
- **India and Nepal billing:** per-branch order numbers (`UDY-001`, prefix and start in Settings ›
  Branch details) and a daily token; the tax switch with GSTIN / PAN (with tax off the bill is a
  "Bill of supply" in India, a "Bill" in Nepal); every charge listed on the cart and checkout bill;
  redesigned printed bill; compact toasts and add-to-cart feedback in the cart bar. An open bill
  keeps the tax rate it started with when Settings › Tax changes.
- **Kitchen phases 1–3:** Phase 1 (device only): Screen settings (station per screen, text size,
  chime, waiting reminder, wake lock, auto-print), light / dark theme, allergy flag, large ticket,
  KOT print, keyboard and bump bar, connection status. Phase 2: live updates over SSE, undo and
  recall (`back`), plated ticks shared by every screen. Phase 3: rush orders, kitchen → waiter
  messages, prep time per dish (a ticket is due when its slowest dish is done).
- **Roles and split payments (2026-11-03):** per-branch roles with permissions, enforced by the
  server (403) and reflected in the menu and landing page (`src/lib/adminNav.ts`); built-in roles
  plus the restaurant's own in Settings › Staff & roles; a bill paid in several parts.
- **Cash register (2026-11-03):** one drawer per branch, opened with a float; pay in / out; cash
  payments blocked while it is closed; blind close (expected shown after the count) with a reason
  for any difference; card and UPI totals checked at close; Day end sign-off (`cash.review`) and
  reports by staff. Refunds & cancellations page, with separate `orders.cancel` and
  `refunds.give` permissions. **Simplified 2026-12-01:** the drawer is opened and closed with a
  typed amount (notes counted only on a tap), closing is one screen, and the tabs are Today
  (with Today so far) and History (End of day + Reports, tap a day for it in full); the other
  ways are named by the branch's methods (no "UPI" in Nepal). **Plan feature 2026-12-02:** the cash register is
  its own package feature (not in Basic; given client by client); without it cash is taken with
  no drawer (ADR-057, migration `20261206090000_cash_register_feature`). **2026-12-02:** History
  as one report (Days | Drawers, cashier filter); printed close report (Z-report) after closing
  and from a drawer's details; History to Excel and Print; **Reverse** a wrong cash in/out on the
  open drawer (kept struck through, left out of the sums; migration
  `20261207090000_cash_movement_reversal`).
- **Sales report insights (2026-12-03):** advanced report adds staff performance, a busiest
  weekday × hour heatmap, cancellations by reason and who, and (with Inventory) profit per dish
  from the stock really used; Excel sheets for each. No migration (ADR-060).
- **Veg mark per variant (2026-12-03):** "Clear Soup" with Veg / Chicken as one dish; a mixed dish
  shows both marks and sits under both filters, choices and lines show their own mark, a Veg /
  Non-veg switch per size in the dish editor, and the Dev setup menu prompt makes such choices
  one dish (ADR-061, migration `20261208090000_variant_veg`).
- **Reservations (2026-11-03):** auto no-show after the branch's grace period (staff can undo);
  deposits recorded by staff, deducted from the bill, refunded or kept by the branch's rule;
  one-tap WhatsApp / SMS reminders.
- **Inventory (2026-11-04 to 11-13):** ingredients and units, stock and the ledger, adjustments,
  wastage, low-stock alerts; recipes and food cost %, stock used when cooking starts, automatic
  sold-out (stock may go negative); counts, usage, transfers between branches, batches and expiry;
  a dashboard with stock value; price-change alerts. An on / off switch per restaurant in
  Settings › Modules (super admins only).
- **Guest and floor extras (2026-11-10 to 11-11):** search and cart suggestions; Settings › Help
  page (Wi-Fi QR, FAQs, social links including TikTok); waiter home redesign; floor alerts (chime,
  vibration, toast).
- **Shifts and attendance (2026-11-12):** the rota, clock in / out from the home page,
  attendance, time off and swap requests.
- **Security (2026-11-12):** a Content-Security-Policy added after the build; staff screens sign
  out after 30 minutes idle (not the kitchen); sign-ins in use are renewed. All refreshes go
  through `src/api/refreshAfter.ts`.
- **Purchasing P1–P4 (2026-11-17):** a Today tab with what needs doing; orders as cards, sent on
  WhatsApp or printed; receiving from the order as a checklist with the invoice photo;
  deliveries, returns and suppliers; approval off by default.
- **POS compliance (2026-11-17 to 11-18):** audit log and its screen (`audit.view`); GST (India)
  and VAT (Nepal) tax invoices, business buyer details, reprint copies, credit notes, Payments ›
  Invoices and the sales register CSV; fiscal years (India April–March, Nepal Shrawan–Asar);
  manual staff discounts with a limit per role; moving guests to a free table.
- **Kitchen K1–K2 (2026-11-17):** equal fixed lanes; a device-kept queue for taps made offline;
  "My dishes done" on a station screen and a Pass view of every station's progress. The kitchen
  screen keeps the device awake and its sign-in renewed.
- **Table QR for waiters:** staff with `tables.qr` can show a table's QR code from the table page.
- **Clean-up and performance (2026-11-18):** dead code removed, duplicates merged, large API and
  settings files split into area folders behind their barrels; shared dish-card values
  (`DishCardProvider`) cut the menu's load work; smaller page bundles; database indexes.
- **Refunds per dish (2026-11-19):** staff refunds name the dishes (required for Complaint and
  Wrong item); credit notes list them.
- **Sales report (2026-11-19):** Sales in the sidebar (`reports.view`). Presets up to This FY and
  Last FY; headline figures against the period just before ("Showing" / "Compared with", with an
  ⓘ explanation); sales by day, week or month; busiest hours and "Through the day"; order type
  and payment method; best sellers and Sold least; categories; a money summary (tax, service
  charge, discounts, refunds by reason and by dish, "Not linked to a dish") with the Sales
  register button; all branches compared, each in its own currency; Excel (several sheets),
  one-click PDF and print.

- **Developer setup D1–D3 (2026-11-23):** the hidden `/dev-setup/` page loads a client's
  restaurant, branch, tables, staff and menu from one JSON (Claude writes it from menu photos) for
  demos on their own data: developer key (never a role), paste, Check, Import in one go, "Delete
  this restaurant's old data first", the guest and staff links and sign-ins it made, and the
  restaurants made there with Reset activity and Delete; "Start here" downloads the prompt for
  Claude and a sample JSON; the tax number and legal name come with the JSON; the staff link
  signs in under the client's name. ADR-047 in the backend.
- **Package plans PL1–PL2 (2026-11-26):** the hidden `/platform/` console (the developer setup's key, your
  name for the history): every client with search and status filters (trial, active, ending in
  15 days, grace, expired, suspended) and usage against its limits; a client's page with the
  package cards on top (Free, Basic, Premium, Platinum, Enterprise; yearly or 6 months), limits
  filled from the package with − / + and Unlimited, features with Add-on / Removed tags, trial
  (+7/+15/+30 days), paid term, grace days, Suspend / Resume, the client's own price, contact and
  notes, the history, a save bar and a downgrade warning; Packages and Settings tabs. ADR-051 in
  the backend.
- **Package plans PL3 (2026-11-26):** the server enforces each client's package: features off
  take their screens and routes away (guests too: no takeaway, delivery or offers without them;
  the Free package is the QR menu only); limits refuse only adding (`403 plan_limit`: staff,
  floors, tables, dishes, branches, report and order history); after the plan ends (past
  grace) only serving guests works, and a suspended client is locked out and closed to guests
  (`403 plan_locked`).
- **Package plans PL4 (2026-11-26):** what the restaurant sees: pages outside its package stay in
  the nav with a lock (owners and managers) and open "isn't in your package" with WhatsApp / Call
  Restova; a banner as the trial or plan ends, in grace, ended or paused; "Your plan has ended" in
  place of locked pages; "Staff logins: 4 of 5" on Staff, Floor plan and Menu with Add off at the
  limit; Settings › My plan; guests on the Free package read the menu with "Ask staff".
- **Downgrades D3, restaurant app (2026-11-28):** a banner from 15 days before a smaller plan
  ("…allows fewer of what you have: choose what to keep before then") and while anything is
  locked ("Locked because your plan allows fewer: 1 staff login, 2 tables, 4 dishes"), with
  "Choose what to keep" for the owner; Settings › My plan › Choose what to keep: a list per limit
  gone over (branches, staff logins, this branch's tables and dishes), the locked ones marked,
  up to the limit, saved at once; a locked branch shows "This branch is locked" to its staff
  (admin and kitchen) and "Ordering is unavailable at this branch" to guests; a switched-off
  login is told why at sign-in; locked dishes are hidden from guests (an emptied category too)
  and from the order pad, labelled "Over your plan" in the menu; locked tables read "Over your
  plan" on the floor; Staff & roles tags "Switched off: over your plan".
- **Downgrades D2, platform console (2026-11-28):** the "Lower … package?" dialog asks when
  (at the end of the paid term, the default while one runs, or now), says what each limit goes
  over and that the extras are locked, not deleted, and which features switch off (and when);
  a planned change shows "Moves to Basic on 28 Nov 2027…" with "Cancel planned change" and a
  "Basic from 28 Nov" tag (client list, home, client page); the Limits card says what's locked
  now ("Locked now (nothing deleted): 2 tables"); the history words planned, called-off and
  applied changes and the owner's choices.
- **Downgrades D1, backend (2026-11-28):** what's over the package's limits is locked, never
  deleted: extra branches (menu only, no staff), staff logins (signed out), tables (out of
  service), dishes (not sold); the owner chooses what stays (`PATCH …/plan/keep`), else the
  oldest / owners / lowest numbers / best sellers; unlocked when it fits again (upgrade, add-on,
  something removed). A downgrade can wait for the paid term's end and applies itself (checked
  every minute), or be called off. Migration 20261205090000.
- **Suspension S3, restaurant app and kitchen (2026-11-28):** from 3 days before a planned
  suspension an amber banner says when and why, with WhatsApp / Call Restova; while finishing up
  a red banner says why and until when, the nav keeps only what finishes open bills (no menu,
  reports, settings, new orders) and a closed page shows "Your account is paused" with the
  reason; once locked, every page and the kitchen show that screen. Restova's super admins see
  "Suspended client: you're viewing as Restova" and keep everything. The banner moves on by the
  clock and the branch's plan is read again at each step (refreshAfter › planClock).
- **Suspension S2, platform console (2026-11-28):** the Suspend dialog asks when (now, at
  closing time today, or a date and time), how long staff may finish open bills (lock at once,
  1, 3 or 6 hours), what their staff are told (payment overdue, at your request, under review,
  or your own words) and your private note; a planned one shows "Suspends 5 Dec" beside the
  status (client list, home, client page) with "Cancel planned suspension", one finishing up
  "Finishing up" and until when; the history words each planned, cancelled and started one.
- **Suspension S1, backend (2026-11-28):** suspend now, at closing time today or on a date (up
  to 90 days, staff warned through `plan.suspension`); a finish-up window (default 3 hours) for
  open orders and the drawer, then the full lock; what the restaurant is told kept apart from
  the owner's private note; a planned one moved or called off; super admins keep everything.
  Migration 20261204090000.
- **Finer plan features F3, restaurant app and kitchen (2026-11-28):** without waiter requests
  the Requests page and the guests' Call a waiter / Ask for the bill go (kitchen messages stay on
  Home); without refunds the Refunds page goes and Cancel shows only on unpaid orders; without
  assign waiters no sections anywhere (the server stops sending ones set before); the kitchen's
  Stock and Activity tabs follow their features (a link to one goes to the board); Collect
  payment drops several ways, Write off part of the bill (was Leave unpaid) and Business invoice (and the Options row when
  empty); the basic Sales report keeps totals, payment methods, best sellers and the money
  statement, no charts, branch comparison, export, PDF or print. The history date pickers stop at
  History days and say "Your plan shows the last 30 days"; quick ranges past it are left out.
- **Finer plan features F2, platform console (2026-11-28):** the nine new features show on
  packages and clients (a part whose whole is off says "Works only with Ordering"); Features
  has "Hide from everyone" (with a confirm saying how many use it) and "Offer again", hidden
  ones left off packages, clients and add-ons; History days (was Report history) says what it
  covers and has quick 7 / 30 / 90 / 365 days and Unlimited beside the number.
- **Finer plan features F1, backend (2026-11-28):** nine more features a package can give or
  keep back: waiter requests and refunds (Essentials); assign waiters, split payment, bill
  options (leave unpaid, business invoice), manual discounts, kitchen Stock and Activity tabs,
  and the advanced sales report (Advanced). A part goes off with ordering or the report. The
  platform owner can hide a feature from everyone (ticks kept). Report history becomes History
  days on every history (not tax invoices). Existing clients keep everything (migration
  20261203090000).
- **Client branches on the platform (2026-11-27):** a client's page has a Branches card (each
  branch by its own name, with its city, when it was added, tables, dishes, its own staff and
  orders; an empty menu flagged with Load menu, to the Dev setup tab), and the client list names
  each branch with its city.
- **Plan features hidden, not locked (2026-11-26):** pages and settings of features the package
  leaves out are hidden from the nav, the phone bar and Settings for everyone (no lock or
  Upgrade screen); opened by their link they go back to the start page; My plan lists only
  what's included.
- **Package plans PL5 (2026-11-26):** the console's Home: clients by status, "Needs attention"
  (ending within 15 days, grace, ended) with Send reminder (WhatsApp with the renewal written for
  the contact, noted with its date) and money received this month and over 12 months; a client's
  Payments: Record payment (amount, eSewa / Khalti / Fonepay / bank / cash, the day, a note, a
  receipt photo, extending the paid term by one cycle), the receipt opened in a tab, Remove for a
  mistake (with why), each in the history.
- **One key for the platform owner (2026-11-26):** `/platform/` and the developer setup share
  `DEV_SETUP_KEY` (no `PLATFORM_KEY`): enter it once, then Home, Clients, Packages, Settings and
  Dev setup; `/dev-setup/` opens the same page on its Dev setup tab.
- **Package plans PL6 (2026-11-26):** Clients › New client (restaurant, branch, owner's sign-in
  shown once to copy, tables, package, trial; live from the start); Dev setup demos marked
  "Demo" with Go live (Dev setup can no longer reset or delete them); Print receipt on every
  payment (numbered, from the business set in Settings › On receipts); Branches shows "2 of 3"
  with Add branch off at the limit; the kitchen screen shows the plan's banner and "Your plan has
  ended" / paused; guests of a paused client see "Online ordering isn't available right now".
- **Package plans PL7 (2026-11-26):** Packages tab › Packages / Features / Add-ons: new packages
  copied from another, moved, retired (not offered) or deleted while unused; the feature catalog
  (built-in features renamed and regrouped; the platform's own, such as on-site training, under
  Services, shown on My plan); add-ons priced per term (+10 tables, +1 staff, Inventory…) added to
  a client from its page (its limit and features go up, its price shows "package + add-ons") and
  removed again. Names are unique.
- **Phone orders (2026-11-26):** Phone order on the admin home and the Orders page: Takeaway or
  Delivery, the order pad, then the customer's name and mobile, the pickup time or the address
  (its area's fee and minimum), and paid at pickup / cash on delivery or Paid now (Collect
  payment opens next). Same rules, token and kitchen queue as an online order; a Phone tag on
  the order and a Call link with the customer's number (`POST …/orders/phone`, ADR-053).
- **New branches start empty + Load a menu into a branch (2026-11-26):** Settings › Branches ›
  Add makes an empty branch (no dishes, offers, stock or photo; one floor of 10 tables), and
  New client starts with an empty menu. The console's Dev setup tab › Load a menu into a branch:
  pick any client (demo or live) and branch, paste the menu JSON (or a whole client JSON; the
  menu-only prompt for Claude downloads there), Check, then Load. A branch with a menu is
  replaced only when ticked; one that has taken orders can't be changed there; the package's
  dishes per branch applies; each load is "Menu loaded: <branch>" in the client's history.
  Guest and sign-in screens show the branch's own photo or a plain branded background, and an
  empty menu reads "The menu is being set up".
- **New branches' QR links (2026-11-23):** a link or saved visit at a branch opened since the
  site was built waits for the live branch list, instead of trying the default branch first.

- **Photos in Cloudflare R2 + proof retention + image uploads (2026-11-25):** dish and branch
  photos in a public R2 bucket, proofs in a private one (`MEDIA_STORE=r2`, ADR-048); proof photos
  deleted for good after 90 days unless the owner keeps them (Settings › Proof photos);
  every upload checked, fitted and compressed by one `prepareImage` (dish photos now 1080 px),
  and checked again by type, weight and pixel size on the server, with clear messages (5 MB at
  most); dish and branch photos nothing uses deleted after a week; `npm run photos:check` finds
  photos lost from Render's disk; a booking's deposit photos show on the booking; wastage forms
  take photos (shown in the ledger, kept like proofs); each day's proof deletions are one
  system entry in the audit log.
- **Payment QR codes (2026-11-26):** each branch uploads its QR for eSewa, Khalti, Fonepay (or
  UPI in India) under Settings › Payment QR codes, with a line saying who it pays; staff tap
  "Show … QR" while collecting (orders, tables, split parts, deposits) to show it full screen with
  the amount. A Fonepay QR stands in for eSewa and Khalti without their own.
- **Order tracking and promo codes by package (2026-12-09, audit Phase 2 · P2a):** plan
  features `orderTracking` (part of ordering) and `promoCodes` (part of offers), in no package
  until the platform owner ticks them; guests see the order steps / the cart's code box only
  where on (restaurant-backend › ADR-068).
- **Preparation stations (2026-12-07):** plan feature `prepStations` (above Basic). ST1 backend
  (stations, items sent to their station, each station readies its own part, waiters serve a
  ready part first), ST2 admin (Settings › Kitchen stations; Made at on categories and dishes)
  and ST3 (one kitchen board, each screen picks its station: its own dishes, lanes, Start/Ready,
  KOT and chime; "Bar ready · Order …" for waiters, served per part) built. Staff stations (SA1
  backend + SA2 web, 2026-12-07): the owner sets per staff member the stations they work (All, or
  e.g. Bar) in Settings › Staff › Edit › Works at; their kitchen screen offers only those and the
  server refuses the rest. Station tickets (P1a backend + P1b web, 2026-12-07): daily numbers per
  station ("KOT 23", "BOT 11"), ticket names per station (Settings › Kitchen stations), slips
  headed by station, CHANGED / CANCELLED slips and chimes only at the stations affected, one slip
  per station on All stations / Pass. Print desk (P2a, 2026-12-07): Kitchen › Print desk prints
  the slips of the stations it's set to without a station screen, each slip once across every
  device (server claims, also used by station screens' auto-print), catching up after a reload;
  printed list with Print again (COPY) and Test print. Order pad printing (P2b, 2026-12-07): the
  pad prints the station slips of what it sends on this device (a device setting, else a Print
  tickets button on the toast), changes print CHANGED / CANCELLED where they changed, and the
  order dialog's Print tickets prints COPY slips. Stations per branch (2026-12-08): a package
  limit (Unlimited or 1…30, set per package and per client in the console; existing packages
  unlimited); Add is off at the limit, a branch over a lowered limit keeps its stations. Later
  (Phase 3): several printers from one device (a local print agent).

## Next up

**Phase 2 (from 2026-12-17)** is built one feature at a time on the `phase-2` branch, against a local
database, and released only once approved. **Expenses** is the first (released 2026-12-17,
migration `20261229090000_expenses`): rent, electricity, salaries and other
costs with a photo of the bill, month totals by category and way paid, cash from the drawer kept in
step with the cash register, Excel and print ([staff-app.md](staff-app.md#expenses)). Costs that
repeat each month are step 2 of profit and loss, below.

**Supplier bills and payments** is the second (released 2026-12-17, migration
`20261230090000_supplier_payments`): what each supplier is owed, what's late, and
what was paid, part by part ([staff-app.md](staff-app.md#purchasing)). Still open for it: a photo of
the payment slip, and a printed statement for the supplier.

**The promo code screen** is the third (released 2026-12-17: migration
`20261231090000_promo_code_admin`, no new permission): the restaurant adds, changes, limits, hides and
pauses its own codes, and every order keeps what its code gave ([settings.md](settings.md#promo-codes)).
Clients see it once the platform owner adds Promo codes to a package. Still open for it: one code for
every branch at once, codes on orders staff take, and a report by code.

**Kitchen times** is the fourth (released 2026-12-17: no migration, no new permission): how
long the kitchen took on any days, late tickets, busiest hours, stations and slowest dishes
([staff-app.md](staff-app.md#kitchen-report)). Still open for it: Excel and print, by order type, and
branches side by side.

**Profit and loss** is the fifth, in four steps. Steps 1 and 2 are live since 2026-12-24:

1. **The page** (2026-12-24: no migration, one new permission, `profit.view`, so `npm run db:catalog`
   before the API): what a branch earned in a month, what food and running costs took and what was
   left, what to check before trusting it, print, PDF and Excel
   ([staff-app.md](staff-app.md#profit--loss)).
2. **Monthly costs made quick** (2026-12-24: the website only): Expenses offers the month before's
   rent, salaries and bills again, the amounts filled in, to tick and save
   ([staff-app.md](staff-app.md#expenses)).

Next, each on its own approval: the last 12 months side by side; branches side by side.

**Fewer steps for staff** (from the 2026-12-24 review), in batches:

- **Batch 1a** (live since 2026-12-25): sending an order from the dish list, sizes and
  Same again in one tap, Collect and Print bill on a bill request, freeing a paid table in one tap
  with Undo, Open on alerts, Mark served on the table's card, splitting evenly, a table's bills paid
  together, Collect and hand over ([staff-app.md](staff-app.md#waiter-ordering-at-the-table)).
- **Reports in one place** (live since 2026-12-25): All reports lists every report by what
  it's about, one tile for them on phones; the Kitchen report has today and past days on one page
  ([staff-app.md](staff-app.md#reports)).
- **Batch 1b** (live since 2026-12-26): a booking in a few taps with the table chosen by
  itself, a late party kept in Arriving soon ([staff-app.md](staff-app.md#reservations)); New and
  Cooking as one list on tablets ([staff-app.md](staff-app.md#board)); back to the same page after
  an idle sign-out ([staff-app.md](staff-app.md#idle-sign-out)); sold out in one tap, or several
  dishes at once ([staff-app.md](staff-app.md#availability)); orders without a day under Arriving,
  and stock saves that don't wait ([staff-app.md](staff-app.md#purchasing)).
- **Step 2a, tables and bills** (live since 2026-12-28; API and website, no migration): a
  bill request closes when the bill is paid, wherever it's collected; freeing a table closes its
  guests' calls; a table's payment sent again after a lost answer shows as paid; a late party on
  the table's own page; guests' mobile numbers kept out of the API's log (API ADR-116).
- **Step 2b, fair figures** (live since 2026-12-28; API and website, no migration): Sales,
  all branches and the Kitchen report compare today with the days before up to the same time
  ([staff-app.md](staff-app.md#sales-report)); "deliveries due" on Stock › Today counts orders without a
  day (API ADR-117).
- **Step 2c, rota and staff** (live since 2026-12-28; API and website, no migration):
  approving leave can take the person's shifts off with it, Copy last week skips approved leave
  ([staff-app.md](staff-app.md)), and Works at is in Add staff ([settings.md](settings.md))
  (API ADR-118).
- **Step 2d, repeat guests** (live since 2026-12-28; API and website, no migration): a
  caller's number first, then their name, address or usual party and last dishes in a tap each
  ([staff-app.md](staff-app.md)) (API ADR-119).
- **After batch 2** (live since 2026-12-28; API and website, no migration): Refunds &
  cancellations compares up to the same time as well
  ([staff-app.md](staff-app.md#refunds--cancellations)), and the Rota fits a phone's width.
- **Cashier role** (live since 2026-12-29; API and website, no migration, `db:catalog`):
  a fifth ready-made role for the counter ([settings.md](settings.md#roles--permissions), API
  ADR-120).
- **Blind count** (live since 2026-12-29; API and website, no migration): while a drawer
  is open, whoever counts it blind gets the day's takings without cash
  ([staff-app.md](staff-app.md#counting-the-drawer-blind), API ADR-121).
- **Petty cash** (batch 3; live since 2026-12-29; API and website, no migration): cash
  taken out for something bought is an expense in one step ([staff-app.md](staff-app.md#petty-cash),
  API ADR-122).
- **Change prices** (batch 3; built and released 2026-12-29; API first, then website, no
  migration): many dish prices raised, lowered or typed together
  ([staff-app.md](staff-app.md#many-prices-at-once), API ADR-123); with it, the activity log names
  each size whose price changed, and an old dish window can't put an old price back.
- **A changed round keeps its prices** (built and released 2026-12-29; API first, then website, no
  migration): what was ordered keeps its price and offer when its round is changed
  ([staff-app.md](staff-app.md#many-prices-at-once), API ADR-124).
- **A dish's discount stays when its round is changed** (built and released 2026-12-29; API first,
  then website, no migration): [staff-app.md](staff-app.md), API
  ADR-125. With it, two discounts on one dish never take off more than it costs.
- **A dish sold out since stays when its round is changed** (built and released 2026-12-29, with
  the one above): [staff-app.md](staff-app.md), API ADR-126.
- **A booking and its advance stay with their party** (built and released 2026-12-29; API first,
  then website, no migration): on a move after ordering, and once the party has left; API ADR-127.
- **A freed table can be booked again at once** (built and released 2026-12-29; API first, then
  website, no migration): its booking no longer holds it for the rest of its time
  ([staff-app.md](staff-app.md#free-table), API ADR-128).
- **An advance isn't refunded or kept by one wrong tap** (built and released 2026-12-29; website
  only): before a seated party has paid a bill, **Refund or keep it** asks first
  ([staff-app.md](staff-app.md), Deposits).
- **A supplier's new price can be accepted** (built and released 2026-12-30; migration
  `20270104090000_delivery_price_accepted` first, then API, then website): one tap takes it off
  Prices to check, and a price a manager types from the bill isn't asked about again
  ([staff-app.md](staff-app.md), Purchasing; API ADR-129).
- **A PIN opens a locked staff screen** (live since 2026-12-30; migration
  `20270105090000_staff_pin_lock` first, then API, then website): a shared device locks instead of
  signing out, and is handed over with a name and 4 digits
  ([staff-app.md](staff-app.md#the-pin-lock), API ADR-130).
- **One search box for staff** (live since 2026-12-30; no migration; API first, then
  website): tables, orders, invoice numbers, bookings, dishes and pages from any admin page; what
  staff search for no longer reaches the API's log
  ([staff-app.md](staff-app.md#the-search-box), API ADR-131).
- **A short menu** (live since 2026-12-30; website only): an owner has 13 items for 20
  pages; a page that belongs to another opens from it, and the phone's More fits one screen
  ([staff-app.md](staff-app.md#navigation)).
- **Counter sale** (live since 2026-12-30; no migration; API first, then website): a walk-in
  is served without a name or number, paid first, and gets a token
  ([staff-app.md](staff-app.md#waiter-ordering-at-the-table), API ADR-132). A full-screen counter
  page, an "eat here" mark and its own line in the Sales report are left for later.
- **A calmer Home for owners** (live since 2026-12-30; website only): Taken today comes
  first; Shift in, My rota and My shift show only while the owner works shifts
  ([staff-app.md](staff-app.md#home)).
- **Simpler Settings** (live since 2026-12-30; website only): step 1, eight sections
  for ten, each saying what it's set to now; Find a setting; what needs fixing first; the rest of a
  page a tap away ([settings.md](settings.md#overview-menu-and-find-a-setting)). Step 2: one switch
  per way to pay ([settings.md](settings.md#ways-to-pay)), and the same hours every day
  ([settings.md](settings.md#opening-hours)).
- **A guest's order rings on every open staff screen** (built 2026-12-31, not live yet; no
  migration; API first, then website), and once more if nobody has started it after 5 minutes
  ([staff-app.md](staff-app.md#live-updates-and-polling), API ADR-133). Step 2, notifications on phones
  and computers when the app is locked or closed, waits for approval.
- **Lighter and faster website** (approved 2026-12-31, built in five steps, not live yet; no
  migration; API first, then website). Step 1, faster start: pages ask for their first answers
  before the app's scripts arrive ([data-and-api.md](data-and-api.md#early-reads), API ADR-134), the
  next page's files download ahead, and devices keep scripts and styles for a year. Step 2,
  clean-up: unused texts, styles and pictures are gone, and the repeated parts of the reports,
  histories, stock windows and suggestion windows are written once (on the API: bills priced again,
  stock, exports). Step 3, each page loads its own styles
  ([architecture.md](architecture.md#which-styles-a-page-loads), API ADR-135). Step 4, a staff page
  carries only its own words ([architecture.md](architecture.md#build-time-prefetch-and-hydration)),
  the kitchen's pages no longer load the office menu, and Manrope is one file instead of five. Step
  5, the server reads only what's open for the staff bar (API ADR-136) and sends invoices 50 at a
  time (API ADR-137).
- The rest of batch 3 waits for approval.

**Fixes from the audit** go in between, one at a time. T05 to T07 are live since 2026-12-17, T08
since 2026-12-18 (migration `20270101090000_repeat_keys`): an added round, a refund or a cash entry
sent twice after a lost answer is recorded once
([data-and-api.md](data-and-api.md#connecting-restaurant-backend-area-by-area)), and so is a payment
taken in person. T28, T29 and the rest of T30 wait for the tax adviser.

Live since 2026-12-21:

- **T09** ("Mark made" reaches the server and stays made; migration
  `20270102090000_order_round_made`).

Live since 2026-12-23:

- **T10** (a paid bill never goes up: a waiter's round on it becomes a new order, a paid delivery
  keeps its fee; no migration).
- **T11** (VAT is a choice: a new client is asked whether it's registered, and tax is charged only
  with its number; no migration).
- **T12** (each branch its own invoice prefix: a new branch gets a free one, a prefix another branch
  has, removed ones too, is refused by name in Settings; no migration).
- **T13** ("Served" names its branch: `POST /admin/branches/:branchId/orders/:id/served`, the old
  address kept for open screens and refusing a code it can't tell apart; no migration).
- **T15** (the service day ends after closing: after a late evening the floor, a table's bill and
  the kitchen keep it until 4 hours after closing or today's opening; reports stay on the calendar
  day; API only, no migration).
- **T16** (a new party sees only its own table: the party before a "Free table" is off a new party's
  bill, and staff names, notes, proofs and write-off reasons never reach guests; no migration).
- **T17** (owners choose their own password: a new client's owner chooses one at first sign-in, and
  Change password is back beside Sign out on computer, phone and kitchen; no migration).
- **T18** (limits for numbers no code proved: at most 2 open unpaid takeaway or delivery orders per
  number or visit and 10 an hour per connection while codes are fixed, "Number not confirmed" for
  staff, and only proven orders open by number once texts start; **migration**
  `order_phone_confirmed`, applied before the API).
- **T19** (an order takes its dishes as the menu has them: no size, too many add-ons or a dish taken
  off the menu is refused by name, never priced another way; no migration).
- **T20** (the payment matches the amount on screen: Collect sends the amount it shows and, for a
  table, its orders; a bill changed meanwhile is refused with the new amount; no migration).
- **T21** (goodwill and zero bills: money given back on a bill that stands is never asked for again,
  and a bill discounted to nothing is settled, its discount still removable while nothing was paid;
  no migration).

Live since 2026-12-24:

- **T14** (write-offs follow the role's limit: small change for anyone, more only within the role's
  discount limit; no migration).
- **T22** (refunds go back the way staff choose, starting on the way the guest paid; only cash
  touches the drawer, a UPI or card refund lowers its own total at the close; no migration).
- **T23** (money an order's change gives back to a guest who paid in person waits in To collect
  until someone hands it over, the way it went; only then does cash leave the open drawer; the
  kitchen is never held up; no migration).
- **T24** (each refused closing count is in the audit log as typed; bookings' advances by card or a
  wallet are in those ways' expected totals at the close; no migration).
- **T25** (a booking's advance moves once: of two changes at the same moment one goes through, the
  other is told the booking changed; restoring a cancelled booking holds its kept advance again; no
  migration).
- **T26** (a delivery that counts as delivered only because its time passed, and is unpaid, can
  still be cancelled, say refused at the door; what was cooked becomes wastage; no migration).
- **T27** (a package change, now or at the term's end, keeps what the client's add-ons give on top
  of the new package; the console's form shows it before saving; no migration).
- **T30, first part** (the sales register's `Is_Realtime` column says `N`, as nothing is sent to the
  tax office as it happens; API only, no migration).
- **M20** (a party marked a no-show that turns up while its booked time still runs can be seated,
  its kept advance held again; Restore shows only where it can work; no migration).
- **M21** (moving seated booked guests to a table booked before their booking ends says which
  booking is in the way, instead of a general failure; no migration).

The Sales report is done. Until the end of 2026 the target is completing Nepal (2026-12-14). In
order, still to come:

- **Inventory made simple (E1–E7, 2026-12-14 plan).** The app does the routine work, the admin
  only what needs a person. All seven are built (below): E1 quick wins, E2 easy setup, E3 easy
  buying, E4 recipes and sold-out modes, E5 right numbers, E6 the new menu and plan split, E7
  phones and the final check.

- **Payment gateway and SMS OTP.** See [Before production](#before-production).
- **More reports:** waiter performance; the rest of profit and loss (above).

Each report needs a read endpoint in the backend (aggregation belongs on the server).

## Planned later

- **Manager home.** The dashboard home is still the waiter home (queue, counters, tables, my
  shift). Managers use the Sales report and the Inventory dashboard for figures.
- **Nepali digits** (२९ मंसिर) as a second choice under "Dates shown in", only if a client asks
  (Nepali dates BS1–BS4 are built, below).
- **Kitchen K3: hold and fire** (a waiter holds a round's courses until they fire them). The
  design is agreed; not built.
- **Inventory:** storage areas (to be planned).
- **Tax classes per dish (India), in 2027.** Decided: a class on the category, with an override on the
  dish; prices entered before tax. Alcohol goes on a separate VAT bill with its own number series
  next to the GST invoice; one payment covers both. Bills, invoices, credit notes, the register
  and the Sales report split by rate.
- **IRD / CBMS sync (Nepal).** Invoices keep room for the sync status; nothing is sent yet.
- **Push notifications** for new orders and requests. Floor staff already get a chime, vibration
  and a toast on the open device; the notification types exist as master values.
- **Kitchen item rejection** with reasons: master values exist, the feature does not.
- **Menu prices including tax:** proposed for later; today menu prices exclude tax
  (`tax.pricesIncludeTax: false`).

## Before production

The backend serves every server-owned endpoint; these remain before real guests use it:

| Today                                                       | Replace with                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| OTP is a fixed code in development (`123456`)               | An SMS OTP service; until then (about March 2027) `OTP_SKIP_CODE` hides the code screen                                         |
| Payments via `POST /payments/:id/simulate` and test buttons | A payment partner (eSewa, Khalti, Fonepay, UPI): checkout and webhooks; build with `NEXT_PUBLIC_PAYMENT_TEST_CONTROLS=false`    |
| Demo login (shown while `NEXT_PUBLIC_API_MOCK` is on)       | Real staff accounts; no demo login                                                                                              |
| Placeholders in the seeded branches                         | Real phone, address and payment partner details                                                                                 |
| `GET /restaurant`, `/help`, `/content/*` static             | Fine as static files, or served by the backend                                                                                  |
| Migrations run by hand on Neon (deploys don't run them)     | Run `prisma migrate status`, then `migrate deploy`, as each API release goes live                                               |
| Privacy notice and terms are a draft                        | Fill in the business name, address and support email (console › Settings); a lawyer reviews the text in Privacy and terms pages |

Done (2026-12-09, audit Phase 2 · P2b): the `?status=` preview works only in the demo build; the
`/styleguide` page is left out of a live build (`scripts/drop-demo-pages.mjs`); on the live API
only Dev-setup demos take online payment (ADR-067), so the test buttons appear only there; guest
and staff copy names each branch's own ways to pay, never "UPI" where the branch doesn't take it,
and Pay now shows only where the branch takes an online way to pay.

Done (2026-12-10, audit Phase 2 · P2d): error tracking with Sentry (ADR-070, backend
`docs/decisions.md`). Set `SENTRY_DSN` on Render and `NEXT_PUBLIC_SENTRY_DSN` on Vercel; without
them nothing is loaded or sent. Owners change their own password (hidden for now, 2026-12-10) and the
platform console resets an owner's (P2c, ADR-069).

Done (2026-12-10, audit Phase 2 · P2e): the start screen's outlet and mode chooser is back (it
was a placeholder from 2026-12-05), so guests whose visit ended, and takeaway and delivery
links, can start ordering again; dine-in-only and menu-only outlets say why there's nothing to
choose. Settings › Ways to order shares each outlet's takeaway and delivery link and QR code. Online
takeaway and delivery still verify phones with the fixed code until SMS is live: owners switch
the services off if they worry.

Done (2026-12-10, audit Phase 2 · P2f): `/privacy/` and `/terms/` for guests, linked from
checkout, Help, the start screen and the scan prompt (see the row above for what's left). Their
text is editable (ADR-071): Restova's default in the platform console › Settings › Privacy and
terms pages, a restaurant's own in Settings › Restaurant info › Privacy & terms (the owner).

Done (2026-12-10, audit Phase 3a · fewer guest steps, ADR-072): the code is asked once per phone,
not once per visit. A signed guest pass (180 days, per restaurant) is kept on the device, so a
returning guest orders with ADD → cart → **Send to kitchen**. The code checks itself on the 6th
digit; dine-in at end-of-meal branches has no payment screen (paid from the bill); name and number
stay between orders; **Not you?** forgets the guest. Every order still has a confirmed number
(ready for CRM and loyalty). Next: staff step cuts (3c–3d).

Done (2026-12-11, audit Phase 3c · payments, ADR-073): **Print receipt** in every "collected"
message; **Fix how it was paid** on a payment taken in person (the way only, the drawer follows;
15 minutes for whoever took it, then managers; refused once the drawer is closed); **Open
register** opens the drawer on the collect form itself, keeping the payment; "Leave unpaid" is now
**Write off part of the bill**. Next: 3d (Add round on top, Free from Home, sold-out sheet, Taken
today).

Done (2026-12-11, audit Phase 3d · staff steps): the table page's top button is **Add round** when
one order is still to pay; a paid table waiting 20 minutes has **Free** on its home tile, and the
Free dialog has **Free and mark clean**; Home's **Mark sold out** opens a dish search, with
**Undo** in the saved message; a **Taken today** card on Home. No migration (the branch config
now sends `ordering.cleanTables`). Next: 3e (setup checklist, choose the phone tabs).

Done (2026-12-11, audit Phase 3e): **Get ready for your first guests** on Home for owners and
managers (dishes, payment QR codes, tax number, branch photo, staff, print table QR codes; each
ticks itself and opens its page; hidden on this device on request), and **Edit tabs** in the
phone's More sheet (up to four pages of one's own on the bottom bar, kept on that phone). No
backend change.

Done (2026-12-11, audit Phase 3b · fewer guest steps): the bill opens on **Just my orders** when the
guest has something to pay; **Order placed** offers Call waiter, **Pay my bill** (straight to the
pay page: 3 taps), and View order with tracking off; takeaway and delivery links open the menu
directly (no welcome screen); bigger ADD pills, steppers, round "+" and chips (36 px) and 12 px
small labels. Guest app only, no migration. Audit Phase 3 is complete.

Done (2026-12-11, audit Phase 4a–4b · speed, backend ADR-074): staff sign-in checks kept 30 s
(cleared everywhere by any change to access); a branch's floor, today's orders, bookings and
payment history built once for all its screens (up to 5 s, dropped by any change there); the
staff bar reads `GET …/service/summary` instead of the whole board; live events grouped over
500 ms; payments carry their branch (migration `20261222090000_transaction_branch`). Measured on a
busy branch: database work about 8× less, API CPU about 3× less.

Done (2026-12-11, audit Phase 4c–4d · guest speed): the guest branch list asks for one restaurant
only (`GET /branches?of=`, falls back to the full list when no branch is known); guest reads that
haven't changed come back `304` with no body (ETag); guest pages no longer load staff code (staff
hooks and reads in their own files, guest files call only guest endpoints, only CSS marked as
having side effects). Guest menu page JavaScript 242 → 229 KB gzipped (most of what's left is
React and Next).

Done (2026-12-11, compact order list, backend ADR-075): staff screens ask for today's orders with
`?compact=1`; the backend leaves out each order's repeated item list and every empty choice, and
the app puts them back. At 78 orders: 201 → 129 KB of JSON, 8.9 → 6.7 KB gzipped, about half the
time to read on a tablet. Still to do: drop the unscoped branch list (`GET /branches` without
`?of=`) about a week after Phase 4 is live: the app then never falls back to it, and the backend
answers it with an empty list.

Done (2026-12-14, Nepali dates BS1, backend ADR-077): a branch shows its dates in the Nepali
calendar ("29 Mangsir 2082") when Settings › Branch details › **Dates shown in** says so; only
countries with their own calendar offer it (Nepal), and Nepal's branches start on it. Every date
written by the shared clock (`lib/clock`, `lib/nepaliCalendar`) follows: orders, payments,
reservations, cash register, stock, purchasing, the audit log, guests' My orders. Days sent and
kept stay English calendar days; exports and the platform console stay English. Migration
`20261223090000_branch_calendar`.

Done (2026-12-14, Nepali dates BS2): the screens that wrote dates their own way follow the
branch's calendar too: Reservations' day tiles and month calendar (Nepali months, Sunday first,
Page Up/Down a Nepali month), the rota planner, its WhatsApp message and My rota, the inventory
dashboard and batch dates (`clock.dayMonth`), and the Sales report's days, chart labels, period
and new-dish dates (`shortDay`, `axisDay`, `rangeText` take the calendar). The Sales report's
month columns stay English months, and its Excel export stays English. Attendance and offer
schedules show no dates. The privacy and terms pages' "Last updated" stays English.

Done (2026-12-14, Nepali dates BS3): staff date boxes are `components/admin/DateInput`. On a BS
branch it is a button showing the Nepali day that opens a Nepali month (the Reservations
`DayCalendar`, with a `today` ring) and a clear button unless `required`; elsewhere it is the
browser's date box as before. The value is always the English day. Used by time off, fix a
shift, offer dates, special opening days, stock entry, batch and production expiry, receive
and order expected dates, the date range filter, and the cash report (which keeps its own small
box on English branches). The platform console keeps the browser's date box.

Done (2026-12-14, Nepali dates BS4): **one calendar everywhere** (the user's rule): a branch
on English dates shows English dates only, one on Nepali dates Nepali only, on screens, prints
and Excel files alike. The Sales report no longer adds "· 29 Mangsir" on English branches, the
date box no longer shows the English date, and the privacy/terms "Last updated" and the legal
editor follow the branch. Excel days that were raw ("2026-11-18") stay raw on English branches
and read "2 Mangsir 2083" on Nepali ones (`fileDay`); dates and times use the branch's clock.
The Sales report on a BS branch counts months the Nepali way: This month / Last month start on
the 1st of a Nepali month, and a span of over 190 days is charted by Nepali month
(`trendBuckets`, `axisDay`, `salesPresets` take the calendar). Left as they are: tax documents
(invoices and the sales register CSV keep their BS date in Nepal, for the tax office), the
backend's CSV files (activity log, stock), file names, and the platform console.

Done (2026-12-14, inventory E1 quick wins): plain words for the refusals any form can meet
(`failedMessage`: no permission, not in the package, plan ended, gone meanwhile, too many tries,
server trouble), used by the inventory and kitchen screens that only said "Couldn't save"; a
search box in long pickers (`Select searchable`: ingredients, suppliers, dishes to copy from);
the kitchen records wastage with the manager's quick form; Correct stock picks its reason from
which way the number moves (Found more / Missing / Typing mistake, still changeable), with Add
and Take away behind "Add or take away instead"; "Supplier order #45", "Delivery #12",
"Purchase return #3" on screen (the supplier's print and WhatsApp keep "PO-0045"; order search
takes "#45"); two taps (`useTwoTaps`) to archive an item, delete a category, apply or cancel a
count, call back a transfer, write off expired stock, or replace a written recipe with a
template; starring a supplier says whose star it takes. Fixed: Purchases › Today asked for
price changes without the right (a 403 each visit); the stock-changes CSV ignored the screen's
kind and item filters (`movement`, `ingredient` on `GET …/exports/ledger`); the Get started
guide stopped without a word when a category couldn't be made; starting a count over an open
one now opens that count (`count_open` carries `countId`); the printed count sheet names the
right place; Print count sheet shows on phones.

Done (2026-12-14, inventory E2 easy setup): one item form (name, unit, category, how much now,
price; code, packs, a warning by hand, expiry and made here under More options), saved with its
opening stock in one step; warn levels that set themselves (`branch_ingredients.levels_auto`,
migration `20261224090000_auto_stock_levels`: ¼ of the opening amount at first, then about 3 and
7 days of the last two weeks' use, refreshed nightly by housekeeping; a level set by hand turns
them off, "Let the app set these" turns them back on), so Get started is three steps (the "Warn
me at" step is gone); supplier lists learn items ordered at a price; "New supplier" and "New
ingredient" beside the pickers in orders, deliveries and recipes add one without leaving the
form. Esc now closes only the top dialog when one opens from another.

Done (2026-12-14, inventory E3 easy buying): nothing is ordered twice: stock items carry
`onOrder` (what open supplier orders still bring), counted as had by Fill what's low, Ready
orders and "running out soon", and shown as "5 kg on order" on low and out items; a new order
carries an `entryId` (`purchase_orders.entry_id`, migration
`20261225090000_purchase_order_entry`), so sending it twice makes one. A new order starts with
what's low filled in for the chosen supplier. Receiving an order is two taps: its items arrive
ticked as ordered (untick or tap Different for what changed), and more than the order still
brings is pointed out. The kitchen's deliveries against an order take the order's prices, with
nothing for a manager to confirm.

Done (2026-12-14, inventory E4 recipes and sold-out modes): what happens when stock can't make
a dish is a branch setting on Recipes (`branches.stock_sold_out`, migration
`20261226090000_stock_sold_out_mode`): **hide** it (off the menu, as before), **warn** (stays on
the menu; Today says which dishes stock can't make and what's short) or **off**. Branches that
existed keep hide; new branches start on warn. An ingredient that never had stock entered never
hides a dish. Nepali branches get momo, chowmein, fried rice, thukpa, dal bhat, sekuwa, choila,
samay baji and more as recipe templates, and a Nepali kitchen group (buff, timur, bhatmas, chiura…)
in Get started's ready list.

Done (2026-12-14, inventory E5 right numbers without extra work): **Count these 5 today**: the
app picks up to five items a day (the most used, by value, that no count covered this week),
Today offers them in one tap (Count now, Carry on), and a daily count goes in by itself when
sent unless a difference is big (then a manager applies it); Start a count offers it first.
Every count now compares an item with the stock when it was first counted, so a delivery or
the kitchen's use during a long count is neither counted twice nor lost. What a transfer
brings short is recorded at the receiving branch as wastage, "Lost on the way", linked to the
transfer. Stock entered without a price takes the first real price it gets (not half of it),
stock shows "No price yet", and recipe costs say when some items have no price. Rounds the
kitchen never moved and nobody served no longer take stock by themselves after 12 hours (a
paid bill isn't proof food was made): Today lists them, "Mark all as made" (untick any that
weren't). Migration `20261227090000_stock_right_numbers` (wastage reason `transit`, count scope
`daily`).

Done (2026-12-14, inventory E6 new menu and plan split): Inventory is Today, Stock (Stock list,
Ingredients, Stock counts, Other branches), Recipes and Reports (More is gone). **Inventory
Advanced** is a package feature of its own, part of inventory (`inventoryAdvanced`, migration
`20261228090000_inventory_advanced_feature`, data only): in Platinum and Enterprise and for every
client that had inventory; Premium is Inventory Basic. Advanced: expiry dates, prepared items,
sending transfers, full and category counts, order approvals, purchase returns, price-rise
alerts, the food cost goal, Where stock went, Charts and exports. A client moved to Basic keeps
its records and what it already keeps (see staff-app › Inventory).

Done (2026-12-14, inventory E7 phones and final check): **Add to other branches** on a
supplier's Details (Inventory Advanced; ADR-083): the supplier and what they sell, at the same
prices, go to the branches ticked, only those in the same currency where the staff member manages
buying; a branch with a supplier of that name keeps it and gets what's missing. An ⓘ explains
each figure of Where stock went and Charts. Phones and tablets: purchasing dialogs fill the
screen below 1024px, "Not known yet" reads as words, explanation bubbles stay on screen. Checked
in a browser at 375px, 768px and 1280px against a scratch local database. No migration.

Hosting requirements (security headers, caching) are in the root
[README](../README.md#deploying).

## Known issues

- **The mock lags the backend.** A mock-only build numbers orders `A001` up without a token,
  answers today's orders only (it ignores `?from=&to=`), and has no events, plated ticks, rush
  or kitchen messages. It does not serve the newer areas at all: roles, cash register, shifts,
  inventory, purchasing, invoices, discounts, audit log and the Sales report exist only on the
  backend.
- **Branch id vs name.** `blr-indiranagar` is still the id of the Gurgaon branch. Ids are permanent
  keys (stored orders, sessions); only the display name changed. Do not rename the id.
- **Contract comments lag in places.** The JSDoc in `src/api/contracts/` does not list `POST /otp`'s
  400 `invalid_request`. `GET /payments/:id` is referred to as the real replacement for
  `…/simulate` but is not specified yet.

## Defined but not yet used

Kept in `src/config/masters` so features can adopt them without new lists:

- Rejection reasons and notification types (no feature uses them yet). Units of measurement are
  now used by Inventory.
- Tax types with effective dates: a catalogue. Bills use each branch's own tax settings; the
  effective dates are placeholders (`2024-04-01`).
- Reservation status has no "Arrived" step: bookings go from `booked` straight to `seated`.

## Related

- [Documentation index](README.md)
- [Architecture](architecture.md)
- [Data and API](data-and-api.md)
- [API contract](api-contract.md)
- [Masters and configuration](masters-and-config.md)
- [Testing](testing.md)
