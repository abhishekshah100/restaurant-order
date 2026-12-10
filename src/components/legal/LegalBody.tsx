import { useMemo } from 'react';
import { fillLegal, parseLegal, type LegalValues } from '@/lib/legalText';
import styles from './LegalPage.module.css';

/**
 * A privacy notice or terms text (the simple format of lib/legalText) as headings, paragraphs
 * and lists, its fill-ins filled: the guest pages and the editors' previews.
 */
export function LegalBody({
  body,
  values,
  restaurantFallback,
}: {
  body: string;
  values: LegalValues;
  restaurantFallback: string;
}) {
  const blocks = useMemo(
    () => fillLegal(parseLegal(body), values, restaurantFallback),
    [body, values, restaurantFallback],
  );
  return blocks.map((block, i) =>
    block.kind === 'heading' ? (
      <h2 key={i} className={styles.heading}>
        {block.text}
      </h2>
    ) : block.kind === 'list' ? (
      <ul key={i} className={styles.list}>
        {block.items.map((item, j) => (
          <li key={j}>{item}</li>
        ))}
      </ul>
    ) : (
      <p key={i} className={styles.text}>
        {block.text}
      </p>
    ),
  );
}
