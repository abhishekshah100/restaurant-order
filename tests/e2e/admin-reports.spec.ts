import { adminSignIn, expect, test } from './helpers';

/**
 * Reports › All reports: found in the menu (the sidebar, or one tile in the phone's More), every
 * report in its group, and from there the Kitchen report with the kitchen's day on it.
 */
test('All reports: from the menu to a report, and the kitchen’s day', async ({ page }, info) => {
  await adminSignIn(page);
  const phone = info.project.name === 'mobile';
  const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
  const more = page.getByRole('dialog', { name: 'More' });
  if (phone) {
    await nav.getByRole('button', { name: 'More' }).click();
    // The reports are one tile there; each opens from the page.
    await expect(more.getByRole('link', { name: 'Kitchen report' })).toHaveCount(0);
    await more.getByRole('link', { name: 'All reports' }).click();
  } else {
    await nav.getByRole('link', { name: 'All reports' }).click();
  }
  await expect(page).toHaveURL(/\/admin\/dashboard\/reports\/$/);
  await expect(page.getByRole('heading', { name: 'All reports', level: 1 })).toBeVisible();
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
  if (phone) {
    await nav.getByRole('button', { name: 'More' }).click();
    await expect(more.getByRole('link', { name: 'All reports' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await more.getByRole('link', { name: 'All reports' }).click();
  } else {
    await nav.getByRole('link', { name: 'All reports' }).click();
  }

  await page
    .getByRole('region', { name: 'Sales and money' })
    .getByRole('link', { name: /^Order history/ })
    .click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/orders\/history\/$/);
  await expect(page.getByRole('heading', { name: 'Order history', level: 1 })).toBeVisible();
});
