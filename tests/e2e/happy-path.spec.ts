import type { Page } from '@playwright/test';
import {
  expect,
  test,
  addDish,
  hideTrackStatus,
  payEachRound,
  waitForSavedCart,
  scan,
  visible,
} from './helpers';

/**
 * Happy path: menu → dish → cart → checkout → confirmation.
 * Runs at a mobile (390px) and a desktop (1280px) viewport — see playwright.config.ts.
 */

const isDesktop = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;

test.beforeEach(async ({ page }) => {
  await scan(page, 'table=7');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  // A fresh guest at table 12 (without a QR code the start screen would open instead).
  await scan(page, 'table=12');
});

test('order a dish and pay online', async ({ page }) => {
  // The branch takes payment with each order, so checkout has a payment screen.
  await payEachRound(page);
  // A table's QR code goes straight to the menu, the table in its header.
  await scan(page, 'table=7');
  await expect(page).toHaveURL(/\/menu\/$/);
  await expect(page.getByText('Table 7').filter({ visible: true }).first()).toBeVisible();

  // A simple dish adds straight away: the cart bar says so (a short toast on desktop).
  await page.getByRole('button', { name: 'Add Dahi Kebab' }).click();
  await expect(page.getByText('Dahi Kebab added').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Quantity of Dahi Kebab' }).first()).toBeVisible();

  // Food detail: pick a size and an add-on, watch the live total.
  await page.getByRole('link', { name: 'Truffle Mushroom Pasta' }).first().click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Truffle Mushroom Pasta' }),
  ).toBeVisible();
  // The photo opens full size in a pop-up and closes with Esc.
  await page
    .getByRole('button', { name: 'View photo of Truffle Mushroom Pasta' })
    .filter({ visible: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Photo: Truffle Mushroom Pasta' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Photo: Truffle Mushroom Pasta' })).toBeHidden();
  await page.getByRole('radio', { name: /Large/ }).click();
  await page.getByRole('checkbox', { name: /Extra parmesan/ }).click();
  await page.getByRole('button', { name: 'Less cheese' }).click();
  const addToCart = page.getByRole('button', { name: /Add to cart/ });
  await expect(addToCart).toContainText('₹509');
  await addToCart.click();

  // Cart
  await page.goto('/cart/');
  await expect(page.getByText('Large · Extra parmesan (+₹40)').first()).toBeVisible();
  await expect(page.getByText('“Less cheese”').filter({ visible: true }).first()).toBeVisible();
  // 289 + 509 = 798 → +5% GST = 837.90 → ₹838
  await expect(page.getByText('₹838').filter({ visible: true }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Checkout' }).filter({ visible: true }).click();

  // Details — validation first
  await expect(page).toHaveURL(/\/checkout\/details\/$/);
  await page.getByRole('button', { name: 'Send OTP' }).filter({ visible: true }).click();
  await expect(page.getByText('Please enter your name')).toBeVisible();
  await page.getByLabel('Full name').fill('Ananya Rao');
  await page.getByLabel('Mobile number').fill('9876543210');
  await page.getByRole('button', { name: 'Send OTP' }).filter({ visible: true }).click();

  // OTP — a wrong code first, then the mock code; each checks itself on the 6th digit.
  await expect(page).toHaveURL(/\/checkout\/verify\/$/);
  await expect(page.getByText('98765 43210').filter({ visible: true }).first()).toBeVisible();
  await page.getByLabel('Digit 1 of 6').fill('111111');
  await expect(page.getByRole('alert').filter({ hasText: '2 attempts left' })).toBeVisible();
  await page.getByLabel('Digit 1 of 6').fill('123456');

  // Payment
  await expect(page).toHaveURL(/\/checkout\/payment\/$/);
  await expect(page.getByRole('radio', { name: /Pay online now/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByRole('button', { name: 'Pay ₹838' }).filter({ visible: true }).click();

  // Processing → simulate success
  await expect(page).toHaveURL(/\/checkout\/processing\/$/);
  await expect(page.getByRole('heading', { name: 'Confirming your payment' })).toBeVisible();
  await page.getByRole('button', { name: 'Approve payment' }).filter({ visible: true }).click();

  // Confirmation
  await expect(page).toHaveURL(/\/order\/confirmed\/\?id=[A-Z]+-?\d+$/);
  await expect(page.getByRole('heading', { name: /^Order #[A-Z]+-?\d+$/ })).toBeVisible();
  await expect(page.getByText('Paid online').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Table 7').filter({ visible: true }).first()).toBeVisible();

  // The cart is emptied only after success.
  await page.goto('/cart/');
  await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
});

test('a failed payment keeps the cart', async ({ page }) => {
  await payEachRound(page);
  await page.goto('/menu/');
  await page.getByRole('button', { name: 'Add Dahi Kebab' }).click();
  // Wait until the cart has registered the item (it's saved to the device right after).
  await expect(page.getByText('Dahi Kebab added').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Quantity of Dahi Kebab' }).first()).toBeVisible();
  await waitForSavedCart(page, 'dahi-kebab');
  await page.goto('/checkout/details/');
  await page.getByLabel('Full name').fill('Ananya Rao');
  await page.getByLabel('Mobile number').fill('9876543210');
  await page.getByRole('button', { name: 'Send OTP' }).filter({ visible: true }).click();
  await page.getByLabel('Digit 1 of 6').fill('123456');
  await page
    .getByRole('button', { name: /^Pay ₹/ })
    .filter({ visible: true })
    .click();
  await page.getByRole('button', { name: 'Decline payment' }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: "Payment didn't go through" })).toBeVisible();
  await page.getByRole('link', { name: 'Back to order' }).filter({ visible: true }).click();
  await expect(page.getByText('Dahi Kebab').filter({ visible: true }).first()).toBeVisible();
});

test('paid at the end of the meal: the code once, then straight from the cart', async ({
  page,
}) => {
  test.slow();
  const confirmed = /\/order\/confirmed\/\?id=[A-Z]+-?\d+$/;
  // First order: details, the code (it checks itself), then the kitchen — no payment screen.
  await addDish(page, 'starters', 'Dahi Kebab');
  await page.goto('/checkout/details/');
  await page.getByLabel('Full name').fill('Ananya Rao');
  await page.getByLabel('Mobile number').fill('9876543210');
  await visible(page, 'button', 'Send OTP').click();
  await expect(page).toHaveURL(/\/checkout\/verify\/$/);
  await page.getByLabel('Digit 1 of 6').fill('123456');
  await expect(page).toHaveURL(confirmed);
  // "Order placed" leads on: the waiter, the bill, the order (audit Phase 3b).
  await expect(visible(page, 'button', 'Call waiter')).toBeVisible();
  await expect(visible(page, 'link', 'Pay my bill · ₹303')).toBeVisible();
  // With tracking off (the packages' default) View order opens the order instead.
  await expect(visible(page, 'link', hideTrackStatus ? 'View order' : 'Track order')).toBeVisible();

  // A new visit on this phone (another table): the cart knows the guest and sends the order
  // straight to the kitchen, with no code.
  const newVisit = async (table: number) => {
    await page.evaluate(() => {
      localStorage.removeItem('olive.session.v1');
      localStorage.removeItem('olive.cart.v2');
    });
    await scan(page, `table=${table}`);
    await addDish(page, 'starters', 'Hara Bhara Kebab');
    await page.goto('/cart/');
  };
  await newVisit(9);
  await expect(page.getByText('Ordering as Ananya Rao')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Checkout' })).toHaveCount(0);
  await visible(page, 'button', 'Send to kitchen').click();
  await expect(page).toHaveURL(confirmed);

  // "Not you?" forgets the guest: checkout asks for the details again.
  await newVisit(10);
  await page.getByRole('button', { name: 'Not you?' }).click();
  await visible(page, 'link', 'Checkout').click();
  await expect(page).toHaveURL(/\/checkout\/details\/$/);
  await expect(page.getByLabel('Full name')).toHaveValue('');
  await expect(visible(page, 'button', 'Send OTP')).toBeVisible();
});

test('pay the bill from "Order placed": Pay my bill, then Pay', async ({ page }) => {
  test.slow();
  await addDish(page, 'starters', 'Dahi Kebab');
  await page.goto('/checkout/details/');
  await page.getByLabel('Full name').fill('Ananya Rao');
  await page.getByLabel('Mobile number').fill('9876543210');
  await visible(page, 'button', 'Send OTP').click();
  await page.getByLabel('Digit 1 of 6').fill('123456');
  await expect(page).toHaveURL(/\/order\/confirmed\/\?id=[A-Z]+-?\d+$/);

  await visible(page, 'link', 'Pay my bill · ₹303').click();
  await expect(page).toHaveURL(/\/help\/bill\/pay\/$/);
  await visible(page, 'button', 'Pay ₹303').click();
  await expect(page.getByRole('heading', { name: 'Confirming your payment' })).toBeVisible();
});

test('quick-add opens for a dish without a photo', async ({ page }) => {
  await page.goto('/menu/');
  await page.getByRole('button', { name: 'Add Paneer Tikka' }).click();
  const dialog = page.getByRole('dialog', { name: 'Paneer Tikka' });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole('radio', { name: /Full · 10 pcs/ })
    .filter({ visible: true })
    .click();
  await dialog.getByRole('radio', { name: 'Medium' }).click();
  await dialog.getByRole('checkbox', { name: /Extra mint chutney/ }).click();
  await expect(dialog.getByRole('button', { name: /Add to cart/ })).toContainText('₹549');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Add Paneer Tikka' }).click();
  await page
    .getByRole('dialog', { name: 'Paneer Tikka' })
    .getByRole('button', { name: /Add to cart/ })
    .click();
  if (isDesktop(page)) {
    await expect(
      page.getByRole('complementary', { name: 'Your cart' }).getByText('Paneer Tikka'),
    ).toBeVisible();
  } else {
    await expect(page.getByRole('link', { name: /View cart, 1 item/ })).toBeVisible();
  }
});
