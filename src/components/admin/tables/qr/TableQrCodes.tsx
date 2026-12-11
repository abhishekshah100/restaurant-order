'use client';

import dynamic from 'next/dynamic';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent, useTableQrCodes } from '@/api/hooks';
import { Button, Chip } from '@/components/ui';
import { ADMIN_LINKS } from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { usePrintSheet } from './PrintSheet';
import { QrCard } from './QrCard';
import { useOrigin } from './useOrigin';
import { useQrDownload } from './useQrDownload';
import styles from './TableQrCodes.module.css';
import { ShellBack } from '@/components/admin/shell/ShellBack';

// Popups: each downloaded the first time it opens.
const NewQrDialog = dynamic(() => import('./NewQrDialog').then((m) => m.NewQrDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/**
 * /admin/dashboard/tables/qr/: a QR card for every table, by area. Pick an area, select cards
 * (or all), and print them on A4 — or download one as a PNG. Read from GET
 * /admin/branches/:branchId/tables/qr-codes. Those who manage the tables can make a new code for
 * one table or all (backend only): the printed ones stop working (ADR-067).
 */
export function TableQrCodes() {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const codes = useTableQrCodes(branch.id);
  const origin = useOrigin();
  const [floor, setFloor] = useState<string | 'all'>('all');
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const { print, sheet } = usePrintSheet(origin);
  const download = useQrDownload(origin);
  const renews = isBackendEnabled() && can('tables.manage');
  // The table a new code is being asked for ('all': every table), its dialog open.
  const [renewing, setRenewing] = useState<number | 'all' | null>(null);

  const all = codes.data?.codes ?? [];
  const floors = [...new Map(all.map((c) => [c.floor.id, c.floor])).values()];
  const shown = floor === 'all' ? all : all.filter((c) => c.floor.id === floor);
  const picked = all.filter((c) => selected.has(c.table));
  const allShownSelected = shown.length > 0 && shown.every((c) => selected.has(c.table));
  const toggle = (table: number) => {
    const next = new Set(selected);
    if (next.has(table)) next.delete(table);
    else next.add(table);
    setSelected(next);
  };

  return (
    <div className={styles.page}>
      <ShellBack href={ADMIN_LINKS.tables} label={t('adminQr.back')} />
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('adminQr.title')}</h1>
          <p className={styles.subtitle}>{t('adminQr.subtitle')}</p>
        </div>
        {picked.length > 0 && (
          <Button
            size="sm"
            className={styles.print}
            iconStart="check"
            onClick={() => print(picked)}
          >
            {t.plural('adminQr.printSelected', picked.length)}
          </Button>
        )}
      </header>

      <div className={styles.tools}>
        {/* One area: nothing to choose between. */}
        {floors.length > 1 && (
          <div className={styles.floors} role="group" aria-label={t('adminQr.floors')}>
            <Chip pressed={floor === 'all'} onClick={() => setFloor('all')}>
              {t('adminQr.allFloors')}
            </Chip>
            {floors.map((f) => (
              <Chip key={f.id} pressed={floor === f.id} onClick={() => setFloor(f.id)}>
                {f.name}
              </Chip>
            ))}
          </div>
        )}
        <div className={styles.selection}>
          <span className={styles.count} aria-live="polite">
            {t.plural('adminQr.selected', picked.length)}
          </span>
          {shown.length > 0 && !allShownSelected && (
            <button
              type="button"
              className={styles.link}
              onClick={() => setSelected(new Set([...selected, ...shown.map((c) => c.table)]))}
            >
              {t('adminQr.selectAll')}
            </button>
          )}
          {picked.length > 0 && (
            <button type="button" className={styles.link} onClick={() => setSelected(new Set())}>
              {t('adminQr.clear')}
            </button>
          )}
          {renews && all.length > 0 && (
            <button type="button" className={styles.link} onClick={() => setRenewing('all')}>
              {t('adminQr.renew.allButton')}
            </button>
          )}
        </div>
      </div>

      {origin && codes.data ? (
        <ul className={styles.grid}>
          {shown.map((code) => {
            const on = selected.has(code.table);
            return (
              <li key={code.table} className={cx(styles.item, on && styles.on)}>
                <label className={styles.pick}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(code.table)}
                    aria-label={t('adminQr.select', { table: code.table })}
                  />
                </label>
                <QrCard code={code} origin={origin} showLink />
                <div className={styles.cardActions}>
                  <Button
                    size="sm"
                    variant="secondary"
                    iconStart="arrow"
                    aria-label={t('adminQr.downloadLabel', { table: code.table })}
                    onClick={() => void download(code)}
                  >
                    {t('adminQr.download')}
                  </Button>
                  {renews && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t('adminQr.renew.buttonLabel', { table: code.table })}
                      onClick={() => setRenewing(code.table)}
                    >
                      {t('adminQr.renew.button')}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.skeleton} role="status" aria-label={t('adminQr.loading')} />
      )}
      <p className={styles.tip}>{t('adminQr.tip')}</p>
      {sheet}
      {renewing !== null && (
        <NewQrDialog
          {...(renewing === 'all' ? {} : { table: renewing })}
          onClose={() => setRenewing(null)}
        />
      )}
    </div>
  );
}
