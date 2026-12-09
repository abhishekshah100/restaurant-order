/*
 * Settings › Staff › Works at: the preparation stations someone works (null: every station).
 */

/**
 * The stations after tapping one: ticked or unticked. Unticking the last, or ticking every one,
 * is every station (null), so new stations come to them too.
 */
export function toggleStation(
  current: readonly string[] | null,
  id: string,
  all: readonly string[],
): string[] | null {
  const picked = current ?? [];
  const next = picked.includes(id) ? picked.filter((s) => s !== id) : [...picked, id];
  if (next.length === 0 || all.every((s) => next.includes(s))) return null;
  // In the branch's order.
  return all.filter((s) => next.includes(s));
}

/** Whether two choices are the same (order aside). */
export function sameStations(a: readonly string[] | null, b: readonly string[] | null): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.every((s) => b.includes(s));
}
