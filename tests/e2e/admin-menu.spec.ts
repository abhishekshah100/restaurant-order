import { againstBackend, expect, test, adminSignIn, pickOption, scan } from './helpers';

/**
 * The Menu page against the mock server, in the same browser as a guest: staff mark Dahi Kebab
 * sold out with one tap, then until a time (the guest's menu says when it's back, and it can't be
 * added), put it back with the switch, mark a searched few together, and add a dish with two
 * sizes that guests then find on the menu.
 */

// These change the menu itself (a dish added, moved, removed). The mock keeps that in each
// browser, so both layouts run; the server has one menu for both, so there they run once.
test.skip(
  ({ isMobile }) => againstBackend && isMobile,
  'Changes the one shared menu: runs once against the server (desktop)',
);

test.beforeEach(async ({ page }) => {
  await scan(page, 'table=5');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
});

test('sold out, back on, and a new dish, as guests see them', async ({ page }) => {
  test.slow();
  await scan(page, 'table=5');
  await adminSignIn(page);
  await page.goto('/admin/dashboard/menu/');

  // One tap: sold out, with Undo. Until… sets a time.
  await page.getByRole('switch', { name: 'Dahi Kebab on the menu' }).click();
  const said = page.getByRole('status').filter({ hasText: 'Dahi Kebab is sold out' });
  await expect(said.getByRole('button', { name: 'Undo' })).toBeVisible();
  await said.getByRole('button', { name: 'Until…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Dahi Kebab' });
  await expect(dialog.getByRole('radio', { name: /Sold out until/ })).toBeChecked();
  const time =
    (await dialog
      .getByRole('group', { name: 'Back at' })
      .getByRole('button')
      .first()
      .textContent()) ?? '';
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: `Dahi Kebab is sold out until ${time}` }),
  ).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Dahi Kebab on the menu' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(
    page.getByRole('button', { name: 'Change availability of Dahi Kebab' }),
  ).toContainText(`back ${time}`);

  // The guest's menu says so, and it can't be added; its page says when it's back.
  await page.goto('/menu/starters/');
  const row = page.getByRole('listitem').filter({ hasText: 'Dahi Kebab' }).first();
  await expect(row).toContainText(/sold out/i);
  await expect(page.getByRole('button', { name: 'Add Dahi Kebab' })).toHaveCount(0);
  await page.goto('/dish/?slug=dahi-kebab');
  await expect(page.getByText(new RegExp(`back ${time}`, 'i')).first()).toBeVisible();

  // Back on with one tap.
  await page.goto('/admin/dashboard/menu/');
  await page.getByRole('switch', { name: 'Dahi Kebab on the menu' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Dahi Kebab is back on the menu' }),
  ).toBeVisible();

  // The kitchen ran out of paneer: every paneer dish at once, and back with one Undo.
  await page.getByRole('searchbox', { name: 'Search dishes' }).fill('paneer');
  await page.getByRole('button', { name: /^Mark \d+ sold out$/ }).click();
  const several = page.getByRole('dialog', { name: 'Mark sold out' });
  await several.getByRole('button', { name: /^Mark \d+ sold out$/ }).click();
  const off = page.getByRole('status').filter({ hasText: /^\d+ dishes are sold out/ });
  await expect(off).toBeVisible();
  await expect(page.getByRole('switch', { checked: true })).toHaveCount(0);
  await off.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('switch', { checked: true }).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search dishes' }).fill('');

  // A new dish with two sizes.
  await page.getByRole('button', { name: /^Add dish/ }).click();
  const editor = page.getByRole('dialog', { name: 'Add a dish' });
  await editor.getByLabel('Dish name').fill('Masala Dosa');
  await editor.getByLabel(/^Description/).fill('Crisp rice crêpe, potato masala, chutneys.');
  await pickOption(editor.getByLabel('Category'), 'Mains');
  await editor.getByRole('button', { name: 'Sizes' }).click();
  await editor.getByRole('button', { name: /^Add dish/ }).click();
  await expect(editor).toContainText('Each size needs a name');
  const names = editor.getByPlaceholder('e.g. Half');
  const prices = editor.getByPlaceholder('₹');
  await names.nth(0).fill('Regular');
  await prices.nth(0).fill('180');
  await names.nth(1).fill('Ghee roast');
  await prices.nth(1).fill('220');
  await editor.getByRole('button', { name: /^Add dish/ }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Masala Dosa added to the menu' }),
  ).toBeVisible();
  await expect(page.getByText('Regular ₹180')).toBeVisible();

  await page.goto('/menu/mains/');
  await expect(page.getByText('Masala Dosa').first()).toBeVisible();
});

