import { describe, expect, it } from 'vitest';
import { isEasyPin, isPin, notePinOffered, pinOffered } from '@/lib/staffPin';

/* The staff PIN (backend ADR-130): the same rule as the backend's src/lib/pin.ts. */

describe('a staff PIN', () => {
  it('is four digits', () => {
    expect(['4826', '0000'].map(isPin)).toEqual([true, true]);
    expect(['482', '48261', '48a6', '', ' 4826'].some(isPin)).toBe(false);
  });

  it('is never one digit repeated, or four in a row', () => {
    for (const pin of ['0000', '7777', '1234', '0123', '7890', '4321', '0987']) {
      expect([pin, isEasyPin(pin)]).toEqual([pin, true]);
    }
    for (const pin of ['4826', '1235', '1122', '2580', '0012']) {
      expect([pin, isEasyPin(pin)]).toEqual([pin, false]);
    }
  });

  it('is offered once to each person on a device', () => {
    window.localStorage.clear();
    const storage = window.localStorage;
    expect(pinOffered(storage, 'sita')).toBe(false);
    notePinOffered(storage, 'sita');
    notePinOffered(storage, 'sita');
    expect(pinOffered(storage, 'sita')).toBe(true);
    expect(pinOffered(storage, 'hari')).toBe(false);
    storage.setItem('olive.admin.pinOffered.v1', '{');
    expect(pinOffered(storage, 'sita')).toBe(false);
    expect(pinOffered(null, 'sita')).toBe(false);
  });
});
