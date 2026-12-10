import { expect, test, addDish, scan } from './helpers';

/**
 * Privacy notice and terms (audit P2f): linked under the checkout's name and phone, on the help
 * page and the start screen; they name the restaurant the guest visited, and open for anyone.
 */

test('checkout links the terms and privacy notice, naming the restaurant', async ({ page }) => {
  await scan(page, 'table=7');
  await addDish(page, 'starters', 'Dahi Kebab');
  await page.goto('/checkout/details/');
  await expect(page.getByText('By continuing you agree to the')).toBeVisible();

  await page.getByRole('link', { name: 'Terms of use' }).click();
  await expect(page).toHaveURL(/\/terms\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeVisible();
  await expect(page.getByText(/when you order from The Olive Table/)).toBeVisible();

  await page.getByRole('link', { name: 'Privacy notice' }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy notice' })).toBeVisible();
  await expect(page.getByText(/^The Olive Table: (call|ask)/)).toBeVisible();

  // Back to the form the guest came from.
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/checkout\/details\/$/);
});

test('without a visit the pages open with neutral words, and the scan screen links them', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Scan the QR code on your table' })).toBeVisible();
  await page.getByRole('link', { name: 'Privacy notice' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy notice' })).toBeVisible();
  await expect(page.getByText(/collects when you order/)).toContainText(
    'the restaurant you order from',
  );
});
