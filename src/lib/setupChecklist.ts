import type { BranchSettings, BranchSettingsChoices } from '@/types/branchSettings';

/*
 * Home's "Get ready for your first guests" (audit Phase 3e): what a new branch still needs, each
 * step worked out from what the branch already holds. A new branch starts with no dishes, no
 * payment QR codes, no photo and only its owner (memory: new branch starts empty). Printing the
 * table QR codes leaves no trace, so that step is ticked by hand on this device and never keeps
 * the list showing.
 */

export type SetupStepId = 'dishes' | 'paymentQrs' | 'taxId' | 'photo' | 'staff' | 'printQr';

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
  /** Ticked by hand (nothing in the data says it's done). */
  manual?: true;
}

export interface SetupInput {
  /** How many dishes the branch's menu has. */
  dishes: number;
  settings: Pick<BranchSettings, 'details' | 'tax' | 'payments' | 'paymentQrs'>;
  choices: BranchSettingsChoices;
  /** How many people work here; undefined when the viewer can't manage staff (step left out). */
  staff: number | undefined;
  /** Whether the viewer can print table QR codes (step left out otherwise). */
  canPrintQr: boolean;
  /** Ticked by hand on this device. */
  qrPrinted: boolean;
}

type MoneySettings = Pick<BranchSettings, 'tax' | 'payments' | 'paymentQrs'>;

/** The ways the branch takes payment at the table that can have a QR code. */
const qrMethods = (settings: MoneySettings, choices: BranchSettingsChoices) =>
  settings.payments.atTable.filter((m) => choices.payments.qr.includes(m));

/** Charging tax goes with its registration number. */
const taxIdDone = ({ tax }: MoneySettings) => !tax.enabled || tax.taxId.trim() !== '';

/** What Settings asks to put right first, until it is: the two that reach guests' bills. */
export function settingsToFix(settings: MoneySettings, choices: BranchSettingsChoices) {
  const scanned = qrMethods(settings, choices);
  return {
    /** Tax is charged without its number. */
    taxId: !taxIdDone(settings),
    /** The ways to pay by scanning, when none has a QR code yet; none: nothing to fix. */
    paymentQrs: settings.paymentQrs.length > 0 ? [] : scanned,
  };
}

/** The steps that apply to this branch, in the order to do them. */
export function setupSteps(input: SetupInput): SetupStep[] {
  const { settings, choices } = input;
  const steps: SetupStep[] = [{ id: 'dishes', done: input.dishes > 0 }];
  // Payment QR codes only where the branch takes a way to pay that can have one.
  if (qrMethods(settings, choices).length > 0) {
    steps.push({ id: 'paymentQrs', done: settings.paymentQrs.length > 0 });
  }
  steps.push({ id: 'taxId', done: taxIdDone(settings) });
  steps.push({ id: 'photo', done: Boolean(settings.details.image) });
  if (input.staff !== undefined) steps.push({ id: 'staff', done: input.staff > 1 });
  if (input.canPrintQr) steps.push({ id: 'printQr', done: input.qrPrinted, manual: true });
  return steps;
}

/** Whether the list shows: something the data can tell is still missing. */
export const setupPending = (steps: readonly SetupStep[]): boolean =>
  steps.some((s) => !s.manual && !s.done);
