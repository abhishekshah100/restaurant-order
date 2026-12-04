'use client';

import Image from 'next/image';
import { Icon } from '@/components/ui';
import { useBranch } from '@/api/hooks';
import type { BranchImage } from '@/types/branch';
import { cx } from '@/lib/cx';
import styles from './Welcome.module.css';

/**
 * The desktop welcome's dark panel (w01): brand, the branch's photo and the restaurant's tagline
 * (Settings › Branch details; none set: no line). Hidden below 1024px.
 */
export function BrandPanel({ caption, photo }: { caption: string; photo?: BranchImage | null }) {
  const { tagline } = useBranch();
  return (
    <div className={cx(styles.panel, 'hide-mobile')}>
      <div className={styles.panelBrand}>
        <Icon name="olive" />
        <span className={cx('t-caption', styles.panelCaption)}>{caption}</span>
      </div>
      {/* The branch's own photo; none yet: the brand alone (never another restaurant's food). */}
      {photo ? (
        <div className={cx(styles.gallery, styles.galleryOne)}>
          <Image
            src={photo.src}
            alt=""
            width={photo.width}
            height={photo.height}
            sizes="50vw"
            loading="eager"
            fetchPriority="high"
          />
        </div>
      ) : (
        <div className={styles.galleryEmpty} aria-hidden="true">
          <Icon name="olive" />
        </div>
      )}
      {tagline && <p className={styles.tagline}>{tagline}</p>}
    </div>
  );
}
