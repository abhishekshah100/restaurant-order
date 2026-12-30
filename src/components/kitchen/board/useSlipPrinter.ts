'use client';

import { useCallback } from 'react';
import { useClaimTickets } from '@/api/mutations';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import type { KotSlip } from '@/lib/kitchenBoard';
import { claimOf, refKey } from '@/lib/ticketPrinting';
import type { Dish } from '@/types/menu';
import { useKotPrint, type SlipHeading } from './KotPrint';

/** The most slips one claim asks for (the server's limit). */
const CLAIM_BATCH = 50;

/**
 * Printing station slips on this device, one print at a time (useKotPrint: slips that come
 * while the print dialog is open wait for it to close). `print(slips)` prints them as they are (a
 * cook's tap), and tells the server of those never printed: nobody is reminded to start what the
 * kitchen has on paper, and a print desk still prints them.
 * `printClaimed(slips)` first claims them (POST …/orders/tickets/claim) and prints only those
 * this device is first to: a print desk and a station screen never both print a slip. A slip
 * without a version (no backend) prints as it is; if the claim can't be sent (offline) every
 * slip prints, since a missed ticket is worse than a second one. With `orCopy` (someone asked
 * for these), a slip another device printed prints too, marked COPY. Answers the slips printed.
 */
export function useSlipPrinter(dishOf: (slug: string) => Dish | undefined, heading: SlipHeading) {
  const kot = useKotPrint(dishOf, heading);
  const { branch } = useAdminWorkspace();
  const { mutateAsync: claim } = useClaimTickets();
  const { print: send } = kot;

  const print = useCallback(
    (slips: readonly KotSlip[]) => {
      send(slips);
      const first = slips.flatMap((slip) => {
        const state = slip.ticket.printing?.[slip.station];
        return state?.printed === null && !state.byHand ? (claimOf(slip) ?? []) : [];
      });
      if (first.length === 0) return;
      // Only a note: printed all the same when it can't be sent.
      claim({ branchId: branch.id, slips: first.slice(0, CLAIM_BATCH), byHand: true }).catch(
        () => {},
      );
    },
    [branch.id, claim, send],
  );

  const printClaimed = useCallback(
    async (slips: readonly KotSlip[], { orCopy = false } = {}): Promise<KotSlip[]> => {
      const asked = slips.flatMap((slip) => claimOf(slip) ?? []);
      let granted: Set<string> | null = new Set();
      try {
        for (let i = 0; i < asked.length; i += CLAIM_BATCH) {
          const answer = await claim({
            branchId: branch.id,
            slips: asked.slice(i, i + CLAIM_BATCH),
          });
          answer.granted.forEach((ref) => granted?.add(refKey(ref)));
        }
      } catch {
        granted = null;
      }
      const mine = slips.flatMap((slip) => {
        const ref = claimOf(slip);
        if (!ref || !granted || granted.has(refKey(ref))) return [slip];
        return orCopy ? [{ ...slip, copy: true }] : [];
      });
      send(mine);
      return mine;
    },
    [branch.id, claim, send],
  );

  return { print, printClaimed, sheet: kot.sheet };
}
