import type { MobileRules } from '@/types/branch';

/** Which rule a mobile number broke; the words live in content (checkout › details.errors). */
export type PhoneError = 'phoneLength' | 'phonePrefix';

/** Only the digits of what was typed, capped at the national number length. */
export const mobileDigits = (typed: string, rules: MobileRules) =>
  typed.replace(/\D/g, '').slice(0, rules.length);

/** "98765 43210" (India), "984-1234567" (Nepal). Partial input is grouped as typed. */
export function formatMobile(digits: string, rules: MobileRules): string {
  const d = mobileDigits(digits, rules);
  const groups: string[] = [];
  let start = 0;
  for (const size of rules.groups) {
    if (start >= d.length) break;
    groups.push(d.slice(start, start + size));
    start += size;
  }
  if (start < d.length) groups.push(d.slice(start));
  return groups.join(rules.separator);
}

/** Longest the formatted number gets: the digits plus a separator between groups. */
export const mobileInputLength = (rules: MobileRules) => rules.length + rules.groups.length - 1;

/**
 * A phone as the backend keeps it ("+9779867452311") from what was typed: spaces, dashes,
 * brackets and dots go, and a leading "00" is "+". A number without its country code gets the
 * branch's (`dialCode`, "+977"), a leading 0 dropped, and needs 7 digits at least (a mobile, or a
 * landline with its area code); a long one starting with the code's digits already has it
 * ("9779867452311"). '' when empty; null when it isn't a phone (6–15 digits after the "+").
 */
export function internationalPhone(typed: string, dialCode: string): string | null {
  const clean = typed.trim().replace(/[\s().-]/g, '');
  if (!clean) return '';
  const code = dialCode.replace(/\D/g, '');
  let full: string;
  if (clean.startsWith('+')) full = clean;
  else if (clean.startsWith('00')) full = `+${clean.slice(2)}`;
  else if (code && clean.startsWith(code) && clean.length > 10) full = `+${clean}`;
  else {
    const local = clean.replace(/^0+/, '');
    if (!/^\d{7,}$/.test(local)) return null;
    full = `${dialCode}${local}`;
  }
  return /^\+\d{6,15}$/.test(full) ? full : null;
}

/** Null when the digits are a valid mobile number for the branch. */
export function mobileError(digits: string, rules: MobileRules): PhoneError | null {
  if (digits.length !== rules.length) return 'phoneLength';
  return new RegExp(rules.pattern).test(digits) ? null : 'phonePrefix';
}
