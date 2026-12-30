import type { Page } from '@playwright/test';
import {
  expect,
  test,
  addDish,
  adminSignIn,
  againstBackend,
  markReadyInKitchen,
  callWaiter,
  expectBranchOpen,
  fastForward,
  installClock,
  orderAtCounter,
  scan,
} from './helpers';

/**
 * The waiter home (/admin/dashboard/), in the same browser as a guest:
 * the guest at table 12 orders at the counter and calls a waiter; the demo admin signs in,
 * picks Udyog Vihar and sees the call; Done clears it (and the guest's request); once the
 * kitchen has the order ready (Playwright's clock) Mark served clears that too and the guest's
 * tracking says Served. Then the shared navigation: the bottom tab bar and More at 390px, the
 * sidebar at 1280px, Switch branch and Sign out.
 */

const counter = (page: Page, count: number, label: string) =>
  page
    .getByRole('region', { name: 'Right now' })
    .getByRole('link', { name: new RegExp(`^${count} ${label}`) });

test('a waiter call and a ready order, from the guest to Done and Mark served', async ({
  page,
}) => {
  test.slow();
  await scan(page, 'table=12');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  // 7:30 PM in India: inside the session, before last orders at 8:30.
  await installClock(page, new Date('2026-10-08T14:00:00Z'));
  await scan(page, 'table=12');
  await addDish(page, 'starters', 'Dahi Kebab');
  const orderId = await orderAtCounter(page);
  await callWaiter(page);

  await adminSignIn(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Good evening, Abhishek' }),
  ).toBeVisible();
  await expect(counter(page, 1, 'Waiter calls')).toBeVisible();
  await expect(counter(page, 0, 'Ready to serve')).toBeVisible();

  const queue = page.getByRole('region', { name: 'Needs you now' });
  // What's still waiting has its action; once handled it moves to "Handled in the last 30 min".
  const waiting = (text: string, action: RegExp) =>
    queue
      .getByRole('listitem')
      .filter({ hasText: text, has: page.getByRole('button', { name: action }) });
  const call = waiting('Needs water', /^Done/);
  await expect(call).toContainText('12');
  await expect(call).toContainText('“No ice, please”');
  await call.getByRole('button', { name: /^Done/ }).click();
  await expect(call).toHaveCount(0);
  await expect(counter(page, 0, 'Waiter calls')).toBeVisible();
  await expect(queue).toContainText('All caught up');
  await expect(queue.getByRole('listitem').filter({ hasText: 'Needs water' })).toContainText(
    'Abhishek Saha',
  );

  // The kitchen has it ready 18 minutes after it was ordered; the home polls every 15 s.
  await fastForward(page, '18:30');
  if (againstBackend) {
    // The backend's kitchen moves only when staff mark it.
    await markReadyInKitchen(page, orderId);
    await page.goto('/admin/dashboard/');
  }
  const ready = waiting(`Order ${orderId} is ready`, /^Mark served/);
  await expect(ready).toBeVisible();
  await expect(ready).toContainText('Ananya Rao');
  await expect(counter(page, 1, 'Ready to serve')).toBeVisible();
  // Mark served leaves the queue at once, before it's saved: wait for the save before leaving
  // the page (the mock server runs in this page, so a page load would cut it off).
  const saved = againstBackend
    ? page.waitForResponse(
        (r) => r.request().method() === 'POST' && r.url().includes(`/orders/${orderId}/served`),
      )
    : undefined;
  await ready.getByRole('button', { name: /^Mark served/ }).click();
  await expect(ready).toHaveCount(0);
  await expect(counter(page, 0, 'Ready to serve')).toBeVisible();
  if (saved) expect((await saved).ok()).toBe(true);
  else {
    await expect
      .poll(() =>
        page.evaluate((id) => {
          const orders: { id: string; servedAt?: string; rounds?: { servedAt?: string }[] }[] =
            JSON.parse(localStorage.getItem('olive.orders.v1') ?? '[]');
          const order = orders.find((o) => o.id === id);
          return Boolean(order?.servedAt || order?.rounds?.some((r) => r.servedAt));
        }, orderId),
      )
      .toBe(true);
  }

  // The guest's side: the request is done, and the order is served.
  await page.goto('/help/waiter-requested/');
  await expect(page.getByRole('heading', { name: 'No open request' })).toBeVisible();
  await page.goto(`/order/track/?id=${orderId}`);
  await expect(page.getByText('Served').filter({ visible: true }).first()).toBeVisible();
});

