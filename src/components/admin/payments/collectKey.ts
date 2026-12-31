import type { DueGroup } from '@/lib/adminPayments';
import type { Order } from '@/types/order';

/** The collect dialog follows the latest data: an order by id, a table by number. */
export type CollectKey = { kind: 'order'; id: string } | { kind: 'table'; table: number };

/** A table's bills now (one row each): two or more can be paid together. */
export const tableBills = (groups: readonly DueGroup[], table: number): Order[] =>
  groups.flatMap((g) => (g.kind === 'table' && g.table === table ? g.orders : []));
