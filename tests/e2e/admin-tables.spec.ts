import {
  expect,
  test,
  addDish,
  adminSignIn,
  callWaiter,
  fastForward,
  installClock,
  orderAtCounter,
  scan,
  visible,
} from './helpers';

/**
 * The floor plan (/admin/dashboard/tables/) and a table's page against the mock server, in the
 * same browser as a guest: the guest at table 5 orders at the counter and calls a waiter; the
 * admin opens Tables, sees table 5 on the ground floor needing a waiter, switches area (kept in
 * the address), opens table 5, clears the call with Done, opens the order with all its details,
 * and comes back to the same area.
 */

test.beforeEach(async ({ page }) => {
  await scan(page, 'table=5');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
});

test('a table from the floor plan to its order', async ({ page }, info) => {
  test.slow();
  await scan(page, 'table=5');
  await addDish(page, 'starters', 'Dahi Kebab');
  const orderId = await orderAtCounter(page);
  await callWaiter(page);

  await adminSignIn(page);
  // On an owner's phone, Tables is in More.
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'More', exact: true }).click();
  await visible(page, 'link', 'Tables').click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/tables\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tables' })).toHaveCount(1);

  const ground = page.getByRole('tab', { name: /Ground floor/ });
  await expect(ground).toHaveAttribute('aria-selected', 'true');
  const tableFive = page.getByRole('link', { name: /^Table 5, 6 seats: Needs waiter$/ });
  await expect(tableFive).toBeVisible();
  await expect(page.getByRole('link', { name: /^Table 1, 2 seats: Available$/ })).toBeVisible();

  // Another area: its own tables, and the address keeps it.
  await page.getByRole('tab', { name: /First floor/ }).click();
  await expect(page).toHaveURL(/\?floor=first$/);
  await expect(page.getByRole('link', { name: /^Table 9,/ })).toBeVisible();
  await expect(tableFive).toHaveCount(0);
  await ground.click();

  await tableFive.click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/tables\/view\/\?table=5$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Table 5' })).toBeVisible();
  await expect(page.getByText('Ground floor · 6 seats')).toBeVisible();

  const requests = page.getByRole('region', { name: 'Requests' });
  await expect(requests).toContainText('Needs water');
  await requests.getByRole('button', { name: 'Done: Needs water' }).click();
  await expect(requests).toHaveCount(0);
  await expect(page.getByText('Food on the way').first()).toBeVisible();

  await page.getByRole('button', { name: `Open order ${orderId}` }).click();
  const dialog = page.getByRole('dialog', { name: `Order ${orderId}` });
  await expect(dialog).toContainText('Ananya Rao · Table 5');
  await expect(dialog).toContainText('Dahi Kebab');
  await expect(dialog).toContainText('Still to pay');
  await expect(dialog).toContainText('Received');
  await dialog.getByRole('button', { name: /close/i }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('link', { name: 'All tables' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard\/tables\/\?floor=ground$/);
  await expect(
    page.getByRole('link', { name: /^Table 5, 6 seats: Food on the way$/ }),
  ).toBeVisible();
});

