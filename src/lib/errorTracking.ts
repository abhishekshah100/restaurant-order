/*
 * Error tracking for the website (ADR-070): crashes go to Sentry when NEXT_PUBLIC_SENTRY_DSN is
 * set at build time, and nothing happens without it (local, mock, e2e builds).
 *
 * The Sentry library is loaded only after the page has opened and the browser is idle, so it
 * never slows the first screen. Nothing personal is sent: no user, cookies, headers or form
 * data, no console lines, and every address loses its query string (table QR codes, payment
 * returns) and its session id (/sessions/<id>) before it leaves the browser.
 */
import type * as SentryBrowser from '@sentry/browser';
import type * as SentryParts from './sentryParts';

type Sentry = typeof SentryParts;
type SentryEvent = Parameters<NonNullable<SentryBrowser.BrowserOptions['beforeSend']>>[0];

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN ?? '';

let loading: Promise<Sentry | null> | null = null;

/** An address without its query string, fragment or session id. Not a URL: returned as given. */
export function scrubUrl(url: string): string {
  return url.replace(/[?#].*$/, '').replace(/\/sessions\/[^/]+/g, '/sessions/:id');
}

/** The event with every address in it scrubbed and nothing about the person. */
export function scrubEvent(event: SentryEvent): SentryEvent {
  delete event.user;
  if (event.request) {
    event.request = event.request.url ? { url: scrubUrl(event.request.url) } : {};
  }
  for (const crumb of event.breadcrumbs ?? []) {
    if (!crumb.data) continue;
    for (const key of ['url', 'from', 'to'] as const) {
      const value = crumb.data[key];
      if (typeof value === 'string') crumb.data[key] = scrubUrl(value);
    }
  }
  return event;
}

function load(): Promise<Sentry | null> {
  if (!DSN) return Promise.resolve(null);
  loading ??= import('./sentryParts')
    .then((sentry) => {
      sentry.init({
        dsn: DSN,
        environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
        release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || undefined,
        tracesSampleRate: 0,
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
        },
        defaultIntegrations: false,
        integrations: [
          sentry.globalHandlersIntegration(),
          sentry.browserApiErrorsIntegration(),
          sentry.linkedErrorsIntegration(),
          sentry.dedupeIntegration(),
          // The page's address (scrubbed in scrubEvent; its browser headers are dropped there).
          sentry.httpContextIntegration(),
          sentry.eventFiltersIntegration(),
          // Console lines are a separate integration (consoleIntegration), left out.
          sentry.breadcrumbsIntegration({ dom: false }),
        ],
        beforeSend: scrubEvent,
      });
      sentry.setTag('area', location.pathname.startsWith('/admin') ? 'staff' : 'guest');
      return sentry;
    })
    .catch(() => null);
  return loading;
}

/** Starts error tracking once the browser is idle (no-op without a DSN). */
export function startErrorTracking(): void {
  if (!DSN || loading) return;
  const begin = () => void load();
  if ('requestIdleCallback' in window) requestIdleCallback(begin, { timeout: 5000 });
  else setTimeout(begin, 2000);
}

/** Sends an error a screen caught (error.tsx, global-error.tsx); loads Sentry if needed. */
export function reportError(error: unknown, kind: string): void {
  void load().then((sentry) =>
    sentry?.withScope((scope) => {
      scope.setTag('kind', kind);
      sentry.captureException(error);
    }),
  );
}
