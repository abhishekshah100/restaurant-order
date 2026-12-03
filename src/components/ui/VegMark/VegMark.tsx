'use client';

import { useContent } from '@/api/hooks';
import { cx } from '@/lib/cx';
import { vegMarksOf } from '@/lib/vegMarks';
import type { Dish } from '@/types/menu';
import styles from './VegMark.module.css';

export interface VegMarkProps {
  veg: boolean;
  /** Show "Vegetarian" / "Non-vegetarian" next to the mark. */
  showLabel?: boolean;
  /** Hide from assistive tech when a sibling already says veg / non-veg. */
  decorative?: boolean;
  className?: string;
}

export function VegMark({ veg, showLabel, decorative, className }: VegMarkProps) {
  const t = useContent('common');
  const text = veg ? t('veg.veg') : t('veg.nonVeg');
  const mark = (
    <span
      className={cx(styles.vm, veg ? styles.veg : styles.nv, !showLabel && className)}
      role={decorative || showLabel ? undefined : 'img'}
      aria-label={decorative || showLabel ? undefined : text}
      aria-hidden={decorative || showLabel ? true : undefined}
    />
  );
  if (!showLabel) return mark;
  return (
    <span className={cx(styles.labelled, veg ? styles.veg : styles.nv, className)}>
      {mark}
      {text}
    </span>
  );
}

/**
 * A dish's mark: one, or both side by side when its variants differ ("Clear Soup": Veg and
 * Chicken), read as "Veg and non-veg choices".
 */
export function DishVegMark({
  dish,
  showLabel,
  decorative,
  className,
}: Omit<VegMarkProps, 'veg'> & { dish: Pick<Dish, 'veg' | 'variants'> }) {
  const t = useContent('common');
  const marks = vegMarksOf(dish);
  if (!(marks.veg && marks.nonVeg)) {
    return (
      <VegMark
        veg={marks.veg}
        showLabel={showLabel}
        decorative={decorative}
        className={className}
      />
    );
  }
  const text = t('veg.both');
  return (
    <span
      className={cx(styles.pair, className)}
      role={decorative || showLabel ? undefined : 'img'}
      aria-label={decorative || showLabel ? undefined : text}
      aria-hidden={decorative ? true : undefined}
    >
      <VegMark veg decorative />
      <VegMark veg={false} decorative />
      {showLabel && <span className={styles.pairLabel}>{text}</span>}
    </span>
  );
}
