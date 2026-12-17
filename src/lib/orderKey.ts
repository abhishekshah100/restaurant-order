import { isObject } from './isObject';
import { STORAGE_KEYS, readJSON, removeKey, storageAvailable, writeJSON } from './storage';

/*
 * The key of the checkout in hand, kept on this device beside the cart. Every press of "Place
 * order" sends the same one until the order is placed or the cart is emptied, so when an answer
 * is lost on the way (a slow network), pressing again opens the order already placed instead of
 * placing a second (the server: one order per key and session).
 */
interface OrderTry {
  sessionId: string;
  key: string;
  /**
   * What the first press without a clear answer sent: an order the server may hold. Absent while
   * every press so far was answered (refused).
   */
  sent?: string;
}

const isOrderTry = (v: unknown): v is OrderTry =>
  isObject(v) &&
  typeof v.sessionId === 'string' &&
  typeof v.key === 'string' &&
  (v.sent === undefined || typeof v.sent === 'string');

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
 * A press of "Place order" for what `sent` describes: its key, and what an earlier press without
 * a clear answer had sent (`earlier`). Noted before the request goes, so a reload keeps it.
 */
export function startOrder(sessionId: string, sent: string): { key: string; earlier?: string } {
  const before = read(sessionId);
  const key = before?.key ?? crypto.randomUUID();
  write({ sessionId, key, sent: before?.sent ?? sent });
  return { key, ...(before?.sent !== undefined ? { earlier: before.sent } : {}) };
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

/** Whether a press of "Place order" still has no clear answer: the order may be placed. */
export const orderUnanswered = (sessionId: string | undefined): boolean =>
  sessionId !== undefined && read(sessionId)?.sent !== undefined;
