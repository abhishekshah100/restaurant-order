'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useFloorPlan } from '@/api/hooks';
import { useMoveTable } from '@/api/mutations';
import { MOVE_REASONS, type MoveReason } from '@/api/endpoints/tables';
import { Button, Chip, Dialog, Input } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { tablePath } from '@/lib/adminNav';
import type { AdminTableDetail } from '@/types/admin';
import { RadioTiles } from '../payments/PaymentFields';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import fields from '../payments/PaymentFields.module.css';
import styles from './MoveTableDialog.module.css';

/**
 * "Move Table 5": the guests change tables. Every free table in service, by area, as tiles
 * (with its seats), and why they're moving (one tap, a note if needed: the activity log says
 * it); the guests' orders, calls, note and phones go with them (POST …/tables/:table/move) and
 * the page follows them to the new table. A table taken
 * meanwhile is refused (409 table_occupied): pick another. So is one booked before the guests'
 * own booking ends (409 table_taken, naming that booking; API ADR-114).
 */
export function MoveTableDialog({
  detail,
  onClose,
}: {
  detail: AdminTableDetail;
  onClose: () => void;
}) {
  const t = useContent('common');
  const router = useRouter();
  const { branch, clock } = useAdminWorkspace();
  const { showToast } = useToast();
  const plan = useFloorPlan(branch.id);
  const move = useMoveTable();
  const [to, setTo] = useState('');
  const [reason, setReason] = useState<MoveReason | null>(null);
  const [note, setNote] = useState('');
  // Move was tried: a missing table or reason says so.
  const [tried, setTried] = useState(false);

  const floors = (plan.data?.floors ?? [])
    .map((floor) => ({
      ...floor,
      tables: floor.tables.filter(
        // A table still to be cleaned takes them too (it counts as cleaned once they sit).
        (table) =>
          table.table !== detail.table &&
          (table.status === 'available' || table.status === 'cleaning') &&
          !table.disabled,
      ),
    }))
    .filter((floor) => floor.tables.length > 0);
  const target = Number(to);

  const submit = () => {
    setTried(true);
    if (!target || !reason) return;
    move.mutate(
      {
        branchId: branch.id,
        table: detail.table,
        to: target,
        reason,
        note: note.trim() || undefined,
      },
      {
        onSuccess: () => {
          showToast(t('adminTables.detail.move.done', { table: target }), { tone: 'success' });
          onClose();
          router.replace(tablePath(target));
        },
        onError: (error) => {
          const booked = isApiError(error, 'table_taken') ? error.body?.reservation : undefined;
          showToast(
            isApiError(error, 'table_occupied')
              ? t('adminTables.detail.move.occupied', { table: target })
              : booked
                ? t('adminTables.detail.move.booked', {
                    table: target,
                    name: booked.guestName,
                    time: clock.time(booked.at),
                  })
                : isApiError(error, 'table_disabled')
                  ? t('adminTables.detail.move.disabled', { table: target })
                  : isApiError(error, 'nothing_to_move')
                    ? t('adminTables.detail.move.nothing')
                    : failedMessage(t, error, t('adminTables.detail.move.failed')),
            { tone: 'error' },
          );
          if (isApiError(error, 'table_occupied') || booked) setTo('');
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminTables.detail.move.title', { table: detail.table })}
      description={t('adminTables.detail.move.body', { table: detail.table })}
      footer={
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onClose}>
            {t('adminTables.detail.move.keep')}
          </Button>
          <Button
            iconStart="swap"
            disabled={floors.length === 0}
            loading={move.isPending}
            onClick={submit}
          >
            {!target
              ? t('adminTables.detail.move.pick')
              : !reason
                ? t('adminTables.detail.move.pickWhy')
                : t('adminTables.detail.move.confirm', { table: target })}
          </Button>
        </div>
      }
    >
      <div className={styles.body}>
        {plan.isPending ? null : floors.length === 0 ? (
          <p className={styles.none}>{t('adminTables.detail.move.none')}</p>
        ) : (
          floors.map((floor) => (
            <RadioTiles
              key={floor.id}
              name="move-to"
              legend={floor.name}
              columns={4}
              value={to}
              onChange={setTo}
              choices={floor.tables.map((table) => ({
                id: String(table.table),
                label: t('adminTables.detail.move.tile', { table: table.table }),
                sub: t.plural('adminTables.detail.move.seats', table.seats),
              }))}
            />
          ))
        )}
        {tried && floors.length > 0 && !target && (
          <p className={fields.error} role="alert">
            {t('adminTables.detail.move.pickError')}
          </p>
        )}
        {floors.length > 0 && (
          <fieldset className={styles.why}>
            <legend className={styles.whyTitle}>{t('adminTables.detail.move.why')}</legend>
            <div className={styles.reasons}>
              {MOVE_REASONS.map((r) => (
                <Chip key={r} pressed={reason === r} onClick={() => setReason(r)}>
                  {t(`adminTables.detail.move.reasons.${r}`)}
                </Chip>
              ))}
            </div>
            {tried && !reason && (
              <p className={fields.error} role="alert">
                {t('adminTables.detail.move.whyError')}
              </p>
            )}
            <Input
              id="move-note"
              label={t('adminTables.detail.move.note')}
              optional
              maxLength={120}
              placeholder={t('adminTables.detail.move.notePlaceholder')}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </fieldset>
        )}
      </div>
    </Dialog>
  );
}
