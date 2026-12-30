'use client';

import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { orderingLink } from '@/lib/scan';
import { qrPng } from '@/lib/tableQr';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { copyBySelecting } from '../../tables/qr/QrCard';
import { useOrigin } from '../../tables/qr/useOrigin';
import { fileSlug } from '../../tables/qr/useQrDownload';
import { SettingsCard } from '../shared/SettingsEditor';
import styles from './ServicesEditor.module.css';

type LinkMode = 'takeaway' | 'delivery';

/**
 * Settings › Ways to order: the branch's takeaway and delivery links, for Instagram, Google or
 * WhatsApp, and their QR codes as a PNG to print for the counter or a flyer. Only for the
 * services switched on as saved (a link to a service that's off would open the start screen).
 */
export function OrderingLinks({ modes }: { modes: readonly LinkMode[] }) {
  const t = useContent('common');
  const { branch, brand } = useAdminWorkspace();
  const { showToast } = useToast();
  const origin = useOrigin();
  if (modes.length === 0 || !origin) return null;

  const copy = async (link: string) => {
    let ok = true;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      ok = copyBySelecting(link);
    }
    showToast(t(ok ? 'adminQr.card.copied' : 'adminQr.card.copyFailed'), {
      tone: ok ? 'success' : 'error',
    });
  };

  const download = async (mode: LinkMode, link: string) => {
    try {
      const file = document.createElement('a');
      file.href = await qrPng(link, { name: brand, table: t(`modes.${mode}`) });
      const branchName = fileSlug(branch.shortName);
      file.download = `${branchName ? `${branchName}-` : ''}${mode}-qr.png`;
      file.click();
    } catch {
      showToast(t('adminQr.failed'), { tone: 'error' });
    }
  };

  return (
    <SettingsCard
      id="ordering-links"
      title={t('adminSettings.services.links.card')}
      hint={t('adminSettings.services.links.hint')}
    >
      <ul className={styles.links}>
        {modes.map((mode) => {
          const link = orderingLink(origin, branch.id, mode);
          return (
            <li key={mode} className={styles.linkRow}>
              <span className={styles.linkMode}>{t(`modes.${mode}`)}</span>
              <span className={styles.linkUrl} title={link}>
                {link}
              </span>
              <span className={styles.linkActions}>
                <Button
                  variant="secondary"
                  size="sm"
                  iconStart="copy"
                  aria-label={t('adminSettings.services.links.copyLabel', {
                    mode: t(`modes.${mode}`),
                  })}
                  onClick={() => void copy(link)}
                >
                  {t('adminQr.card.copy')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  iconStart="qr"
                  aria-label={t('adminSettings.services.links.qrLabel', {
                    mode: t(`modes.${mode}`),
                  })}
                  onClick={() => void download(mode, link)}
                >
                  {t('adminSettings.services.links.qr')}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </SettingsCard>
  );
}
