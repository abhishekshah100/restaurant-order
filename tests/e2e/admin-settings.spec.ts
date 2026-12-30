import type { Page } from '@playwright/test';
import { expect, test, adminSignIn, againstBackend, pickOption } from './helpers';

/**
 * Settings beyond the floor plan, on the mock server or the backend: opening hours, tax & service
 * charge, ways to pay, delivery zones and pickup save as drafts and reach guests; branches
 * are added as a copy of another and removed, never the last one or one with bills open.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/admin/login/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
});

/**
 * Opens a settings page the way staff do: its section on the Settings overview (named for the
 * job), then its tab when the section has several pages. `heading` is the page's own title.
 */
async function openSetting(
  page: Page,
  section: string,
  path: string,
  { tab, heading = section }: { tab?: string; heading?: string } = {},
) {
  await page.goto('/admin/dashboard/settings/');
  await page
    .getByRole('link', { name: new RegExp(`^${section}`) })
    .last()
    .click();
  if (tab) await page.getByRole('link', { name: tab, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/settings/${path}/$`));
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
}

async function saveChanges(page: Page, saved: string) {
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  await bar.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: saved })).toBeVisible();
  await expect(bar).toBeHidden();
}

test('opening hours, tax, payments, delivery and pickup save and show on Settings', async ({
  page,
}) => {
  test.slow();
  await adminSignIn(page, 'Udyog Vihar');
  await page.goto('/admin/dashboard/settings/');
  await expect(page.getByRole('link', { name: /^Opening hours/ }).last()).toContainText(
    'Open 7 days',
  );

  // Opening hours, the same every day: Sunday off. Then each day on its own: a second Monday
  // session that overlaps the first is refused, a late one after it is fine; and a special date
  // (a holiday, closed).
  await openSetting(page, 'Opening hours', 'hours');
  await expect(page.locator('#opening-0-opens')).toHaveValue('11:00');
  await page.getByRole('button', { name: 'Sunday' }).click();
  await page.getByRole('switch', { name: 'Same hours every day' }).uncheck();
  await expect(page.getByRole('switch', { name: 'Open on Sunday' })).not.toBeChecked();
  // Monday's Add session (the week lists Monday first).
  await page.getByRole('button', { name: 'Add session' }).first().click();
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  await page.locator('#opening-mon-1-opens').fill('20:00');
  await expect(bar).toContainText("Sessions can't overlap");
  await expect(bar.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await page.locator('#opening-mon-1-label').fill('Late night');
  await page.locator('#opening-mon-1-opens').fill('21:30');
  await page.locator('#opening-mon-1-closes').fill('23:00');
  await page.getByRole('button', { name: 'Add special date' }).click();
  await page.locator('#special-0-label').fill('Diwali');
  await saveChanges(page, 'Opening hours saved');
  // Monday differs now, so each day stays on its own.
  await expect(page.locator('#opening-mon-1-opens')).toHaveValue('21:30');

  // Tax: a 10% service charge, shown on the example bill. The branch charges GST, so its GSTIN
  // goes in first (ADR-096).
  await openSetting(page, 'Bills & payments', 'tax', {
    tab: 'Tax & service charge',
    heading: 'Tax & service charge',
  });
  await page.getByLabel('GSTIN', { exact: true }).fill('06AAPFU0939F1ZV');
  await page.getByRole('switch', { name: 'Add a service charge' }).check();
  await page.locator('#service-rate').fill('10');
  await expect(page.getByText('Service charge (10%)')).toBeVisible();
  await saveChanges(page, 'Tax & service charge saved');

  // Ways to pay: UPI and card both off leave Pay my bill without any, which is refused; one of
  // them back is fine. Then, screen by screen, no online payment at checkout.
  await openSetting(page, 'Bills & payments', 'payments', { heading: 'Ways to pay' });
  await page.getByRole('switch', { name: 'UPI' }).uncheck();
  await page.getByRole('switch', { name: 'Debit or credit card' }).uncheck();
  await expect(page.getByText('Pay my bill only takes online ways to pay.')).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await page.getByRole('switch', { name: 'UPI' }).check();
  await page.getByRole('button', { name: /^Choose for each screen/ }).click();
  const checkout = page.getByRole('group', { name: 'Dine-in checkout' });
  await checkout.getByRole('checkbox', { name: /^Pay online now/ }).uncheck();
  await expect(page.locator('#pay-online-hint')).toHaveText('Not on dine-in checkout');
  await saveChanges(page, 'Ways to pay saved');
  await expect(page.locator('#pay-card-hint')).toHaveText('Off');

  // Delivery: a new zone can't take an area another zone has.
  await openSetting(page, 'Ways to order', 'delivery', {
    tab: 'Delivery',
    heading: 'Delivery zones',
  });
  await page.getByRole('button', { name: 'Add zone' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a delivery zone' });
  await dialog.getByLabel('Zone name').fill('Airport');
  await dialog.getByLabel('Areas').fill('Domlur, Murugeshpalya');
  await expect(dialog).toContainText('already in another zone');
  await dialog.getByLabel('Areas').fill('Murugeshpalya');
  await dialog.getByLabel(/Delivery fee/).fill('59');
  await dialog.getByRole('button', { name: 'Add zone' }).click();
  await expect(page.getByRole('heading', { name: 'Airport' })).toBeVisible();
  await saveChanges(page, 'Delivery zones saved');

  // Takeaway: time slots every 30 minutes.
  await openSetting(page, 'Ways to order', 'pickup', { tab: 'Takeaway', heading: 'Takeaway' });
  await page.getByRole('radio', { name: 'Every 30 min' }).click();
  await saveChanges(page, 'Takeaway saved');

  await page.goto('/admin/dashboard/settings/');
  await expect(page.getByRole('link', { name: /^Opening hours/ }).last()).toContainText(
    'Open 6 days',
  );
  await expect(page.getByRole('link', { name: /^Bills & payments/ }).last()).toContainText(
    'service charge 10%',
  );
});

test('ways to order switch on and off; the region is editable on Branch details', async ({
  page,
}) => {
  test.slow();
  await adminSignIn(page, 'Udyog Vihar');

  // Ways to order: never all off; dine-in off shows on Settings.
  await openSetting(page, 'Ways to order', 'services');
  for (const name of ['Dine-in', 'Takeaway', 'Delivery']) {
    await page.getByRole('switch', { name }).uncheck();
  }
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  await expect(bar).toContainText('Keep at least one way to order switched on.');
  await page.getByRole('switch', { name: 'Takeaway' }).check();
  await page.getByRole('switch', { name: 'Delivery' }).check();
  await saveChanges(page, 'Ways to order saved');
  await page.goto('/admin/dashboard/settings/');
  const ordering = page.getByRole('link', { name: /^Ways to order/ }).last();
  await expect(ordering).toContainText('Takeaway · Delivery');
  await expect(ordering).not.toContainText('Dine-in');

  // Region, a tap away: another country warns what comes with it, and the phone must follow.
  await openSetting(page, 'Restaurant info', 'branch', { heading: 'Branch details' });
  await page.getByRole('button', { name: /^Country, time and currency/ }).click();
  await pickOption(page.getByLabel('Country'), 'Nepal');
  await expect(page.getByLabel('Time zone')).toHaveValue('Asia/Kathmandu');
  await expect(page.getByLabel('Currency')).toHaveText(/^NPR/);
  await expect(page.getByText(/Moving the branch to Nepal/)).toBeVisible();
  await expect(bar).toContainText('+977');
  // The time zone is typed, with suggestions; an unknown one is refused.
  await page.getByLabel('Time zone').fill('Asia/Nowhere');
  await expect(page.getByText('Choose a time zone from the list').first()).toBeVisible();
  await page.getByLabel('Time zone').fill('Asia/Kathmandu');
  await expect(page.getByText(/Local time now/)).toBeVisible();
  await pickOption(page.getByLabel('Country'), 'India');
  await pickOption(page.getByLabel('Currency'), /^USD/);
  await expect(page.getByText('Menu prices keep their numbers')).toBeVisible();
  await saveChanges(page, 'Branch details saved');
  await expect(page.getByLabel('Currency')).toHaveText(/^USD/);
});

test('add a branch as a copy, then remove it; never the last one', async ({ page }) => {
  test.slow();
  await adminSignIn(page, 'Udyog Vihar');
  await openSetting(page, 'Branches & plan', 'branches', { heading: 'Branches' });
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2);

  await page.getByRole('button', { name: 'Add branch' }).click();
  const add = page.getByRole('dialog', { name: 'Add a branch' });
  await add.getByRole('button', { name: 'Add branch' }).click();
  await expect(add).toContainText("Enter the branch's name");
  await add.getByLabel('Name', { exact: true }).fill('The Olive Table — Sector 29');
  await add.getByLabel('Short name').fill('Thamel');
  await add.getByLabel('Address').fill('Sector 29, Gurgaon');
  await add.getByLabel('Phone').fill('+91 98111 22233');
  await add.getByRole('button', { name: 'Add branch' }).click();
  await expect(add).toContainText('Another branch has this short name');
  await add.getByLabel('Short name').fill('Sector 29');
  await add.getByRole('button', { name: 'Add branch' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByRole('heading', { name: 'The Olive Table — Sector 29' })).toBeVisible();

  // (Guests chose it on the start screen's outlet list, parked for now.)
  for (const name of ['Sector 29', 'Thamel']) {
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await page
      .getByRole('dialog', { name: `Remove ${name}?` })
      .getByRole('button', { name: 'Remove branch' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: `${name} removed` })).toBeVisible();
  }
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1);
  await expect(page.getByText('This is your only branch.')).toBeVisible();
  await expect(page.getByRole('button', { name: /can't be removed/ })).toBeDisabled();
});

test('a branch with bills open today stays', async ({ page }) => {
  // The backend knows of open bills once it has the Orders module (Module 5).
  test.skip(againstBackend, 'open bills need the Orders module on the backend');
  await adminSignIn(page, 'Udyog Vihar');
  await openSetting(page, 'Branches & plan', 'branches', { heading: 'Branches' });
  await page.getByRole('button', { name: 'Remove Udyog Vihar' }).click();
  const remove = page.getByRole('dialog', { name: 'Remove Udyog Vihar?' });
  await remove.getByRole('button', { name: 'Remove branch' }).click();
  await expect(remove).toContainText('orders today still to finish or pay');
  await remove.getByRole('button', { name: 'Keep branch' }).click();
  await expect(remove).toBeHidden();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2);
});

test("Home's setup checklist: each line opens its page and ticks itself once done", async ({
  page,
}) => {
  await adminSignIn(page);
  // The demo branch has no GSTIN and no payment QR codes yet.
  const setup = page.getByRole('region', { name: 'Get ready for your first guests' });
  await expect(setup).toContainText('2 of 5 done');
  const step = (name: string) => setup.getByRole('listitem').filter({ hasText: name });
  await expect(step('Add your tax number')).toContainText('printed on every bill');
  await expect(step('Add your dishes')).toContainText('Done');
  // Printing leaves no trace: ticked by hand, on this device.
  await setup.getByRole('button', { name: 'Mark “Print the table QR codes” done' }).click();
  await expect(step('Print the table QR codes')).toContainText('Done');

  await step('Add your tax number').getByRole('link').click();
  await expect(page).toHaveURL(/\/settings\/tax\/$/);
  await page.getByLabel('GSTIN', { exact: true }).fill('06AAPFU0939F1ZV');
  await saveChanges(page, 'Tax & service charge saved');
  await page.goto('/admin/dashboard/');
  await expect(setup).toContainText('4 of 5 done');
  await expect(step('Add your tax number')).toContainText('Done');
  await expect(step('Add your payment QR codes')).toContainText('scan and pay');
});

test("Home's setup checklist can be hidden on this device", async ({ page }) => {
  await adminSignIn(page);
  const setup = page.getByRole('region', { name: 'Get ready for your first guests' });
  await setup.getByRole('button', { name: 'Hide this list' }).click();
  await expect(setup).toHaveCount(0);
  await page.reload();
  // Still hidden once Home's cards have loaded.
  await expect(page.getByRole('region', { name: 'Taken today' })).toBeVisible();
  await expect(setup).toHaveCount(0);
});

test('Settings says what to put right first, and finds a setting by its words', async ({
  page,
}) => {
  await adminSignIn(page, 'Udyog Vihar');
  await page.goto('/admin/dashboard/settings/');
  // The demo branch charges GST without its number, and has no payment QR codes.
  const fix = page.getByRole('region', { name: 'Needs your attention' });
  await expect(fix.getByRole('listitem')).toHaveCount(2);
  await fix.getByRole('link', { name: /GST number is missing/ }).click();
  await expect(page).toHaveURL(/\/settings\/tax\/$/);
  await expect(page.getByLabel('GSTIN', { exact: true })).toBeFocused();
  await page.keyboard.type('06AAPFU0939F1ZV');
  await saveChanges(page, 'Tax & service charge saved');

  await page.goto('/admin/dashboard/settings/');
  await expect(fix.getByRole('listitem')).toHaveCount(1);
  await expect(fix).toContainText('No payment QR codes');

  // Found by a word on the page, and opened on it: a part folded away is open.
  await page.getByRole('searchbox', { name: 'Find a setting' }).fill('round off');
  await expect(fix).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/settings\/tax\/$/);
  await expect(page.getByRole('switch', { name: /Round/ })).toBeVisible();
});