test('the shared navigation, Switch branch and Sign out', async ({ page }, testInfo) => {
  await adminSignIn(page);
  const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');

  await nav.getByRole('link', { name: /^Orders/ }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/orders\/$/);
  await nav.getByRole('link', { name: 'Payments' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/payments\/$/);
  await expect(nav.getByRole('link', { name: 'Payments' })).toHaveAttribute('aria-current', 'page');

  // Refunds is inside Payments: the switch at the top, and Payments stays marked.
  const pair = page.getByRole('navigation', { name: 'Pages that go together' });
  await pair.getByRole('link', { name: 'Refunds & cancellations' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/refunds\/$/);
  await expect(nav.getByRole('link', { name: 'Payments' })).toHaveAttribute('aria-current', 'true');
  await pair.getByRole('link', { name: 'Payments' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/payments\/$/);

  if (testInfo.project.name === 'mobile') {
    // Tables, Switch branch and Sign out are under More.
    await nav.getByRole('button', { name: 'More' }).click();
    const more = page.getByRole('dialog', { name: 'More' });
    await more.getByRole('link', { name: 'Tables' }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard\/tables\/$/);
    await expect(more).toBeHidden();

    await nav.getByRole('button', { name: 'More' }).click();
    await more.getByRole('button', { name: 'Switch branch' }).click();
  } else {
    await nav.getByRole('link', { name: 'Tables' }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard\/tables\/$/);
    await page.getByRole('button', { name: 'Switch branch' }).click();
  }

  await expect(page).toHaveURL(/\/admin\/select-branch\/$/);
  await page.getByRole('button', { name: 'Thamel', exact: true }).click();
  await expectBranchOpen(page, 'Thamel');

  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Account and more' }).click();
    const more = page.getByRole('dialog', { name: 'More' });
    await more.getByRole('button', { name: 'My account' }).click();
    await more.getByRole('button', { name: 'Sign out' }).click();
  } else {
    await page.getByRole('button', { name: /^My account/ }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
  }
  await expect(page).toHaveURL(/\/admin\/login\/$/);
  await page.goto('/admin/dashboard/');
  await expect(page).toHaveURL(/\/admin\/login\/$/);
});

test('mark a dish sold out from the home, Undo, and the money taken today', async ({ page }) => {
  await adminSignIn(page);
  const taken = page.getByRole('region', { name: 'Taken today' });
  await expect(taken).toContainText('Online');
  await expect(taken).toContainText('In person');

  // Search and tap the dish: sold out. Undo puts it back.
  await page.getByRole('button', { name: 'Mark sold out' }).click();
  const sheet = page.getByRole('dialog', { name: 'Mark sold out' });
  await sheet.getByRole('searchbox', { name: 'Search dishes' }).fill('dahi');
  await sheet.getByRole('button', { name: 'Mark Dahi Kebab sold out' }).click();
  await expect(sheet).toBeHidden();
  const saved = page.getByRole('status').filter({ hasText: 'Dahi Kebab is sold out' });
  await expect(saved).toBeVisible();
  const tonight = page.getByRole('region', { name: /^Not available tonight/ });
  await expect(tonight).toContainText('Dahi Kebab');
  await saved.getByRole('button', { name: 'Undo' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Dahi Kebab is back as it was' }),
  ).toBeVisible();
  await expect(tonight).not.toContainText('Dahi Kebab');

  await taken.getByRole('link', { name: 'Payments' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/payments\/\?view=transactions$/);
});

test('Edit tabs: my own pages on the phone bar, kept after a reload, then back to default', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'The bottom bar is the phone layout');
  await adminSignIn(page);
  const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
  await expect(nav.getByRole('link', { name: 'Reports' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Tables' })).toHaveCount(0);

  await nav.getByRole('button', { name: 'More' }).click();
  const more = page.getByRole('dialog', { name: 'More' });
  await more.getByRole('button', { name: 'My account' }).click();
  await more.getByRole('button', { name: 'Edit tabs' }).click();
  const edit = page.getByRole('dialog', { name: 'Your tabs' });
  // Four already ticked (the default): one off before another goes on.
  await expect(edit.getByRole('checkbox', { name: 'Tables' })).toContainText('Up to 4 pages');
  await edit.getByRole('checkbox', { name: 'Reports' }).click();
  await edit.getByRole('checkbox', { name: 'Tables' }).click();
  await edit.getByRole('button', { name: 'Save tabs' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your tabs are saved' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Tables' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Reports' })).toHaveCount(0);

  await page.reload();
  await expect(nav.getByRole('link', { name: 'Tables' })).toBeVisible();
  // Reports is in More now.
  await nav.getByRole('button', { name: 'More' }).click();
  await expect(more.getByRole('link', { name: 'Reports' })).toBeVisible();
  await more.getByRole('button', { name: 'My account' }).click();
  await more.getByRole('button', { name: 'Edit tabs' }).click();
  await edit.getByRole('button', { name: 'Back to default' }).click();
  await expect(nav.getByRole('link', { name: 'Reports' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Tables' })).toHaveCount(0);
});
