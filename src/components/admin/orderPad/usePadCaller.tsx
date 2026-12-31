import { useState } from 'react';
import type { useBranchMenu } from '@/api/adminDashboard';
import { deliveryAreas } from '@/lib/fulfilment';
import { deliversTo, orderDetailsFrom, takeBack } from '@/lib/knownGuest';
import { reorderLines } from '@/lib/lifecycle';
import { addLine, emptyPhoneDraft, type PhoneDraft } from '@/lib/orderPad';
import type { CartLine } from '@/types/cart';
import { KnownGuestCard } from '../guests/KnownGuestCard';
import { useKnownGuest } from '../guests/useKnownGuest';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { PadTarget } from './padTarget';

/**
 * A phone order's customer: the details typed (`draft`), and once their number is complete what
 * the branch knows of them, to fill in and to order their last dishes again.
 */
export function usePadCaller({
  target,
  menu,
  lines,
  setLines,
  setRepeated,
}: {
  target: PadTarget;
  menu: ReturnType<typeof useBranchMenu>['menu'];
  lines: CartLine[];
  setLines: (lines: CartLine[]) => void;
  /** Their last dishes are on the pad: those the menu lost (null: taken off again). */
  setRepeated: (skipped: string[] | null) => void;
}) {
  const { region } = useAdminWorkspace();
  const [draft, setDraft] = useState<PhoneDraft>(emptyPhoneDraft);
  const caller = useKnownGuest(target.kind === 'phone' ? draft.phone : undefined);
  const areas = deliveryAreas(region.modes.delivery.zones);
  const [filled, setFilled] = useState<Partial<PhoneDraft> | null>(null);
  // The lines before and after "Same as last order" (once per number).
  const [lastOrder, setLastOrder] = useState<{ before: CartLine[]; after: CartLine[] } | null>(
    null,
  );
  /** Another number is another caller: what the first one's brought in goes, unless changed. */
  const changeDraft = (next: PhoneDraft) => {
    if (next.phone === draft.phone) {
      setDraft(next);
      return;
    }
    setDraft(filled ? takeBack(next, filled, emptyPhoneDraft()) : next);
    setFilled(null);
    if (lastOrder) {
      if (lines === lastOrder.after) setLines(lastOrder.before);
      setLastOrder(null);
      setRepeated(null);
    }
  };
  const callerCard = (withDishes: boolean) => {
    if (!caller || target.kind !== 'phone') return null;
    const details = orderDetailsFrom(caller, draft, target.mode, areas);
    const last =
      withDishes && menu && caller.lastOrder && !lastOrder
        ? reorderLines(caller.lastOrder.items, menu)
        : undefined;
    const delivery = target.mode === 'delivery' && caller.address !== undefined;
    return (
      <KnownGuestCard
        guest={caller}
        onUse={
          Object.keys(details).length > 0
            ? () => {
                setDraft({ ...draft, ...details });
                setFilled({ ...filled, ...details });
              }
            : undefined
        }
        used={filled !== null}
        again={
          last && last.lines.length > 0
            ? {
                count: last.lines.reduce((n, l) => n + l.quantity, 0),
                onAdd: () => {
                  const after = last.lines.reduce<CartLine[]>(
                    (all, l) => addLine(all, l.dish, l.config, l.quantity),
                    lines,
                  );
                  setLines(after);
                  setLastOrder({ before: lines, after });
                  setRepeated(last.skipped);
                },
              }
            : undefined
        }
        outsideArea={delivery && !deliversTo(caller, areas)}
        askAddress={delivery && deliversTo(caller, areas)}
      />
    );
  };
  return { draft, changeDraft, callerCard, areas };
}
