import type { ClientDetail, FeatureInfo } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Button, Dialog, OptionGroup } from '@/components/ui';
import { byCatalog, type Downgrade } from '@/lib/platform';
import { shortDate } from './clientDates';
import styles from './Platform.module.css';

/** Before a lower package is saved: what it takes away, and whether now or at the paid term's end. */
export function DowngradeDialog({
  client,
  catalog,
  downgrade,
  canWait,
  at,
  onAt,
  saving,
  onSave,
  onClose,
}: {
  client: ClientDetail;
  catalog: FeatureInfo[];
  /** What the lower package takes away; null: closed. */
  downgrade: Downgrade | null;
  /** A paid term is running: the change can wait for its end. */
  canWait: boolean;
  at: 'now' | 'termEnd';
  onAt: (at: 'now' | 'termEnd') => void;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  return (
    <Dialog
      open={downgrade !== null}
      onClose={() => !saving && onClose()}
      presentation="modal"
      title={t('platform.downgrade.title', { name: client.name })}
      footer={
        <div className={styles.dialogActions}>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            {t('platform.downgrade.cancel')}
          </Button>
          <Button loading={saving} onClick={onSave}>
            {canWait && at === 'termEnd' && client.paidUntil
              ? t('platform.downgrade.confirmPlan', { date: shortDate(client.paidUntil) })
              : t('platform.downgrade.confirmNow')}
          </Button>
        </div>
      }
    >
      {downgrade && (
        <div className={styles.dialogBody}>
          {canWait && client.paidUntil && (
            <OptionGroup
              id="downgrade-when"
              type="radio"
              title={t('platform.downgrade.when')}
              headingAs="h3"
              titleClassName={styles.groupTitle}
              value={at}
              onChange={(id) => onAt(id as 'now' | 'termEnd')}
              choices={[
                {
                  id: 'termEnd',
                  label: t('platform.downgrade.whenTermEnd', { date: shortDate(client.paidUntil) }),
                  sub: t('platform.downgrade.whenTermEndSub', { plan: client.plan.name }),
                },
                {
                  id: 'now',
                  label: t('platform.downgrade.whenNow'),
                  sub: t('platform.downgrade.whenNowSub'),
                },
              ]}
            />
          )}
          {downgrade.over.length > 0 && (
            <>
              <ul>
                {downgrade.over.map((o) => (
                  <li key={o.limit}>
                    {t('platform.downgrade.over', {
                      limit: t(`platform.limits.names.${o.limit}`),
                      used: o.used,
                      max: o.max,
                    })}
                  </li>
                ))}
              </ul>
              <p className={styles.muted}>{t('platform.downgrade.overNote')}</p>
            </>
          )}
          {downgrade.featuresOff.length > 0 && (
            <p>
              {canWait && at === 'termEnd' && client.paidUntil
                ? t('platform.downgrade.featuresOffOn', {
                    date: shortDate(client.paidUntil),
                    features: byCatalog(downgrade.featuresOff, catalog)
                      .map((f) => f.name)
                      .join(', '),
                  })
                : t('platform.downgrade.featuresOff', {
                    features: byCatalog(downgrade.featuresOff, catalog)
                      .map((f) => f.name)
                      .join(', '),
                  })}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
