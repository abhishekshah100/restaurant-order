'use client';

import Image from 'next/image';
import { useState } from 'react';
import { useBranchSummary, useBranches, useContent } from '@/api/hooks';
import { useBrandName } from '@/hooks/useBrandName';
import { BrandPanel } from '@/components/home/BrandPanel';
import { Button, Dialog, Icon } from '@/components/ui';
import { useGuestSession, useVisit } from '@/context/GuestSessionContext';
import { cx } from '@/lib/cx';
import styles from './StartView.module.css';

const PLACEHOLDER_BRAND = 'Restova';

export function StartView() {
  const { restaurantId } = useBranchSummary();
  const branches = useBranches().filter((b) => b.restaurantId === restaurantId);
  const brand = useBrandName();
  const session = useGuestSession();
  const visit = useVisit();
  const t = useContent('home');
  const [tableErrorSeen, setTableErrorSeen] = useState(false);

  const branchId =
    visit.choice.branchId ?? session?.branchId ?? (branches.length === 1 ? branches[0].id : null);
  const branch = branches.find((b) => b.id === branchId) ?? null;
  const photo = branch?.image ?? null;
  const { closedTable, invalidTable } = visit.choice;
  let tableError: string | null = null;
  if (invalidTable !== undefined) tableError = t('start.invalidTable', { table: invalidTable });
  else if (closedTable !== undefined) tableError = t('start.closedTable', { table: closedTable });

  return (
    <div className={styles.page}>
      <BrandPanel caption={brand} photo={photo} />
      <div className={cx(styles.hero, !photo && styles.heroPlain, 'hide-desktop')}>
        {photo && (
          <Image
            className={styles.heroImg}
            src={photo.src}
            alt=""
            width={photo.width}
            height={photo.height}
            sizes="100vw"
            loading="eager"
            fetchPriority="high"
          />
        )}
        <div className={styles.heroShade} aria-hidden="true" />
        <div className={styles.heroBrand}>
          <Icon name="olive" />
          <span className={cx('t-caption', styles.heroCaption)}>{brand}</span>
        </div>
      </div>

      <main id="main" className={cx(styles.main, styles.placeholderMain)}>
        <h1 className={cx('t-display', styles.title)}>{PLACEHOLDER_BRAND}</h1>
      </main>

      {/* A table scan the server refused (bad QR token, table out of service). */}
      <Dialog
        open={tableError !== null && !tableErrorSeen}
        onClose={() => setTableErrorSeen(true)}
        title={t('start.tableError.title')}
        presentation="modal"
        footer={
          <Button block onClick={() => setTableErrorSeen(true)}>
            {t('start.tableError.ok')}
          </Button>
        }
      >
        <p className="t-body c2">{tableError}</p>
      </Dialog>
    </div>
  );
}
