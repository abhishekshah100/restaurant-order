import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { CashReport, CashSession } from '@/api/contracts';
import { useCashExport, useCashPrint } from '@/components/admin/cash/CashPrint';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The cash register on paper and in Excel: a drawer's close report (how the cash adds up, the
 * count, the difference, signatures) and History for its dates (Summary, Days, Drawers,
 * Cashiers), named for the branch and the dates.
 */

const xlsx = vi.hoisted(() => ({ sheets: [] as { name: string; rows: unknown[][] }[], file: '' }));

vi.mock('@/lib/xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/xlsx')>();
  return {
    ...actual,
    toXlsxBook: (sheets: Parameters<typeof actual.toXlsxBook>[0]) => {
      xlsx.sheets = sheets.map((sheet) => ({
        name: sheet.name,
        rows: sheet.rows.map((r) => [...r]),
      }));
      return actual.toXlsxBook(sheets);
    },
    downloadXlsx: (_bytes: unknown, fileName: string) => {
      xlsx.file = fileName;
    },
  };
});

beforeEach(() => {
  window.print = vi.fn();
  xlsx.sheets = [];
  xlsx.file = '';
});

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['cash.manage', 'cash.review'],
} as unknown as AdminBranch;

const session: CashSession = {
  id: 's1',
  number: 12,
  openedAt: '2026-12-02T03:30:00Z',
  openedBy: 'Asha',
  float: 2000,
  movements: [
    {
      id: 'm1',
      kind: 'out',
      amount: 650,
      reason: 'supplies',
      note: 'Milk',
      at: '2026-12-02T06:00:00Z',
      by: 'Asha',
    },
    {
      id: 'm2',
      kind: 'in',
      amount: 200,
      reason: 'float',
      at: '2026-12-02T06:30:00Z',
      reversed: { at: '2026-12-02T06:40:00Z', by: 'Asha', note: 'Typed twice' },
    },
  ],
  totals: { taken: 7100, tips: 0, refunded: 0, paidIn: 0, paidOut: 650, expected: 8450 },
  closedAt: '2026-12-02T16:40:00Z',
  closedBy: 'Asha',
  counted: 8400,
  difference: -50,
  note: 'Wrong change at table 4',
  overLimit: false,
};

const report: CashReport = {
  from: '2026-11-03',
  to: '2026-12-02',
  days: [
    {
      day: '2026-12-02',
      sessions: 1,
      expected: 8450,
      counted: 8400,
      difference: -50,
      needsReview: 1,
      signedOff: false,
    },
  ],
  staff: [{ name: 'Asha', sessions: 1, short: 50, over: 0 }],
  sessions: [
    {
      id: 's1',
      number: 12,
      openedAt: session.openedAt,
      closedAt: session.closedAt,
      closedBy: 'Asha',
      float: 2000,
      expected: 8450,
      counted: 8400,
      difference: -50,
      overLimit: true,
    },
  ],
};

function Buttons() {
  const print = useCashPrint();
  const exportReport = useCashExport();
  return (
    <>
      <button type="button" onClick={() => print.session(session)}>
        Print drawer
      </button>
      <button type="button" onClick={() => print.report(report)}>
        Print history
      </button>
      <button type="button" onClick={() => exportReport(report)}>
        Excel
      </button>
      {print.sheet}
    </>
  );
}

const renderButtons = () =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <Buttons />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

const sheetText = () => document.querySelector('[data-print-sheet]')?.textContent ?? '';

describe('the cash register printed', () => {
  it("prints a drawer's close report: how it adds up, the count, what happened, signatures", async () => {
    const { findByRole } = renderButtons();
    fireEvent.click(await findByRole('button', { name: 'Print drawer' }));
    expect(window.print).toHaveBeenCalled();
    const text = sheetText();
    expect(text).toContain('Close report');
    expect(text).toMatch(/Drawer opened .* · Ref 12/);
    expect(text).not.toContain('Drawer #');
    expect(text).toMatch(/Should be.*8,450/);
    expect(text).toMatch(/50 short/);
    expect(text).toContain('Wrong change at table 4');
    expect(text).toContain('Milk');
    expect(text).toContain('(reversed by Asha: Typed twice)');
    expect(text).toContain("Cashier's signature");
    expect(text).toContain("Manager's signature");
    expect(document.title).toMatch(/Close report 2026-12-02 \(ref 12\)/);
  });

  it('prints History for its dates: the figures, the days, the drawers and the cashiers', async () => {
    const { findByRole } = renderButtons();
    fireEvent.click(await findByRole('button', { name: 'Print history' }));
    const text = sheetText();
    expect(text).toContain('Cash register report');
    expect(text).toContain('Total short');
    expect(text).toContain('1 needs a check');
    expect(text).toMatch(/9:00 AM – 10:10 PM/);
    expect(text).not.toContain('Drawer #');
    expect(text).toContain('Cashiers');
  });
});

describe('History in Excel', () => {
  it('has Summary, Days, Drawers and Cashiers with amounts as numbers, named for the dates', async () => {
    const { findByRole } = renderButtons();
    fireEvent.click(await findByRole('button', { name: 'Excel' }));
    expect(xlsx.sheets.map((s) => s.name)).toEqual(['Summary', 'Days', 'Drawers', 'Cashiers']);
    expect(xlsx.sheets[1]?.rows[0]).toEqual([
      '2026-12-02',
      1,
      8450,
      8400,
      -50,
      expect.stringContaining('50 short') as unknown,
      '1 needs a check',
    ]);
    expect(xlsx.sheets[2]?.rows[0]?.[0]).toBe(12);
    expect(xlsx.sheets[2]?.rows[0]?.at(-1)).toBe('Needs a check');
    expect(xlsx.sheets[3]?.rows[0]).toEqual(['Asha', 1, 50, 0, -50]);
    expect(xlsx.file).toMatch(/Cash register 2026-11-03 to 2026-12-02\.xlsx$/);
  });
});
