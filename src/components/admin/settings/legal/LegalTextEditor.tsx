'use client';

import { useContent } from '@/api/hooks';
import { Textarea } from '@/components/ui';
import { LEGAL_FILL_INS, type LegalValues } from '@/lib/legalText';
import { LegalBody } from '@/components/legal/LegalBody';
import styles from './LegalTextEditor.module.css';

/** How a fill-in is written in the text: "{restaurant}". */
const fillInText = (key: string) => `{${key}}`;

/** Longest text the server keeps (backend legal.schema LEGAL_MAX). */
export const LEGAL_MAX = 30_000;

/**
 * A privacy notice or terms text being written: the box, how to write headings and bullets, the
 * fill-ins, and a live preview as guests see it (side by side on wide screens). The platform
 * console and Settings › Restaurant info use it.
 */
export function LegalTextEditor({
  id,
  label,
  value,
  onChange,
  error,
  values,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** What the preview fills in (example details where there are none). */
  values: LegalValues;
  disabled?: boolean;
}) {
  const t = useContent('common');
  return (
    <div className={styles.editor}>
      <div className={styles.write}>
        <Textarea
          id={id}
          label={label}
          rows={18}
          maxLength={LEGAL_MAX}
          className={styles.box}
          value={value}
          error={error}
          disabled={disabled}
          hint={t('adminLegal.help')}
          onChange={(event) => onChange(event.target.value)}
        />
        <p className={styles.fillIns}>
          {t('adminLegal.fillIns')}{' '}
          {LEGAL_FILL_INS.map((key) => (
            <code key={key} className={styles.fillIn}>
              {fillInText(key)}
            </code>
          ))}
        </p>
      </div>
      <section className={styles.preview} aria-label={t('adminLegal.preview')}>
        <p className={styles.previewTitle}>{t('adminLegal.preview')}</p>
        <div className={styles.page}>
          <LegalBody
            body={value}
            values={values}
            restaurantFallback={t('adminLegal.restaurantFallback')}
          />
        </div>
      </section>
    </div>
  );
}
