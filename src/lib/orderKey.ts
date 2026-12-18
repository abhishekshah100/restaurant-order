import { isObject } from './isObject';
import { STORAGE_KEYS, readJSON, removeKey, storageAvailable, writeJSON } from './storage';

/*
 * The key of the checkout in hand, kept on this device beside the cart. Every press of "Place
 * order" sends the same one until the order is placed or the cart is emptied, so when an answer
 * is lost on the way (a slow network), pressing again opens the order already placed instead of
 * placing a second (the server: one order per key and session). "Add to my order" works the same
 * way: one round per key and order.
 */
interface OrderTry {
  sessionId: string;
  key: string;
  /**
   * What the first press without a clear answer sent: an order the server may hold. Absent while
   * every press so far was answered (refused).
   */
  sent?: string;
  /** That press added to this running order; absent: it placed a new one. */
  round?: string;
}

const isOrderTry = (v: unknown): v is OrderTry =>
  isObject(v) &&
  typeof v.sessionId === 'string' &&
  typeof v.key === 'string' &&
  (v.sent === undefined || typeof v.sent === 'string') &&
  (v.round === undefined || typeof v.round === 'string');

/** How long "Your first order went through" shows: long enough to read on the page it opens with. */
export const ALREADY_PLACED_MS = 8000;

/** Where storage is blocked (some privacy modes): kept while the page is open. */
let inMemory: OrderTry | null = null;

function read(sessionId: string): OrderTry | null {
  const found = storageAvailable() ? readJSON(STORAGE_KEYS.orderKey, isOrderTry) : inMemory;
  return found?.sessionId === sessionId ? found : null;
}

function write(next: OrderTry) {
  inMemory = next;
  writeJSON(STORAGE_KEYS.orderKey, next);
}

/**
 * A press of "Place order", or of "Add to my order" (`round`: the running order), for what `sent`
 * describes: its key, and what an earlier press without a clear answer had sent (`earlier`).
 * Noted before the request goes, so a reload keeps it.
 */
export function startOrder(
  sessionId: string,
  sent: string,
  round?: string,
): { key: string; earlier?: string } {
  const before = read(sessionId);
  const key = before?.key ?? crypto.randomUUID();
  const earlier = before?.round === round ? before?.sent : undefined;
  write({ sessionId, key, sent: earlier ?? sent, ...(round !== undefined ? { round } : {}) });
  return { key, ...(earlier !== undefined ? { earlier } : {}) };
}

/** The server refused this press, so it placed nothing: as it was before it. */
export function orderRefused(sessionId: string, earlier: string | undefined): void {
  const now = read(sessionId);
  if (now && earlier === undefined) write({ sessionId, key: now.key });
}

/** Placed, or the cart was emptied: the next order is a new one. */
export function forgetOrderKey(): void {
  inMemory = null;
  removeKey(STORAGE_KEYS.orderKey);
}

/** A press of "Place order" or "Add to my order" that still has no clear answer. */
function unanswered(sessionId: string | undefined): OrderTry | null {
  const found = sessionId !== undefined ? read(sessionId) : null;
  return found?.sent !== undefined ? found : null;
}

/** Whether a press of "Place order" still has no clear answer: the order may be placed. */
export const orderUnanswered = (sessionId: string | undefined): boolean => {
  const found = unanswered(sessionId);
  return found !== null && found.round === undefined;
};

/** The running order a press of "Add to my order" may have added to, with no clear answer yet. */
export const roundUnanswered = (sessionId: string | undefined): string | undefined =>
  unanswered(sessionId)?.round;
