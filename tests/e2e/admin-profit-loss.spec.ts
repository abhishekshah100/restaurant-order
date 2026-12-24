import { adminSignIn, againstBackend, expect, test } from './helpers';

/**
 * Reports › Profit & loss (the server's only: it adds up real orders, deliveries and expenses). It
 * opens on last month; the month arrows, the presets and the way food is counted live in the
 * address; a line opens the page it comes from on the same days. Figures are checked for being
 * there, not for exact amounts (the server's tests do that).
 */

test.describe('against the server', () => {
  test.skip(!againstBackend, 'Profit & loss needs the server.');

  test('last month, the months around it, and where a line comes from', async ({ page }) => {
    await adminSignIn(page);
    await page.goto('/admin/dashboard/profit-loss/');
    await expect(page.getByRole('heading', { name: 'Profit & loss', level: 1 })).toBeVisible();
    const presets = page.getByRole('group', { name: 'Show profit & loss for' });
    await expect(presets.getByRole('button', { name: 'Last month' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const statement = page.getByRole('table', { name: 'Statement' });
    for (const line of [/^Dishes sold/, /^Total income/, /^Running costs/, /^Net (profit|loss)/]) {
      await expect(statement.getByRole('rowheader', { name: line })).toBeVisible();
    }

    await page.getByRole('button', { name: 'Show the month before' }).click();
    await expect(page).toHaveURL(/\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/);
    await expect(presets.getByRole('button', { name: 'Last month' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const days = new URL(page.url()).search;
    await statement.getByRole('link', { name: /^Dishes sold/ }).click();
    await expect(page).toHaveURL(new RegExp(`/sales/\\${days}$`));
  });
});

test.describe('on the demo site', () => {
  test.skip(againstBackend, 'The demo site has no server.');

  test('says that profit & loss needs the server', async ({ page }) => {
    await adminSignIn(page);
    await page.goto('/admin/dashboard/profit-loss/');
    await expect(
      page.getByRole('heading', { name: 'Profit & loss needs the server' }),
    ).toBeVisible();
  });
});
