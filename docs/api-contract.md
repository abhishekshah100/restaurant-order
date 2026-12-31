# Backend API contract

The HTTP contract for The Olive Table. `restaurant-backend` serves it (every route listed in
[`src/api/backend.ts`](../src/api/backend.ts)); the in-browser mock server answers the same
contract in a build without `NEXT_PUBLIC_BACKEND_URL` (only for the older endpoints: the ones
marked "backend only" have no mock).
[`src/api/contracts.ts`](../src/api/contracts.ts) is the authoritative source. It is a barrel that
re-exports one file per area in [`src/api/contracts/`](../src/api/contracts) (`orders.ts`,
`payments.ts`, `cash-register.ts`, `reports.ts`…): their types define every body and their JSDoc
every rule; this document organises it by endpoint. Links to `contracts.ts` below reach the type
through the barrel. Where the backend
answers differently from the mock (orders as data, its `{ success, data }` envelope), see
[data-and-api.md](data-and-api.md#connecting-restaurant-backend-area-by-area).

## Contents

- [Endpoint index](#endpoint-index)
- [Conventions](#conventions)
- [Error codes](#error-codes)
- [Guest session and OTP](#guest-session-and-otp)
- [Menu and reference data](#menu-and-reference-data)
- [Orders and rounds](#orders-and-rounds)
- [Payments](#payments)
- [Service requests](#service-requests)
- [Promotions and delivery quote](#promotions-and-delivery-quote)
- [Admin auth and branches](#admin-auth-and-branches)
- [Admin settings](#admin-settings)
- [Admin floor, tables and QR codes](#admin-floor-tables-and-qr-codes)
- [Admin orders and payments](#admin-orders-and-payments)
- [Admin menu](#admin-menu)
- [Reservations](#reservations)
- [Kitchen](#kitchen)
- [Admin staff, roles and modules](#admin-staff-roles-and-modules)
- [Admin tables: sections, notes, QR links and moves](#admin-tables-sections-notes-qr-links-and-moves)
- [Admin orders: history, extras and bills](#admin-orders-history-extras-and-bills)
- [Invoices and credit notes](#invoices-and-credit-notes)
- [Audit log](#audit-log)
- [Preparation stations](#preparation-stations)
- [Cash register](#cash-register)
- [Expenses](#expenses)
- [Reports](#reports)
- [Inventory](#inventory)
- [Purchasing](#purchasing)
- [Shifts and rota](#shifts-and-rota)
- [More menu, reservation and guest endpoints](#more-menu-reservation-and-guest-endpoints)
- [Developer setup](#developer-setup)
- [Platform console](#platform-console)
- [Related](#related)

## Endpoint index

The endpoints described one by one below. Paths are relative to the API base URL. The areas added
since (staff and roles, table sections and moves, order extras, invoices, the audit log, the cash
register, reports, inventory, purchasing, shifts and rota) are summarised in tables in their own
sections further down. The full list the backend serves is `BACKEND_ROUTES` in
[`src/api/backend.ts`](../src/api/backend.ts); the events stream is read separately
([`GET …/events`](#get-adminbranchesbranchidevents)).

| Method | Path                                                                                                                                              | Area                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| POST   | [`/sessions`](#post-sessions)                                                                                                                     | Guest session and OTP            |
| PATCH  | [`/sessions/:id`](#patch-sessionsid)                                                                                                              | Guest session and OTP            |
| POST   | [`/otp`](#post-otp)                                                                                                                               | Guest session and OTP            |
| POST   | [`/otp/verify`](#post-otpverify)                                                                                                                  | Guest session and OTP            |
| POST   | [`/otp/pass`](#post-otppass)                                                                                                                      | Guest session and OTP            |
| GET    | [`/restaurant`](#get-restaurant)                                                                                                                  | Menu and reference data          |
| GET    | [`/branches`](#get-branches)                                                                                                                      | Menu and reference data          |
| GET    | [`/branches/:id/config`](#get-branchesidconfig)                                                                                                   | Menu and reference data          |
| GET    | [`/branches/:id/status`](#get-branchesidstatus)                                                                                                   | Menu and reference data          |
| GET    | [`/branches/:id/menu`](#get-branchesidmenu)                                                                                                       | Menu and reference data          |
| GET    | [`/branches/:id/promotions`](#get-branchesidpromotions)                                                                                           | Menu and reference data          |
| GET    | [`/branches/:id/floors`](#get-branchesidfloors)                                                                                                   | Menu and reference data          |
| GET    | [`/help`](#get-help)                                                                                                                              | Menu and reference data          |
| GET    | [`/content/:namespace`](#get-contentnamespace)                                                                                                    | Menu and reference data          |
| GET    | [`/orders`](#get-orders)                                                                                                                          | Menu and reference data          |
| POST   | [`/orders`](#post-orders)                                                                                                                         | Orders and rounds                |
| GET    | [`/orders/:id`](#get-ordersid)                                                                                                                    | Orders and rounds                |
| GET    | [`/sessions/:id/orders`](#get-sessionsidorders)                                                                                                   | Orders and rounds                |
| GET    | [`/tables/:branchId/:table/orders`](#get-tablesbranchidtableorders)                                                                               | Orders and rounds                |
| POST   | [`/orders/:id/rounds`](#post-ordersidrounds)                                                                                                      | Orders and rounds                |
| PATCH  | [`/orders/:id`](#patch-ordersid)                                                                                                                  | Orders and rounds                |
| POST   | [`/orders/:id/cancel`](#post-ordersidcancel)                                                                                                      | Orders and rounds                |
| POST   | [`/payments`](#post-payments)                                                                                                                     | Payments                         |
| POST   | [`/payments/:id/simulate`](#post-paymentsidsimulate)                                                                                              | Payments                         |
| POST   | [`/service-requests`](#post-service-requests)                                                                                                     | Service requests                 |
| DELETE | [`/service-requests/:id`](#delete-service-requestsid)                                                                                             | Service requests                 |
| GET    | [`/sessions/:id/service-requests`](#get-sessionsidservice-requests)                                                                               | Service requests                 |
| POST   | [`/promos/validate`](#post-promosvalidate)                                                                                                        | Promotions and delivery quote    |
| POST   | [`/delivery/quote`](#post-deliveryquote)                                                                                                          | Promotions and delivery quote    |
| POST   | [`/admin/sessions`](#post-adminsessions)                                                                                                          | Admin auth and branches          |
| DELETE | [`/admin/sessions/current`](#delete-adminsessionscurrent)                                                                                         | Admin auth and branches          |
| GET    | [`/admin/branches`](#get-adminbranches)                                                                                                           | Admin auth and branches          |
| POST   | [`/admin/branches`](#post-adminbranches)                                                                                                          | Admin auth and branches          |
| DELETE | [`/admin/branches/:branchId`](#delete-adminbranchesbranchid)                                                                                      | Admin auth and branches          |
| PATCH  | [`/admin/branches/:branchId/status`](#patch-adminbranchesbranchidstatus)                                                                          | Admin auth and branches          |
| GET    | [`/admin/branches/:branchId/settings`](#get-adminbranchesbranchidsettings)                                                                        | Admin settings                   |
| PATCH  | [`/admin/branches/:branchId/settings`](#patch-adminbranchesbranchidsettings)                                                                      | Admin settings                   |
| GET    | [`/admin/branches/:branchId/service`](#get-adminbranchesbranchidservice)                                                                          | Admin floor, tables and QR codes |
| GET    | [`/admin/branches/:branchId/service/summary`](#get-adminbranchesbranchidservicesummary)                                                           | Admin floor, tables and QR codes |
| GET    | [`/admin/branches/:branchId/tables`](#get-adminbranchesbranchidtables)                                                                            | Admin floor, tables and QR codes |
| GET    | [`/admin/branches/:branchId/tables/qr-codes`](#get-adminbranchesbranchidtablesqr-codes)                                                           | Admin floor, tables and QR codes |
| GET    | [`/admin/branches/:branchId/tables/:table`](#get-adminbranchesbranchidtablestable)                                                                | Admin floor, tables and QR codes |
| POST   | [`/admin/branches/:branchId/tables/:table/free`](#post-adminbranchesbranchidtablestablefree)                                                      | Admin floor, tables and QR codes |
| POST   | `/admin/branches/:branchId/tables/:table/clean` (see Free table)                                                                                  | Admin floor, tables and QR codes |
| GET    | [`/admin/branches/:branchId/floors`](#get-adminbranchesbranchidfloors)                                                                            | Admin floor, tables and QR codes |
| PATCH  | [`/admin/branches/:branchId/floors`](#patch-adminbranchesbranchidfloors)                                                                          | Admin floor, tables and QR codes |
| GET    | [`/admin/branches/:branchId/orders`](#get-adminbranchesbranchidorders)                                                                            | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/tables/:table/orders`](#post-adminbranchesbranchidtablestableorders)                                                  | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/orders/phone`](#post-adminbranchesbranchidordersphone)                                                                | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/orders/counter`](#post-adminbranchesbranchidorderscounter)                                                            | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/orders/:id/rounds`](#post-adminbranchesbranchidordersidrounds)                                                        | Admin orders and payments        |
| PATCH  | [`/admin/branches/:branchId/orders/:id/rounds/:round`](#patch-adminbranchesbranchidordersidroundsround)                                           | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/orders/:id/payment`](#post-adminbranchesbranchidordersidpayment)                                                      | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/tables/:table/payment`](#post-adminbranchesbranchidtablestablepayment)                                                | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/orders/:id/refund`](#post-adminbranchesbranchidordersidrefund)                                                        | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/orders/:id/cancel`](#post-adminbranchesbranchidordersidcancel)                                                        | Admin orders and payments        |
| POST   | [`/admin/branches/:branchId/orders/:id/served`](#post-adminbranchesbranchidordersidserved)                                                        | Admin orders and payments        |
| POST   | [`/admin/service-requests/:id/acknowledge`](#post-adminservice-requestsidacknowledge)                                                             | Admin orders and payments        |
| POST   | [`/admin/service-requests/:id/resolve`](#post-adminservice-requestsidresolve)                                                                     | Admin orders and payments        |
| PATCH  | [`/admin/branches/:branchId/menu/dishes/:slug/availability`](#patch-adminbranchesbranchidmenudishesslugavailability)                              | Admin menu                       |
| POST   | [`/admin/branches/:branchId/menu/dishes`](#post-adminbranchesbranchidmenudishes)                                                                  | Admin menu                       |
| PATCH  | [`/admin/branches/:branchId/menu/dishes/:slug`](#patch-adminbranchesbranchidmenudishesslug)                                                       | Admin menu                       |
| PATCH  | [`/admin/branches/:branchId/menu/prices`](#patch-adminbranchesbranchidmenuprices)                                                                 | Admin menu                       |
| DELETE | [`/admin/branches/:branchId/menu/dishes/:slug`](#delete-adminbranchesbranchidmenudishesslug)                                                      | Admin menu                       |
| PATCH  | [`/admin/branches/:branchId/menu/categories/:categoryId/order`](#patch-adminbranchesbranchidmenucategoriescategoryidorder)                        | Admin menu                       |
| PATCH  | [`/admin/branches/:branchId/menu/categories`](#patch-adminbranchesbranchidmenucategories)                                                         | Admin menu                       |
| POST   | [`/admin/branches/:branchId/menu/images`](#post-adminbranchesbranchidmenuimages)                                                                  | Admin menu                       |
| GET    | [`/admin/branches/:branchId/reservations`](#get-adminbranchesbranchidreservations)                                                                | Reservations                     |
| POST   | [`/admin/branches/:branchId/reservations`](#post-adminbranchesbranchidreservations)                                                               | Reservations                     |
| PATCH  | [`/admin/branches/:branchId/reservations/:id`](#patch-adminbranchesbranchidreservationsid)                                                        | Reservations                     |
| PATCH  | [`/admin/branches/:branchId/reservations/:id/status`](#patch-adminbranchesbranchidreservationsidstatus)                                           | Reservations                     |
| PATCH  | [`/admin/branches/:branchId/orders/:id/rounds/:round/status`](#patch-adminbranchesbranchidordersidroundsroundstatus)                              | Kitchen                          |
| PATCH  | [`/admin/branches/:branchId/orders/:id/rounds/:round/items/:position/plated`](#patch-adminbranchesbranchidordersidroundsrounditemspositionplated) | Kitchen                          |
| PATCH  | [`/admin/branches/:branchId/orders/:id/rush`](#patch-adminbranchesbranchidordersidrush)                                                           | Kitchen                          |
| POST   | [`/admin/branches/:branchId/orders/:id/messages`](#post-adminbranchesbranchidordersidmessages)                                                    | Kitchen                          |
| GET    | [`/admin/branches/:branchId/events`](#get-adminbranchesbranchidevents)                                                                            | Kitchen                          |
| GET    | [`/admin/branches/:branchId/reports/sales`](#get-adminbranchesbranchidreportssales)                                                               | Reports                          |
| GET    | [`/admin/branches/:branchId/reports/sales/branches`](#get-adminbranchesbranchidreportssalesbranches)                                              | Reports                          |
| GET    | [`/admin/branches/:branchId/reports/kitchen`](#get-adminbranchesbranchidreportskitchen)                                                           | Reports                          |
| GET    | [`/admin/branches/:branchId/reports/profit-loss`](#get-adminbranchesbranchidreportsprofit-loss)                                                   | Reports                          |

## Conventions

- **Base URL.** With `NEXT_PUBLIC_BACKEND_URL` set (for example `https://api.example.com/v1`),
  the routes in `BACKEND_ROUTES` go to `${NEXT_PUBLIC_BACKEND_URL}/<path>`. Otherwise paths are
  relative to `NEXT_PUBLIC_API_BASE_URL`, and the app sends no suffix when
  `NEXT_PUBLIC_API_SUFFIX` is `""`.
- **Envelope.** The backend answers `{ success, data }`; the client unwraps it, so the shapes
  below are the `data` (see [data-and-api.md](data-and-api.md#connecting-restaurant-backend-area-by-area)).
- **JSON.** Request and response bodies are JSON (`Content-Type: application/json`). A `204`
  response has no body. Path segments are URL-encoded by the client.
- **Guest identity.** Guest endpoints are unauthenticated; they carry a `sessionId` (from
  `POST /sessions`) in the body or path. The server derives branch, mode and table from the session,
  never from the body.
- **Staff auth.** Every `/admin/*` endpoint except `POST /admin/sessions` requires
  `Authorization: Bearer <token>` with the token from `POST /admin/sessions`. A missing, unknown or
  expired token is `401 unauthorized`; a branch (or an order or request of a branch) the admin
  does not manage is `403 forbidden`.
- **Permissions.** Staff endpoints check the role's permissions at the branch (`orders.view`,
  `cash.manage`, `reports.view`…); a missing one is `403 forbidden`.
- **Caching.** The app asks the backend with `cache: 'no-cache'`: the browser always checks, and
  the guests' public reads (the branch list, a branch's config, status, menu and promotions) carry
  a weak `ETag`, so an unchanged one comes back `304` with no body. Staff answers are `no-store`.
- **Files.** CSV exports and private photos are read as bytes with `backendBlob` (backend only).
- **Errors.** Any failure is a non-2xx status with an [`ApiErrorBody`](../src/api/contracts.ts):
  `{ error, ...extras }`. See [Error codes](#error-codes).
- **Money.** Amounts are numbers in major units of the branch currency (`Price`), for example
  `1424.5`. The server computes every price; client-sent amounts are only `amount` and `tip` on
  staff payments and refunds.
- **Times.** Epoch milliseconds on sessions, OTP challenges, payments and admin sessions
  (`expiresAt`, `sentAt`, `resendAt`, `createdAt`). ISO 8601 strings on orders, rounds,
  reservations and pickup slots (`placedAt`, `at`, `pickupAt`). "Today" is always the branch's day
  in its own time zone.
- **Order lines.** Clients send what was chosen ([`OrderLineRequest`](../src/api/contracts.ts):
  the dish, size, choices, add-ons and quantity); the server prices each line from its menu.

```json
{ "error": "otp_wrong_code", "attemptsLeft": 2, "resendAt": 1760870400000 }
```

## Error codes

`ApiErrorCode` in [`contracts/errors.ts`](../src/api/contracts/errors.ts). Extra fields appear on the error body
where listed.

### General and auth

| Code                  | Status | Meaning                                                                                                                    |
| --------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------- |
| `invalid_request`     | 400    | Malformed body or a value the rules refuse; extra `fields` (backend: `[{ in, path, message }]`, read with `invalidFields`) |
| `not_found`           | 404    | No such order, payment, request, table or dish                                                                             |
| `invalid_credentials` | 401    | No staff account matches identity and password                                                                             |
| `unauthorized`        | 401    | No admin token, an unknown one, or an expired session                                                                      |
| `forbidden`           | 403    | The admin does not manage this branch                                                                                      |
| `rate_limited`        | 429    | Too many requests from this device; try later                                                                              |

### Guest session and OTP

| Code                  | Status    | Meaning                                                 |
| --------------------- | --------- | ------------------------------------------------------- |
| `session_not_found`   | 404 / 410 | Guest session unknown or expired; scan again            |
| `otp_not_sent`        | 409       | No OTP was sent to this number in this session          |
| `otp_resend_too_soon` | 429       | Cooldown not over; extra `resendAt`                     |
| `otp_wrong_code`      | 422       | Wrong code; extra `attemptsLeft` (mock also `resendAt`) |
| `otp_locked`          | 423       | No attempts left; extra `attemptsLeft: 0`               |
| `guest_pass_invalid`  | 422       | The guest pass is not valid here; ask for a code        |
| `phone_not_verified`  | 403       | The session's mobile number is not verified             |
| `qr_invalid`          | 403       | The table link's QR token is missing, forged or another |

### Ordering

| Code                     | Status | Meaning                                                      |
| ------------------------ | ------ | ------------------------------------------------------------ |
| `empty_order`            | 422    | Nothing orderable in the order                               |
| `item_unavailable`       | 422    | A dish or size is sold out or off; extra `items`             |
| `mode_unavailable`       | 409    | Mode not the session's or not offered here                   |
| `area_not_served`        | 422    | The branch does not deliver to this area                     |
| `below_minimum`          | 422    | Below the mode's or code's minimum; extra `shortBy`          |
| `pickup_unavailable`     | 422    | The pickup slot is no longer on offer                        |
| `window_closed`          | 409    | Too late to change or cancel the order or round              |
| `order_closed`           | 409    | The order is cancelled (or finished, for some actions)       |
| `ordering_unavailable`   | 409    | The branch is paused or closed for guest orders              |
| `table_disabled`         | 409    | The table is out of service                                  |
| `not_ready`              | 409    | The order or round is not ready to serve                     |
| `too_many_unpaid_orders` | 409    | Unproven number or visit: 2 unpaid takeaways/deliveries open |

`item_unavailable` also answers, by name, a dish no longer on the menu, a dish with sizes sent
without one of its own, and a dish with more add-ons than it allows (ADR-095), for every order,
round and change, guest's or staff's. Nothing is stored; the order is checked and sent again. A
promo code's quote still prices only what it can.

### Payments

| Code                | Status | Meaning                                                       |
| ------------------- | ------ | ------------------------------------------------------------- |
| `payment_required`  | 402    | An online method needs a succeeded payment; extra `amountDue` |
| `payment_conflict`  | 409    | Payment not pending, already used, or does not match          |
| `nothing_to_pay`    | 409    | None of the orders can be paid                                |
| `nothing_to_refund` | 409    | Nothing paid on the order is left to refund                   |

### Promotions

| Code                      | Status | Meaning                                               |
| ------------------------- | ------ | ----------------------------------------------------- |
| `promo_invalid`           | 422    | No such code at the branch, paused, or not usable yet |
| `promo_expired`           | 422    | The code's `validTo` has passed                       |
| `promo_mode_not_eligible` | 422    | The code is not for the session's order mode          |
| `promo_limit_reached`     | 422    | The guest has used the code `perGuestLimit` times     |
| `promo_used_up`           | 422    | All guests together have used it `totalLimit` times   |
| `promo_code_taken`        | 409    | Staff: the branch has a code with that name           |
| `promo_code_used`         | 409    | Staff: orders have the code; pause it instead         |

### Service, floor and branches

| Code                 | Status | Meaning                                                |
| -------------------- | ------ | ------------------------------------------------------ |
| `dine_in_only`       | 409    | Waiter and bill requests need a dine-in session        |
| `request_closed`     | 409    | The waiter call or bill request was already dealt with |
| `table_taken`        | 409    | Another booking holds the table; extra `reservation`   |
| `reservation_closed` | 409    | The booking cannot change that way any more            |
| `table_in_use`       | 409    | A table the plan drops is in use; extra `tables`       |
| `last_branch`        | 409    | The admin's only branch cannot be removed              |
| `branch_in_use`      | 409    | The branch has unfinished or unpaid orders today       |

### Money, stock and team

All are backend only. The extras each carries are in its JSDoc.

| Code                                                                                           | Status | Meaning                                                                     |
| ---------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------- |
| `bill_open`                                                                                    | 409    | The table still owes money (`due`)                                          |
| `register_closed`, `register_open`                                                             | 409    | No cash register is open / one already is                                   |
| `expense_movement`, `drawer_closed`                                                            | 409    | An expense's cash changes with it / its drawer closed                       |
| `expense_cancelled`, `entry_changed`                                                           | 409    | The expense is cancelled / what this form sent is saved and differs         |
| `supplier_movement`, `payments_off`, `payments_started`                                        | 409    | A supplier's cash changes with its payment / not started / started and paid |
| `payment_exceeds`, `payment_cancelled`                                                         | 409    | More than the supplier is owed (`owed`) / the payment is cancelled          |
| `count_differs`                                                                                | 409    | The close count differs (`expected`, `difference`, `methods`)               |
| `day_open`, `day_signed_off`                                                                   | 409    | A session that day is open / the day is signed off                          |
| `invoice_issued`                                                                               | 409    | The tax invoice is issued: the buyer can't change                           |
| `table_occupied`, `nothing_to_move`                                                            | 409    | The table to move to has guests / nobody to move                            |
| `bill_paid`                                                                                    | 409    | Paid in full: more is a new order, money back a refund (not a discount)     |
| `discount_limit`                                                                               | 403    | More off than the giver's limit (`limit`)                                   |
| `deposit_exists`                                                                               | 409    | The booking already has a deposit                                           |
| `feature_disabled`                                                                             | 403    | The restaurant doesn't have this module (`feature`)                         |
| `plan_limit`                                                                                   | 403    | The package allows no more (`limit`, `max`, `used`)                         |
| `plan_locked`                                                                                  | 403    | The plan ended (past grace) or is suspended (`status`)                      |
| `name_taken`, `opening_done`, `not_tracked`, `ingredient_in_use`                               | 409    | Inventory conflicts                                                         |
| `count_open`, `count_closed`, `count_needs_notes`, `transfer_closed`                           | 409    | Stock counts and transfers                                                  |
| `expiry_required`                                                                              | 400    | These items track expiry: give the date (`ingredients`)                     |
| `po_not_editable`, `po_not_approved`, `po_closed`, `return_exceeds`, `supplier_in_use`         | 409    | Purchasing                                                                  |
| `supplier_item_gone`                                                                           | 409    | Kept as it was, but off the supplier's list (`ingredients`)                 |
| `role_system`, `role_in_use`, `staff_exists`, `account_elsewhere`, `own_account`, `last_admin` | 409    | Staff and roles                                                             |
| `wrong_password`                                                                               | 401    | The current password is wrong (changing one's own)                          |
| `password_change_required`                                                                     | 403    | Choose your own password before going on                                    |
| `shift_type_exists`, `shift_overlap`, `time_off_overlap`, `colleague_busy`, `swap_open`        | 409    | Rota and shifts                                                             |
| `offer_scope_unknown`                                                                          | 422    | An offer names categories or dishes the menu lacks                          |

Extras: `attemptsLeft` (number), `resendAt` (epoch ms), `shortBy` and `amountDue` (`Price`),
`items` (dish names), `reservation` (`{ id, guestName, at }`), `tables`
([`TableInUse[]`](../src/api/contracts.ts): `{ number, reason, change }`).

## Guest session and OTP

### POST /sessions

Opens a guest session: dine-in at a table (one per QR scan and device), or takeaway or delivery
from an outlet.

- **Auth:** none.
- **Request:** [`CreateSessionRequest`](../src/api/contracts.ts) (`SessionStart`):
  `{ branchId, mode: 'dineIn', table, qrToken? }` or `{ branchId, mode, deliveryArea? }`.
- **Response:** `201` [`CreateSessionResponse`](../src/api/contracts.ts) (`GuestSession`:
  `{ id, branchId, mode, table?, floor?, deliveryArea?, startedAt, expiresAt, qrToken? }`;
  `floor` is the floor plan's area the table is in, shown on the welcome screen).
- **Errors:** `400 invalid_request`, `409 table_disabled`, `422 area_not_served`.
- **Rules:**
  - Verify the signed `qrToken` when sent (issued by `GET /admin/branches/:branchId/tables/qr-codes`).
  - Unknown branch, a table outside the branch's range, a table on a non-dine-in session, or a mode
    the branch does not offer is `400`.
  - The server sets `expiresAt` (mock: 6 hours).

### PATCH /sessions/:id

Orders another way, or to another delivery area, within the same session (cart, checkout and
orders stay with it).

- **Auth:** none.
- **Request:** [`UpdateSessionRequest`](../src/api/contracts.ts) `{ mode?, deliveryArea? }`.
- **Response:** `200` `GuestSession`.
- **Errors:** `400 invalid_request`, `404 session_not_found`, `409 mode_unavailable`,
  `422 area_not_served`.
- **Rules:**
  - Dine-in only for a session that has a scanned table; only modes the branch offers.

### POST /otp

Texts a one-time code to the guest's mobile number for this session.

- **Auth:** none.
- **Request:** [`SendOtpRequest`](../src/api/contracts.ts) `{ sessionId, phone, resend? }`.
- **Response:** `200` [`OtpChallenge`](../src/api/contracts.ts)
  `{ phone, sentAt, resendAt, attemptsLeft, maxAttempts, verified }`.
- **Errors:** `400 invalid_request`, `404 session_not_found`, `409 otp_not_sent`,
  `429 otp_resend_too_soon` (`resendAt`).
- **Rules:**
  - `phone` is national digits valid for the branch's `mobile` rules; otherwise `400`.
  - A first send, or a new number, always goes out.
  - `resend: true` re-sends to the same number (`409 otp_not_sent` for a different one) and is
    refused until the cooldown ends (mock: 30 s), except straight after a wrong code.
  - A number already verified in this session stays verified when sent again: nothing is texted
    and the answer is `verified: true` with a fresh `pass`.
  - Before launch (backend `OTP_SKIP_CODE`, ADR-076) every number given is verified at once the
    same way, so the app never shows the code screen.

### POST /otp/verify

Checks the code.

- **Auth:** none.
- **Request:** [`VerifyOtpRequest`](../src/api/contracts.ts) `{ sessionId, phone, code }`.
- **Response:** `200` [`VerifyOtpResponse`](../src/api/contracts.ts) `{ verified: true, phone, pass }`.
- **Errors:** `400 invalid_request`, `404 session_not_found`, `409 otp_not_sent`,
  `422 otp_wrong_code` (`attemptsLeft`), `423 otp_locked` (`attemptsLeft: 0`).
- **Rules:**
  - A fixed number of attempts per code (mock: 3); then a new code must be requested.
  - Verification is per session and number; it gates `POST /orders` and `POST /orders/:id/rounds`.
  - `pass` is the guest pass for this number at this restaurant (180 days; restaurant-backend ›
    ADR-072); the website keeps it on the device.

### POST /otp/pass

Confirms the number with a guest pass from an earlier visit, so no code is texted.

- **Auth:** none.
- **Request:** [`GuestPassRequest`](../src/api/contracts.ts) `{ sessionId, pass }`.
- **Response:** `200` [`VerifyOtpResponse`](../src/api/contracts.ts) `{ verified: true, phone, pass }`.
- **Errors:** `400 invalid_request`, `404 session_not_found`, `422 guest_pass_invalid`.
- **Rules:**
  - The pass must be signed by the server, unexpired, for the session's restaurant, and its number
    valid for the branch. Then the session's number counts as verified.
  - A pass given while the fixed test code is on is refused once real SMS is on.
  - On `guest_pass_invalid` the website forgets the pass and asks for a code.
  - Mock: the pass is `mock.<restaurantId>.<phone>`.

## Menu and reference data

Reference endpoints are read-only and unauthenticated. The branches, their config, status,
menus, promotions and floors come from the backend (in a mock-only build, from the mock server,
marked "mock-owned"); `GET /restaurant`, `/help`, `/content/*` and the drawn `GET /orders` stay
static files in `public/api`. See [data-and-api.md](data-and-api.md#reference-data) for file
contents.

### GET /restaurant

The brand: name, `defaultBranchId` and social links. Static, from the build: one site serves
every restaurant, so guest screens show the branch's own name (`brandName`), tagline
(`BranchConfig.tagline`) and social links (`help.social`) instead.

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `Restaurant` ([`src/types/restaurant.ts`](../src/types/restaurant.ts)).
- **Errors:** none specified.
- **Rules:**
  - Static reference data; changes only with a deploy.

### GET /branches

Every branch in brief: its restaurant, where it is, its week and status, and which ways it
takes orders.

- **Auth:** none.
- **Request:** optional `?of=<branchId>`: only the outlets of that branch's restaurant (`[]` for an
  unknown or removed branch). The app sends the branch it knows (`api/branchScope › knownBranchId`:
  the admin's branch, the link's `?branch=`, the guest's session, else the last outlet) and reads
  the plain list when it knows none or gets `[]`. The plain list is kept for one release.
- **Response:** `200` `BranchSummary[]` ([`src/types/branch.ts`](../src/types/branch.ts)).
- **Errors:** `400` for a malformed `of`.
- **Rules:**
  - Data, not words: `schedule` (the week in 24-hour local `HH:MM`, last orders, takeaway's and
    delivery's own weeks, special dates), `status` (what staff set, else what the week says),
    `statusUntil` (ISO, only while staff have it paused or closed) and `modeStatus` for takeaway
    and delivery. The screens word every time from these (`lib/branchHours › branchTimes`).
  - `modes` says only which modes are on; their rules are in `GET /branches/:id/config`.
  - `calendar` (2026-12-14, backend ADR-077): `bs` when the branch shows dates in the Nepali
    calendar (`lib/clock` writes "29 Mangsir 2082"), else `ad`; missing (older server): `ad`.
    Every day sent or kept is still an English calendar day.
  - `restaurantId`: the restaurant (client) the branch belongs to. One site serves every
    restaurant, so the start screen lists only the outlets of the guest's restaurant.
  - Reflects staff settings at once: details, hours, services, added and removed branches.
  - The app reads it once per visit (again after 10 minutes or on window focus); the status
    alone is polled with `GET /branches/:id/status`.

### GET /branches/:id/config

One branch's rules for ordering there, read for the guest's own branch (and by staff working
there).

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `BranchConfig` ([`src/types/branch.ts`](../src/types/branch.ts)):
  `{ id, currency, mobile, tax, payments, dietary, modes, ordering, prepMinutes }`.
- **Errors:** `404 not_found` (unknown or removed branch).
- **Rules:**
  - `tagline` (absent when blank): the restaurant's one line under its brand on the welcome and
    start screens (Settings › Branch details), the same for every branch of the restaurant.
  - `tax` carries the bill's rules: service charge, tax lines (none while the branch does not
    charge tax), rounding, `invoiceKey` (what the bill is called: `gst`, `vat`, or
    `billOfSupply` / `bill` with tax off), and `taxId` / `taxIdKey` (GSTIN, PAN).
  - `ordering.cleanTables` (2026-12-11): the branch's **Clean tables before the next guests**
    (Settings › Ways to order). Staff screens read it to offer **Free and mark clean**.
  - `ordering.phoneCode: false` (2026-12-14, before SMS goes live; backend `OTP_SKIP_CODE`,
    ADR-076): numbers are confirmed without a code, so checkout's button reads **Continue** (not
    **Send OTP**) and the phone hint doesn't promise an SMS. Missing: codes are texted.
  - The screens join it to the summary as one `Branch` (`api/hooks › useBranch`). Trusted as
    long as the branch list (10 minutes, window focus).

### GET /branches/:id/status

Just a branch's status now: what changes during service, without its settings.

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `BranchLiveStatus` ([`src/types/branch.ts`](../src/types/branch.ts)):
  `{ id, status, statusUntil?, modeStatus }`.
- **Errors:** `404 not_found` (unknown or removed branch).
- **Rules:**
  - The same values as the branch in `GET /branches` at that moment.
  - Polled every 60 s only on pages where guests order (menu, dish, search, cart, checkout:
    `BranchStatusWatch`), so a pause or close reaches them within a minute. The newer of this and
    the branch list wins (`withLiveStatus`).

### GET /branches/:id/menu

One branch's categories, dishes and curated lists, staff changes included (mock-owned).

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `MenuData` ([`src/types/menu.ts`](../src/types/menu.ts)).
- **Errors:** `404 not_found` (unknown branch).
- **Rules:**
  - Includes availability (sold out, off today, sizes off) so guests, the order pad and pricing
    agree; the app re-reads it after 60 s and on window focus.
  - A variant carries its own `veg` only when it differs from the dish's ("Clear Soup": Veg /
    Chicken); without it, the dish's mark. An order line's `veg` is its variant's.
  - A branch created by `POST /admin/branches` starts with its source branch's menu.

### GET /branches/:id/promotions

The branch's promo codes and automatic offers (mock-owned).

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `BranchPromotions` ([`src/types/promotion.ts`](../src/types/promotion.ts)).
- **Errors:** `404 not_found` (unknown branch).
- **Rules:**
  - Offers apply by themselves to dishes in scope on their days and hours (branch time).
  - Every server price applies offers first (per item, at pricing time, recorded as
    `OrderItem.offer`), then the code (on the item total after offers); both before service charge
    and tax when the branch's `tax.discountBeforeTax` is true.
  - Paused and hidden codes, and codes used as often as they can be, are left out. Nothing here says
    a hidden code exists, or what a code's limit in all is.

### GET /branches/:id/floors

The branch's areas and tables (the `floors.json` shape).

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `FloorPlanLayout` ([`src/types/admin.ts`](../src/types/admin.ts)).
- **Errors:** none specified.
- **Rules:**
  - Today only the mock server's seed; staff read `GET /admin/branches/:branchId/floors`.
  - Each table carries `freed` (see `POST …/tables/:table/free`). A `paidSeated` table also
    carries `paidAt` (ISO, the last payment on its bills), so the waiter home can flag one left
    unfreed (2026-12-09).

### GET /help

The Help dialogs (Payment help, Allergens and FAQs).

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `HelpTopics` ([`src/types/help.ts`](../src/types/help.ts)).
- **Errors:** none specified.
- **Rules:**
  - Static reference data.

### GET /content/:namespace

Screen copy for one area: `common`, `home`, `menu`, `cart`, `checkout`, `orders`, `service`,
`status`, `kitchen`, `legal` (the privacy notice and terms pages' words and the built-in copy
of Restova's text, read only by `/privacy/` and `/terms/`).

- **Auth:** none.
- **Request:** none.
- **Response:** `200` the namespace's JSON (`ContentMap[ns]` in
  [`src/api/queries.ts`](../src/api/queries.ts)).
- **Errors:** none specified.
- **Rules:**
  - Keys must match `public/api/content/<namespace>.json` exactly; the app type-checks them.

### GET /orders

The drawn order history and the delivery riders.

- **Auth:** none.
- **Request:** none.
- **Response:** `200` `OrdersResponse` ([`src/types/order.ts`](../src/types/order.ts)).
- **Errors:** none specified.
- **Rules:**
  - Mock seed only; screens read orders through the endpoints below. A real backend does not need
    to serve it.

## Orders and rounds

What every `Order` carries beyond its items and bill (types in
[`src/types/order.ts`](../src/types/order.ts)):

- `id` is the order's number: the branch's prefix and a number counting up from its start
  (`UDY-001`; Settings › Branch details › `orderPrefix`, `orderStart`). Orders from before
  prefixes keep their old numbers (`A105`), and the mock server still numbers `A001` up without a
  token (`mock/orderBuilder › nextOrderId`). Match either as `[A-Z]+-?\d+`.
- `token`: the day's token at the branch (from 1 each day), what the pass calls out; absent on
  older orders.
- `taxCharged: false` when the order was billed without tax (the branch did not charge it then);
  absent otherwise.
- `rush: true` while a waiter has marked it rush; items carry `plated: true` once the kitchen
  ticked them off.

### POST /orders

Places an order.

- **Auth:** none (session in body).
- **Request:** [`PlaceOrderRequest`](../src/api/contracts.ts)
  `{ sessionId, customerName, method, kitchenNote, lines, fulfilment, paymentId?, promoCode?,
idempotencyKey? }`;
  `fulfilment` is [`FulfilmentRequest`](../src/api/contracts.ts).
- **Response:** `201` `Order` ([`src/types/order.ts`](../src/types/order.ts)), with `live`. The same
  `idempotencyKey` again in the session: `200`, the order it placed as it is now, with
  `alreadyPlaced: true` (nothing placed, whatever the body says).
- **Errors:** `400 invalid_request`, `402 payment_required`, `403 phone_not_verified`,
  `404 session_not_found`, `409 payment_conflict`, `409 mode_unavailable`,
  `409 ordering_unavailable`, `409 table_disabled`, `422 empty_order`, `422 item_unavailable`
  (`items`), `422 below_minimum` (`shortBy`), `422 area_not_served`, `422 pickup_unavailable`, and
  the promo errors of [`POST /promos/validate`](#post-promosvalidate). Before texts start (no
  number proven), an unpaid takeaway or delivery also gets `409 too_many_unpaid_orders` (2 open
  per number or visit at the branch, over the last day) and `429 rate_limited` (too many an hour
  from one IP); dine-in and orders paid online never do (API ADR-102).
- **Rules:**
  - Branch, mode and table come from the session, never the body; `fulfilment.mode` must be the
    session's.
  - Prices come from the branch menu, its tax rules and the delivery fee of the address's zone.
  - `method` must be one the mode offers. An online method needs `paymentId`: a succeeded,
    unused `order` payment of this session, same method, for exactly this total. An in-person
    method (counter, pickup, cash on delivery) leaves the order unpaid.
  - With an online payment, discounts are priced as at the payment's `createdAt`, so the amount
    still matches.
  - The session's mobile number must be verified.
  - Takeaway: `pickupAt` is one of the slots on offer, or `null` for as soon as possible.
  - Issue a new, globally unique order id (the mock numbers per device).
  - Record `promoCode` and `discounts` on the order.

### GET /orders/:id

One order with its live status, item statuses, ETA and timeline.

- **Auth:** none.
- **Request:** none.
- **Response:** `200` [`OrderResponse`](../src/api/contracts.ts) (`Order`).
- **Errors:** `404 not_found`.
- **Rules:**
  - `live: true` while the kitchen is still moving it; the app polls every 30 s while live.

### GET /sessions/:id/orders

The guest's orders at the session's branch, newest first.

- **Auth:** none.
- **Request:** none.
- **Response:** `200` [`OrderListResponse`](../src/api/contracts.ts) `{ orders }`.
- **Errors:** `404 session_not_found`.
- **Rules:**
  - This session's orders, earlier sessions linked to the same guest (mock: every session on the
    device) and the guest's order history, with live statuses.

### GET /tables/:branchId/:table/orders

This visit's orders at a table, every guest's, for the bill.

- **Auth:** none.
- **Request:** none.
- **Response:** `200` [`OrderListResponse`](../src/api/contracts.ts) `{ orders }`, newest first.
- **Errors:** `404 not_found` (unknown branch or table).
- **Rules:**
  - The service day in the branch's time zone (ADR-099); cancelled orders excluded.
  - This visit only (ADR-100, audit M22): the guest's own orders, and the others placed or added
    to since staff last freed the table, or moved there since. The party before a "Free table"
    is never on a new party's bill, nor readable by its code (`GET /orders/:id`: `404`). Ask for
    the bill (`scope: table`) counts the same orders.
  - Guests are never sent who took a payment (`by`), why the rest was left (`waiveReason`), staff
    notes or proof photos (`note`, `proofs`), nor who gave a discount by hand or its note; staff
    answers keep them.

### POST /orders/:id/rounds

Sends another round to the kitchen on the guest's running dine-in order (their tab).

- **Auth:** none (session in body).
- **Request:** [`AddRoundRequest`](../src/api/contracts.ts)
  `{ sessionId, lines, kitchenNote, method?, paymentId?, idempotencyKey? }`.
- **Response:** `201` `Order` (the new round last in `rounds`). Sent again with the same
  `idempotencyKey`: `200`, the order as it is now with `alreadyAdded` (the number of the round the
  first one added); nothing is added, whatever the body says, also once the bill is paid.
- **Errors:** `400 invalid_request`, `402 payment_required` (`amountDue`),
  `403 phone_not_verified`, `404 not_found`, `404 session_not_found`, `409 mode_unavailable`,
  `409 order_closed`, `409 bill_paid`, `409 payment_conflict`, `409 ordering_unavailable`,
  `409 table_disabled`, `422 empty_order`, `422 item_unavailable`.
- **Rules:**
  - Only the session that placed the order, at its table, with its number verified.
  - `endOfMeal` branches: a bill paid in full (nothing left to pay) takes no more rounds,
    `409 bill_paid`; the guest places a new order (`POST /orders`) with its own bill.
  - The round is priced from the menu and the tab re-priced as one bill (taxes over every round,
    rounded once); the order's promo code is re-priced over every round.
  - Payment follows the branch's `ordering.dineInPayment`: `endOfMeal` puts it on the bill and
    ignores `method`; `perRound` requires a dine-in checkout `method`, and an online one needs
    `paymentId` for a succeeded `round` payment of the round's share.

### PATCH /orders/:id

Changes the items of the order's latest round within the change window.

- **Auth:** none (session in body).
- **Request:** [`ChangeOrderRequest`](../src/api/contracts.ts)
  `{ sessionId, round, lines, kitchenNote, paymentId? }`.
- **Response:** `200` [`OrderChangeResponse`](../src/api/contracts.ts) `{ order, refunded }`.
- **Errors:** `400 invalid_request`, `402 payment_required` (`amountDue`), `404 not_found`,
  `409 window_closed`, `409 payment_conflict`, `422 empty_order`, `422 item_unavailable`,
  `422 below_minimum` (`shortBy`), `422 area_not_served`.
- **Rules:**
  - Only the latest round, while `received` and within `ordering.cancelWindowSeconds`; the server
    is the authority on the window. `round` must name that round.
  - What the round already had keeps the price and automatic offer it was ordered with, up or down;
    more of it, new dishes, and another size, add-on or paid choice take today's (API ADR-124). One
    dish at two prices is two items. A discount staff gave on a dish stays with its plates, and
    comes off with them; more of the dish is an item of its own (API ADR-125).
  - A dish or size sold out or off since can stay, the same or fewer; more of it is
    `item_unavailable`, as is a dish removed from the menu (API ADR-126).
  - A delivery fee is re-quoted; the minimum order checked.
  - Paid online and the total rises: `paymentId` must be a succeeded `change` payment for the
    difference. The total falls: the difference is refunded (`refunded`).

### POST /orders/:id/cancel

Takes back the order's latest round within the change window.

- **Auth:** none (session in body).
- **Request:** [`CancelOrderRequest`](../src/api/contracts.ts) `{ sessionId, round }`.
- **Response:** `200` [`OrderChangeResponse`](../src/api/contracts.ts) `{ order, refunded }`.
- **Errors:** `400 invalid_request`, `404 not_found`, `409 window_closed`.
- **Rules:**
  - The only round: the whole order is cancelled (`cancelledBy: 'guest'`) and an online payment
    refunded.
  - A later round: only that round is cancelled, the tab re-priced and any overpayment refunded.

## Payments

### POST /payments

Opens an online payment request with the payment partner.

- **Auth:** none (session in body).
- **Request:** [`CreatePaymentRequest`](../src/api/contracts.ts), by `purpose`: `order`
  (`lines`, `fulfilment`, `promoCode?`), `bill` (`orderIds`), `round` (`orderId`, `lines`) or
  `change` (`orderId`, `round`, `lines`); always `sessionId` and `method`.
- **Response:** `201` [`Payment`](../src/api/contracts.ts), `status: 'pending'`, open until
  `expiresAt`.
- **Errors:** `400 invalid_request`, `404 session_not_found`, `404 not_found`,
  `409 nothing_to_pay`, `409 mode_unavailable`, `409 window_closed`, `409 ordering_unavailable`,
  `409 table_disabled`, `422 empty_order`, `422 item_unavailable`, `422 below_minimum`,
  `422 area_not_served`, `422 pickup_unavailable`, and the promo errors of
  [`POST /promos/validate`](#post-promosvalidate).
- **Rules:**
  - The server computes the amount: `order` as `POST /orders` would price it (delivery fee
    included); `bill` from what is still due on the listed orders that are this session's and
    unpaid; `round` the round's share of the re-priced tab; `change` the new total less what was
    paid.
  - `method` must be an online method the branch offers for that screen; `round` only on
    `perRound` branches.
  - `order` and `round` payments are refused while the branch is paused or closed; `bill` is not.
  - Rounds and changes are priced with the order's own code and the offers on now.
  - The payment window is set by the server (mock: 272 s).

### POST /payments/:id/simulate

Mock only. Stands in for the payment partner's result; a real backend settles payments by the
partner's webhook instead.

- **Auth:** none.
- **Request:** [`SimulatePaymentRequest`](../src/api/contracts.ts)
  `{ outcome: 'succeeded' | 'failed' }`.
- **Response:** `200` [`SettledPaymentResponse`](../src/api/contracts.ts) `{ payment, orders }`.
- **Errors:** `400 invalid_request`, `404 not_found`, `409 payment_conflict` (not pending, or
  expired).
- **Rules:**
  - A succeeded `bill` payment marks its still-unpaid orders paid (`orders`) and settles the
    session's pending "Just my orders" bill request, and the table's once nothing is due there.
  - Not part of the production contract: the backend's replacement is a webhook plus a way for the
    app to read the payment's status (the JSDoc names `GET /payments/:id`, which is not yet
    specified or routed).

## Service requests

### POST /service-requests

Calls a waiter or asks for the bill at the session's table.

- **Auth:** none (session in body).
- **Request:** [`CreateServiceRequestRequest`](../src/api/contracts.ts):
  `{ sessionId, kind: 'waiter', reason, note? }` or `{ sessionId, kind: 'bill', scope }`.
- **Response:** `201` [`CreateServiceRequestResponse`](../src/api/contracts.ts)
  `{ request, created: true }`, or `200` with the pending one and `created: false`.
- **Errors:** `400 invalid_request`, `404 session_not_found`, `409 dine_in_only`.
- **Rules:**
  - One pending request of each kind per session; asking again returns it unchanged.
  - The table comes from the session; the bill's balance is computed by the server.
  - Requests lapse after 30 minutes.

### DELETE /service-requests/:id

Cancels a pending request.

- **Auth:** none.
- **Request:** none.
- **Response:** `204`.
- **Errors:** `404 not_found`.
- **Rules:**
  - None beyond existence.

### GET /sessions/:id/service-requests

The session's pending requests.

- **Auth:** none.
- **Request:** none.
- **Response:** `200` [`ServiceRequestListResponse`](../src/api/contracts.ts) `{ requests }`.
- **Errors:** none specified.
- **Rules:**
  - Only this session's pending requests; other guests at the table do not see them.
  - Includes `acknowledgedBy` once staff are on the way; the app polls every 15 s.

## Promotions and delivery quote

### POST /promos/validate

Quotes what a promo code takes off these lines for the session, now.

- **Auth:** none (session in body).
- **Request:** [`ValidatePromoRequest`](../src/api/contracts.ts) `{ sessionId, code, lines }`.
- **Response:** `200` [`PromoQuote`](../src/api/contracts.ts)
  `{ code, descriptionKey, discount, offerDiscount }`.
- **Errors:** `400 invalid_request`, `404 session_not_found`, `422 promo_invalid`,
  `422 promo_expired`, `422 promo_mode_not_eligible`, `422 promo_limit_reached`,
  `422 promo_used_up`, `422 below_minimum` (`shortBy`).
- **Rules:**
  - Match `code` ignoring case and surrounding spaces; return it as the branch lists it.
  - Check the session's mode, validity dates, the per-guest limit (orders with the code across the
    sessions of the guest's verified number) and `minOrder` on the item total before discounts.
  - The code applies after automatic offers and is capped by its own rules.
  - `POST /orders` and `POST /payments` (`order`) check a `promoCode` the same way. An order's limits
    are checked once more as it's written, so two guests never share the last use.
  - An order paid online is priced by the code as it was when the payment opened, even if the code
    has been paused, changed or used up since (the guest's own limit still counts).
  - The order answers `promoTerms` (`{ code, type, value, minOrder, maxDiscount? }`): what its code
    gave when it was placed. Every later price of that order uses them.

### POST /delivery/quote

What delivering an item total to an area costs.

- **Auth:** none.
- **Request:** [`DeliveryQuoteRequest`](../src/api/contracts.ts) `{ branchId, area, itemTotal }`.
- **Response:** `200` [`DeliveryQuoteResponse`](../src/api/contracts.ts) (`DeliveryQuote` in
  [`src/lib/fulfilment.ts`](../src/lib/fulfilment.ts)).
- **Errors:** `400 invalid_request` (unknown branch, or it does not deliver),
  `422 area_not_served`.
- **Rules:**
  - The area's zone, its fee (0 once the total reaches the free-delivery threshold), the minimum
    order with `shortBy`, and the ETA.

## Admin auth and branches

### POST /admin/sessions

A staff member signs in.

- **Auth:** none.
- **Request:** [`AdminSignInRequest`](../src/api/contracts.ts) `{ identity, password }`.
- **Response:** `201` [`AdminSignInResponse`](../src/api/contracts.ts) (`AdminSession`:
  `{ token, admin, expiresAt }`).
- **Errors:** `400 invalid_request`, `401 invalid_credentials`.
- **Rules:**
  - `identity` is an email or mobile number as typed; the server decides whether it matches an
    account and never says which part was wrong.
  - The server sets `expiresAt` (mock: 12 hours).

### DELETE /admin/sessions/current

Signs out: the session's token stops working at once, on every device that holds it.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `204`.
- **Errors:** `401 unauthorized`.
- **Rules:**
  - The app clears its own session either way, and any later `401` on this device signs staff
    out (`api/queryClient`).

### GET /admin/branches

The branches the signed-in admin manages.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` [`AdminBranchesResponse`](../src/api/contracts.ts) `{ branches }`
  (`AdminBranch[]`). Each has `features` (what its restaurant's package includes) and `plan`
  (`BranchPlan`: `code`, `name`, `status`, `endsAt`, `lockAt`, `daysLeft`, `limits`, `usage`,
  `support`; `null` without a package).
- **Errors:** `401 unauthorized`.
- **Rules:**
  - Only the account's branches, in the account's order. One branch: the app opens it directly.

### POST /admin/branches

Opens a new branch (Settings › Branches).

- **Auth:** bearer token.
- **Request:** [`CreateBranchRequest`](../src/api/contracts.ts) `{ details, copyFrom }`.
- **Response:** `201` `AdminBranch`.
- **Errors:** `400 invalid_request` (details, or unknown `copyFrom`), `401 unauthorized`,
  `403 forbidden` (`copyFrom` is not the admin's).
- **Rules:**
  - It joins `copyFrom`'s restaurant and starts empty: no menu, promotions or stock; one "Main
    floor" with tables 1–10; open 10:00–22:00 every day, dine-in only; no delivery zones or help
    questions; no photo.
  - The region (country, time zone, locale, currency, calendar) comes from `details`; taxes and
    payment methods are that country's presets. `details.calendar` is `bs` only where the country
    has its own calendar (Nepal); left out, the country's own.
  - The phone must start with the country code of `details.country`.
  - The creator manages it at once; guests can choose it; it starts open. Never reuse an id.
  - Its order prefix is the first free one from its short name among the restaurant's branches,
    removed ones included, on order codes and invoices (Thali House next to Thamel's THA: THAL,
    then THALI, then THB…); one asked for in `details.orderPrefix` must be free (`400`,
    `orderPrefixTaken`). Branches added at once never share one (ADR-097).

### DELETE /admin/branches/:branchId

Removes a branch.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `204`.
- **Errors:** `401 unauthorized`, `403 forbidden`, `409 last_branch`, `409 branch_in_use`.
- **Rules:**
  - The branch leaves `GET /branches` and `GET /admin/branches`.
  - The admin always keeps at least one branch; a branch with orders today still to finish or pay
    stays until they are done.

### PATCH /admin/branches/:branchId/status

Pauses new guest orders, closes for the rest of the day, or opens again.

- **Auth:** bearer token.
- **Request:** [`SetBranchStatusRequest`](../src/api/contracts.ts): `{ status: 'open' }`,
  `{ status: 'paused', minutes }` or `{ status: 'closed' }`.
- **Response:** `200` `AdminBranch` with `statusUntil`.
- **Errors:** `400 invalid_request` (another status, or `minutes` not 15, 30, 45, 60 or 90),
  `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Reported on `GET /branches`; meanwhile guests' orders, rounds and payments for new food are
    `409 ordering_unavailable`. Waiters can still take orders.
  - A pause ends by itself; a closed day reopens at the next day's opening time.

## Admin settings

### GET /admin/branches/:branchId/settings

The branch's settings as the Settings pages edit them, and what they may choose from.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` [`BranchSettingsResponse`](../src/api/contracts.ts) `{ settings, choices }`
  (types in [`src/types/branchSettings.ts`](../src/types/branchSettings.ts)).
- **Errors:** `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - One section per page (details, hours, tax, payments, delivery, pickup, …); `choices` lists the
    payment methods the branch's region offers on each screen, and `takenPrefixes` the prefixes
    the restaurant's other branches use (`{ branch, removed, orderPrefix, invoicePrefix }`, the
    invoice prefix being what their invoices start with; one already printed on their invoices or
    credit notes before a change comes as one more, with `orderPrefix: ''`; ADR-097). Optional:
    the demo has none.

### PATCH /admin/branches/:branchId/settings

Replaces the sections sent, each whole; the others stay.

- **Auth:** bearer token.
- **Request:** [`UpdateBranchSettingsRequest`](../src/api/contracts.ts)
  (`Partial<BranchSettings>`).
- **Response:** `200` `BranchSettingsResponse`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Validate each section as [`src/lib/branchSettings.ts`](../src/lib/branchSettings.ts) does
    (`detailsErrors`, `hoursErrors`, `taxErrors`, `paymentErrors`, `deliveryErrors`,
    `pickupErrors`); an empty body or unknown section is `400`.
  - `GET /branches` and the server's own checks follow at once: hours and closed days, taxes and
    service charge on new bills, payment methods, delivery zones, fees and minimums, pickup slots.
  - Orders already placed keep what they were priced with.
  - `details.orderPrefix` (1 to 5 capital letters) and `details.orderStart` (1 to 999999) number
    new orders (`UDY-001`). A new prefix starts at `orderStart` again; a lower start never reuses
    a number. A branch left without them takes its short name's letters, from 1.
  - Each prefix belongs to one branch of the restaurant, removed ones included (ADR-097): saving
    `details` refuses an order prefix on another branch's order codes, or on its invoices while
    this branch's invoices use the order prefix (`orderPrefixTaken`); saving `tax` refuses
    invoices that would start like another branch's, now or on ones it issued, credit notes'
    (`THAC` for `THA`) included (`invoicePrefixTaken`). Another restaurant's prefixes don't count.
  - `tax.enabled` switches the branch's taxes on or off (the rates are kept); off, new bills
    have no tax lines and are called "Bill of supply" (India) or "Bill" (elsewhere).
    `tax.taxId` (GSTIN in India, PAN in Nepal, `taxIdOf`) is printed on bills; empty for none.
  - `photos.deleteProofsAfterDays` (30–3650, or `null` to keep them; the app sends 90 or null):
    the restaurant's, so only staff with `branches.manage` (the owner) may send it (`403`).
    Proof photos past it answer `410 proof_removed` from `GET …/payment-proofs/:key` and
    `GET …/purchasing/proofs/:key`; the payments keep their records. `…/payment-proofs/:key`
    reads a booking deposit's photos too. Wastage photos: `POST, GET …/inventory/proofs[/:key]`
    (`inventory.wastage` to take; `inventory.view` or `.wastage` to see), sent as `proofs` (up to
    five keys) with `POST …/inventory/wastage` and listed on the ledger's wastage rows. Each day's
    deletions are one `proofs.deleted` entry (`{ count, days }`, by the system) in the audit log.
  - `paymentQrs` (Settings › Payment QR codes): `[{ method, image: { src, width, height }, note }]`,
    one for each way to pay staff by scanning that the branch's country offers
    (`choices.payments.qr`: `upi` in India; `esewa`, `khalti`, `fonepay` in Nepal), at most one a
    method; `image` uploaded first with `POST …/settings/image` and `purpose: 'qr'` (kept as a
    sharp PNG, 1024 px, server limit 500 kB); `note` (who it pays) up to 80 characters, trimmed.
    Errors name `qrMethod`, `qrImage` or `qrNote`. Moving the branch to another country drops the
    QR codes it doesn't take. Guests' and staff screens read them as `payments.qrCodes` in
    `GET /branches/:id/config` (only `atTable` methods; `note` left out when empty).

### Uploading pictures

Every picture goes through [`prepareImage`](../src/lib/imageUpload.ts) first: a photo type
(JPEG, PNG, WebP; HEIC where the browser reads it), at most 5 MB and 40 megapixels (read from its
header before it's opened), fitted (never enlarged) and compressed to its use's size, upright,
transparency on white, camera details left out. The server checks each kind again
(restaurant-backend › `media/data-url-image.ts`):

| Picture                           | Sent at                    | Server limit    |
| --------------------------------- | -------------------------- | --------------- |
| Dish                              | 1080 px, ≤ 450 kB          | 500 kB, 2048 px |
| Dish thumbnail                    | 192 px short side, ≤ 90 kB | 100 kB, 1024 px |
| Branch photo                      | 640 px, ≤ 280 kB           | 300 kB, 2048 px |
| Proof (payment, deposit, invoice) | 1600 px, ≤ 950 kB          | 1 MB, 4096 px   |

A refusal is `400 invalid_request` with `field: "dataUrl"` and `reason`: `tooLarge`,
`notAnImage` (not that type, or no size in its header), `tooManyPixels`. The width and height
answered are the file's own.

## Admin floor, tables and QR codes

### GET /admin/branches/:branchId/service

What the floor staff need to act on now (the waiter home).

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` [`BranchServiceResponse`](../src/api/contracts.ts) (`AdminBranchService`).
- **Errors:** `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Open waiter and bill requests and the kitchen's messages (`kind: 'kitchen'`, from
    `POST …/orders/:id/messages`), oldest first, with who is on the way; `counts.kitchenMessages`.
  - `doneRequests`: those dealt with in the last 30 minutes, newest first, with who did it.
  - Today's orders still active or not paid in full, newest first, each with its day's `token`
    (the waiter home shows it on a ready round, as the kitchen calls it), its rounds ready to
    serve (`readyRounds`: round, item count, ready time and `items` `{ name, quantity }`, what to
    carry) and every round not cancelled with its status (`rounds`: which is ready, which is
    still cooking); takeaway and delivery orders have no table. With preparation stations a
    station's ready part is listed on its own with `station: { id, name }` ("Bar ready"), its
    `items` that station's only.
  - Tables with activity today and their stage; the counts. The app polls every 15 s (60 s while
    the branch's events are connected).

### GET /admin/branches/:branchId/service/summary

What the staff bar needs on every page (2026-12-11, audit Phase 4): the service board's badges
and what its alerts name, without the rest of the board.

- **Auth:** bearer token, like the board.
- **Request:** none.
- **Response:** `200` [`ServiceSummaryResponse`](../src/api/contracts.ts): the board's
  `requests`, `sections`, `counts` and `generatedAt`; `orders` cut to those with something
  ready to serve (`id`, `table`, `readyRounds`); and `newRounds` (API ADR-133), what guests sent
  that nobody has started, the first to start first: `id` (the order's), `mode`, `table`, `round`,
  `startAt` (when it was sent; for a later pickup, its time less the branch's preparation time) and
  `printed` once every station's slip is.
- **Errors:** `401 unauthorized`, `403 forbidden`.
- **Rules:** it says what the board says. The server reads only what's still open for it, or uses
  the floor a screen has just read (API ADR-136).

### GET /admin/branches/:branchId/tables

The floor plan with every table's live state.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` [`FloorPlanResponse`](../src/api/contracts.ts) (`AdminFloorPlan`).
- **Errors:** `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Areas in walking order; each table with seats, status, open order count, amount due, seated
    time and booking.
  - An order stays open until it is both served and paid.
  - A booked table shows `reserved` from an hour before its time until 30 minutes after; a seated
    booking with nothing ordered shows `seated`.

### GET /admin/branches/:branchId/tables/qr-codes

The link to print on each table.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` [`TableQrCodesResponse`](../src/api/contracts.ts) (`AdminTableQrCodes`).
- **Errors:** `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Each link is the guest app's path with the branch, the table and a token the backend signs, so
    a guest cannot change the table number; `POST /sessions` verifies it.
  - The app prefixes its own origin and draws the QR code. The mock's token is not a real
    signature.
  - Route it before `…/tables/:table`.

### GET /admin/branches/:branchId/tables/:table

One table as on the floor plan, with its open orders and requests.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` [`TableDetailResponse`](../src/api/contracts.ts) (`AdminTableDetail`).
- **Errors:** `401 unauthorized`, `403 forbidden`, `404 not_found` (no area has the table).
- **Rules:**
  - Its area, open orders in full (newest first), open requests (oldest first) and today's
    bookings still to come or seated, with no-shows who can still be seated (their time runs):
    those hold no table.

### POST /admin/branches/:branchId/tables/:table/free

The guests have left: the table becomes available.

- **Auth:** bearer token.
- **Request:** none (no body).
- **Response:** `200` [`FreeTableResponse`](../src/api/contracts.ts) (the table as now).
- **Errors:** `401 unauthorized`, `403 forbidden`, `404 not_found`.
- **Rules:**
  - Set the table's `freed` flag; it is available whatever its earlier orders say. Clear the flag
    with the next order or request at the table.
  - Unpaid earlier orders stay on `GET …/orders` to collect.
  - Its guests' open waiter calls and bill requests close; the kitchen's messages stay.
  - Their booking lets the table go: it can be booked again at once, for the rest of their time too
    (API ADR-128). The booking stays `seated` and still names the table; one still to come keeps it.
  - With the branch's `services.cleanTables` (on by default) the table answers `cleaning`
    (`cleaningSince`) until `POST …/tables/:table/clean` (`service.respond`, no body, 200 the
    table): it's then `available`. An order, request or seated booking there first counts as
    cleaned. Moving guests away leaves their old table `cleaning` too; a move may go to one.

### GET /admin/branches/:branchId/floors

The floor plan as staff set it up, for editing.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` `FloorPlanLayout`.
- **Errors:** `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - The saved plan, else the branch's published floors.

### PATCH /admin/branches/:branchId/floors

Replaces the floor plan (Settings › Floor plan).

- **Auth:** bearer token.
- **Request:** [`UpdateFloorsRequest`](../src/api/contracts.ts) (`FloorPlanLayout`).
- **Response:** `200` `FloorPlanLayout`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `409 table_in_use`
  (`tables`).
- **Rules:**
  - Validate as [`src/lib/floorLayout.ts`](../src/lib/floorLayout.ts) `layoutErrors` does.
  - Areas and tables may be added, renamed, renumbered, moved or removed. A table may be
    `disabled: true` (out of service): it stays on the plan, but guests, waiters and bookings get
    `409 table_disabled`.
  - A table left out or taken out of service must not have an open order or bill today or a
    booking still to come.
  - Everything that reads the floor plan follows: tables, table pages, QR codes, reservations and
    the tables guests can scan (`GET /branches`).

## Admin orders and payments

### GET /admin/branches/:branchId/orders

Today's orders at the branch, every mode and state, in full; or a range of days, or one table's.

- **Auth:** bearer token.
- **Request:** optional query [`AdminOrdersFilter`](../src/api/contracts.ts)
  `?from=YYYY-MM-DD&to=YYYY-MM-DD&table=N`. The app always adds `compact=1`.
- **Response:** `200` [`AdminOrdersResponse`](../src/api/contracts.ts) (`AdminOrders`).
  With `compact=1` (backend ADR-075) the orders have no order-level `items` (their active rounds
  have them), and a line's `config` leaves out the dish and every empty choice; the app puts both
  back when it reads the answer (`api/orderAdapter`). About a third smaller.
- **Errors:** `400 invalid_request` (`details.field`: `from`, `to` or `table`),
  `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Branch time zone; newest first; items, rounds, payment, timeline, pickup or delivery details.
  - Without `from`/`to`, today: from the start of the service day (after a late evening, still
    yesterday's until 4 hours after closing or today's opening; ADR-099). A range is branch
    calendar days, up to 90 days back and 31 days long (`lib/dayRange`); a range up to today also
    has yesterday's orders still to pay.
  - Feeds the Orders page, Payments, a table's Order history and the kitchen board; today's is
    polled every 15 s (60 s while the branch's events are connected), past days are not polled.
  - Mock: today only; it ignores the range and `compact`.

### POST /admin/branches/:branchId/tables/:table/orders

A waiter takes an order at the table for a guest not using their phone.

- **Auth:** bearer token.
- **Request:** [`TakeTableOrderRequest`](../src/api/contracts.ts)
  `{ customerName, kitchenNote?, lines }`.
- **Response:** `201` `Order`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found`,
  `409 mode_unavailable`, `409 table_disabled`, `422 empty_order`, `422 item_unavailable`.
- **Rules:**
  - Priced like a guest's order (menu, offers on now, branch taxes); dine-in, paid at the counter,
    no guest session.
  - Allowed while the branch is paused or closed. The timeline records who took it.

### POST /admin/branches/:branchId/orders/phone

Staff take a takeaway or delivery order for a customer who called.

- **Auth:** bearer token (`orders.take`).
- **Request:** `PhoneOrderRequest`
  `{ customer: { name, phone }, fulfilment, kitchenNote?, lines, idempotencyKey? }`, where
  `fulfilment` is `{ mode: 'takeaway', pickupAt: string | null }` (null: as soon as possible) or
  `{ mode: 'delivery', address }`, and `phone` is the mobile number without the country code.
- **Response:** `201` `Order` (`source: 'staff'`, the day's `token`, `customerPhone`).
- **Errors:** `400 invalid_request` (`customer.phone` not a mobile number of the branch's
  country; dine-in), `401 unauthorized`, `403 forbidden`, `403 plan_locked`,
  `403 feature_disabled`, `409 mode_unavailable`, `409 ordering_unavailable`,
  `422 pickup_unavailable`, `422 area_not_served`, `422 below_minimum`, `422 empty_order`,
  `422 item_unavailable`.
- **Rules:**
  - The same rules as a guest's takeaway or delivery order: the mode switched on and open now,
    a pickup time on offer, a delivery area served with its fee, the minimum order; priced the
    same (no promo code; staff discounts after).
  - Paid at pickup (`pickup`) or to the rider (`cod`), unpaid; a payment made now is recorded
    with `POST …/orders/:id/payment`. The round records who took it.
  - The customer's number lets them follow it in the app once they verify it there. Staff see
    it as `customerPhone` on takeaway and delivery orders; guests never do. A guest's takeaway or
    delivery placed with a number no real code confirmed also has `phoneUnconfirmed: true` for
    staff ("Number not confirmed"); a verified number opens only orders a real code (or staff)
    confirmed it on (API ADR-102).
  - A delivery past its expected time counts as delivered. Unpaid, with nobody recording it
    handed over, staff also see `deliveredByClock: true`: it can still be cancelled (ADR-110).
  - Sent again with the same `idempotencyKey`, it's taken once.
  - Its dishes change like a table order's round (`PATCH …/orders/:id/rounds/1`) while the
    kitchen hasn't started it and the bill isn't fully paid; its details with
    `PATCH …/orders/:id/details` (below).

### POST /admin/branches/:branchId/orders/counter

A walk-in buys at the counter: the order and its payment, saved together (2026-12-30; backend
ADR-132). Backend only.

- **Auth:** bearer token (`orders.take` and `payments.collect`; `giveNow` also `service.respond`).
- **Request:** [`CounterSaleRequest`](../src/api/contracts/floor-service.ts)
  `{ customerName, kitchenNote?, lines, idempotencyKey, payment?, giveNow?, printHere? }`, where
  `payment` is `{ method, tip?, waive?, due }`, or `parts: [{ method, amount, proofs? }]` in place of
  `method`; `waive` is `{ amount, reason }`.
- **Response:** `201` `Order` (`source: 'staff'`, `counter: true`, the day's `token`, no
  `customerPhone`).
- **Errors:** `400 invalid_request` (`details.field`: `payment`, it doesn't settle the bill;
  `giveNow`, something is left to pay), `401 unauthorized`, `403 forbidden`, `403 plan_locked`,
  `403 feature_disabled` (no takeaway in the package), `403 waive_limit`, `409 register_closed`
  (cash, the drawer closed), `409 bill_changed` (`due`: what it comes to now, 0 when it became
  free), `409 entry_changed` (`amount`, `order`, `token`), `422 empty_order`,
  `422 item_unavailable` (`items`).
- **Rules:**
  - Priced as takeaway, with today's offers and the branch's taxes and service charge. No minimum,
    and taken even while takeaway is switched off or the branch is closed; a sold-out dish is
    refused.
  - With `payment`, all or nothing: it settles the whole bill the screen showed (`due`), or nothing
    is saved. Without it the sale is saved unpaid and collected with
    [`POST …/orders/:id/payment`](#post-adminbranchesbranchidordersidpayment).
  - `giveNow: true`: handed over as it's sold. The order is `pickedUp`, its stock is taken and the
    kitchen gets no ticket.
  - Sent again with the same `idempotencyKey`, it answers the sale already saved. If a dish or a
    choice on it, a note, `giveNow`, the amount or the ways of paying differ, or the saved one was
    cancelled since: `409 entry_changed` with what was taken and which sale it is, and nothing is
    saved. The name isn't compared. A sale saved unpaid and sent again with a payment is answered
    unpaid.
  - `counter: true` is on every answer staff read it in, for as long as it's kept. It can be handed
    over at any time (`POST …/orders/:id/served`), not only once it's ready.

### PATCH /admin/branches/:branchId/orders/:id/details

A phone order's caller changed their details (2026-12-02).

- **Auth:** bearer token (`orders.take`).
- **Request:** `OrderDetailsRequest` `{ name?, phone?, pickupAt?, address? }`, at least one:
  `pickupAt` (takeaway; ISO slot or null for as soon as possible), `address` (delivery).
- **Response:** `200` `Order`.
- **Errors:** `400 invalid_request` (`phone` not the branch's mobile number; `pickupAt` on a
  delivery, `address` on a takeaway; nothing to change), `409 not_phone_order` (a guest's own or a
  table order), `409 order_closed` (cancelled, picked up or delivered), `422 pickup_unavailable`,
  `422 area_not_served`.
- **Rules:**
  - While the order is open, even after the kitchen starts (dishes have their own window).
  - Checked as when it was taken; a new area with another fee prices the bill again (anything
    paid beyond it refunded). The expected delivery time stays.
  - Paid in full, a dearer area keeps the fee paid: the bill and its invoice never go up (T10,
    ADR-094). The form says so on a paid delivery.
  - Only what differs is written; the activity log records each change (`order.detailsChanged`,
    `{ name|phone|pickupAt|address: { from, to } }`, and `feeKept: { fee, areaFee }` when a paid
    delivery kept its fee).

### POST /admin/branches/:branchId/orders/:id/rounds

A waiter adds a round to an open dine-in order.

- **Auth:** bearer token.
- **Request:** [`StaffRoundRequest`](../src/api/contracts.ts) `{ kitchenNote?, lines, idempotencyKey? }`.
- **Response:** `201` `Order`; sent again with the same `idempotencyKey`, `200` with `alreadyAdded`,
  as for a guest's round.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found`,
  `409 mode_unavailable`, `409 order_closed`, `409 bill_paid`, `422 empty_order`,
  `422 item_unavailable`.
- **Rules:**
  - Priced like the guest's own round, on the same bill; what has been paid stays paid.
  - Paid in full (perhaps while the pad was open): `409 bill_paid`, and the pad turns the dishes
    into a new order for the same guest at that table, on review to send (T10). A repeat of a
    round sent before the payment still answers `alreadyAdded`.

### PATCH /admin/branches/:branchId/orders/:id/rounds/:round

A waiter changes what is on one round.

- **Auth:** bearer token.
- **Request:** [`EditRoundRequest`](../src/api/contracts.ts) `{ kitchenNote?, lines }`.
- **Response:** `200` [`OrderChangeResponse`](../src/api/contracts.ts) `{ order, refunded }`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found`,
  `409 order_closed`, `409 window_closed`, `422 empty_order`, `422 item_unavailable`.
- **Rules:**
  - Only while the kitchen has not finished the round (`received` or `preparing`).
  - The lines replace the round's items; the tab is re-priced; anything paid beyond the new total
    is refunded. To remove everything, cancel the order.
  - Prices: as [PATCH /orders/:id](#patch-ordersid): what was ordered keeps its price and offer.

### POST /admin/branches/:branchId/orders/:id/payment

Staff took the payment in person (cash, card machine, QR wallet), at any point of the meal.

- **Auth:** bearer token.
- **Request:** [`CollectPaymentRequest`](../src/api/contracts.ts)
  `{ entryId?, method?, parts?, deposit?, amount?, tip?, waive?, due? }`.
- **Response:** `200` `Order`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `403 waive_limit`,
  `404 not_found`, `409 order_closed`, `409 nothing_to_pay`, `409 entry_changed`,
  `409 bill_changed`.
- **Rules:**
  - `method` is one of the branch's `payments.atTable`.
  - `amount` (more than 0, at most what is due) records a split-bill part; the rest stays due.
    Without it, the whole amount due is paid and `payment.detail` names the method.
  - `tip` is recorded with the payment and is not part of the bill.
  - `parts` pays one bill several ways (backend only); `deposit` names a seated booking whose
    held deposit pays first; `waive` (`{ amount, reason }`) leaves part of the bill and settles
    the rest. Beyond small change (10 in the branch's currency) it follows the person's discount
    limit, with the discounts given by hand: else `403 waive_limit` (`limit`, a percentage;
    `allowance`, the small change) and nothing is taken (API ADR-105).
  - Cash needs an open cash register (`409 register_closed`).
  - `entryId` is the form's own id: sent again, the order as it is now, with nothing more taken
    (also once it's paid or the drawer closed); with another amount or other ways,
    `409 entry_changed` (`amount`: what was taken).
  - `due` is what the form showed as due (before any part left, a deposit or a tip). When it
    isn't what's due now (a round or a discount landed while the form was open),
    `409 bill_changed` (`due`: what's due now) and nothing is taken (API ADR-103). Without it
    (older screens), as before.

### POST /admin/branches/:branchId/tables/:table/payment

Staff took the whole table's payment in person.

- **Auth:** bearer token.
- **Request:** [`CollectTableRequest`](../src/api/contracts.ts)
  `{ method?, parts?, deposit?, tip?, waive?, due?, orders?, entryId? }`.
- **Response:** `200` [`TablePaymentResponse`](../src/api/contracts.ts) `{ orders }` (the orders it
  paid).
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `403 waive_limit`,
  `409 nothing_to_pay`, `409 bill_changed`, `409 entry_changed`.
- **Rules:**
  - Sent again with the same `entryId`, the orders already paid answer and nothing more is taken;
    with another bill or other ways, `409 entry_changed` with what was taken (API ADR-116).
  - Any payment that settles a table's bill, here, on one order or online, closes the bill
    requests waiting for it.
  - Every order at the table today and yesterday with something to pay is paid in full with
    `method` (one of `payments.atTable`); with `orders`, the ones the form showed (still at the
    table, of any day), and no others.
  - `due` as for one order: what those orders owe now, or `409 bill_changed` (API ADR-103).
  - `waive` as for one order, the table counted as one bill (the small change once):
    `403 waive_limit`.

### POST /admin/branches/:branchId/orders/:id/refund

Staff give money back on an order that stands.

- **Auth:** bearer token.
- **Request:** [`RefundRequest`](../src/api/contracts.ts) `{ entryId?, amount, reason, note?, method?, items? }`;
  `items` is `RefundPick[]` (`{ round, position, quantity }`: a line of a round, 0 first).
- **Response:** `200` `Order`.
- **Errors:** `400 invalid_request` (amount, reason or `method`), `401 unauthorized`,
  `403 forbidden`, `404 not_found`, `409 nothing_to_refund`, `409 entry_changed`,
  `409 register_closed` (cash with the drawer shut).
- **Rules:**
  - `entryId` is the form's own id: sent again, the order as it is now, with nothing more given
    back; with another amount, reason or way, `409 entry_changed` (`amount`: the one given).
  - `amount` is at most what has been paid and not yet refunded.
  - `method` is how it goes back (ADR-106): `online` through the partner (status `started`; 400
    when nothing was paid online), `cash` out of the drawer, or another of the branch's
    `payments.atTable` ways (`done`; it lowers that way's total at the close, not the drawer).
    Left out (older screens): online after an online payment, else cash. The order stays paid;
    record `payment.refundAmount` and a refund transaction.
  - `items` names the dishes the refund is for. Required for `complaint` and `wrongItem`
    (`400`, field `items`), optional for the others (`lib/refundItems ›
REFUND_NEEDS_ITEMS`). The amount can't be more than they came to on the bill.
  - The refund transaction then carries `items` (`RefundedItem[]`: round, position, name,
    variant, quantity, amount); older refunds have none. Credit notes, Payments › History and the
    Sales report's `refundsByDish` read them.
  - A cash refund needs an open cash register.
  - **Refunds to hand back** (ADR-107): money an order's change gives back to a guest who paid
    in person (the kitchen's "can't make", a cancellation, a cheaper bill) is a refund `started`
    in person, in no drawer, until someone hands it over. `GET …/orders/hand-backs`
    (`HandBacksResponse`: `order`, `seq`, `amount`, `reason?`, `at`, `by?`, `mode`, `table?`,
    `name?`, `paidWith?`; oldest first, however old) lists them for `payments.collect` or
    `refunds.give`. `POST …/orders/:id/refunds/:seq/received` with
    `RefundReceivedRequest { method? }` (cash, the default, or a `payments.atTable` way; 400
    `method` otherwise) marks it `done` in the name of who handed it over, in the open drawer
    (cash with the drawer shut: `409 register_closed`, it keeps waiting). Again: no change. An
    online refund takes no body and still needs `refunds.give` (403).

### POST /admin/branches/:branchId/orders/:id/cancel

The restaurant cancels an order it cannot complete.

- **Auth:** bearer token.
- **Request:** [`CancelByStaffRequest`](../src/api/contracts.ts) `{ reason }`.
- **Response:** `200` `Order`.
- **Errors:** `400 invalid_request` (unknown reason), `401 unauthorized`, `403 forbidden`,
  `404 not_found`, `409 order_closed` (finished or already cancelled).
- **Rules:**
  - Every round still on it is cancelled; `cancelledBy: 'restaurant'`; `cancelReason` in the
    guest's words, shown on their order page.
  - Anything already paid starts a refund. Not allowed after served, picked up or delivered,
    except a delivery delivered only by the clock: past its expected time, unpaid, nobody
    recorded it handed over (staff see `deliveredByClock: true` on it). The guest refused it at
    the door; what was cooked becomes wastage (API ADR-110).

### POST /admin/branches/:branchId/orders/:id/served

The food is at the table, or handed over at the counter: that branch's order with this code
(ADR-098, audit M9).

- **Auth:** bearer token.
- **Request:** [`MarkServedRequest`](../src/api/contracts.ts) `{ round?, station? }`
  (`station` with `round`: only that station's ready part, plan feature `prepStations`).
- **Response:** `200` [`MarkServedResponse`](../src/api/contracts.ts) (`Order`).
- **Errors:** `400 invalid_request` (no such round), `401 unauthorized`, `403 forbidden`,
  `404 not_found`, `409 not_ready`, `409 order_closed`.
- **Rules:**
  - `round` names one round of a running order; without it every round ready now is marked.
  - Delivery orders cannot be marked served (`409 not_ready`).
  - Idempotent. The guest's tracking moves to Served or Picked up.
  - Authorised at `:branchId` (`service.respond`); another branch's order with the same code is
    `404`. The old address `POST /admin/orders/:id/served` (no branch) still answers for screens
    opened before, and refuses (`409 conflict`) a code at two branches the person serves; it goes
    once every open screen has the new web app.

### POST /admin/service-requests/:id/acknowledge

"On my way": a member of staff is heading to the table.

- **Auth:** bearer token.
- **Request:** none (no body).
- **Response:** `200` [`AcknowledgeRequestResponse`](../src/api/contracts.ts) `{ request }`.
- **Errors:** `401 unauthorized`, `403 forbidden`, `404 not_found` (unknown or lapsed),
  `409 request_closed`.
- **Rules:**
  - The request stays open with `acknowledgedAt` and `acknowledgedBy`; whoever said it first
    stays. The guest's page says who is coming.

### POST /admin/service-requests/:id/resolve

A waiter dealt with the request.

- **Auth:** bearer token.
- **Request:** none (no body).
- **Response:** `200` [`ResolveRequestResponse`](../src/api/contracts.ts) `{ request }` with
  `resolvedAt` and `resolvedBy`.
- **Errors:** `401 unauthorized`, `403 forbidden`, `404 not_found` (unknown or lapsed).
- **Rules:**
  - It leaves the queue and the guest's pending requests, and is listed in `doneRequests` for 30
    minutes.
  - Idempotent: resolving again answers the same.

## Admin menu

All menu writes are reflected in `GET /branches/:id/menu` at once. Each answers `404 not_found` for
an unknown dish.

### PATCH /admin/branches/:branchId/menu/dishes/:slug/availability

Sold out, off for the day, back on; sizes switched off or on.

- **Auth:** bearer token.
- **Request:** [`SetAvailabilityRequest`](../src/api/contracts.ts) `{ availability, variants? }`.
- **Response:** `200` [`DishResponse`](../src/api/contracts.ts) (`Dish`).
- **Errors:** `400 invalid_request` (unknown status or size), `401 unauthorized`,
  `403 forbidden`, `404 not_found`.
- **Rules:**
  - Sold out may carry a time guests read ("8 PM") and a future moment it comes back by itself.
  - `variants` maps size id to `false` (off) or `true` (back on).
  - Guest orders containing an unavailable dish or size are refused with `422 item_unavailable`.

### POST /admin/branches/:branchId/menu/dishes

Adds a dish.

- **Auth:** bearer token.
- **Request:** [`DishInput`](../src/api/contracts.ts).
- **Response:** `201` `DishResponse`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Slug derived from the name; placed last in its category.
  - `400` for a missing name, unknown category, no price and no size, a choice group with fewer
    than two choices, a name repeated in a list, an add-on limit above the add-ons, or a size id
    that is not the dish's.
  - A new size, group, add-on or ingredient may bring its own id (`a-z`, `0-9`, `-`).
  - A size may carry `veg`; it is kept only when it differs from the dish's `veg`.

### PATCH /admin/branches/:branchId/menu/prices

Many prices at once (`menu.manage`), all of them or none.

- **Body:** `{ "prices": [{ "dish": "paneer-tikka", "size": "full", "was": 549, "price": 575 }] }`,
  1 to 1,000, each dish or size once. `size` only for a dish with sizes; `was` is what the screen
  showed.
- **200:** the menu. Sent again after a lost answer, it changes nothing twice.
- **Errors:** 400 (no price, the same one twice); 409 `prices_changed` with
  `prices: [{ dish, size?, price }]`, those that aren't `was` any more (`price` null: off the menu).

### PATCH /admin/branches/:branchId/menu/dishes/:slug

Saves a dish as staff left it.

- **Auth:** bearer token.
- **Request:** [`DishInput`](../src/api/contracts.ts).
- **Response:** `200` `DishResponse`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found`.
- **Rules:**
  - Same validation as create. Moved to another category: last there.
  - `pricesWere` (optional, `[{ size?, price }]`): the prices the editor opened with. One changed
    meanwhile isn't put back: 409 `prices_changed`, as above.

### DELETE /admin/branches/:branchId/menu/dishes/:slug

Takes a dish off the menu for good.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `204`.
- **Errors:** `401 unauthorized`, `403 forbidden`, `404 not_found`.
- **Rules:**
  - Also removed from the curated lists (chef's picks, trending, cart suggestions).

### PATCH /admin/branches/:branchId/menu/categories/:categoryId/order

The order guests see a category's dishes in (its "Recommended" order).

- **Auth:** bearer token.
- **Request:** [`ReorderDishesRequest`](../src/api/contracts.ts) `{ slugs }`.
- **Response:** `200` `MenuData`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found` (no
  such category).
- **Rules:**
  - `slugs` is exactly the category's dishes, each once.

### PATCH /admin/branches/:branchId/menu/categories

Renames and reorders the categories.

- **Auth:** bearer token.
- **Request:** [`UpdateCategoriesRequest`](../src/api/contracts.ts)
  `{ categories: [{ id, name, shortName, description, drinks? }] }` (`drinks` left out: the
  category keeps its unit).
- **Response:** `200` `MenuData`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Exactly the menu's existing categories, in the new order. To add or remove one, use
    `POST …/menu/categories` and `DELETE …/menu/categories/:id`
    ([below](#more-menu-reservation-and-guest-endpoints); backend only).

### POST /admin/branches/:branchId/menu/images

Uploads a dish picture.

- **Auth:** bearer token.
- **Request:** [`ImageUploadRequest`](../src/api/contracts.ts) `{ dataUrl, width, height }`.
- **Response:** `201` [`ImageUploadResponse`](../src/api/contracts.ts) `{ image }`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Accept JPEG, PNG or WebP data URLs (the app resizes to at most 640 px); refuse oversized ones.
  - The returned `image` is then saved on the dish. The mock uses the data URL itself as `src`.

## Reservations

### GET /admin/branches/:branchId/reservations

The branch's bookings from the start of today on.

- **Auth:** bearer token.
- **Request:** none.
- **Response:** `200` [`ReservationsResponse`](../src/api/contracts.ts) (`AdminReservations`).
- **Errors:** `401 unauthorized`, `403 forbidden`.
- **Rules:**
  - Every status, ordered by time, in the branch's time zone. Polled every 15 s.

### POST /admin/branches/:branchId/reservations

A booking taken by phone or at the door.

- **Auth:** bearer token.
- **Request:** [`ReservationInput`](../src/api/contracts.ts)
  `{ table, guestName, phone?, partySize, at, minutes?, note? }`.
- **Response:** `201` `Reservation` ([`src/types/admin.ts`](../src/types/admin.ts)), `booked`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found` (no
  such table), `409 table_disabled`, `409 table_taken` (`reservation`).
- **Rules:**
  - `400` for no name, party not 1 to 20, a phone the branch's rules refuse, a time in the past or
    more than 60 days ahead, `minutes` not 60, 90, 120, 150 or 180 (default 90), a note over 200
    characters.
  - The table must be free for `minutes` from `at`: an overlapping booked or seated booking
    refuses it (a seated one only at the tables its party still sits at, `here`; API ADR-128).
    Back to back is allowed.
  - Records who created it.

### PATCH /admin/branches/:branchId/reservations/:id

Changes a booking.

- **Auth:** bearer token.
- **Request:** [`ReservationInput`](../src/api/contracts.ts).
- **Response:** `200` `Reservation`.
- **Errors:** as `POST`, plus `404 not_found` (no such booking) and `409 reservation_closed`.
- **Rules:**
  - Only while `booked`. The body is the whole booking: an omitted optional field is cleared.

### PATCH /admin/branches/:branchId/reservations/:id/status

Seats, cancels, marks a no-show, or restores a booking.

- **Auth:** bearer token.
- **Request:** [`SetReservationStatusRequest`](../src/api/contracts.ts) `{ status }`.
- **Response:** `200` `Reservation`.
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found`,
  `409 reservation_closed`, `409 table_taken` (restoring, or seating a late no-show).
- **Rules:**
  - `seated`: from `booked`, from an hour before its time; the table shows seated until the guests
    order or staff free it. Also from `noShow` while its booked time still runs (the party came
    late) if the table is still free: a kept advance is held again (API ADR-113).
  - `cancelled`: from `booked`. `noShow`: from `booked`, once its time has passed.
  - `booked`: restores a cancelled or no-show booking before its time, if the table is still
    free (a past one: `400 invalid_request`, field `at`). A kept advance is held again; a
    refunded one stays refunded.
  - Two changes at the same moment: one goes through, the other gets `409 reservation_closed`
    (the advance moves once).
  - Records who changed it and when.

## Kitchen

The kitchen board reads [`GET /admin/branches/:branchId/orders`](#get-adminbranchesbranchidorders)
and follows [`GET /admin/branches/:branchId/events`](#get-adminbranchesbranchidevents).

### PATCH /admin/branches/:branchId/orders/:id/rounds/:round/status

The kitchen moves a round on: started cooking, or ready.

- **Auth:** bearer token.
- **Request:** [`SetKitchenStatusRequest`](../src/api/contracts.ts)
  `{ status: 'received' | 'preparing' | 'ready', back?, station? }` (`station`: step only that
  station's part, plan feature `prepStations`; the round's status follows its parts).
- **Response:** `200` [`SetKitchenStatusResponse`](../src/api/contracts.ts) (`Order`).
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found` (no
  such order at the branch, or round), `409 order_closed`.
- **Rules:**
  - Round 1 for an order with a single round. `ready` may skip `preparing`; for delivery, ready
    means handed to the rider.
  - Record on the round's `kitchen` (`started`, `ready`: when and by whom); the guest's tracking
    and the floor follow.
  - Idempotent: a round already at that step or further answers the same and keeps the first
    marker.
  - `409 order_closed` when the order is cancelled or the round already served, picked up or out
    for delivery.
  - `back: true` is an undo or a recall: the round goes back to `received` (New) or `preparing`
    (Cooking) from further along; a round already there or behind answers the same. Without
    `back` a step only goes forward, and `received` is valid only with `back`.

### PATCH /admin/branches/:branchId/orders/:id/rounds/:round/items/:position/plated

The kitchen ticks an item off as plated (or unticks it), so every kitchen screen shows it.

- **Auth:** bearer token (`kitchen.update`).
- **Request:** [`SetPlatedRequest`](../src/api/contracts.ts) `{ plated }`.
- **Response:** `200` `Order`.
- **Errors:** `401 unauthorized`, `403 forbidden`, `404 not_found` (no such item),
  `409 order_closed` (cancelled, or the round handed over).
- **Rules:**
  - `position` is the item's index in the round, 0 first. The item carries `plated: true`.

### PATCH /admin/branches/:branchId/orders/:id/rush

A waiter marks the order rush (a VIP, a guest in a hurry), or not.

- **Auth:** bearer token (`orders.take`).
- **Request:** [`SetRushRequest`](../src/api/contracts.ts) `{ rush }`.
- **Response:** `200` `Order` (`rush: true` while it is).
- **Errors:** `401 unauthorized`, `403 forbidden`, `404 not_found`, `409 order_closed`
  (cancelled).
- **Rules:**
  - Rush tickets come first in their kitchen lane, after cancelled ones
    (`lib/kitchenBoard › laneTickets`).

### POST /admin/branches/:branchId/orders/:id/messages

The kitchen tells the waiters about an order.

- **Auth:** bearer token (`kitchen.update`).
- **Request:** [`KitchenMessageRequest`](../src/api/contracts.ts)
  `{ reason: 'runningLate' | 'unavailable' | 'question', note? }` (note up to 80 characters).
- **Response:** `201` `{ request }` (`AdminServiceRequest` of kind `kitchen`,
  [`KitchenMessage`](../src/types/service.ts)).
- **Errors:** `400 invalid_request`, `401 unauthorized`, `403 forbidden`, `404 not_found`.
- **Rules:**
  - It lands on the waiters' Requests board (`GET /admin/branches/:branchId/service`) with the
    order, its table or mode and who sent it, and is dealt with like a guest's call
    (acknowledge, resolve). Staff only: guests never see it.

### GET /admin/branches/:branchId/events

Server-Sent Events: what changes at the branch, for as long as a staff screen keeps it open.

- **Auth:** bearer token (`orders.view`), sent in the `Authorization` header.
- **Request:** none; `Accept: text/event-stream`.
- **Response:** `200` stream. Each event has `event:` `orders`, `service`, `menu`, `inventory` or
  `resync`
  and `data:` a [`BranchEvent`](../src/api/contracts.ts) `{ kind, orderId?, at }`.
- **Errors:** `401 unauthorized`, `403 forbidden`, `429 rate_limited` (past six streams for one
  sign-in).
- **Rules:**
  - A notice, not data: the screen reads again through the usual endpoints (what each kind
    refreshes is `AFTER` in [`src/api/refreshAfter.ts`](../src/api/refreshAfter.ts)).
  - A heartbeat comment every 25 s; the stream closes when the session ends.
  - Not in `backend.ts`: [`src/api/liveEvents.ts`](../src/api/liveEvents.ts) reads it with
    `fetch` directly, only when the backend is configured. The mock has no events.

## Admin staff, roles and modules

Settings › Staff, Settings › Roles & permissions and Settings › Modules. Backend only. Each
page needs its own permission (`staff.manage`; turning modules on or off is for platform admins).
Types in [`contracts/staff.ts`](../src/api/contracts/staff.ts).

| Method | Path                                                | What it does                                  |
| ------ | --------------------------------------------------- | --------------------------------------------- |
| POST   | `/admin/sessions/current/renew`                     | A sign-in in use lasts on (`{ expiresAt }`)   |
| PATCH  | `/admin/sessions/current/password`                  | Staff change their own password               |
| POST   | `/admin/sessions/current/pin`                       | Set their PIN (`SetPinRequest`)               |
| DELETE | `/admin/sessions/current/pin`                       | Remove it                                     |
| POST   | `/admin/sessions/current/lock`                      | Lock this sign-in                             |
| POST   | `/admin/sessions/current/unlock`                    | Open it with the PIN (`UnlockRequest`)        |
| GET    | `/admin/branches/:branchId/staff`                   | The branch's staff (`StaffResponse`)          |
| POST   | `/admin/branches/:branchId/staff`                   | Add a staff member (`AddStaffRequest`)        |
| PATCH  | `/admin/branches/:branchId/staff/:staffId`          | Change roles, name, contact or stations       |
| POST   | `/admin/branches/:branchId/staff/:staffId/password` | Set a new password for them                   |
| POST   | `/admin/branches/:branchId/staff/:staffId/remove`   | Remove them from the branch                   |
| POST   | `/admin/branches/:branchId/staff/:staffId/restore`  | Bring a removed member back                   |
| GET    | `/admin/branches/:branchId/roles`                   | Roles and their permissions                   |
| POST   | `/admin/branches/:branchId/roles`                   | A new role (`RoleInput`)                      |
| PATCH  | `/admin/branches/:branchId/roles/:roleId`           | Change a role                                 |
| DELETE | `/admin/branches/:branchId/roles/:roleId`           | Remove a role                                 |
| GET    | `/admin/branches/:branchId/features`                | The restaurant's optional modules (inventory) |
| PATCH  | `/admin/branches/:branchId/features`                | Switch a module on or off (`{ inventory }`)   |
| GET    | `/admin/branches/:branchId/offers`                  | Settings › Offers: the automatic offers       |
| POST   | `/admin/branches/:branchId/offers`                  | A new offer (`OfferRequest`)                  |
| PATCH  | `/admin/branches/:branchId/offers/:offerId`         | Change an offer                               |
| DELETE | `/admin/branches/:branchId/offers/:offerId`         | Remove an offer                               |
| GET    | `/admin/branches/:branchId/promo-codes`             | Settings › Offers: the promo codes            |
| POST   | `/admin/branches/:branchId/promo-codes`             | A new promo code (`NewPromoRequest`)          |
| PATCH  | `/admin/branches/:branchId/promo-codes/:code`       | Its rules replaced (`PromoRulesRequest`)      |
| DELETE | `/admin/branches/:branchId/promo-codes/:code`       | Remove a code no order has used               |
| POST   | `/admin/branches/:branchId/settings/image`          | Upload the branch's photo                     |

- **Staff stations** (plan feature `prepStations`, backend only): `PATCH …/staff/:staffId`
  takes `stations: string[] | null` (station ids; null for every station), only for branch staff
  whose role works the kitchen (400 `field: stations`, `reason` `admin` / `notKitchen` /
  `unknownStation`; 403 `feature_disabled` without the feature). `GET …/staff` gives
  `staff[].stations` (absent: every station) and `roles[].kitchen`; `GET /admin/branches` gives
  each branch's `stations` for the signed-in staff member. `POST …/staff` takes `stations` too. Kitchen steps, plated ticks and "can't
  make" outside them answer 403 `forbidden` with `reason: 'station'`.

- **Renew:** the new end is the session length from now, never past `ADMIN_SESSION_MAX_HOURS`
  (24) after sign-in. The app calls it every 30 minutes while a sign-in is in use
  (`SessionRenewal`). `401` once the session has ended.
- **The PIN lock** (backend ADR-130): signing in, renewing and unlocking answer `pinSet` (absent for
  the platform's logins, which can't have a PIN). A locked sign-in answers `403 session_locked`
  everywhere but lock, unlock and `DELETE /admin/sessions/current`. Unlock: `401 wrong_pin`
  (`attemptsLeft`; at 0 the sign-in has ended), `409 pin_not_set`. Lock: `409 pin_not_set`.
- **Errors:** `role_system` and `role_in_use` (`staff`), `staff_exists` (`field`),
  `account_elsewhere` (the login also works at another restaurant or is the platform's: not added,
  brought back, or its password, name, email, mobile or sign-in changed here; ADR-066),
  `own_account`, `last_admin`, `wrong_password`,
  `offer_scope_unknown`; a switched-off module answers `403 feature_disabled` (`feature`).

## Admin tables: sections, notes, QR links and moves

Backend only. Types in [`contracts/floor-service.ts`](../src/api/contracts/floor-service.ts).

| Method | Path                                           | What it does                                                                                                                      |
| ------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/branches/:branchId/tables/waiters`     | Who can cover tables, with what each covers now                                                                                   |
| PATCH  | `/admin/branches/:branchId/tables/sections`    | These tables to a waiter, or to nobody                                                                                            |
| DELETE | `/admin/branches/:branchId/tables/sections`    | Clear every section                                                                                                               |
| PATCH  | `/admin/branches/:branchId/tables/:table/note` | The guests' note at a table for the visit                                                                                         |
| GET    | `/admin/branches/:branchId/tables/:table/qr`   | One table's QR link                                                                                                               |
| POST   | `/admin/branches/:branchId/tables/:table/qr`   | A new QR code for the table: the printed one stops working (`tables.manage`)                                                      |
| POST   | `/admin/branches/:branchId/tables/qr-codes`    | New QR codes for every table (`tables.manage`), answered like `GET …/qr-codes`                                                    |
| POST   | `/admin/branches/:branchId/tables/:table/move` | Move the guests to another table (`{ to, reason?, note? }`; reason: `guestAsked`, `moreGuests`, `comfort`, `forBooking`, `other`) |

- **`…/tables/:table/qr`** answers `TableQrCodeResponse` (one entry of the QR codes list), for
  staff who may show it (`tables.qr`: a torn sticker, a guest who can't scan) or manage tables.
  Each one shown is in the audit log. `404` for no such table, or one not in use. Route it before
  `…/tables/:table`.
- **New QR codes** (ADR-067): a table's code number moves on, so a code printed before answers
  `403 qr_invalid` at `POST /sessions`. Audited (`table.qrRenewed`; target `all` for every table).
  `404` for no such table.
- **Move** answers the new table (`AdminTableDetail`). `409 table_occupied` (`status`) when the other table has guests,
  `409 nothing_to_move` when nobody is at the table, `409 table_taken` (`table`, `reservation`)
  when the guests' booking would clash with another booking on the new table before it
  ends (API ADR-114); nothing moves. Their booking and its advance move too, ordered or not (API
  ADR-127). Recorded in the audit log.
- `table_taken` from assigning a waiter means another waiter covers the table.

## Admin orders: history, extras and bills

Backend only, unless noted. `…` stands for `/admin/branches/:branchId`.

| Method | Path                                                     | What it does                                    |
| ------ | -------------------------------------------------------- | ----------------------------------------------- |
| GET    | `…/orders/history`                                       | Orders › History: past orders, a page at a time |
| GET    | `…/orders/:id`                                           | One order as staff see it                       |
| POST   | `…/orders/:id/rounds/:round/cancel`                      | Take back a round the kitchen hasn't started    |
| POST   | `…/orders/:id/rounds/:round/items/:position/unavailable` | The kitchen ran out of an item                  |
| POST   | `…/orders/:id/unavailable`                               | The kitchen can't make the order at all         |
| POST   | `…/orders/:id/rounds/:round/dismiss`                     | A finished ticket off the kitchen board         |
| POST   | `…/orders/tickets/claim`                                 | Station slips a device may print (once each)    |
| PATCH  | `…/orders/:id/buyer`                                     | A business buyer's details for the tax invoice  |
| DELETE | `…/orders/:id/buyer`                                     | Remove the buyer                                |
| POST   | `…/orders/:id/discounts`                                 | Money off the bill or one item, by hand         |
| DELETE | `…/orders/:id/discounts/:discountId`                     | Take a manual discount back off                 |
| POST   | `…/orders/:id/refunds/:seq/received`                     | A refund reached the guest, or handed back      |
| GET    | `…/orders/hand-backs`                                    | Refunds still to hand back in person (ADR-107)  |
| PATCH  | `…/orders/:id/payments/:seq`                             | Fix how a payment in person was paid (ADR-073)  |
| POST   | `…/payment-proofs`                                       | A photo of a payment (a UPI screen)             |
| GET    | `…/payments/history`                                     | Payments › History                              |
| GET    | `…/service-requests/history`                             | Requests › History                              |

- **Round cancel, unavailable:** answer `OrderChangeResponse` `{ order, refunded }`. The bill is
  priced again and anything paid beyond it refunded the way it came; a round left empty is
  cancelled, an order left empty cancelled as out of stock. JSDoc in
  [`contracts/staff-orders.ts`](../src/api/contracts/staff-orders.ts).
- **Payments › History:** `compare=1` adds `previous` `{ from, to, upTo?, refunds }` to the first
  page: what was given back in as many days just before. While the days asked for still run it
  stops at `upTo` ("14:00", the branch's clock; restaurant-backend › ADR-117).
- **Buyer:** `{ name, taxId?, address? }`. `409 invoice_issued` once the order's tax invoice is
  issued.
- **Discounts:** [`DiscountRequest`](../src/api/contracts/reservation-rules.ts)
  `{ scope: 'bill' | 'item', round?, position?, percent? | amount?, reason, note? }`; reasons
  `regular`, `complaint`, `staffMeal`, `manager`, `other`. Answers the `Order`. `409 bill_paid`
  (money back is a refund then), `403 discount_limit` (`limit`, the giver's highest percentage).
  Recorded in the audit log. A bill discounted to nothing is settled (`payment.status: 'paid'`,
  nothing due); while nothing was paid on it and it has no invoice, its discounts can still be
  taken off (DELETE), and the bill is then due again (API ADR-104).
- **Payments › History:** `?from&to&kind&channel&method&q&cursor&limit` (`payments.collect` or
  `reports.view`). [`PaymentHistoryResponse`](../src/api/contracts/history.ts): the days' sums
  worked out on the server and a page of `HistoryTransaction`s, newest first, with `next` for
  more. A staff refund's transaction carries `items` (`RefundedItem[]`: round, position, name,
  variant, quantity, amount), the dishes it was for. Up to a year at a time, back two years.
  **Advances (2026-12-09):** a booking's advance is money on the day staff recorded it, under
  the way the guest paid (cash, card…), and what was left of it given back is a refund on that
  day: both in the sums and in `advances` (`HistoryAdvance[]`: booking, kind, guest, table,
  method, amount, by, at; every match, not paged). The part of a bill an advance paid stays a
  transaction with method `deposit` and `advance: { booking, method }` (its `transactionRef` is
  the booking), left out of the sums. The Sales report counts money the same way (an advance
  given back is the refund reason `advance`).
- **Payment proofs:** the photo is private; `GET …/payment-proofs/:key` returns its bytes to
  staff (`backendBlob`).

## Invoices and credit notes

Payments › Invoices. Backend only. Types in [`contracts/invoices.ts`](../src/api/contracts/invoices.ts).

| Method | Path                                                           | What it does                                   |
| ------ | -------------------------------------------------------------- | ---------------------------------------------- |
| GET    | `/admin/branches/:branchId/invoices?from&to&kind&limit&cursor` | Invoices and credit notes issued on these days |
| GET    | `/admin/branches/:branchId/invoices/register.csv?from&to`      | The sales register as CSV                      |
| GET    | `/admin/branches/:branchId/invoices/:invoiceId`                | One in full, as issued, with its prints        |
| POST   | `/admin/branches/:branchId/invoices/:invoiceId/prints`         | Printed or downloaded now (`{ channel }`)      |

- `kind` is `invoice` or `creditNote`. The list answers `InvoicesResponse`
  `{ from, to, invoices, matching, next? }` (`InvoiceRow`: number, fiscal year, date in AD and, in
  Nepal, BS, buyer, taxable, tax, total, links between an invoice and its credit notes, `prints`).
- The list comes newest first, `limit` at a time (the app asks for 50; at most 100). `matching`
  counts all of them; pass `next` as `cursor` for the next page. Without a `limit` the server sends
  them all at once, for screens still on the app before pages (API ADR-137).
- One invoice answers `InvoiceDetail`: the row, the `document` as issued (seller, buyer, lines,
  charges, round-off; a credit note names its invoice and reason) and `printLog`.
- `…/prints` answers `{ copy }`: 0 is the original, later ones are marked as copies.
- `register.csv` is read as bytes (`backendBlob`) and saved with `lib/saveFile › downloadFile`.
  Its `Is_Realtime` column is always `N`: nothing is sent to the tax office as it happens (API
  ADR-112).
  It needs `reports.view` or `cash.review`: the register is for tax filing, so it stays on a
  package without the sales report (whose `reports.*` permissions the server drops).
- A credit note lists the refunded dishes when the latest refunds add up exactly to its amount.

## Audit log

Backend only (`audit.view`). Types in [`contracts/audit-log.ts`](../src/api/contracts/audit-log.ts).

| Method | Path                                                              | What it does                      |
| ------ | ----------------------------------------------------------------- | --------------------------------- |
| GET    | `/admin/branches/:branchId/audit?from&to&area&staffId&before`     | Entries, newest first, 100 a page |
| GET    | `/admin/branches/:branchId/audit/export.csv?from&to&area&staffId` | Every entry on these days as CSV  |

- `AuditLogResponse` `{ from, to, events, next?, staff }`. Pass `next` as `before` for the
  older page. `staff` lists everyone with an entry on these days.
- Each `AuditEvent` has who (with their roles then; `null` for the system), the `action`
  (`AuditAction`: refunds, discounts, voids, prints, cash, menu prices, settings, staff…),
  the `target`, a `reason` and `details`. `area` is one of `orders`, `tables`, `invoices`,
  `cash`, `menu`, `settings`, `staff`.

## Preparation stations

The places a branch makes dishes in (kitchen, bar, coffee counter) and where each category and
dish goes (restaurant-backend › ADR-063). Backend only, plan feature `prepStations` (`403
feature_disabled` without it). Types in
[`src/api/contracts/stations.ts`](../src/api/contracts/stations.ts).

| Endpoint                                 | Body                        | Who                                       |
| ---------------------------------------- | --------------------------- | ----------------------------------------- |
| `GET /admin/branches/:branchId/stations` |                             | kitchen, floor, settings or menu staff    |
| `POST …/stations`                        | `{ name }` (201)            | `branch.settings.manage`                  |
| `PATCH …/stations/:station`              | `{ name }`                  | `branch.settings.manage`                  |
| `POST …/stations/order`                  | `{ order: string[] }` (all) | `branch.settings.manage`                  |
| `DELETE …/stations/:station`             |                             | `branch.settings.manage`                  |
| `PATCH …/stations/assignments`           | `StationAssignRequest`      | `branch.settings.manage` or `menu.manage` |

Each answers `StationsResponse`: `stations` (`{ id, name, main? }` in order; `id` is the code,
kept on rename), `categories` (category id → station id, those not at the main kitchen) and
`dishes` (slug → station id, those sent elsewhere than their category's; the main kitchen
included). In assignments, `null` sends a category to the main kitchen and a dish back to its
category's station. Errors: `400 invalid_request` (`field` + `reason`: `duplicate`,
`unknownStation`, `unknownCategory`, `unknownDish`, `everyStationOnce`), `404` for no such
station, `409 conflict` with `reason` `tooMany` (30), `main` or `inUse` (open orders still have
dishes there), `403 plan_limit` (`limit: 'stations'`) when adding past the package's stations per
branch (`limit` in the answer; absent when unlimited; a branch already over keeps its own). Changes publish the `menu` event.

On admin orders each item carries `station` (its station's id; none for the main kitchen) and
each round `stations` (`{ id, name?, status, readyAt? }`, one per station with items in it). The
kitchen board and the waiters' queue use them; see the kitchen step and served endpoints above.
Each round also carries `tickets` (station id → its ticket number that day, `{ kitchen: 23, bar:
11 }`; every staff order, stations or not), and each station `ticket` (its tickets' name: "KOT",
"BOT", or the owner's; `ticketSet` when the owner named it). `PATCH …/stations/:station` takes
`{ name?, ticket? }` (`ticket` 2–6 letters or digits, null for the default; 400 `field: ticket`,
`reason` `format` / `duplicate`).

With `tickets`, each round carries `printing` (station id → `{ version, printed }`, ISO; `printed`
null when never printed): the slip's version is when the round was placed, last changed in a way
the station sees (its dishes, or the kitchen note), or cancelled. `POST …/orders/tickets/claim
{ slips: [{ order, round, station, version }] }` (1–50, `kitchen.update` or `orders.take`) →
`{ granted: [{ order, round, station }] }`: the first device to claim a slip's current version
prints it; an old version, one printed already, or a cancelled round never printed is left out.
With `byHand: true` (someone printed them with a tap) the slips are only noted, none granted: the
station's `printing` gets `byHand: true` while no device printed it, `newRounds` counts it as
printed, and a device that prints by itself still prints it.
Staff table orders, phone orders, added rounds and round changes take `printHere: true`: the
device sending them prints the slips, so they're marked printed as they're saved (a change marks
only the slips it changed).

## Cash register

One drawer per branch. Backend only. Types in
[`contracts/cash-register.ts`](../src/api/contracts/cash-register.ts). `…` stands for
`/admin/branches/:branchId/cash-register`.

| Method | Path                      | What it does                                                            |
| ------ | ------------------------- | ----------------------------------------------------------------------- |
| GET    | `…`                       | The open session (or none), recent sessions, the limit                  |
| GET    | `…/sessions/:id`          | One session in full                                                     |
| POST   | `…/open`                  | Open the drawer with a float (`{ float, count? }`)                      |
| POST   | `…/movements`             | Cash in or out (`{ entryId?, kind, amount, reason, note? }`)            |
| POST   | `…/movements/:id/reverse` | A wrong cash in or out undone on the open drawer (`{ note }`)           |
| PATCH  | `…/movements/:id`         | A cash in or out corrected (`{ amount, reason, note? }`)                |
| PATCH  | `…/float`                 | The open drawer's opening balance corrected (`{ float, count?, note }`) |
| POST   | `…/close`                 | Blind close: what was counted (`{ counted, count?, methods?, note? }`)  |
| GET    | `…/days/:day`             | The day at the register: cash, card and other ways, the sign-off        |
| POST   | `…/days/:day/sign-off`    | A manager signs the day off (`{ note? }`)                               |
| POST   | `…/sessions/:id/check`    | A drawer that needed review, checked (`{ note? }`)                      |
| GET    | `…/report?from&to`        | Closed sessions day by day, each closer's record, and the sessions      |
| PATCH  | `…/limit`                 | How big a difference can be before review                               |

- Open, movements, reverse, edits and close need `cash.manage`; sign-off, check and the limit need
  `cash.review`. A `count` (notes and coins) must add up to its amount (`400 count`).
- Cash in or out sent again with the same `entryId` answers the drawer it went through (also once
  that's closed) and records nothing more; with another amount, reason or direction,
  `409 entry_changed` (`amount`: the one recorded).
- A reversed movement stays in `movements` with `reversed: { at, by?, note }` and is left out of
  the sums; reversing answers the session (`409 register_closed` once its drawer is closed,
  `409 already_reversed`, `409 deposit_movement` for a booking's deposit).
- An edited movement keeps `edited: { at, by?, was, wasReason? }` (what it was first; the audit
  log `cash.edited` has each edit; same `409`s as reversing). The opening balance's edit needs a
  `note` and keeps `floatEdited: { at, by?, note, was }`; without a `count` the opening count goes
  (`409 register_closed` when no drawer is open; audit `cash.floatEdited`). The same values
  again change nothing.
- Each session has `orderCashCount` (cash payments and refunds tied to it) and, with `totals`
  (staff who see the sums, and once closed), `orderCash`: each one (`id` "A105-T2", `order`,
  `mode`, `table?`, `name?`, `kind` payment/refund, `amount` with any `tip`, `at`, `by?`), oldest
  first. A cashier counting blind gets only the count.
- `GET …/payments/history` keeps the day's cash from them too while the drawer is open (ADR-121):
  `summary.cashHidden: true`, with `collected`, `net`, `inPerson` and `byMethod` without cash and
  `cashTaken` 0.
- Errors: `409 register_open`, `409 register_closed` (cash payments and refunds are refused too
  while the drawer is closed), `409 count_differs` (`expected`, `difference`, `methods`) until
  a differing count comes with a `note` (each refused count is audited as `cash.countDiffered`
  with what was typed and expected, ADR-108), `409 day_open`, `409 day_signed_off`.
- A way other than cash expects, at the close and in the day summary, what it took less what it
  gave back while the drawer was open: payments and refunds in person (ADR-106), and bookings'
  advances taken or given back by card or a wallet (ADR-108; cash advances are its cash in and
  out).
- The report covers the last 30 days by default, at most 92.

## Expenses

Backend only. Types in [`contracts/expenses.ts`](../src/api/contracts/expenses.ts). `…` stands for
`/admin/branches/:branchId/expenses`. All need the `expenses` feature, and
`expenses.manage` except `…/from-drawer` (`cash.manage`, backend ADR-122): `GET` answers
`{ categories: [{ id, name }], food: 'stock' | 'expense' }`; `POST` `{ entryId, amount,
categoryId | food: true, paidTo?, note? }` records an expense of today and takes its cash out of the
open drawer (201 → `Expense`; 400 `food` where stock counts it, 409 `register_closed`,
`entry_changed`).

| Method | Path               | What it does                                                                |
| ------ | ------------------ | --------------------------------------------------------------------------- |
| GET    | `…?from&to&…`      | The days' totals, by category and way, and a page of expenses, newest first |
| POST   | `…`                | Record one (`{ entryId, day, categoryId, amount, method, tax?, … }`)        |
| PATCH  | `…/:id`            | Correct one, sent whole (what's left out is emptied)                        |
| POST   | `…/:id/cancel`     | Cancel it, kept with why (`{ reason }`)                                     |
| GET    | `…/categories`     | The restaurant's categories, hidden ones too                                |
| POST   | `…/categories`     | Add one (`{ name }`; `409 name_taken`)                                      |
| PATCH  | `…/categories/:id` | Rename, hide or show one (`{ name?, hidden? }`)                             |
| POST   | `…/proofs`         | Keep a bill photo (`{ dataUrl }` → `{ key }`); `GET …/proofs/:key` reads it |

- Filters: `category`, `method`, `cursor`, `limit` (100, at most 5000); at most 366 days. The totals
  are of everything asked for, not the page, and follow the filters. Cancelled ones are listed and
  never counted.
- `method`: `drawer` (the open cash drawer, else `409 register_closed`), `cash`, `bank`, `card`,
  `wallet`. From the drawer it adds an `expense` movement to the cash register, which the register's
  own edit and reverse refuse (`409 expense_movement`).
- The same `entryId` again answers the same expense; with other details, `409 entry_changed`.
- Once the drawer it was paid from closed (`drawerClosed`), another amount or way is
  `409 drawer_closed`; a cancelled one never changes (`409 expense_cancelled`).
- `day`: today or up to a year back (`400 day`). Reading and recording stay within the package's History
  days (`403 plan_limit`).

## Reports

The manager's Sales report. Backend only (`reports.view`). Types in
[`contracts/reports.ts`](../src/api/contracts/reports.ts).

### GET /admin/branches/:branchId/reports/sales

One branch's sales on some days, beside the span just before.

- **Auth:** bearer token (`reports.view`).
- **Request:** query `?from=YYYY-MM-DD&to=YYYY-MM-DD`, branch calendar days; the last 7 days
  without them. Up to a year at a time, back two years (`SALES_LIMITS` in `lib/salesReport`).
- **Response:** `200` `SalesReport`:
  `{ from, to, previous, totals, before, cancelled, days, hours, byMode, byMethod, dishes,
slowDishes, categories, money, staff, heatmap, cancellations, profit, generatedAt }`.
  - `totals` and `before` are `SalesFigures`: `orders`, `itemSales`, `discounts`, `netSales`
    (item sales less discounts, before service charge and tax), `serviceCharge`, `tax`,
    `billed`, `averageBill`, `refunds`.
  - `cancelled` `{ orders, billed }`: cancelled orders, left out of every other figure.
  - `days` (every day, quiet ones too; `bs` in Nepal) and `hours` (0–23, the branch's clock):
    `orders` and `netSales`.
  - `byMode`: `mode`, `orders`, `netSales`, `billed`. `byMethod`: `method`, `channel`, `count`,
    `amount`, `refunds`.
  - `dishes` (every dish sold, most sales first), `slowDishes` (up to 8 on the menu that sold
    least; `addedOn` when the dish was added during the span) and `categories`.
  - `money` (`MoneySummary`): item sales, offers, promo codes, staff discounts, net sales,
    service charge, each tax (`taxes`), delivery fees, round-off, `other` (zero when the bills
    add up), billed; then `received`, `refundsByReason`, `waived`, `netReceived` and
    `refundsByDish`.
  - Advanced report only (empty on a basic one; 2026-12-03): `staff` (`SalesStaff[]`: per staff
    member orders taken and their sales, payments collected and tips, discounts and refunds
    given, cancellations; `id: null` for the guests' own orders), `heatmap` (`SalesHeat[]`:
    weekday 1–7 × hour, orders and net sales, cells with orders), `cancellations` (count and
    value, `byReason`, `byWho`, `outOfStock`, `wastage` with Inventory) and `profit`
    (`SalesProfit` with Inventory, else null: costed portions' sales, food cost from the stock
    used when cooked, margin, `foodCostBp` against `targetBp`, `uncosted`, `wastage`, `dishes`
    by margin, `noRecipe`).
- **Errors:** `400 invalid_request` (a span that doesn't work), `401 unauthorized`,
  `403 forbidden`, `404 not_found`.
- **Rules:**
  - A sale counts on the day the order was placed (branch time). Money (payments, refunds)
    counts on the day it moved.
  - While the days asked for still run, `before` stops at the same time of day and
    `previous.upTo` says when ("14:00", the branch's clock). Finished days compare whole, without
    `upTo` (restaurant-backend › ADR-117).
  - "Refunds" in `totals` are staff refunds only; `refundsByReason` also has cancellations and
    changed bills.

### GET /admin/branches/:branchId/reports/sales/branches

The restaurant's branches side by side.

- **Auth:** bearer token (`reports.view` at `:branchId`).
- **Request:** query `?from=YYYY-MM-DD&to=YYYY-MM-DD`.
- **Response:** `200` `BranchSalesReport` `{ from, to, previous, branches, generatedAt }`. Each
  `BranchSales` has `id`, `name`, `shortName`, `country`, `money` (its own currency: `locale`,
  `localeFallback`, `code`, `symbol`, `minorUnit`), `totals`, `before` and `topDish`
  (`{ name, quantity, sales }` or `null`), by name; `beforeUpTo` as `previous.upTo`, on that
  branch's own clock.
- **Errors:** as the branch report.
- **Rules:**
  - Only branches where the staff member has `reports.view`. Each in its own calendar and
    currency; never added to another's. The page shows "All branches" only when there are two or
    more.

### GET /admin/branches/:branchId/reports/kitchen

How long the kitchen took on some days (restaurant-backend › ADR-091). Backend only. Types:
[`contracts/kitchen-report.ts`](../src/api/contracts/kitchen-report.ts).

- **Auth:** bearer token (`reports.view`, plan feature `kitchenActivity`).
- **Request:** query `?from=YYYY-MM-DD&to=YYYY-MM-DD&station=<id>` (the last 7 days, whole tickets).
- **Response:** `200` `KitchenReport` `{ from, to, previous, station, totals, before, days, hours,
stations, dishes, generatedAt }`. Every row has `tickets`, `timed`, `averageReady` (minutes, one
  decimal, or `null`) and `late`; `totals` and `before` also `items`, `averageStart`,
  `averageCook`, `nineInTen`, `averageLate`, `open`, `unmarked` and `cancelled`.
- **Errors:** as the Sales report; `403 feature_disabled` for `station` without `prepStations`,
  `404 not_found` for no such station.
- **Rules:**
  - A ticket is one round, on the day and hour it was ordered (branch time). Cancelled ones are
    only in `cancelled`.
  - `timed`: marked ready within 4 hours. The rest are `open` (3 hours at most) or `unmarked`, in no
    average and never `late`.
  - `late`: ready after the kitchen board's due time, by the menu's prep times now.
  - `previous.upTo`: as in the Sales report.
  - `previous` is empty (`to` before `from`) when the package's history has no days before.
  - `stations` is `[]` with one kitchen; `dishes` are at most 10, slowest first, on 3 timed tickets
    or more.

### GET /admin/branches/:branchId/reports/profit-loss

What the branch earned on some days, what food and running costs took, and what was left
(restaurant-backend › ADR-115). Backend only; it only reads. Types:
[`contracts/profit-loss.ts`](../src/api/contracts/profit-loss.ts).

- **Auth:** bearer token (`profit.view`, plan feature `expenses`).
- **Request:** query `?from=YYYY-MM-DD&to=YYYY-MM-DD&food=used|bought`: the last 30 days without days,
  the Sales report's limits; without `food`, the way the days' records support.
- **Response:** `200` `ProfitLossReport` `{ from, to, unfinished, income, food, running, missing,
grossProfit, netProfit, taxClaimed, checks, generatedAt }`.
  - `income`: `netSales`, `serviceCharge`, `deliveryFees`, `roundOff`, `other`, `refunds` and `waived`
    (both taken off), `advancesKept`, `total`. Never the guests' tax.
  - `food` (null without Inventory): `basis`, `suggested`, `recipeCoverBp`, `targetBp`, `lines`
    (`key`, `amount`; what lowers the cost is negative), `total`, `recorded`.
  - `running`: `categories` (`id`, `name`, `amount`, largest first), `total`, `recorded`.
  - `missing`: `food` or `running` when nothing was recorded for it; `netProfit` is `null` until it's
    empty. `grossProfit` needs food only.
  - `checks`: `unpaid` and `paidOut` (`count`, `amount`), `drawerDifference`, `unpricedDeliveries`,
    `dishesWithoutRecipe`, `ingredientsWithoutCost`.
- **Errors:** as the Sales report; `403 feature_disabled` without `expenses`, `403 plan_limit` before
  the package's History days.
- **Rules:**
  - Sales count on the day they were ordered, paid or not, as in the Sales report; refunds, money left
    off bills and advances kept, on the day it happened; expenses, on the day each is for.
  - `food.suggested` is `used` once recipes cover 95% of dish sales. Paying a supplier is no cost.
  - `taxClaimed`: tax on costs is left out (a branch in Nepal charging VAT with its number saved).
  - One span a request: the page asks again for the months before, on the same `food`.

## Inventory

Backend only, while the inventory module is on (`403 feature_disabled` otherwise). Types in
[`src/types/inventory.ts`](../src/types/inventory.ts), re-exported by
[`contracts/inventory.ts`](../src/api/contracts/inventory.ts). `…` stands for
`/admin/branches/:branchId/inventory`. Stock is used at cooking; quantities are kept in base
units and answered in each ingredient's own unit.

| Area        | Endpoints                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| Stock       | `GET …/stock`, `GET` and `PATCH …/stock/:ingredientId`, `GET …/movements`, `GET …/alerts`            |
| Stock moves | `POST …/opening`, `POST …/adjustments`, `POST …/wastage`, `POST …/production`                        |
| Ingredients | `GET` and `POST …/ingredients`, `PATCH` and `DELETE …/ingredients/:id`                               |
| Categories  | `POST …/categories`, `PATCH` and `DELETE …/categories/:id`                                           |
| Batches     | `GET …/batches`, `POST …/batches/write-off`, `PATCH …/batches/:id`                                   |
| Counts      | `GET` and `POST …/counts`, `GET …/counts/:id`, `PATCH …/counts/:id/lines`, `POST …/counts/:id/:step` |
| Transfers   | `GET` and `POST …/transfers`, `POST …/transfers/:id/:step`                                           |
| Recipes     | `GET …/recipes`, `GET` and `PATCH …/recipes/:slug`                                                   |
| Reading     | `GET …/dashboard`, `GET …/usage`, `GET …/exports/:kind`                                              |
| Made        | `POST …/made`                                                                                        |
| Settings    | `PATCH …/settings`                                                                                   |

Errors: `name_taken` (`field`), `opening_done` and `not_tracked` (`ingredients`),
`ingredient_in_use` (`branches` or `field`), `count_open` (`count`, `countId`), `count_closed`,
`count_needs_notes`, `transfer_closed` (`status`), `400 expiry_required` (`ingredients`).
`GET …/exports/ledger` takes the screen's filters: `from`, `to`, `movement` (one kind) and
`ingredient`. Stock changes reach other screens through the `inventory` event.

`PATCH …/settings` takes `foodCostTarget` and `soldOut` (`hide`, `warn` or `off`; at least one)
and answers both; `GET …/recipes` carries `soldOut`. Under `hide` a dish or size stock can't make
is held sold out; under `warn` and `off` it stays on (changing the mode applies at once).
Ingredients that never had stock never count. `GET …/dashboard` carries `soldOut` and
`cantMake`: `[{ slug, name, size?, short: [ingredient names] }]` (dishes on the menu stock
can't make, up to 30 rows).

Right numbers (E5). `POST …/counts` takes `scope: 'daily'`: the app's picks for today (up to 5:
the most used by value over the two weeks before today that no count covered in a week and none
is counting); started again the same day, today's count answers; `400` (`field: scope`) when
nothing needs counting. A daily count is applied when submitted (by the submitter) unless a
difference is big. Every count line's `expected` is the stock when the line was first counted.
`GET …/dashboard` carries `dailyCount?: { items: [names], countId?, status? }` and `notMade: {
total, rounds: [{ roundId, code, token?, table?, mode, round, placedAt, items: [{ name, size?,
quantity }] }] }`: rounds of the last week placed over two hours ago that the kitchen never moved
and nobody handed over (oldest first, up to 50); they take no stock until `POST …/made` `{ rounds:
[roundId…] }` (`inventory.manage`, up to 100; `400` for another branch's) marks them made. A
round marked made keeps that (`madeAt` on the round, staff only) and its stock through any later
change to the order; sent again, nothing more is taken. It can't be changed any more
(`409 window_closed`), only cancelled, which records its stock as wastage. A
transfer received short records the shortfall at the receiver as `wastage` reason `transit`
(ref the transfer). Recipe portions carry `unpriced: true` when something they use has no price;
stock entered without a price takes the first price it gets.

Warn levels set themselves: a stock item's `levelsAuto` is on until `reorderLevel` or
`parLevel` is set by hand (`PATCH …/stock/:ingredientId`), and `{ autoLevels: true }` turns it
back on (not with either level). While on, opening stock sets low at ¼ of it and a full shelf at
all of it; after two weeks of history, once a day, the last two weeks' use sets both (about 3 and
7 days' worth). `POST …/ingredients` takes `opening: { quantity, cost? }`: what there is now, as
its opening stock in the same step (needs the signed-in staff; `400 expiry_required` when it
tracks expiry without a shelf life). Stock items carry `onOrder` (in their unit) while open
supplier orders, draft to partly received, still bring some.

## Purchasing

Backend only. Types in [`src/types/purchasing.ts`](../src/types/purchasing.ts), re-exported by
[`contracts/inventory.ts`](../src/api/contracts/inventory.ts). `…` stands for
`/admin/branches/:branchId/purchasing`.

| Area            | Endpoints                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------- |
| Suppliers       | `GET` and `POST …/suppliers`, `PATCH` and `DELETE …/suppliers/:id`, `PATCH …/suppliers/:id/items` |
| Purchase orders | `GET` and `POST …/orders`, `GET` and `PATCH …/orders/:id`, `POST …/orders/:id/:step`              |
| Deliveries      | `GET` and `POST …/receipts`, `GET …/receipts/:id`, `POST …/receipts/:id/prices`                   |
| Prices          | `GET …/price-changes`, `PATCH …/receipts/:id/prices` (a raised price accepted)                    |
| Returns         | `GET` and `POST …/returns`                                                                        |
| Invoice photos  | `POST …/proofs`, `GET …/proofs/:key` (bytes)                                                      |
| Settings        | `PATCH …/settings`                                                                                |

`POST …/suppliers/:id/copy` (`purchase.manage`, Inventory Advanced, ADR-083) takes
`{ branchIds }` (1 to 50) and adds the supplier and what they sell, at the same prices, to each
branch; it answers `{ copied: [{ branchId, supplierId, merged, items }] }`. A branch with a
supplier of the same name (any case) keeps it: blank details are filled in, items it doesn't sell
yet are added (`merged: true`). Preferred only where no other supplier is. 400 naming
`branchIds.N` for a branch of another restaurant, locked, in another currency, or where the
staff member can't manage buying.

Errors: `po_not_editable` and `po_closed` (`status`), `po_not_approved`, `return_exceeds`
(`lines`), `supplier_in_use` (`orders`), `supplier_item_gone` (`ingredients`), `price_changed`.
`PATCH …/suppliers/:id/items` replaces the whole list. An item nobody changed is sent with
`keepPack: true` and no `packId` or `unit`: its pack stays as kept, whatever its name or size, and
so does its price when `price` is left out. If it's no longer on the list, the save is refused with
`supplier_item_gone`. Correcting a delivery's price (`POST …/receipts/:id/prices`) moves the
supplier's price only for their newest delivery of that item, in the pack size on their list.

A delivered line is `flagged` when its price is more than `priceAlert` percent above
`expectedPrice` and nobody has accepted it; `price-changes` lists those of the last 90 days with the
ones to confirm. `PATCH …/receipts/:id/prices` `{ lineId, price, accepted }` (`purchase.manage`)
accepts one, or puts it back (`accepted: false`), and answers the delivery: the line then has
`accepted: { at, by? }` instead. `price` is the one shown: `409 price_changed` when it's another by
now, or still to confirm. Typed by someone with `purchase.manage` (receiving, or `POST
…/prices`), a price under double the expected one is accepted as it's saved. `expectedPrice` is
left out for an item ordered without a price: nothing to compare with (ADR-129).

A delivery puts stock in at once (weighted average cost).
Supplier lists fill themselves: an item ordered at a price (`POST`/`PATCH …/orders`) that the
supplier's list lacks joins it at that price and pack; a delivery keeps each listed price current.
`POST …/orders` takes an optional `entryId`: sent again, the same order answers. Staff who don't
see prices receive an ordered line at the order's price (`pricePending: false` when it has one).

### Supplier bills and payments

`purchase.pay` (the last two rows: `purchase.manage` too). Off until the branch starts.

| Method | Path                         | What it does                                                                           |
| ------ | ---------------------------- | -------------------------------------------------------------------------------------- |
| GET    | `…/payments?from&to`         | What each supplier is owed now, and bought and paid in those days (30 without)         |
| POST   | `…/payments/start`           | Start, or move the first day (`{ from }`)                                              |
| GET    | `…/payments/history?from&to` | Every payment of those days, cancelled ones too                                        |
| POST   | `…/payments/:id/cancel`      | Cancel one, kept with why (`{ reason }`)                                               |
| GET    | `…/suppliers/:id/account`    | One supplier: what's owed, open bills, and everything so far (30 at a time, `?before`) |
| PATCH  | `…/suppliers/:id/opening`    | What was owed before the first day (`{ amount }`)                                      |
| POST   | `…/suppliers/:id/payments`   | Pay (`SupplierPaymentInput`)                                                           |
| PATCH  | `…/receipts/:id/bill`        | The delivery's bill: `{ total?, dueOn?, invoiceNumber?, invoiceDate? }`                |
| PATCH  | `…/returns/:id/credit`       | What the supplier took off (`{ credit }`)                                              |

- Deliveries since `startedOn` are the bills; earlier ones count as paid. `GET …/orders` carries
  `paymentsFrom` once started. Without it, `409 payments_off`; once a live payment exists the day
  can't move (`409 payments_started`).
- A bill is `billTotal` (the paper's total, also taken by `POST …/receipts`), else its items with
  their tax. `null` empties it. `dueOn` comes from the supplier's days to pay unless given.
- A payment with no `bills` and no `opening` pays whatever is owed, oldest first. More than what it's
  for is `409 payment_exceeds` (`owed`) unless `advance: true`; the extra comes off the next bill.
- `method` is as for [expenses](#expenses): from the `drawer` it adds a `supplier` movement to the cash
  register, which the register's own edit and reverse refuse (`409 supplier_movement`). Cancelled
  while that drawer is open, the cash goes back; a closed drawer stays as it was counted.
- The same `entryId` again answers the same payment; with other details, `409 entry_changed`.
- `day`: from `startedOn` to today, at most a year back (`400 day`).

## Shifts and rota

Team › Rota, Attendance and Requests, and staff's own shifts. Backend only. `…` stands for
`/admin/branches/:branchId`.

| Area        | Endpoints                                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| My shift    | `GET …/shifts/current`, `POST …/shifts/start`, `POST …/shifts/end`                                                                                                                                     |
| Attendance  | `GET …/shifts?from&to`, `POST …/shifts`, `PATCH …/shifts/:id`                                                                                                                                          |
| Rota        | `GET …/rota?week`, `GET …/rota/mine`, `POST …/rota/shifts`, `DELETE …/rota/shifts/:id`, `POST …/rota/copy`, `POST …/rota/clear`, `POST …/rota/publish`, `PATCH …/rota/settings`                        |
| Shift types | `GET` and `POST …/rota/types`, `PATCH` and `DELETE …/rota/types/:id`                                                                                                                                   |
| Requests    | `GET …/rota/requests`, `GET …/rota/colleagues`, `POST …/rota/time-off`, `POST …/rota/time-off/:id/cancel` and `/decide`, `POST …/rota/swaps`, `POST …/rota/swaps/:id/respond`, `/cancel` and `/decide` |

Leave and the rota (restaurant-backend › ADR-118):

- A pending request in `GET …/rota/requests` has `planned` `{ shifts, swaps }`: the person's shifts on
  those days that haven't started, and the open swaps on them.
- `POST …/rota/time-off/:id/decide` takes `{ approve, note?, removeShifts? }`. A yes with
  `removeShifts` takes those shifts (and swaps) off with the answer; `removedShifts` says how many.
  `409 conflict` once it's answered or cancelled.
- `POST …/rota/copy` answers the week with `copied` and `onLeave` (shifts left out for approved leave).

Errors: `shift_type_exists`, `shift_overlap`, `time_off_overlap`, `colleague_busy`,
`swap_open`. Ending a shift releases the staff member's tables.

## More menu, reservation and guest endpoints

Backend only.

| Method | Path                                                       | What it does                                          |
| ------ | ---------------------------------------------------------- | ----------------------------------------------------- |
| POST   | `/admin/branches/:branchId/menu/categories`                | A new category, last on the menu                      |
| DELETE | `/admin/branches/:branchId/menu/categories/:id?moveTo=`    | A category off the menu, its dishes moved to `moveTo` |
| GET    | `/branches/:branchId/menu/suggestions`                     | Search suggestions guests see                         |
| GET    | `/admin/branches/:branchId/menu/suggestions`               | The same, for editing                                 |
| PATCH  | `/admin/branches/:branchId/menu/suggestions`               | Save the search suggestions                           |
| GET    | `/branches/:branchId/menu/cart-suggestions?dishes=`        | What to suggest beside the cart's dishes              |
| GET    | `/admin/branches/:branchId/menu/cart-suggestions?preview=` | The cart suggestions, for editing                     |
| PATCH  | `/admin/branches/:branchId/menu/cart-suggestions`          | Save the cart suggestions                             |
| POST   | `/admin/branches/:branchId/reservations/:id/deposit`       | A booking's deposit taken (`DepositRequest`)          |
| POST   | `/admin/branches/:branchId/reservations/:id/reminded`      | The guest was reminded (WhatsApp or SMS)              |
| GET    | `/admin/branches/:branchId/reservations/guests/:phone`     | How a guest's bookings ended (last six months)        |
| POST   | `/admin/branches/:branchId/guests/known`                   | What the branch knows of a caller (`KnownGuest`)      |
| POST   | `/admin/branches/:branchId/search`                         | Staff's search box (`StaffSearchResponse`)            |
| PATCH  | `/admin/branches/:branchId/reservations/rules`             | The booking rules (no-show grace, deposits)           |
| GET    | `/sessions/:id`                                            | The guest's session while it's live                   |
| GET    | `/sessions/:id/wifi`                                       | The branch's Wi-Fi for a seated guest                 |

- `GET /admin/branches/:branchId/reservations` also takes `?from&to` for Reservations › History.
- `POST …/guests/known { phone }` (`orders.take` or `reservations.manage`): this branch, the last year
  (or the package's History days), from orders staff took or a real code confirmed, and bookings.
  `known: false` for anyone else. `address` and `lastOrder` come only with `orders.take`, `partySize`
  only with `reservations.manage`. It only reads; the number goes in the body so no log has it.
- `POST …/search { q }` (2 to 80 characters; backend ADR-131): orders by number, guest's name, 4 digits
  or more of their mobile, or an invoice's number (`invoice` on the order says which); bookings by
  name, mobile or `R1004`. Five of each at most (`moreOrders`, `moreBookings`), each only with a
  permission its own page needs, else empty. Never a guest's number. `403` without any of them.
- `409 deposit_exists`: a booking has one deposit at most. A cash deposit goes into the open
  drawer (`409 register_closed` otherwise).
- `PATCH …/reservations/:id/deposit { amount }`: a held advance's new amount while booked (paid
  the same way; cash moves the difference in or out of the drawer). `409 no_deposit`,
  `deposit_changed`, `reservation_closed`.
- A seated party's deposit is a balance across their bills (`deposit` on any bill's payment at
  a table the party still sits at takes what's left, up to the bill; elsewhere, or once the table
  is freed, `400 deposit`; `here` on a seated booking in today's list has those tables, API ADR-127,
  the only ones it still holds, ADR-128); `deposit.used` says how much is
  used, and it's `applied` once all is. `POST …/reservations/:id/deposit/settle { outcome:
'refunded' | 'kept' }` settles what's left (seated, held; cash refunds come out of the
  drawer).
- `GET /sessions/:id` is `404 session_not_found` once the session has ended.

## Developer setup

The hidden `/dev-setup/` page (linked from nowhere): a client's restaurant, branch, tables, staff
and menu loaded from one JSON before a demo (restaurant-backend › ADR-047). Backend only, and only
where it has `DEV_SETUP_KEY`. Every request sends the key as `X-Dev-Key`, never a staff token: a
super admin without it gets `401 unauthorized` (`429 rate_limited` after 10 wrong keys in 10
minutes). Types: `src/api/contracts/dev-setup.ts`.

| Method | Path                               | What                                                                                                      |
| ------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| POST   | `/dev/setup/check`                 | `{ data }` checked, nothing written (`SetupCheckResponse`)                                                |
| POST   | `/dev/setup/import`                | `{ data, replace }` (`SetupImportRequest`) → `201 SetupImportResponse`                                    |
| GET    | `/dev/setup/templates`             | `{ sample, prompt, menuSample, menuPrompt }` (`SetupTemplates`): the downloads                            |
| GET    | `/dev/setup/restaurants`           | The restaurants made there (`SetupRestaurant[]`)                                                          |
| POST   | `/dev/setup/restaurants/:id/reset` | `204`: the rehearsal's orders, payments, bookings, cash and shifts gone                                   |
| DELETE | `/dev/setup/restaurants/:id`       | `204`: the restaurant and everything it has, its staff accounts included                                  |
| GET    | `/dev/setup/clients`               | Every client and its branches with their categories, dishes and orders (`SetupClient[]`)                  |
| POST   | `/dev/setup/menu/check`            | `{ branchId, data }`: the menu checked against the branch, nothing written (`MenuCheckResponse`)          |
| POST   | `/dev/setup/menu/import`           | `{ branchId, data, replace, by }` → `201 MenuLoadResponse`; 409 `hasMenu` / `hasOrders`; 403 `plan_limit` |

- `data` is the client's JSON as pasted (its shape: restaurant-backend ›
  `src/modules/dev-setup/dev-setup.schema.ts`; Nepal unless `branch.country` is `IN`).
- `400 invalid_request` from import carries `issues` (`{ path, message }`, e.g.
  `menu.dishes[4].categoryId`) and `warnings`; check answers them in its body instead.
- `409 conflict` with `reason: "restaurant_exists"`: made there before under that name and
  `replace` wasn't set. With `replace`, it's deleted and made again; its branch keeps its id, so
  its printed QR codes still work.
- Import answers each table's `qrToken` (the guest link is `/?branch=<id>&table=<n>&qr=<token>`)
  and every staff member's password, shown once.
- Reset and delete answer `404` for any restaurant the page didn't make.
- The page's staff link is `/admin/login/?branch=<id>`: the sign-in shows that branch's name
  (not the default branch's) before anyone signs in.

## Platform console

The hidden `/platform/` page (linked from nowhere): the application owner's remote control for
every client's package (restaurant-backend › ADR-051), with the developer setup on its Dev setup
tab (`/dev-setup/` opens the same page on that tab). Backend only, and only where it has
`DEV_SETUP_KEY`: the platform owner's one key for both. Every request sends it as `X-Dev-Key`,
never a staff token (`401 unauthorized`; `429 rate_limited` after 10 wrong keys in 10 minutes; a form
sent with a mistake doesn't count). Every change carries `by`, the name the console was given,
kept in the client's history. Types: `src/api/contracts/platform.ts`.

| Method   | Path                                                | What                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET      | `/platform/plans`                                   | The packages (`PackagePlan[]`): prices, limits, features                                                                                                                                                                                     |
| PATCH    | `/platform/plans/:code`                             | A package's defaults (`UpdatePackageRequest`); clients on it keep theirs                                                                                                                                                                     |
| GET      | `/platform/clients`                                 | Every restaurant (`ClientSummary[]`): package, status, days left, usage, its branches (`ClientBranch`: name, city, added, tables, dishes, staff, orders), and each branch (`ClientBranch`: name, city, added, tables, dishes, staff, orders) |
| GET      | `/platform/clients/:id`                             | One in full with its history (`ClientDetail`)                                                                                                                                                                                                |
| PATCH    | `/platform/clients/:id`                             | Only what changes (`UpdateClientRequest`) → `ClientDetail`                                                                                                                                                                                   |
| POST     | `/platform/clients/:id/suspend`                     | `{ by, reason, at?, finishHours?, notice?, message? }` → `ClientDetail`: now, at closing time or planned (below)                                                                                                                             |
| POST     | `/platform/clients/:id/resume`                      | `{ by }` → `ClientDetail`                                                                                                                                                                                                                    |
| GET      | `/platform/settings`                                | `PlatformSettings`: new clients' trial (days, package), support contact                                                                                                                                                                      |
| PATCH    | `/platform/settings`                                | `UpdatePlatformSettingsRequest` → `PlatformSettings`                                                                                                                                                                                         |
| GET      | `/platform/legal`                                   | `PlatformLegal`: Restova's privacy notice and terms (`LegalText` or null), the newest save of each                                                                                                                                           |
| PATCH    | `/platform/legal/:doc`                              | `SavePlatformLegalRequest` `{ body, by }` (`doc` privacy\|terms; 1–30,000 characters) → `LegalText`; every save kept                                                                                                                         |
| POST     | `/platform/clients/:id/payments`                    | `RecordPaymentRequest` → `201 ClientDetail` (`extend`: one more term)                                                                                                                                                                        |
| POST     | `…/payments/:paymentId/remove`                      | `{ by, reason }` → `ClientDetail` (the term stays as it is)                                                                                                                                                                                  |
| GET      | `…/payments/:paymentId/receipt`                     | The receipt photo (bytes; 404 without one)                                                                                                                                                                                                   |
| POST     | `/platform/clients/:id/reminded`                    | `{ by, daysLeft }` → `ClientDetail` (`remindedAt` set)                                                                                                                                                                                       |
| GET      | `/platform/payments`                                | `PaymentsOverview`: this month, last 12 months, the latest payments                                                                                                                                                                          |
| POST     | `/platform/clients`                                 | `NewClientRequest` (with `tax: { registered, taxId?, legalName? }`, asked, and `serviceChargeBp`) → `201 NewClientResult` (owner's password once); 400 `tax`, `tax.taxId`, `tax.legalName` (ADR-096)                                         |
| POST     | `/platform/clients/:id/go-live`                     | `{ by }` → `ClientDetail`: a Dev setup demo made a live client; 409 `tax_number_missing` (`branches`) while a branch charges tax without its number                                                                                          |
| POST     | `/platform/plans`, `…/order`, `…/:code/remove`      | A new package (copy of `copyFrom`), the order, delete while unused (`409 conflict`)                                                                                                                                                          |
| GET/POST | `/platform/features`, `PATCH …/:key`                | `FeatureInfo[]`: the catalog (built-in and the platform's own); `…/remove`, `…/order`                                                                                                                                                        |
| GET/POST | `/platform/addons`, `PATCH …/:code`                 | `AddonInfo[]`: priced per term, raise a limit or switch a feature on; `…/order`                                                                                                                                                              |
| POST     | `/platform/clients/:id/addons`, `…/:addonId/remove` | `{ by, addon, quantity }` → `ClientDetail` (limits, features and price follow)                                                                                                                                                               |
| GET      | `/platform/clients/:id/owners`                      | `ClientOwner[]`: its restaurant-wide logins (name, email, phone, role, on/off, last sign-in)                                                                                                                                                 |
| POST     | `/platform/clients/:id/owners/:staffId/password`    | `{ by }` → `{ password }`, shown once: they choose their own at the next sign-in, every device signed out; `404` not its owner, `409 account_elsewhere` a platform login (ADR-069)                                                           |

- Limits are whole numbers or `null` (unlimited); floors, tables, dishes and `stations`
  (preparation stations, at least 1, at most 30: the main kitchen counts) count per branch,
  `usage` gives the fullest branch's. Prices are whole rupees; `null` is "on request".
- A new `plan` brings its limits and features, with what the client's add-ons give on top (a
  limit raised, unless unlimited; a feature kept on), now or at the term's end (API ADR-111),
  unless they're sent too (the console's form fills them in the same way). A lower limit removes
  nothing: the client just can't add more (`403 plan_limit` where staff, floors, tables, dishes,
  stations or branches are added, and for histories further back than `reportDays`, below).
- Features off take their permissions away (`ordering`: orders, kitchen, payments, cash;
  `refunds`, `discounts`, `assignWaiter` (`tables.assign`), `reports`, `reservations`,
  `inventory`, `shifts` (rota, attendance), `activityLog` (audit)); offers and shifts routes
  answer `403 feature_disabled`; guests get no offers or codes, no takeaway or delivery without
  them, and `menuOnly: true` in `GET /branches/:id/config` without ordering (placing answers
  `403 feature_disabled`; the guest app shows the menu with "Ask staff" and a "menu to browse"
  banner).
- Parts of ordering, off with it (2026-11-28): `waiterRequests` (`waiterRequests: false` in
  `GET /branches/:id/config`; `POST /service-requests` answers `403 feature_disabled`),
  `refunds` (also cancelling a paid order), `assignWaiter` (`GET …/tables/waiters`,
  `PATCH|DELETE …/tables/sections`; the floor plan, service board and table detail then show
  nobody covering a table, sections set before kept), `splitPayment` (collecting in several `parts` or an
  `amount` short of the bill), `billOptions` (`waive`, `PATCH …/orders/:id/buyer`),
  `discounts`, `kitchenStock` and `kitchenActivity` (the kitchen app's own tabs),
  `prepStations` (2026-12-07: Preparation stations, `…/stations` and the `station` field of a
  kitchen step or a serve; off, one kitchen as before), `orderTracking` (2026-12-09:
  `orderTracking: false` in `GET /branches/:id/config`; guests see no order steps, status or
  Track order), and
  `cashRegister` (2026-12-02: the `cash.*` permissions; without it `POST …/cash-register/open`
  and the other drawer actions answer `403`, and cash payments, cash refunds and cash deposits
  are taken with no drawer open: never `409 register_closed`, tied to no session). Part of the
  report: `salesAdvanced` (without it `GET …/reports/sales` has empty `days`, `hours`,
  `byMode`, `slowDishes` and `categories`, and `…/reports/sales/branches` answers `403
feature_disabled`). Part of offers: `promoCodes` (2026-12-09: `promoCodes: false` in
  `GET /branches/:id/config`, no code box in the cart; the branch's codes are left out of
  `GET /branches/:id/promotions`, so a code sent anyway answers `promo_invalid`). Both are in no
  package until the platform owner adds them (ADR-068). Part of inventory: `inventoryAdvanced`
  (2026-12-14, Inventory Advanced, ADR-082; Platinum and Enterprise, and every client that had
  inventory). Without it `purchase.approve` goes, and these answer `403 feature_disabled`:
  `POST …/inventory/transfers`, `POST …/inventory/production`, `PATCH …/batches/:id`,
  `POST …/batches/write-off`, `GET …/usage`, `GET …/exports/:kind`,
  `POST …/purchasing/returns`, `POST …/suppliers/:id/copy`, `POST …/counts` with `scope`
  `all` or `category`, and an
  ingredient starting expiry or a prepared item's batch. The dashboard leaves out `valueTrend`,
  `priceMoves`, `priceRises` and `branches`; stock of items tracking expiry comes in undated
  when no date is given; no order waits for approval, and a draft left waiting can be sent.
  Each refusal is `403 feature_disabled` with `{ feature }`.
- `reportDays` is the client's **History days**: orders (and Table history, Refunds), payments,
  bookings already past, requests, the cash register's days and report (its default 30 days
  shortened to fit), the activity log and the sales report answer `403 plan_limit`
  (`limit: 'reportDays'`) further back. Tax invoices are never limited.
- `PATCH /platform/features/:key` with `{ by, hidden }` hides a feature (`FeatureInfo.hidden`):
  offered to nobody and off for every client at once, their ticks kept, so showing it again
  brings back what each had. `ordering` can't be hidden (`400`). A branch's `plan.features`
  leaves hidden ones out and says `included` only for a feature that works (its parent on).
- Expired (past grace): only serving guests works (orders, kitchen, payments, cash register,
  tables, bookings, sold out, pause); everything else answers `403 plan_locked`. Suspended: staff
  get `403 plan_locked` everywhere and guests read the menu only. The platform's super admins
  are never locked out (phone orders too).
- Suspending (ADR-055): `at` is `'now'` (default), `'closing'` (when the client's last branch
  closes today) or an ISO time up to 90 days on (`400 { field: 'at', reason: 'past' | 'tooFar' }`);
  planned again, it moves. `finishHours` (0–24, default 3): once it starts, staff may only finish
  open orders (`orders.view`, `orders.cancel`, `refunds.give`, `payments.collect`, `cash.manage`,
  `service.respond`, `kitchen.update`; nothing new can be taken), then nothing. `notice`
  (`paymentOverdue` default, `requested`, `review`, `other` with `message`) is what the
  restaurant is told; `reason` stays the owner's. `ClientSummary.suspension` and the staff's
  `plan.suspension` are `{ startsAt, planned, finishing, finishUntil, notice, message }` (the
  console's also `finishHours`), null without one; the staff's never carries `reason`.
  `POST …/resume` calls off a planned one (`plan.suspensionCancelled`); planning writes
  `plan.suspensionPlanned`.
- Downgrades (ADR-056): what's over the package's limits is locked, never deleted. A branch:
  `branchLocked: true` (and `menuOnly`) in `GET /branches/:id/config`, staff get `403
plan_locked { status: 'branch' }`. A login: `403 plan_locked { status: 'login' }` at sign-in,
  `planLocked: true` in the staff list. A table: out of service (`planLocked: true` on the floor
  plan). A dish: `planLocked: true` in the menu (guests leave it out; ordering it answers `422
item_unavailable`). The owner chooses what stays with `PATCH /admin/branches/:id/plan/keep`
  `{ branches?, staff?, tables?: { [branchId]: number[] }, dishes?: { [branchId]: slug[] } }`
  (`branches.manage`). `PATCH /platform/clients/:id` `{ by, plan, planFrom: 'termEnd' }` plans
  the package for the paid term's end (`400 { field: 'planFrom', reason: 'noTerm' |
'withLimits' }`); `POST …/plan-change/cancel` `{ by }` calls it off. `ClientSummary` gains
  `planChange: { code, name, at } | null` and `locked: { branches, staff, tables, dishes }`; a
  branch's `plan` gains `change` (with the new package's `limits`), `locked`, `branchLocked` and
  `keep`.
- `status` is worked out from the dates: `active` while paid (or with no end and no trial),
  `trial`, then `grace` for `graceDays` after whichever ended last, then `expired`;
  `suspended` overrides. `lockAt` is the end plus grace.
- `400 invalid_request` with `{ field: 'plan', reason: 'unknown' }` or
  `{ field: 'endsAt', reason: 'beforeStart' }`; `404` for an unknown client or package.
- Restaurants from before plans are on Platinum with no end; dev setup starts new ones on the
  trial the settings give (30 days of Premium).
- `branch.taxId` (Nepal's PAN/VAT number, India's GSTIN) and `branch.legalName` are optional and
  checked as Settings › Tax checks them; they're printed on bills and tax invoices.
- `branch.taxEnabled` (left out: true, as demos always were) and `branch.serviceChargePercent`
  (0 for none; left out: the country's) are optional. Tax charged with no `taxId` gives a warning,
  and such a client can't go live until the number is added or tax is off (ADR-096).
- The page's "Start here" downloads `claude-menu-prompt.txt` (paste it into Claude with the menu
  photos and the restaurant's details) and `client-setup-sample.json`, or pastes the sample into
  the box. Both come from the backend (`dev-setup.templates.ts`), whose tests import the sample
  as it is, so they always match the format.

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
