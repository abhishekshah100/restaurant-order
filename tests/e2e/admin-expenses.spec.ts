import { adminSignIn, againstBackend, expect, test } from './helpers';

/**
 * Money › Expenses (the server's only): a cost of last month that this month doesn't have is
 * offered again, and added with a tick and this month's amount.
 */

test.describe('against the server', () => {
  test.skip(!againstBackend, 'Expenses need the server.');

  test('adds last month’s cost again with a tick', async ({ page }) => {
    await adminSignIn(page);
    await page.goto('/admin/dashboard/expenses/');
    // Its own name: run again on the same data, this one is still told apart.
    const landlord = `Landlord ${Date.now()}`;
    await page.getByRole('button', { name: 'Last month' }).click();
    await expect(page).toHaveURL(/\?from=/);
    const firstDay = new URL(page.url()).searchParams.get('from') ?? '';

    await page.getByRole('button', { name: 'Add expense' }).first().click();
    const form = page.getByRole('dialog', { name: 'Add an expense' });
    await form.getByLabel(/^How much/).fill('1200');
    await form.getByLabel(/^What was it for/).click();
    await page.getByRole('option', { name: 'Rent' }).click();
    await form.getByRole('radio', { name: 'Bank transfer or cheque' }).click();
    await form.getByLabel(/^On which day/).fill(firstDay);
    await form.getByLabel(/^Paid to/).fill(landlord);
    await form.getByRole('button', { name: /^Add / }).click();
    await expect(form).toBeHidden();

    await page.getByRole('button', { name: 'This month' }).click();
    const card = page.getByRole('region', { name: /^Paid in \w+, not yet in \w+$/ });
    await card.getByRole('button', { name: 'Add them' }).click();
    const list = page.getByRole('dialog', { name: /^Paid again in/ });
    await list.getByRole('checkbox', { name: new RegExp(landlord) }).check();
    await list.getByRole('textbox', { name: `Amount for Rent, ${landlord}` }).fill('1250');
    await list.getByRole('button', { name: /^Add 1 expense\b/ }).click();
    await expect(list).toBeHidden();

    const added = page.getByRole('button', { name: /expense of .*1,250 for Rent/ });
    await expect(added.filter({ hasText: landlord })).toBeVisible();
    // There now, so it isn't offered again.
    await expect(card.getByText(/Rent/)).toHaveCount(0);
  });
});

test.describe('on the demo site', () => {
  test.skip(againstBackend, 'The demo site has no server.');

  test('says that expenses need the server', async ({ page }) => {
    await adminSignIn(page);
    await page.goto('/admin/dashboard/expenses/');
    await expect(page.getByText('Expenses need the server.')).toBeVisible();
  });
});