test('a waiter takes an order at a free table, then adds to it', async ({ page }) => {
  test.slow();
  await adminSignIn(page);
  await page.goto('/admin/dashboard/tables/view/?table=6');
  await expect(page.getByRole('heading', { level: 1, name: 'Table 6' })).toBeVisible();
  await page.getByRole('button', { name: 'Take order' }).click();

  await expect(page.getByRole('dialog', { name: 'New order · Table 6' })).toBeVisible();
  // Its heading names the dish while its choices are open.
  const pad = page.getByRole('dialog');
  // A dish without choices: one tap, then a stepper.
  await pad.getByRole('button', { name: 'Add Dahi Kebab' }).click();
  await expect(pad.getByRole('group', { name: 'Quantity of Dahi Kebab' })).toBeVisible();
  // A dish with choices: its sizes and spice level first.
  await pad.getByRole('button', { name: 'Choose options for Paneer Tikka' }).click();
  await pad.getByRole('radio', { name: /Full/ }).click();
  await pad.getByRole('button', { name: /^Add to order/ }).click();
  await expect(pad.getByText('1 added')).toBeVisible();

  await pad.getByRole('button', { name: /^Review order/ }).click();
  // The bill as the guest will see it: GST split into CGST and SGST, then the total.
  await expect(pad).toContainText('Item total');
  await expect(pad).toContainText('CGST (2.5%)');
  await expect(pad).toContainText('SGST (2.5%)');
  await pad.getByLabel(/Guest name/).fill('Mr Rao');
  await pad.getByLabel(/Note for the kitchen/).fill('Not too spicy');
  await pad.getByRole('button', { name: /^Send to kitchen/ }).click();
  await expect(page.getByRole('status').filter({ hasText: /sent to the kitchen/ })).toBeVisible();
  await expect(pad).toHaveCount(0);

  const card = page.getByRole('article').filter({ hasText: 'Mr Rao' });
  await expect(card).toContainText('1 × Dahi Kebab, 1 × Paneer Tikka');
  // One open bill: the top button adds a round to it; a separate bill is the second choice.
  await expect(page.getByRole('button', { name: 'New order' })).toBeVisible();
  const addRound = page.getByRole('button', { name: /^Add round #[A-Z]+-?\d+$/ });
  await expect(addRound).toBeVisible();

  // Later: more for the same guest, on the same bill (nothing paid yet).
  await addRound.click();
  const more = page.getByRole('dialog', { name: /^Add to order [A-Z]+-?\d+$/ });
  await expect(more).toBeVisible();
  await expect(more).toContainText('Mr Rao · Table 6');
  // A tap beside the pad, or ×, keeps the dishes: closing asks first.
  await more.getByRole('button', { name: 'Same again · 2 items' }).click();
  await more.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(more).toContainText('Close without sending?');
  await more.getByRole('button', { name: 'Keep ordering' }).click();
  // A dish with sizes only: a button per size. Then sent from the menu, no review needed.
  await more.getByRole('button', { name: 'Add Half Chicken Dum Biryani' }).click();
  await more.getByRole('button', { name: /^Send to kitchen/ }).click();
  await expect(
    page.getByRole('status').filter({ hasText: /^Added to order [A-Z]+-?\d+$/ }),
  ).toBeVisible();

  await card.getByRole('button', { name: /^Open order/ }).click();
  const details = page.getByRole('dialog', { name: /^Order [A-Z]+-?\d+$/ });
  await expect(details).toContainText('Round 2');
  await expect(details).toContainText('Taken by Abhishek Saha');
  await expect(details).toContainText('Kitchen note: Not too spicy');
});

test('a round changed after the prices went up keeps the ordered price', async ({ page }) => {
  test.slow();
  await adminSignIn(page);
  await page.goto('/admin/dashboard/tables/view/?table=8');
  await page.getByRole('button', { name: 'Take order' }).click();
  const pad = page.getByRole('dialog');
  await pad.getByRole('button', { name: 'Add Dahi Kebab' }).click();
  await pad.getByRole('button', { name: 'Add one Dahi Kebab' }).click();
  await pad.getByRole('button', { name: 'Add Hara Bhara Kebab' }).click();
  await pad.getByRole('button', { name: /^Send to kitchen/ }).click();
  await expect(pad).toHaveCount(0);

  await page.goto('/admin/dashboard/menu/');
  await page.getByRole('button', { name: 'Starters', exact: true }).click();
  await page.getByRole('button', { name: 'Change prices' }).click();
  await pad.getByLabel('New price of Dahi Kebab').fill('389');
  await pad.getByRole('button', { name: 'Save 1 price' }).click();
  await pad.getByRole('button', { name: 'Done' }).click();

  await page.goto('/admin/dashboard/tables/view/?table=8');
  const card = page.getByRole('article').filter({ hasText: 'Table 8 guest' });
  await card.getByRole('button', { name: /^Change items on order/ }).click();
  await pad.getByRole('button', { name: 'Remove one Hara Bhara Kebab' }).click();
  // Two at ₹289 with GST, whatever the menu says now.
  await expect(pad).toContainText('Ordered at ₹289. Now ₹389.');
  await expect(pad.getByRole('button', { name: /^Save changes/ })).toContainText('₹607');
  await pad.getByRole('button', { name: /^Save changes/ }).click();
  await expect(pad).toHaveCount(0);
  await expect(card).toContainText('₹607');
});

test('changing the order, paying first, adding more and paying the rest', async ({ page }) => {
  test.slow();
  // Its own table: the backend keeps the previous test's orders at table 6.
  await adminSignIn(page);
  await page.goto('/admin/dashboard/tables/view/?table=7');
  await page.getByRole('button', { name: 'Take order' }).click();
  const pad = page.getByRole('dialog');
  await pad.getByRole('button', { name: 'Add Dahi Kebab' }).click();
  await pad.getByRole('button', { name: 'Add one Dahi Kebab' }).click();
  await pad.getByRole('button', { name: /^Review order/ }).click();
  await pad.getByRole('button', { name: /^Send to kitchen/ }).click();
  await expect(pad).toHaveCount(0);

  // A minute later, before the kitchen starts: one kebab fewer.
  const card = page.getByRole('article').filter({ hasText: 'Table 7 guest' });
  await card.getByRole('button', { name: /^Change items on order/ }).click();
  await expect(pad).toContainText('Round 1');
  await pad.getByRole('button', { name: 'Remove one Dahi Kebab' }).click();
  await pad.getByRole('button', { name: /^Save changes/ }).click();
  await expect(pad).toHaveCount(0);
  await expect(card).toContainText('1 × Dahi Kebab');

  // The guest pays before the food arrives; a paid order's items can't be changed any more.
  await card.getByRole('button', { name: /^Collect payment for order/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'UPI' }).click();
  await dialog.getByRole('button', { name: /^Collect ₹/ }).click();
  await expect(card).toContainText('paid');
  await expect(page.getByRole('button', { name: /^Collect ₹/ })).toHaveCount(0);
  await expect(card.getByRole('button', { name: /^Change items on order/ })).toHaveCount(0);

  // Then more for the same guest: paid in full, so it's a new order (a new bill) in their name,
  // the only thing still to pay, collected for the whole table.
  await expect(card.getByRole('button', { name: /^Add a round to order/ })).toHaveCount(0);
  await card.getByRole('button', { name: 'New order for Table 7 guest (a new bill)' }).click();
  await expect(page.getByRole('dialog', { name: 'New order · Table 7' })).toBeVisible();
  await pad.getByRole('button', { name: 'Add Hara Bhara Kebab' }).click();
  await pad.getByRole('button', { name: /^Review order/ }).click();
  await expect(pad.getByLabel(/Guest name/)).toHaveValue('Table 7 guest');
  await pad.getByRole('button', { name: /^Send to kitchen/ }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  await page.getByRole('button', { name: /^Collect ₹/ }).click();
  await expect(dialog).toContainText('1 order to pay');
  await dialog.getByRole('radio', { name: 'Cash' }).click();
  // Cash received starts at the exact amount: a guest paying exactly is one tap.
  await expect(dialog.getByRole('textbox', { name: 'Cash received' })).not.toHaveValue('');
  await expect(dialog.getByRole('button', { name: 'Exact' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByRole('button', { name: /^Collect ₹/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Table 7 paid' })).toBeVisible();
});

test('freeing a table after the guests leave: the bill first', async ({ page }) => {
  test.slow();
  await scan(page, 'table=5');
  await addDish(page, 'starters', 'Dahi Kebab');
  await orderAtCounter(page);

  await adminSignIn(page);
  await page.goto('/admin/dashboard/tables/view/?table=5');
  await expect(page.getByText('Food on the way').first()).toBeVisible();
  // Still owing: freeing waits for the bill, collected from the same dialog.
  await page.getByRole('button', { name: 'Free table' }).click();
  const blocked = page.getByRole('dialog', { name: 'Table 5 has an open bill' });
  await expect(blocked).toContainText('still unpaid');
  await expect(blocked.getByRole('button', { name: 'Free table' })).toHaveCount(0);
  await blocked.getByRole('button', { name: /^Collect ₹.* and free$/ }).click();
  const collect = page.getByRole('dialog', { name: 'Collect for Table 5' });
  await collect.getByRole('radio', { name: 'Cash' }).click();
  await collect.getByRole('button', { name: 'Exact' }).click();
  // Paid, then freed, in one go.
  await collect.getByRole('button', { name: /^Collect ₹.* and free$/ }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Table 5 paid and freed' }),
  ).toBeVisible();
  // It waits to be cleaned (the branch's Clean tables, on by default), then it's free.
  await expect(page.getByText('Needs cleaning').first()).toBeVisible();
  await page.getByRole('button', { name: 'Mark Table 5 clean' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Table 5 is clean and free' }),
  ).toBeVisible();
  await expect(page.getByText('Available').first()).toBeVisible();
  await expect(page.getByText('No open orders')).toBeVisible();

  await page.goto('/admin/dashboard/tables/');
  await expect(page.getByRole('link', { name: /^Table 5, 6 seats: Available$/ })).toBeVisible();
});

test('a paid table: freed in one tap with Undo, and freed and cleaned together', async ({
  page,
}) => {
  test.slow();
  await installClock(page);
  await scan(page, 'table=6');
  await addDish(page, 'starters', 'Dahi Kebab');
  await orderAtCounter(page);

  await adminSignIn(page);
  await page.goto('/admin/dashboard/tables/view/?table=6');
  await page
    .getByRole('button', { name: /^Collect ₹/ })
    .first()
    .click();
  const collect = page.getByRole('dialog', { name: 'Collect for Table 6' });
  await collect.getByRole('radio', { name: 'Cash' }).click();
  await collect.getByRole('button', { name: 'Exact' }).click();
  await collect.getByRole('button', { name: /^Collect ₹/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Table 6 paid' })).toBeVisible();

  // Paid, eaten and still seated: the home's floor offers Free on the table, with Undo.
  await fastForward(page, '25:00');
  await page.goto('/admin/dashboard/');
  await page.getByRole('button', { name: 'Free Table 6' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Freeing Table 6' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Table 6 stays as it was' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Free Table 6' })).toBeVisible();

  // On its page freeing is the main button; one tap frees it and marks it clean.
  await page.goto('/admin/dashboard/tables/view/?table=6');
  await page.getByRole('button', { name: 'Free and mark clean' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Table 6 is clean and free' }),
  ).toBeVisible({ timeout: 15_000 });

  await page.goto('/admin/dashboard/tables/');
  await expect(page.getByRole('link', { name: /^Table 6, \d+ seats: Available$/ })).toBeVisible();
});
