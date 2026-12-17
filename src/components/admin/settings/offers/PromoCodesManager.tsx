'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useAdminPromoCodes, useContent } from '@/api/hooks';
import { useAddPromoCode, useChangePromoCode, useRemovePromoCode } from '@/api/mutations';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Dialog, Icon, IconButton, Tag, type TagVariant } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useNow } from '@/hooks/useNow';
import {
  newPromoRequest,
  promoRules,
  promoStanding,
  toggledRules,
  type PromoDraft,
  type PromoStanding,
} from '@/lib/adminPromoCodes';
import type { StaffPromoCode } from '@/types/promotion';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { SettingsNote, SettingsSkeleton } from '../shared/SettingsEditor';
import editor from '../shared/SettingsEditor.module.css';
import styles from './OffersManager.module.css';
import { usePromoText } from './usePromoText';

// Downloaded the first time it opens.
const PromoCodeDialog = dynamic(() => import('./PromoCodeDialog').then((m) => m.PromoCodeDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

const STANDING_TAG: Record<PromoStanding, TagVariant> = {
  live: 'ok',
  upcoming: 'plain',
  paused: 'warn',
  usedUp: 'warn',
  ended: 'err',
};

/** Which code the dialog is open on: a new one, or one to change. */
type Editing = { promo?: StaffPromoCode } | null;

/**
 * Settings › Offers › Promo codes: the codes guests can type in the cart, each with what it takes
 * off, its rules, how often it was used and where it stands — to add, change, pause or switch on,
 * and remove while no order has used it. Open bills keep what their code gave.
 */
export function PromoCodesManager() {
  const t = useContent('common');
  const { branch, region, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const query = useAdminPromoCodes(branch.id);
  const add = useAddPromoCode();
  const change = useChangePromoCode();
  const remove = useRemovePromoCode();
  const text = usePromoText();
  const now = useNow();
  const [editing, setEditing] = useState<Editing>(null);
  const [taken, setTaken] = useState<string | null>(null);
  const [removing, setRemoving] = useState<StaffPromoCode | null>(null);

  if (query.isError) {
    return (
      <div className={editor.page}>
        <SettingsNote tone="warn">{t('adminSettings.promoCodes.failed')}</SettingsNote>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('adminSettings.promoCodes.retry')}
        </Button>
      </div>
    );
  }
  const promos = query.data;
  if (!promos) return <SettingsSkeleton label={t('adminSettings.promoCodes.loading')} />;

  const done = (key: 'added' | 'saved' | 'paused' | 'resumed' | 'removed', code: string) =>
    showToast(t(`adminSettings.promoCodes.${key}`, { code }), { tone: 'success' });
  const failed = (error: unknown) =>
    showToast(failedMessage(t, error, t('adminSettings.promoCodes.saveFailed')), {
      tone: 'error',
    });

  const open = (next: Editing) => {
    setTaken(null);
    setEditing(next);
  };

  const submit = (draft: PromoDraft) => {
    const saved = (key: 'added' | 'saved') => ({
      onSuccess: () => {
        setEditing(null);
        done(key, draft.code);
      },
      onError: (error: unknown) => {
        // Said under the code's own box, in the dialog.
        if (isApiError(error, 'promo_code_taken')) setTaken(draft.code);
        else failed(error);
      },
    });
    if (editing?.promo) {
      change.mutate(
        { branchId: branch.id, code: editing.promo.code, body: promoRules(draft) },
        saved('saved'),
      );
    } else {
      add.mutate({ branchId: branch.id, body: newPromoRequest(draft) }, saved('added'));
    }
  };

  const toggleActive = (promo: StaffPromoCode) =>
    change.mutate(
      { branchId: branch.id, code: promo.code, body: toggledRules(promo) },
      {
        onSuccess: (saved) => done(saved.active ? 'resumed' : 'paused', promo.code),
        onError: failed,
      },
    );

  const confirmRemove = (promo: StaffPromoCode) =>
    remove.mutate(
      { branchId: branch.id, code: promo.code },
      {
        onSuccess: () => {
          setRemoving(null);
          done('removed', promo.code);
        },
        onError: (error) => {
          if (!isApiError(error, 'promo_code_used')) {
            failed(error);
            return;
          }
          // An order took it meanwhile: the list, read again, offers Pause only.
          setRemoving(null);
          showToast(t('adminSettings.promoCodes.usedNow', { code: promo.code }), {
            tone: 'error',
          });
        },
      },
    );

  /** "Used 12 of 100 times · ₹3,400 off in all". */
  const usage = ({ uses, takenOff, totalLimit }: StaffPromoCode) => {
    const times =
      totalLimit !== undefined
        ? t('adminSettings.promoCodes.usedOf', { count: uses, limit: totalLimit })
        : uses === 0
          ? t('adminSettings.promoCodes.notUsed')
          : t.plural('adminSettings.promoCodes.usedTimes', uses);
    return takenOff > 0
      ? `${times} · ${t('adminSettings.promoCodes.takenOff', { amount: money.formatExact(takenOff) })}`
      : times;
  };

  return (
    <div className={editor.page}>
      <header className={editor.head}>
        <div className={styles.headRow}>
          <div className={styles.headText}>
            <h1 className={editor.title}>{t('adminSettings.promoCodes.title')}</h1>
            <p className={editor.subtitle}>{t('adminSettings.promoCodes.subtitle')}</p>
          </div>
          <Button iconStart="plus" onClick={() => open({})}>
            {t('adminSettings.promoCodes.add')}
          </Button>
        </div>
      </header>

      {promos.length === 0 ? (
        <SettingsNote>{t('adminSettings.promoCodes.empty')}</SettingsNote>
      ) : (
        <ul className={styles.list}>
          {promos.map((promo) => {
            const standing = now ? promoStanding(promo, now, region.timezone) : null;
            return (
              <li
                key={promo.code}
                className={styles.offer}
                data-paused={!promo.active || undefined}
              >
                <span className={styles.icon} aria-hidden="true">
                  <Icon name="tag" size="md" />
                </span>
                <div className={styles.text}>
                  <div className={styles.nameRow}>
                    <h2 className={styles.name}>{promo.code}</h2>
                    {standing && (
                      <Tag variant={STANDING_TAG[standing]} icon={null}>
                        {t(`adminSettings.promoCodes.standing.${standing}`)}
                      </Tag>
                    )}
                    {!promo.listed && (
                      <Tag variant="plain" icon={null}>
                        {t('adminSettings.promoCodes.hidden')}
                      </Tag>
                    )}
                  </div>
                  <p className={styles.meta}>
                    {text.discount(promo)} · {text.minOrder(promo)}
                  </p>
                  {promo.description && (
                    <p className={styles.detail}>
                      {t('adminSettings.promoCodes.quoted', { text: promo.description })}
                    </p>
                  )}
                  <p className={styles.detail}>
                    {[text.modes(promo), text.perGuest(promo), text.dates(promo)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className={styles.detail}>{usage(promo)}</p>
                </div>
                <div className={styles.actions}>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={t(
                      promo.active ? 'adminSettings.offers.pause' : 'adminSettings.offers.resume',
                      { name: promo.code },
                    )}
                    disabled={change.isPending}
                    onClick={() => toggleActive(promo)}
                  >
                    {promo.active
                      ? t('adminSettings.offers.pauseShort')
                      : t('adminSettings.offers.resumeShort')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    iconStart="pencil"
                    aria-label={t('adminSettings.promoCodes.editLabel', { code: promo.code })}
                    onClick={() => open({ promo })}
                  >
                    {t('adminSettings.offers.edit')}
                  </Button>
                  {!promo.used && (
                    <IconButton
                      icon="trash"
                      variant="soft"
                      size="sm"
                      className={styles.remove}
                      label={t('adminSettings.offers.remove', { name: promo.code })}
                      onClick={() => setRemoving(promo)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <PromoCodeDialog
          promo={editing.promo}
          taken={taken}
          saving={add.isPending || change.isPending}
          onClose={() => setEditing(null)}
          onSave={submit}
        />
      )}
      {removing && (
        <Dialog
          open
          onClose={() => setRemoving(null)}
          presentation="adaptive"
          title={t('adminSettings.offers.removeTitle', { name: removing.code })}
          footer={
            <div className={styles.footer}>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                {t('adminSettings.offers.cancel')}
              </Button>
              <Button
                className={styles.danger}
                iconStart="trash"
                loading={remove.isPending}
                onClick={() => confirmRemove(removing)}
              >
                {t('adminSettings.promoCodes.removeConfirm')}
              </Button>
            </div>
          }
        >
          <p>{t('adminSettings.promoCodes.removeBody')}</p>
        </Dialog>
      )}
    </div>
  );
}
