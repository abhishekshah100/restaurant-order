import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * What a PDF draws is read by html2canvas, which stops at a colour it doesn't know: one
 * color-mix() in the sales report and no PDF came out at all.
 */
const DRAWN = [
  'src/components/admin/sales/Sales.module.css',
  'src/components/admin/sales/SalesInsights.module.css',
  'src/components/admin/payments/PaymentPrint.module.css',
];

describe('the styles a PDF draws', () => {
  it.each(DRAWN)('%s has only colours the PDF can read', (file) => {
    const rules = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).not.toMatch(/\b(color-mix|color|oklch|oklab|lch|lab)\(/);
  });
});
