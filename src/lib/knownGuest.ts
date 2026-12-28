import type { KnownGuest } from '@/types/admin';
import type { PhoneDraft, PhoneMode } from './orderPad';
import type { ReservationForm } from './reservations';

/*
 * A repeat guest's details put into a form, pure: only where staff haven't typed anything, and
 * taken back when the number they came with turns out to be another (a digit mistyped must not
 * leave somebody else's name and address behind).
 */

/** Whether their last address is in an area the branch still delivers to. */
export const deliversTo = (guest: KnownGuest, areas: readonly string[]) =>
  guest.address !== undefined && areas.includes(guest.address.area);

/** What Use details would fill on a phone order: empty when there's nothing to add. */
export function orderDetailsFrom(
  guest: KnownGuest,
  draft: PhoneDraft,
  mode: PhoneMode,
  areas: readonly string[],
): Partial<PhoneDraft> {
  const { address } = draft;
  const untouched =
    !address.line.trim() && !address.landmark?.trim() && !address.instructions?.trim();
  // An area chosen already is what the caller said: only their address there fits it.
  const fits = address.area === '' || address.area === guest.address?.area;
  return {
    ...(guest.name && !draft.name.trim() ? { name: guest.name } : {}),
    ...(mode === 'delivery' && guest.address && deliversTo(guest, areas) && untouched && fits
      ? { address: guest.address }
      : {}),
  };
}

/** What Use details would fill on a booking (the party unless staff have picked one). */
export function bookingDetailsFrom(
  guest: KnownGuest,
  form: ReservationForm,
  partyPicked: boolean,
): Partial<Pick<ReservationForm, 'guestName' | 'partySize'>> {
  return {
    ...(guest.name && !form.guestName.trim() ? { guestName: guest.name } : {}),
    ...(guest.partySize && !partyPicked && guest.partySize !== form.partySize
      ? { partySize: guest.partySize }
      : {}),
  };
}

/** The form without what was filled in, where it's still as filled: back to `blank`'s. */
export function takeBack<T extends object>(form: T, filled: Partial<T>, blank: T): T {
  const next = { ...form };
  for (const key of Object.keys(filled) as (keyof T)[]) {
    if (JSON.stringify(form[key]) === JSON.stringify(filled[key])) next[key] = blank[key];
  }
  return next;
}
