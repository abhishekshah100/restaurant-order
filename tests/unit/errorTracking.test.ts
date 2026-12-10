import { describe, expect, it } from 'vitest';
import { scrubEvent, scrubUrl } from '@/lib/errorTracking';

describe('error tracking (ADR-070)', () => {
  it('drops query strings, fragments and session ids from addresses', () => {
    expect(scrubUrl('https://site.test/table/?b=thamel&t=5&k=secret')).toBe(
      'https://site.test/table/',
    );
    expect(scrubUrl('/pay/return#token=abc')).toBe('/pay/return');
    expect(scrubUrl('https://api.test/v1/sessions/abc-123/orders?x=1')).toBe(
      'https://api.test/v1/sessions/:id/orders',
    );
  });

  it('sends nothing about the person and scrubs every address in the event', () => {
    const event = scrubEvent({
      type: undefined,
      user: { id: 'staff-1', email: 'a@b.test' },
      request: {
        url: 'https://site.test/menu/?k=secret',
        headers: { 'User-Agent': 'x' },
        cookies: { sid: 'secret' },
      },
      breadcrumbs: [
        {
          category: 'fetch',
          data: { url: 'https://api.test/v1/sessions/s1/bill?pin=1', method: 'GET' },
        },
        { category: 'navigation', data: { from: '/track/?o=1', to: '/menu/?b=2' } },
        { category: 'ui.click' },
      ],
    });
    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: 'https://site.test/menu/' });
    expect(event.breadcrumbs?.[0]?.data).toEqual({
      url: 'https://api.test/v1/sessions/:id/bill',
      method: 'GET',
    });
    expect(event.breadcrumbs?.[1]?.data).toEqual({ from: '/track/', to: '/menu/' });
    expect(JSON.stringify(event)).not.toContain('secret');
  });
});