test("a thali's choices, the order of dishes, and removing a dish", async ({ page }) => {
  test.slow();
  await scan(page, 'table=5');
  await adminSignIn(page);
  await page.goto('/admin/dashboard/menu/');

  // Veg Thali: every choice group is there; a curry costs more.
  // The row and its Edit action both open the editor (both are named "Edit <dish>").
  await page.getByRole('button', { name: 'Edit Veg Thali' }).first().click();
  const editor = page.getByRole('dialog', { name: 'Edit Veg Thali' });
  await editor.getByText('Choices', { exact: true }).click();
  for (const group of [
    'Choose your curry',
    'Choose your bread',
    'Choose your rice',
    'Choose your dessert',
    'Choose your drink',
  ]) {
    await expect(
      editor.getByRole('textbox', { name: 'Group name' }).and(editor.locator(`[value="${group}"]`)),
    ).toHaveCount(1);
  }
  const extras = editor.getByRole('textbox', { name: /^Extra/ });
  await extras.first().fill('25');
  await editor.getByRole('button', { name: /^Save dish/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Veg Thali saved' })).toBeVisible();

  // The guest picks a curry and sees the new price.
  await page.goto('/dish/?slug=veg-thali');
  await expect(page.getByText(/Dal Makhani/).first()).toBeVisible();
  await expect(page.getByText('+₹25').first()).toBeVisible();

  // Reorder Starters (More › Reorder dishes, then the category): Dahi Kebab first.
  await page.goto('/admin/dashboard/menu/');
  // The page's own More (the bottom bar on phones has another).
  await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Menu options' })
    .getByRole('button', { name: 'Starters', exact: true })
    .click();
  await page.getByRole('button', { name: 'Move Dahi Kebab up' }).click();
  await page.getByRole('button', { name: 'Move Dahi Kebab up' }).click();
  await page.getByRole('button', { name: /^Save order/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Order saved' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Menu' }).getByRole('listitem').first(),
  ).toContainText('Dahi Kebab');

  // Remove a dish.
  await page.getByRole('button', { name: 'Edit Crispy Corn Chaat' }).first().click();
  await page.getByRole('button', { name: 'Remove dish' }).click();
  await page
    .getByRole('dialog', { name: 'Remove Crispy Corn Chaat?' })
    .getByRole('button', { name: 'Remove dish' })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Crispy Corn Chaat removed from the menu' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit Crispy Corn Chaat' })).toHaveCount(0);
  await page.goto('/menu/starters/');
  await expect(page.getByText('Dahi Kebab').first()).toBeVisible();
  await expect(page.getByText('Crispy Corn Chaat')).toHaveCount(0);
});

test('a category raised by 5% in one go, as guests see it, and put back', async ({ page }) => {
  await scan(page, 'table=5');
  await adminSignIn(page);
  await page.goto('/admin/dashboard/menu/');
  await page.getByRole('button', { name: 'Starters', exact: true }).click();
  await page.getByRole('button', { name: 'Change prices' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change prices' });
  await dialog.getByRole('button', { name: '+5%' }).click();
  await expect(dialog.getByLabel('New price of Dahi Kebab')).toHaveValue('303');
  // One typed by hand, one left alone.
  await dialog.getByLabel('New price of Dahi Kebab').fill('310');
  await dialog.getByRole('checkbox', { name: /Paneer Tikka$/ }).uncheck();
  await dialog.getByRole('button', { name: /^Save \d+ prices$/ }).click();
  await expect(dialog.getByText(/^\d+ prices changed$/)).toBeVisible();
  const kebab = page.getByRole('listitem').filter({ hasText: 'Dahi Kebab' }).first();

  await page.goto('/menu/starters/');
  await expect(kebab).toContainText('₹310');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Paneer Tikka' }).first(),
  ).toContainText('₹329');

  // The whole menu's from More; lowered by hand, then put back.
  await page.goto('/admin/dashboard/menu/');
  await page.locator('main').getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: /^Change prices/ }).click();
  await dialog.getByLabel('New price of Dahi Kebab').fill('289');
  await dialog.getByRole('button', { name: 'Save 1 price' }).click();
  await dialog.getByRole('button', { name: 'Put the old prices back' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/menu/starters/');
  await expect(kebab).toContainText('₹310');
});
