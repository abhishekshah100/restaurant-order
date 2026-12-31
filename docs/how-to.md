# How-to recipes

Step-by-step recipes for the changes most often made to The Olive Table. Each recipe follows an
existing feature in the codebase and names it, so you can open that feature next to the steps.

## Contents

- [Run the app and the tests locally](#run-the-app-and-the-tests-locally)
- [Add a guest page](#add-a-guest-page)
- [Add an admin page in the shell](#add-an-admin-page-in-the-shell)
- [Add a Settings page](#add-a-settings-page)
- [Add an API endpoint](#add-an-api-endpoint)
- [Add a backend-served endpoint](#add-a-backend-served-endpoint)
- [Add a report export](#add-a-report-export)
- [Add or change copy](#add-or-change-copy)
- [Add a master value](#add-a-master-value)
- [Add a branch's reference data](#add-a-branchs-reference-data)
- [Related](#related)

## Run the app and the tests locally

Requires Node.js 20.9 or later (`engines` in [`package.json`](../package.json)).

1. Install dependencies: `npm install`.
2. Start the dev server: `npm run dev`, then open `http://localhost:3000`. The mock server answers
   every server-owned endpoint in the browser; no backend is needed.
3. Sign in to the staff app at `/admin/login/` with the demo account in
   [`src/api/mock/demoAdmin.ts`](../src/api/mock/demoAdmin.ts). Under `npm run dev` the staff
   pages show sample floor activity and bookings; set `NEXT_PUBLIC_ADMIN_DEMO=false` to turn it
   off.
4. Before pushing, run the checks:

| Script                 | What it does                                           |
| ---------------------- | ------------------------------------------------------ |
| `npm run lint`         | ESLint with zero warnings allowed                      |
| `npm run typecheck`    | `tsc --noEmit`                                         |
| `npm run format:check` | Prettier check (`npm run format` rewrites)             |
| `npm test`             | Vitest unit tests in `tests/unit/` (jsdom, no latency) |
| `npm run test:watch`   | Vitest in watch mode                                   |
| `npm run build`        | Static export to `out/`, then the CSP step             |
| `npm start`            | Serves `out/` on port 3000                             |
| `npm run test:e2e`     | Playwright tests in `tests/e2e/` against `out/`        |

End-to-end tests serve the static export, so run `npm run build` first. They use the installed
Google Chrome by default; set `PW_CHANNEL=chromium` to use Playwright's Chromium (see
[`playwright.config.ts`](../playwright.config.ts)). A single unit test file runs with
`npx vitest run tests/unit/<name>.test.ts`.

To run the app against a local `restaurant-backend` instead of the mock, start the API (port
4000 by default) and set `NEXT_PUBLIC_BACKEND_URL=http://localhost:4000/v1` (see `.env.example`).
Pages for backend-only areas (cash register, Sales, inventory, purchasing…) need it. The browser
tests against the backend use a separate API and database; see
[testing.md](testing.md#end-to-end-tests-against-the-backend).

Mock behaviour is configured with environment variables read in
[`src/api/config.ts`](../src/api/config.ts), for example
`NEXT_PUBLIC_API_MOCK_LATENCY_MS=0` for instant responses.

## Add a guest page

The app is a static export (`output: 'export'` in [`next.config.ts`](../next.config.ts)), so every
route must be known at build time. Choose one of two patterns.

**Pattern A: a fixed set of paths** (for example `/menu/[category]/`). Use it only when the
values are fixed at build time and staff can't add more (the menu's categories).

1. Create `src/app/<segment>/[param]/page.tsx`.
2. Export `dynamicParams = false` and `generateStaticParams`, reading the dummy JSON through a
   build-time reader in [`src/api/server.ts`](../src/api/server.ts) (like `getCategoryIdsServer`).
3. Export `generateMetadata`, taking words from content with `getContent`.
4. Render a client component from `src/components/<area>/` and pass it the param. Branch-specific
   data (prices, availability) is read on the client.

Following [`src/app/(guest)/menu/[category]/page.tsx`](<../src/app/(guest)/menu/[category]/page.tsx>).

**Pattern B: one page that reads a query string** (for example `/order/track/?id=A105`,
`/dish/?slug=paneer-tikka`, `/admin/dashboard/tables/view/?table=5`). Use it when the value is
created at run time (order ids, dishes staff add, tables added in Settings), so no new build is
needed.

1. Create `src/app/<segment>/page.tsx` with `generateMetadata` and a client component, as in
   [`src/app/(guest)/order/track/page.tsx`](<../src/app/(guest)/order/track/page.tsx>).
2. In the component, read the value with `useQueryParam(name)` from
   [`src/hooks/useQueryParam.ts`](../src/hooks/useQueryParam.ts). It returns `null` during
   prerender and hydration, so the page needs no `Suspense` boundary (which `useSearchParams`
   would require). Handle `null` as "not yet known".
3. Add a path helper that builds the URL with its query string, as `dishHref` does in
   [`src/lib/menu.ts`](../src/lib/menu.ts) and `tablePath` in
   [`src/lib/adminNav.ts`](../src/lib/adminNav.ts); links use it, never a hand-written path.

For either pattern:

- Add the page's title and description to the namespace's `meta` object in content (for
  example `orders › meta.tracking`).
- Shared data (content, branches) is already in the query cache: the root layout calls
  `prefetchAppData`. No branch's menu is built in: guest pages show a loader until the guest's
  own outlet is read in the browser (`OutletGate` in `context/GuestProviders.tsx`). A guest page
  goes under `src/app/(guest)/`.
- `trailingSlash: true` is set, so link to paths ending in `/`.
- Add an end-to-end test under `tests/e2e/`.

## Add an admin page in the shell

Every route under `/admin/dashboard/` is rendered inside `AdminShell` by
[`src/app/admin/dashboard/layout.tsx`](../src/app/admin/dashboard/layout.tsx). The shell does the
access check (signed in, branch selected), the navigation and the top bar. Follow the Reservations
page.

1. Create `src/app/admin/dashboard/<page>/page.tsx`:

   ```tsx
   import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
   import { ReservationsBoard } from '@/components/admin/reservations/ReservationsBoard';

   export const generateMetadata = () => adminMetadata('reservations');

   export default function AdminReservationsPage() {
     return <ReservationsBoard />;
   }
   ```

2. Add the page id to the `AdminPage` union in
   [`src/app/admin/dashboard/adminMetadata.ts`](../src/app/admin/dashboard/adminMetadata.ts) and
   its title to `common › adminShell.meta.<page>` in
   [`public/api/content/common.json`](../public/api/content/common.json). `adminMetadata` also
   marks the page `noindex`.
3. Build the page component in `src/components/admin/<area>/` as a client component. Read the
   branch with `useAdminWorkspace()` from
   [`src/components/admin/shell/AdminWorkspace.tsx`](../src/components/admin/shell/AdminWorkspace.tsx),
   data with the hooks in [`src/api/hooks.ts`](../src/api/hooks.ts) and words with
   `useContent('common')` under a new `common › admin<Area>` key. A page below a section (a
   history, a detail) renders `<ShellBack href={…} label={…} />` for the top bar's back arrow
   instead of a back link of its own.

   A page carries only the words it's given: list its `common` keys as a part in `STAFF_COPY`
   ([`src/api/staffCopy.ts`](../src/api/staffCopy.ts)) and wrap what the page (or its folder's
   `layout.tsx`) renders in `<WithStaffCopy part="<part>">`
   ([`src/app/WithStaffCopy.tsx`](../src/app/WithStaffCopy.tsx)). `tests/unit/staffCopy.test.ts`
   names any word it can show but isn't given.

4. Add its id to `AdminNavId` and an entry to `ADMIN_NAV`
   in [`src/lib/adminNav.ts`](../src/lib/adminNav.ts), following the Sales item:

   ```ts
   // The manager's sales report: owners and managers (reports.view).
   { id: 'sales', href: section('sales'), icon: 'chart', group: 'manage', needs: ['reports.view'] },
   ```

   - `needs` lists the permissions that open it (any one is enough); the server must let the
     same permissions read what the page shows, so a role opens exactly the pages it names.
   - Keep the menu short: a page that belongs to another goes in `PARENTS` there, and is opened
     from that page (a report: from Reports). Only a page people need all day gets its own item.
   - `badge` adds a live count from `NavCounts`.
   - `icon` is an `IconName`; a new icon needs its mask SVG.
   - Add the label to `common › adminShell.nav.<id>`. If other pages link to it, add the path to
     `ADMIN_LINKS` or a path helper there.
   - A report, or a page's History, also goes on Reports: one entry in `REPORTS` in
     [`src/lib/reports.ts`](../src/lib/reports.ts), its name and line in
     `common › adminReports.items`.
   - Pages that exist only on the backend check `isBackendEnabled()` from
     [`src/api/backend.ts`](../src/api/backend.ts) and stay idle (or explain) in a mock build.

5. Put pure logic (filters, views, totals) in `src/lib/` (`admin<Area>.ts`, or a name of its
   own like `salesReport.ts`) with a unit test in `tests/unit/`, and add an end-to-end test
   `tests/e2e/admin-<area>.spec.ts` (`test.skip(!againstBackend, …)` for a backend-only page).

Kitchen pages follow the same pattern under `src/app/admin/kitchen-dashboard/`, with
`kitchenMetadata` and the navigation in [`src/lib/kitchenNav.ts`](../src/lib/kitchenNav.ts).

## Add a Settings page

A Settings page edits one section of the branch's settings: it holds a draft, checks it, and saves
it with `PATCH /admin/branches/:branchId/settings`. The Ways to order page (`services`) is the
smallest example; this recipe follows how it was added. Replace `services` with your section id.

**Types and logic**

1. Add the section's type to [`src/types/branchSettings.ts`](../src/types/branchSettings.ts) and a
   field to `BranchSettings`. `BranchSettingsSection` is `keyof BranchSettings`, and
   `UpdateBranchSettingsRequest` is `Partial<BranchSettings>`, so both follow.

   ```ts
   /** Settings › Ways to order: how guests can order at the branch (at least one). */
   export type ServicesSettings = Record<OrderMode, boolean>;
   ```

2. In [`src/lib/branchSettings/`](../src/lib/branchSettings) (behind the `branchSettings.ts`
   barrel):
   - add a reader (`servicesOf(branch)`) in `reading.ts` and call it from `settingsOf`;
   - add a checker (`servicesErrors(...)`) in `checking.ts` that returns `SettingsError[]`, adding
     any new error codes to the `SettingsError` union in `shared.ts`;
   - add a writer (`withServices(branch, value)`) in `writing.ts` and call it from
     `applySettings`.

**Mock server**

3. In [`src/api/mock/handlers/adminSettings.ts`](../src/api/mock/handlers/adminSettings.ts):
   - add a body reader (`servicesBody`) that checks the shape only and calls `bad()` (400) on
     anything wrong;
   - add the section id to the `known` set in `updateBranchSettings`;
   - add a block that reads the body, runs the same checker from `lib/branchSettings` (refusing
     with `bad()` on any error) and calls `apply({ services })`.
4. Update the JSDoc of `BranchSettingsResponse` in
   [`src/api/contracts/branch-settings.ts`](../src/api/contracts/branch-settings.ts) with the new
   section and checker. With the backend, `restaurant-backend` must accept and check the section
   too.

**Page**

5. Add the page's id to `SettingsSectionId` and an entry to its section in `SETTINGS_TOPICS`, in
   [`src/lib/adminSettings.ts`](../src/lib/adminSettings.ts), and one to `ON_PAGES` in
   [`src/lib/findSettings.ts`](../src/lib/findSettings.ts), so staff can find it:

   ```ts
   { id: 'services', href: settingsPath('services'), needs: MANAGE },
   ```

6. Create the editor in `src/components/admin/settings/<page>/` using `SettingsEditor` from
   [`src/components/admin/settings/shared/SettingsEditor.tsx`](../src/components/admin/settings/shared/SettingsEditor.tsx).
   `section` picks the settings section; `check` returns the errors that block saving. The render
   function receives the draft `value` and `set`. Following
   [`ServicesEditor.tsx`](../src/components/admin/settings/services/ServicesEditor.tsx):

   ```tsx
   <SettingsEditor
     section="services"
     title={t('adminSettings.sections.services.title')}
     subtitle={t('adminSettings.services.subtitle')}
     check={(value, data) => servicesErrors(value, data.settings.delivery.zones.length)}
   >
     {({ value, set }) => <SettingsCard>…</SettingsCard>}
   </SettingsEditor>
   ```

   The editor handles loading, the save bar, the first error message, saving through
   `useUpdateBranchSettings` and the leave guard. Reuse `SettingsCard`, `ToggleRow`, `FieldGrid`,
   `SettingsNote` and the number helpers from the same file. What staff change every week goes
   first; what's set once goes in a `SettingsFold` (its name and its value now, open while it holds
   a mistake).

7. Create `src/app/admin/dashboard/settings/<page>/page.tsx`; the settings layout wraps it in
   `SettingsFrame`, which lists the sections beside the page:

   ```tsx
   export const generateMetadata = () => adminMetadata('services');

   export default function AdminServicesPage() {
     return <ServicesEditor />;
   }
   ```

8. Add the page id to `AdminPage` in `adminMetadata.ts`.
9. If the overview's row should say what it's set to now, add it to its section's line in
   [`src/components/admin/settings/useSectionValues.ts`](../src/components/admin/settings/useSectionValues.ts).

**Copy** (all in [`public/api/content/common.json`](../public/api/content/common.json))

10. Add:
    - `adminShell.meta.<page>` (browser title);
    - `adminSettings.sections.<id>.title` and the tab's label, `adminSettings.tabs.<id>`;
    - `adminSettings.find.items.<id>`: its name and the other words staff may type for it;
    - `adminSettings.<id>.*` for the page's own words;
    - `adminSettings.errors.<code>` for each new `SettingsError`.

**Tests**

11. Add cases to [`tests/unit/branchSettings.test.ts`](../tests/unit/branchSettings.test.ts) (the
    reader, checker and writer; the test that lists every section key in `settingsOf` must include
    the new one) and to
    [`tests/unit/branchSettingsServer.test.ts`](../tests/unit/branchSettingsServer.test.ts) (saved
    through the mock server, refused with 400 when invalid). Add a flow to
    [`tests/e2e/admin-settings.spec.ts`](../tests/e2e/admin-settings.spec.ts).

## Add an API endpoint

The contract is the source of truth: the app calls the endpoint through typed functions;
`restaurant-backend` serves it, and the mock server answers it in a mock-only build. Follow the
reservations endpoints. The names below (`notes`, `NoteInput`) are placeholders. For an endpoint
only the backend serves (no mock), follow
[Add a backend-served endpoint](#add-a-backend-served-endpoint) instead.

1. **Contract.** In the area's file under [`src/api/contracts/`](../src/api/contracts) (here
   `contracts/reservations.ts`; never the `contracts.ts` barrel), add the request and
   response types, with JSDoc stating the method and path, who is
   authorised, the success status and body, every error status and code, and any mock-only
   behaviour. Reuse domain types from `src/types/` and master types from `@/config/masters`.
2. **Endpoint function.** Add a function to the area's object in
   [`src/api/endpoints/`](../src/api/endpoints) (here `reservationsApi` in
   `endpoints/reservations.ts`; `endpoints.ts` spreads every area into `api`), using `apiGet`,
   `apiPost`, `apiPatch` or `apiDelete`, and `seg`, `searchOf` and `bearer(token)` from
   `endpoints/shared.ts`:

   ```ts
   reservations: (token: string, branchId: string) =>
     apiGet<ReservationsResponse>(`admin/branches/${seg(branchId)}/reservations`, bearer(token)),
   ```

3. **Reads.** Add a `queryOptions` factory to [`src/api/queries.ts`](../src/api/queries.ts). Use
   `skipToken` while a token or id is missing; choose `staleTime` and polling to match how often
   the data changes. Keys start with `'admin'` for staff data; keys under
   `['admin', 'service', …]` are refreshed together after floor changes.

   ```ts
   export const reservationsQuery = (token: string | null, branchId: string | undefined) =>
     queryOptions({
       queryKey: ['admin', 'service', 'reservations', branchId, token] as const,
       queryFn: token && branchId ? () => api.reservations(token, branchId) : skipToken,
       staleTime: 0,
       refetchInterval: BRANCH_SERVICE_REFRESH_MS,
     });
   ```

   Then expose a hook in [`src/api/hooks.ts`](../src/api/hooks.ts):

   ```ts
   export const useReservations = (branchId: string | undefined) =>
     useQuery(reservationsQuery(useAdminToken(), branchId));
   ```

4. **Writes.** Add a mutation hook to the area's file under
   [`src/api/mutations/`](../src/api/mutations) (here `mutations/reservations.ts`). Use
   `requireToken(token)` for staff calls. After the write, name the change with
   `refreshAfter(client, '<change>', branchOf(variables))`
   ([`src/api/refreshAfter.ts`](../src/api/refreshAfter.ts)); add a new `Change` to `AFTER`, and a
   new screen's key to `READS`, rather than invalidating queries in the hook. A simplified
   `useSaveReservation`:

   ```ts
   export function useSaveReservation() {
     const client = useQueryClient();
     const token = useAdminToken();
     return useMutation({
       mutationFn: ({ branchId, body }: { branchId: string; body: ReservationInput }) =>
         api.createReservation(requireToken(token), branchId, body),
       onSettled: (_data, _error, variables) =>
         refreshAfter(client, 'bookingChanged', branchOf(variables)),
     });
   }
   ```

5. **Mock handler.** Add a `Handler` in `src/api/mock/handlers/<area>.ts`. A handler receives
   `(ctx, { params, body, headers })` and returns `ok(body, status)`; it refuses with
   `fail(status, code)` from [`src/api/mock/context.ts`](../src/api/mock/context.ts). Authorise
   staff calls with `adminBranch(ctx, headers, params.branchId)` from `handlers/adminSessions`.
   Put shared rules in `src/lib/` so the page and the handler apply the same checks, and
   backend-owned constants in [`src/api/mock/rules.ts`](../src/api/mock/rules.ts).
6. **Route.** Register it in `ROUTES` in [`src/api/mock/server.ts`](../src/api/mock/server.ts).
   Routes match in order, so put a specific path before a parameterised one that would also match
   it.

   ```ts
   ['GET', 'admin/branches/:branchId/reservations', listReservations],
   ```

7. **Storage (if it stores data).** In [`src/api/mock/db.ts`](../src/api/mock/db.ts), add a key to
   `MOCK_KEYS` (versioned, for example `olive.mock.notes.v1`), a runtime guard for the stored
   shape, a field on `MockDb` and its `table(...)` in `createStorageDb`. Validate codes against
   master sets, as `RESERVATION_STATUS_SET` does.
8. **Test.** Add `tests/unit/<area>Server.test.ts` using `createTestServer` from
   [`tests/apiState.tsx`](../tests/apiState.tsx), as
   [`tests/unit/reservationsServer.test.ts`](../tests/unit/reservationsServer.test.ts) does: sign
   in with `DEMO_ADMIN`, call the route, and assert statuses and bodies for the success and every
   documented error.

9. **Backend route.** Once `restaurant-backend` serves it, add `[method, path]` to
   `BACKEND_ROUTES` in [`src/api/backend.ts`](../src/api/backend.ts) so a backend build sends it
   there; if the backend's answer differs from the contract's shape, list the route in
   [`src/api/adaptedRoutes.ts`](../src/api/adaptedRoutes.ts) and adapt it in
   [`src/api/backendAnswers.ts`](../src/api/backendAnswers.ts). If the change should reach other
   staff screens at once, have the backend publish a branch event; `liveEvents.ts` invalidates
   by event kind.

Reference data that never changes at run time (a new JSON file under `public/api/`) needs no
handler: requests the mock server does not route fall through to the static files.

Update [api-contract.md](api-contract.md) with the endpoint.

## Add a backend-served endpoint

Most new endpoints are served only by `restaurant-backend` (the cash register, invoices,
reports, inventory, purchasing…). They need no mock handler. Follow the Sales report's
`GET …/reports/sales`.

1. **Backend first.** Build and test the route in `restaurant-backend` with the contract's field
   names and error codes.
2. **Contract.** Add the types, with JSDoc naming the method, path, permission, statuses and
   errors, to the area file under [`src/api/contracts/`](../src/api/contracts)
   (`contracts/reports.ts`). A new area gets a new file and an `export *` line in
   [`src/api/contracts.ts`](../src/api/contracts.ts).
3. **Endpoint.** Add the function to the area's object in
   [`src/api/endpoints/`](../src/api/endpoints) (`reportsApi` in `endpoints/reports.ts`). A new
   area's object is spread into `api` in [`src/api/endpoints.ts`](../src/api/endpoints.ts).

   ```ts
   salesReport: (token: string, branchId: string, range: { from: string; to: string }) =>
     apiGet<SalesReport>(
       `admin/branches/${seg(branchId)}/reports/sales${searchOf(range)}`,
       bearer(token),
     ),
   ```

   A file the server sends as bytes (CSV, a private photo) uses `backendBlob` instead.

4. **Route.** Add `[method, path]` to `BACKEND_ROUTES` in
   [`src/api/backend.ts`](../src/api/backend.ts), with `:params` for path segments
   (`['GET', 'admin/branches/:branchId/reports/sales']`). Without it, the request goes to the mock
   and fails.
5. **Read.** Add a `queryOptions` factory to [`src/api/queries.ts`](../src/api/queries.ts)
   (`salesReportQuery`, key `['admin', 'reports', 'sales', branchId, from, to, token]`) and a hook
   in [`src/api/hooks.ts`](../src/api/hooks.ts) (`useSalesReport`). If writes elsewhere make it
   stale, add its key prefix to `READS` and to those changes in `refreshAfter.ts`.
6. **Write** (if any). A hook in the area's `mutations/` file that names its change, as above.
7. **Screen.** Pass the branch to the hook only when `isBackendEnabled()`, so a mock build stays
   idle.
8. **Tests.** The backend's tests check the shapes; add an e2e spec that runs against the server
   (`test.skip(!againstBackend, …)`) and update [api-contract.md](api-contract.md).

## Add a report export

Reports export to Excel in the browser, with no library: the Sales report's multi-sheet file is
the example.

1. **Sheets as data.** Write a pure function in `src/lib/` that turns the report into
   `XlsxSheet[]` (`{ name, columns, rows }`), taking every word as an argument (a
   `…Words` object) so it stays free of content: `salesSheets(report, about, words, branches?)`
   in [`src/lib/salesExport.ts`](../src/lib/salesExport.ts). Test it in `tests/unit/`
   (`salesExport.test.ts`).
2. **Words.** Add sheet names, column names and the file name to content (for example
   `common › adminSales.export`).
3. **Hook.** In the page's folder, a hook builds the words with `useContent`, calls the
   function and saves the file:
   `downloadXlsx(toXlsxBook(sheets), fileName)` from [`src/lib/xlsx.ts`](../src/lib/xlsx.ts)
   (see `components/admin/sales/useSalesExport.ts`). One sheet is
   `toXlsx(sheetName, items, columns, row)`, as `components/admin/payments/paymentsExport.ts`
   does.
4. **CSV from the server** (the sales register, the audit log): read it with `backendBlob` and
   save it with `downloadFile` from [`src/lib/saveFile.ts`](../src/lib/saveFile.ts).
5. **PDF or print** (optional): a print sheet through a `data-print-sheet` portal, or a PDF with
   `html2canvas` and `jsPDF` loaded by `import()` and laid out with `lib/pdfPages`; see
   [architecture.md › Printing and PDFs](architecture.md#printing-and-pdfs).

## Add or change copy

All on-screen text lives in `public/api/content/<namespace>.json`. ESLint
(`react/jsx-no-literals` and a `no-restricted-syntax` rule for text props such as `aria-label`,
`title`, `placeholder`) rejects hard-coded strings in `.tsx` files.

1. Add or edit the string in the namespace's JSON. Keys are typed from the JSON itself
   (`ContentMap` in [`src/api/queries.ts`](../src/api/queries.ts)), so a misspelled key fails
   `npm run typecheck`.
2. Read it in a client component with `useContent(namespace)`, or in a server component
   (`generateMetadata`) with `getContent(namespace)` from
   [`src/api/server.ts`](../src/api/server.ts). Both return the same translator
   ([`src/api/translator.ts`](../src/api/translator.ts)):

   | Need          | JSON                                    | Call                              |
   | ------------- | --------------------------------------- | --------------------------------- |
   | Placeholder   | `"title": "Table {table}"`              | `t('title', { table })`           |
   | Plural        | `"count": { "one": "…", "other": "…" }` | `t.plural('count', n)`            |
   | Rich text     | `"lede": "Sent to <b>{phone}</b>"`      | `t.rich('lede', { b: (c) => … })` |
   | List or group | any array or object                     | `t.get('faqs.items')`             |
   - `t.plural` picks `one` when the count is 1, otherwise `other`, and fills `{count}`.
   - `t.rich` turns each `<tag>…</tag>` into the element its renderer returns; tags do not nest.
     See [`WaiterRequestDialog.tsx`](../src/components/service/WaiterRequestDialog.tsx).
   - Unknown placeholders are left as they are.

3. Words that differ by country go under a key per country code (for example
   `checkout › details.errors.phonePrefix.<CODE>`) or come from `useRegionCopy()` in
   [`src/hooks/useRegionCopy.ts`](../src/hooks/useRegionCopy.ts) as placeholders
   (`{currencyName}`, `{taxInvoice}`, `{paymentMethods}`).
4. To add a namespace, create `public/api/content/<ns>.json`, add `<ns>` to
   `CONTENT_NAMESPACES` and a `typeof` import to `ContentMap` in `src/api/queries.ts`.
   `prefetchAppData` then builds it into every page.
5. Words for a master code go at the path named in the master's header comment; see
   [Masters and configuration](masters-and-config.md).

## Add a master value

The full checklist is in
[Masters and configuration](masters-and-config.md#checklist-adding-a-value-to-a-master). In short:

1. Add the code to the master in `src/config/masters/<area>.ts`.
2. Add its words at the content path named in that file's header comment.
3. Run `npm run typecheck` and fill every record keyed by the master's type that now fails.
4. Update handlers, presets or branch data that offer the value.
5. Run `npx vitest run tests/unit/masters.test.ts`.

## Add a branch's reference data

Branches are dummy reference data in `public/api/`. Staff can also add branches at run time in
Settings › Branches (stored by the mock server); this recipe adds one to the data itself.

1. Add an entry to [`public/api/branches.json`](../public/api/branches.json). Copy an existing
   branch in the same country and change its `id` (lower-case, hyphenated, for example
   `ktm-thamel`), identity, contact and hours. Keep `country`, `locale`, `currency`, `timezone`,
   `mobile`, `tax` and `payments` consistent with the country's entry in
   [`src/config/regions.ts`](../src/config/regions.ts) and `COUNTRY_DEFAULTS`.
2. Create `public/api/branches/<id>/` with:
   - `menu.json`: categories, dishes and the curated lists (`chefsPicks`, `cartSuggestions`, …);
     copy a branch's and adjust prices;
   - `promotions.json`: `{ "codes": [], "offers": [] }` at minimum;
   - `floors.json`: the areas and tables, numbered within the branch's `tables` range.
3. Optionally add orders with `"branchId": "<id>"` to
   [`public/api/orders.json`](../public/api/orders.json) for order history.
4. To make it the default branch, set `defaultBranchId` in
   [`public/api/restaurant.json`](../public/api/restaurant.json).
5. To let the demo admin manage it, add its id to `branchIds` in
   [`src/api/mock/demoAdmin.ts`](../src/api/mock/demoAdmin.ts).
6. Run `npm test`. [`tests/unit/masters.test.ts`](../tests/unit/masters.test.ts) checks that the
   branch and its promotions use master codes only (country, status, tax lines allowed in the
   country, payment methods, discount types, order types, weekdays). Then run `npm run build`:
   `/menu/[category]/` is generated from every branch's menu (dishes need no build: `/dish/`
   reads its `?slug=`).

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
- [Masters and configuration](masters-and-config.md)
- [How-to recipes](how-to.md)
- [Roadmap](roadmap.md)
