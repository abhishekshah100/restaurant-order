import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP_MS, groupEvents } from '@/api/liveEvents';

describe('groupEvents', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads again once for events close together, GROUP_MS after the first', () => {
    const flushed: string[][] = [];
    const events = groupEvents((kinds) => flushed.push([...kinds]));
    events.add('orders');
    vi.advanceTimersByTime(300);
    events.add('orders');
    events.add('service');
    expect(flushed).toEqual([]);
    vi.advanceTimersByTime(GROUP_MS - 300);
    expect(flushed).toEqual([['orders', 'service']]);
    events.add('menu');
    vi.advanceTimersByTime(GROUP_MS);
    expect(flushed).toEqual([['orders', 'service'], ['menu']]);
  });

  it('a resync stands for everything; stop drops what waits', () => {
    const flushed: string[][] = [];
    const events = groupEvents((kinds) => flushed.push([...kinds]));
    events.add('orders');
    events.add('resync');
    vi.advanceTimersByTime(GROUP_MS);
    expect(flushed).toEqual([['resync']]);
    events.add('orders');
    events.stop();
    vi.advanceTimersByTime(GROUP_MS);
    expect(flushed).toEqual([['resync']]);
  });
});
