import { describe, expect, it } from 'vitest';
import { sameStations, toggleStation } from '@/lib/staffStations';

const ALL = ['kitchen', 'bar', 'coffee'];

describe('toggleStation', () => {
  it('picks one station out of every station', () => {
    expect(toggleStation(null, 'bar', ALL)).toEqual(['bar']);
  });

  it('adds and removes stations, kept in the branch order', () => {
    expect(toggleStation(['coffee'], 'kitchen', ALL)).toEqual(['kitchen', 'coffee']);
    expect(toggleStation(['kitchen', 'coffee'], 'coffee', ALL)).toEqual(['kitchen']);
  });

  it('is every station again once none, or all of them, are ticked', () => {
    expect(toggleStation(['bar'], 'bar', ALL)).toBeNull();
    expect(toggleStation(['kitchen', 'bar'], 'coffee', ALL)).toBeNull();
  });
});

describe('sameStations', () => {
  it('compares choices, order aside', () => {
    expect(sameStations(null, null)).toBe(true);
    expect(sameStations(null, ['bar'])).toBe(false);
    expect(sameStations(['bar', 'kitchen'], ['kitchen', 'bar'])).toBe(true);
    expect(sameStations(['bar'], ['bar', 'coffee'])).toBe(false);
  });
});
