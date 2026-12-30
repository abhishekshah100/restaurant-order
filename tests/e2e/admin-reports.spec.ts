import { adminSignIn, expect, test } from './helpers';

/**
 * Reports: found in the menu (one item in the sidebar and on the owner's phone bar), every
 * report in its group, and from there the Kitchen report with the kitchen's day on it.
 */
test('Reports: from the menu to a report, and the kitchen’s day', async ({ page }) => {
  await adminSignIn(page);
  const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
  // One item for them all; each opens from the page.
  await expect(nav.getByRole('link', { name: 'Kitchen report' })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Reports' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/reports\/$/);
  await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
  for (const name of ['Sales and money', 'Kitchen', 'Stock', 'Staff', 'Bookings']) {
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
  }

  // The kitchen's reports are together: its day and its times on one page, wastage beside it.
  const kitchen = page.getByRole('region', { name: 'Kitchen', exact: true });
  await expect(kitchen.getByRole('link')).toHaveCount(2);
  await kitchen.getByRole('link', { name: /^Kitchen report/ }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/kitchen-times\/$/);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Today so far' }).click();
  await expect(page).toHaveURL(/view=today$/);
  await expect(page.getByLabel('Today in the kitchen')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What happened' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Wastage' })).toBeVisible();
  // Nothing runs past the side of the screen (the last bar's label did, on phones).
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  // Still there after a reload (its own address).
  await page.reload();
  await expect(page.getByLabel('Today in the kitchen')).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Reports' })).toHaveAttribute('aria-current', 'true');
  // The arrow in the bar goes back to the list.
  await page.getByRole('link', { name: 'Back to Reports' }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/reports\/$/);

  await page
    .getByRole('region', { name: 'Sales and money' })
    .getByRole('link', { name: /^Order history/ })
    .click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/orders\/history\/$/);
  await expect(page.getByRole('heading', { name: 'Order history', level: 1 })).toBeVisible();
});
