import { useState } from 'react';
import type { useBranchMenu } from '@/api/adminDashboard';
import { reorderLines } from '@/lib/lifecycle';
import { addLine } from '@/lib/orderPad';
import type { CartLine } from '@/types/cart';
import type { PadTarget } from './padTarget';

/**
 * The dishes on the pad. `onGone` hears when some came off because the menu lost them (the
 * review names them: `dropped`).
 */
export function usePadLines(
  target: PadTarget,
  menu: ReturnType<typeof useBranchMenu>['menu'],
  onGone: () => void,
) {
  // A change starts from the round's items; those no longer on the menu come off.
  const [start] = useState(() =>
    target.kind === 'edit' && menu
      ? reorderLines(target.round.items, menu, { ordered: true })
      : { lines: [], skipped: [] },
  );
  const [lines, setLines] = useState<CartLine[]>(() =>
    start.lines.reduce<CartLine[]>((all, l) => addLine(all, l.dish, l.config, l.quantity), []),
  );
  // A dish taken off the menu while the pad is open comes off the pad, named on the review: the
  // server refuses it (audit M10), and the review can't show it to take off.
  const [seenMenu, setSeenMenu] = useState(menu);
  const [dropped, setDropped] = useState<string[]>([]);
  if (menu !== seenMenu) {
    setSeenMenu(menu);
    const gone = menu ? lines.filter((l) => !menu.getDish(l.dishSlug)) : [];
    if (gone.length > 0) {
      setLines(lines.filter((l) => !gone.includes(l)));
      const names = gone.map((l) => seenMenu?.getDish(l.dishSlug)?.name ?? l.dishSlug);
      setDropped([...new Set([...dropped, ...names])]);
      onGone();
    }
  }
  // What it opened with: closing after a change asks first (the dishes would be lost).
  const [opening] = useState(lines);
  const changed = JSON.stringify(lines) !== JSON.stringify(opening);
  return { lines, setLines, skipped: start.skipped, dropped, setDropped, changed };
}
