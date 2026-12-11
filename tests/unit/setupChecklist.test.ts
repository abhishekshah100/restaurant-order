import { describe, expect, it } from 'vitest';
import { setupPending, setupSteps, type SetupInput } from '@/lib/setupChecklist';
import type { BranchSettingsChoices } from '@/types/branchSettings';

/* Home's setup checklist (audit Phase 3e): which steps apply, which are done, when it shows. */

const settings = (
  change: {
    image?: boolean;
    taxOn?: boolean;
    taxId?: string;
    qrs?: number;
    atTable?: string[];
  } = {},
) =>
  ({
    details: { image: change.image ? { url: 'x' } : null },
    tax: { enabled: change.taxOn ?? true, taxId: change.taxId ?? '' },
    payments: { atTable: change.atTable ?? ['cash', 'upi'] },
    paymentQrs: Array.from({ length: change.qrs ?? 0 }, () => ({ method: 'upi' })),
  }) as unknown as SetupInput['settings'];

const choices = { payments: { qr: ['upi', 'fonepay'] } } as unknown as BranchSettingsChoices;

const input = (change: Partial<SetupInput> = {}): SetupInput => ({
  dishes: 0,
  settings: settings(),
  choices,
  staff: 1,
  canPrintQr: true,
  qrPrinted: false,
  ...change,
});

const ids = (input_: SetupInput) => setupSteps(input_).map((s) => s.id);
const done = (input_: SetupInput) =>
  setupSteps(input_)
    .filter((s) => s.done)
    .map((s) => s.id);

describe('setup checklist', () => {
  it('lists every step for a new, empty branch, none done', () => {
    const fresh = input();
    expect(ids(fresh)).toEqual(['dishes', 'paymentQrs', 'taxId', 'photo', 'staff', 'printQr']);
    expect(done(fresh)).toEqual([]);
    expect(setupPending(setupSteps(fresh))).toBe(true);
  });

  it('ticks each step from what the branch holds', () => {
    const ready = input({
      dishes: 12,
      settings: settings({ image: true, taxId: '27AAPFU0939F1ZV', qrs: 1 }),
      staff: 3,
      qrPrinted: true,
    });
    expect(done(ready)).toEqual(['dishes', 'paymentQrs', 'taxId', 'photo', 'staff', 'printQr']);
    // Tax off needs no number.
    expect(done(input({ settings: settings({ taxOn: false }) }))).toContain('taxId');
  });

  it('leaves out steps that do not apply', () => {
    // No way to pay that can have a QR (cash and card only).
    expect(ids(input({ settings: settings({ atTable: ['cash', 'card'] }) }))).not.toContain(
      'paymentQrs',
    );
    // Not allowed to manage staff or print table QR codes.
    const limited = ids(input({ staff: undefined, canPrintQr: false }));
    expect(limited).not.toContain('staff');
    expect(limited).not.toContain('printQr');
  });

  it('hides once nothing the data can tell is missing, printed QR codes or not', () => {
    const ready = input({
      dishes: 5,
      settings: settings({ image: true, taxOn: false, qrs: 2 }),
      staff: 2,
    });
    expect(setupSteps(ready).find((s) => s.id === 'printQr')?.done).toBe(false);
    expect(setupPending(setupSteps(ready))).toBe(false);
  });
});
