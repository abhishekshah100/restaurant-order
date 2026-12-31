'use client';

import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent, useFloorPlan, useReservations } from '@/api/hooks';
import { Button, Chip, Dialog, Input, PhoneInput, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { bookingDetailsFrom, takeBack } from '@/lib/knownGuest';
import {
  bookingDays,
  bookingRange,
  dayOffset,
  depositAsked,
  DURATIONS,
  MAX_NAME,
  MAX_NOTE,
  reservationErrors,
  reservationForm,
  sameTimeIn,
  timeSlots,
  type ReservationForm,
} from '@/lib/reservations';
import type { Reservation } from '@/types/admin';
import { KnownGuestCard } from '../guests/KnownGuestCard';
import { useKnownGuest } from '../guests/useKnownGuest';
import { useProofPhotos } from '../payments/useProofPhotos';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { ADVANCE_PROOFS, advanceAmount, AdvanceFields, type AdvanceInput } from './AdvanceFields';
import { DayStrip } from './DayStrip';
import { EditorTables } from './EditorTables';
import { GuestNote } from './GuestNote';
import { PartyPicker } from './PartyPicker';
import { TimePicker } from './TimePicker';
import { useGuestNoShows } from './useGuestNoShows';
import { useReservationText } from './useReservationText';
import { useSaveBooking } from './useSaveBooking';
import { useTableChoice } from './useTableChoice';
import styles from './ReservationEditor.module.css';

/**
 * What the form opens on: a new booking (at a table, from its page; on the day being looked at)
 * or one to change.
 */
export type EditorTarget =
  { kind: 'new'; table?: number; day?: string } | { kind: 'edit'; reservation: Reservation };

/**
 * New reservation / Change booking: the guest (mobile, name, party size), when (a day up to
 * 60 days ahead, a time the branch is open, how long to hold the table), the table (the best
 * fit chosen by itself until staff tap their own), an optional advance (deposit) and a note.
 * Wide on a desktop: the form on the left, the tables on the right, so nothing needs scrolling
 * to; a summary of the booking sits by Save. Checks before sending; a table taken meanwhile says
 * by whom. The advance is recorded once the booking is saved; if that fails the booking stays
 * and the toast says to record it from the booking.
 */
export function ReservationEditor({
  target,
  onClose,
}: {
  target: EditorTarget | null;
  onClose: () => void;
}) {
  if (!target) return null;
  // Keyed, so each booking opens on its own fresh form.
  const key = target.kind === 'edit' ? target.reservation.id : `new-${target.table ?? ''}`;
  return <EditorForm key={key} target={target} onClose={onClose} />;
}

function EditorForm({ target, onClose }: { target: EditorTarget; onClose: () => void }) {
  const t = useContent('common');
  const { branch, region, clock, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const text = useReservationText();
  const floors = useFloorPlan(branch.id).data?.floors;
  const reservationsData = useReservations(branch.id).data;
  const reservations = reservationsData?.reservations;
  const rules = reservationsData?.rules;
  const proofs = useProofPhotos(branch.id);
  const editing = target.kind === 'edit' ? target.reservation : undefined;
  // The form's "now": times on offer and the days are from when it opened.
  const [now] = useState(() => new Date());
  const [form, setForm] = useState<ReservationForm>(() =>
    target.kind === 'new'
      ? reservationForm(clock, now, undefined, target.table, target.day)
      : reservationForm(clock, now, editing),
  );
  // The best fit is chosen for a new booking, whatever the time, length and party become, until
  // staff tap a table. One being changed, or made from a table's page, keeps its own tables.
  const [auto, setAuto] = useState(target.kind === 'new' && target.table === undefined);
  const [tried, setTried] = useState(false);
  // The advance (deposit): with the server only (as Record deposit), and once per booking.
  const methods = region.payments.atTable;
  const canAdvance = isBackendEnabled() && !editing?.deposit && methods.length > 0;
  // A held advance on a booking being edited: its amount can change (not how it was paid).
  const held =
    isBackendEnabled() && editing?.status === 'booked' && editing.deposit?.status === 'held'
      ? editing.deposit
      : undefined;
  const [advance, setAdvance] = useState<AdvanceInput>(() => ({
    amountText: held ? String(held.amount) : '',
    method: methods.includes('cash') ? 'cash' : methods[0]!,
  }));
  const advanceDue = canAdvance ? advanceAmount(advance) : 0;
  // The held advance's new amount: more than 0 (giving it back is cancelling the booking).
  const heldTo = held ? advanceAmount(advance) || null : 0;
  const heldChanged = held !== undefined && heldTo !== null && heldTo !== held.amount;
  const { saveBooking, saving } = useSaveBooking({ editing, auto, advance, proofs, onClose });
  const noShows = useGuestNoShows(form.phone);
  const asked = depositAsked(rules, form.partySize, noShows);
  const set = (fields: Partial<ReservationForm>) => setForm((f) => ({ ...f, ...fields }));

  // A new booking's guest, once their number is complete: their name and usual party in a tap.
  const caller = useKnownGuest(editing ? undefined : form.phone);
  const [partyPicked, setPartyPicked] = useState(false);
  const [filled, setFilled] = useState<Partial<ReservationForm> | null>(null);
  const details = caller ? bookingDetailsFrom(caller, form, partyPicked || filled !== null) : {};
  /** Another number is another guest: what the first one's filled in goes, unless changed. */
  const changePhone = (phone: string) => {
    const next = { ...form, phone };
    if (phone !== form.phone && filled) {
      setForm(takeBack(next, filled, reservationForm(clock, now)));
      setFilled(null);
    } else setForm(next);
  };

  const days = bookingDays(clock, now);
  if (!days.some((d) => d.key === form.day)) {
    days.push({ key: form.day, offset: dayOffset(clock, now, form.day) });
  }
  const slotsOn = (day: string) => timeSlots(region, dayOffset(clock, now, day), now);
  const slots = slotsOn(form.day);
  // A booking being changed keeps its own time even if it's no longer on offer.
  if (form.at && clock.dayKey(form.at) === form.day && !slots.some((s) => sameTime(s, form.at))) {
    slots.unshift(form.at);
  }
  const choice = useTableChoice({
    form,
    set,
    auto,
    setAuto,
    floors,
    reservations,
    editing,
    now,
  });
  const { booking, seats, clashText } = choice;
  const errors = tried ? reservationErrors(booking, region.mobile, seats) : {};

  /** Another day keeps the time of day picked, when that day offers it. */
  const pickDay = (day: string) => {
    if (day !== form.day) set({ day, at: sameTimeIn(slotsOn(day), form.at, clock) });
  };

  const submit = async () => {
    setTried(true);
    if (Object.keys(reservationErrors(booking, region.mobile, seats)).length > 0) return;
    if (advanceDue === null || heldTo === null) return;
    if (clashText) {
      showToast(clashText, { tone: 'error' });
      return;
    }
    await saveBooking({ booking, advanceDue, heldTo: heldChanged ? heldTo : undefined });
  };

  // The booking so far, by Save: who, how many, when, where, the advance.
  const summary = [
    form.guestName.trim(),
    t.plural('adminReservations.editor.partyValue', form.partySize),
    form.at ? clock.dateTime(form.at) : '',
    booking.tables.length > 0 ? text.tables(booking.tables) : '',
    advanceDue || (held && heldTo)
      ? t('adminReservations.editor.advance.summary', {
          amount: money.format(advanceDue || heldTo || 0),
        })
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={
        editing
          ? t('adminReservations.editor.editTitle', { id: editing.id })
          : t('adminReservations.editor.newTitle')
      }
      className={styles.editor}
      footer={
        <div className={styles.footer}>
          <p className={styles.summary} aria-live="polite">
            {summary}
          </p>
          <Button
            className={styles.saveButton}
            iconStart="check"
            loading={saving}
            disabled={proofs.unsettled([ADVANCE_PROOFS])}
            onClick={() => void submit()}
          >
            {editing
              ? t('adminReservations.editor.saveChanges')
              : t('adminReservations.editor.save')}
          </Button>
        </div>
      }
    >
      <div className={styles.form}>
        <section className={`${styles.section} ${styles.guest}`} aria-labelledby="res-guest">
          <h3 id="res-guest" className={styles.heading}>
            {t('adminReservations.editor.guest')}
          </h3>
          <div className={styles.fields}>
            <PhoneInput
              id="res-phone"
              label={t('adminReservations.editor.phone')}
              rules={region.mobile}
              value={form.phone}
              required
              //hint={t('adminReservations.editor.phoneHint')}
              error={errors.phone && t(`adminReservations.editor.errors.${errors.phone}`)}
              showCountryCode={false}
              onChange={changePhone}
            />
            {caller && (
              <KnownGuestCard
                guest={caller}
                onUse={
                  Object.keys(details).length > 0
                    ? () => {
                        set(details);
                        setFilled({ ...filled, ...details });
                      }
                    : undefined
                }
                used={filled !== null}
              />
            )}
            <Input
              id="res-name"
              label={t('adminReservations.editor.name')}
              placeholder={t('adminReservations.editor.namePlaceholder')}
              autoComplete="off"
              maxLength={MAX_NAME}
              value={form.guestName}
              error={errors.guestName && t('adminReservations.editor.errors.name')}
              onChange={(event) => set({ guestName: event.target.value })}
            />
          </div>
          <PartyPicker
            value={form.partySize}
            onChange={(partySize) => {
              setPartyPicked(true);
              set({ partySize });
            }}
          />
          <GuestNote noShows={noShows} asked={asked} />
        </section>

        <section className={`${styles.section} ${styles.when}`} aria-labelledby="res-when">
          <h3 id="res-when" className={styles.heading}>
            {t('adminReservations.editor.when')}
          </h3>
          <DayStrip
            days={days}
            value={form.day}
            range={bookingRange(clock, now)}
            label={t('adminReservations.editor.day')}
            compact
            onChange={pickDay}
          />
          <TimePicker
            slots={slots}
            value={slots.find((s) => sameTime(s, form.at)) ?? ''}
            error={
              slots.length === 0
                ? t('adminReservations.editor.noTimes')
                : errors.at && t('adminReservations.editor.errors.time')
            }
            onChange={(at) => set({ at })}
          />
          <div className={styles.field}>
            <span className={styles.label} id="res-length">
              {t('adminReservations.editor.length')}
            </span>
            <div className={styles.chips} role="group" aria-labelledby="res-length">
              {DURATIONS.map((minutes) => (
                <Chip
                  key={minutes}
                  pressed={form.minutes === minutes}
                  onClick={() => set({ minutes })}
                >
                  {text.length(minutes)}
                </Chip>
              ))}
            </div>
          </div>
        </section>

        <EditorTables form={form} auto={auto} choice={choice} error={errors.table} />

        {(canAdvance || held) && (
          <AdvanceFields
            value={advance}
            onChange={setAdvance}
            asked={asked}
            partySize={form.partySize}
            rules={rules}
            error={tried && (advanceDue === null || heldTo === null)}
            proofs={proofs}
            {...(held ? { held: { method: held.method } } : {})}
          />
        )}

        <div className={styles.note}>
          <Textarea
            id="res-note"
            label={t('adminReservations.editor.note')}
            optional
            rows={2}
            maxLength={MAX_NOTE}
            placeholder={t('adminReservations.editor.notePlaceholder')}
            value={form.note}
            onChange={(event) => set({ note: event.target.value })}
          />
        </div>
      </div>
    </Dialog>
  );
}

const sameTime = (a: string, b: string) => b !== '' && Date.parse(a) === Date.parse(b);
