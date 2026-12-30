/*
 * Answers asked for before the app's scripts arrive. A device already knows its outlet when a
 * page opens (the scanned link, the kept session, the staff's branch), so a small script in the
 * page's <head> (api/earlyReadsScript) asks for what the page starts with at once, and the app
 * takes those answers instead of asking then: on a slow phone the menu shows seconds sooner.
 *
 * An early answer is taken by the very same request only (address and sign-in), once, and while
 * it's fresh. Anything else, and anything that got no answer, is asked for as usual.
 */

/** An answer over HTTP, read to its end. */
export interface Answer {
  status: number;
  text: string;
  /** The server's `Date` header, and when the answer came on the device's clock (api/serverClock). */
  date: string | null;
  at: number;
}

/** What the script leaves on the page, by "<Authorization header> <address>"; null: no answer. */
export type EarlyReads = Record<string, Promise<Answer | null>>;

declare global {
  interface Window {
    oliveEarlyReads?: EarlyReads;
  }
}

/** An early answer older than this is old news: the app asks again. */
const FRESH_MS = 30_000;

/** The early answer to this read, or null: ask for it. */
export async function takeEarlyRead(url: string, authorization = ''): Promise<Answer | null> {
  const reads = typeof window === 'undefined' ? undefined : window.oliveEarlyReads;
  const key = `${authorization} ${url}`;
  const read = reads?.[key];
  if (!reads || !read) return null;
  delete reads[key];
  const answer = await read;
  return answer && Date.now() - answer.at < FRESH_MS ? answer : null;
}
