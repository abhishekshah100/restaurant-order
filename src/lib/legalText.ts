/*
 * The privacy notice and terms of use are plain text in a simple format (backend ADR-071), so
 * the people editing them never see HTML:
 *
 *   ## A heading
 *   A paragraph; lines next to each other join into one.
 *   - A bullet
 *     (an indented line goes on with the bullet above)
 *
 * A blank line ends a paragraph or a list. Fill-ins in braces stand for the outlet's details:
 * {restaurant} {phone} {company} {address} {email}.
 */

export type LegalBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] };

export const LEGAL_FILL_INS = ['restaurant', 'phone', 'company', 'address', 'email'] as const;
export type LegalFillIn = (typeof LEGAL_FILL_INS)[number];
export type LegalValues = Record<LegalFillIn, string | null>;

/** The text's headings, paragraphs and lists, in order. */
export function parseLegal(body: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let open: LegalBlock | null = null;
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      open = null;
    } else if (line.startsWith('## ')) {
      blocks.push({ kind: 'heading', text: line.slice(3).trim() });
      open = null;
    } else if (/^[-*] /.test(line)) {
      const item = line.slice(2).trim();
      if (open?.kind === 'list') open.items.push(item);
      else blocks.push((open = { kind: 'list', items: [item] }));
    } else if (open?.kind === 'list' && /^\s/.test(raw)) {
      open.items[open.items.length - 1] += ` ${line}`;
    } else if (open?.kind === 'paragraph') {
      open.text += ` ${line}`;
    } else {
      blocks.push((open = { kind: 'paragraph', text: line }));
    }
  }
  return blocks;
}

const FILL_IN = /\{(restaurant|phone|company|address|email)\}/g;

/**
 * The blocks with their fill-ins replaced. {restaurant} without a value reads `restaurantFallback`
 * (neutral words); a paragraph or bullet with any other fill-in that has no value is left out
 * (never a gap or "[COMPANY]"), and so is a heading left with nothing under it. Braces that
 * aren't a fill-in stay as written.
 */
export function fillLegal(
  blocks: readonly LegalBlock[],
  values: LegalValues,
  restaurantFallback: string,
): LegalBlock[] {
  const fill = (text: string): string | null => {
    let missing = false;
    const filled = text.replace(FILL_IN, (_, key: LegalFillIn) => {
      const value = values[key] ?? (key === 'restaurant' ? restaurantFallback : null);
      if (value === null) missing = true;
      return value ?? '';
    });
    return missing ? null : filled;
  };
  const kept: LegalBlock[] = [];
  for (const block of blocks) {
    if (block.kind === 'list') {
      const items = block.items.map(fill).filter((item) => item !== null);
      if (items.length > 0) kept.push({ kind: 'list', items });
    } else {
      const text = fill(block.text);
      if (text !== null) kept.push({ ...block, text });
    }
  }
  // A heading counts only with something after it before the next heading.
  return kept.filter((block, i) => {
    const next = kept[i + 1];
    return block.kind !== 'heading' || (next !== undefined && next.kind !== 'heading');
  });
}

/** A save's day in words ("10 Dec 2026"), where no branch's calendar applies (the platform console). */
export const legalSavedOn = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
