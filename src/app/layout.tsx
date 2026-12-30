import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
// Global CSS first, so component modules always come after it in the cascade.
import '@/styles/globals.css';
import { dehydrate } from '@tanstack/react-query';
import { earlyReadsScript } from '@/api/earlyReadsScript';
import { makeQueryClient } from '@/api/queryClient';
import { getContent, prefetchAppData } from '@/api/server';
import { AppProviders } from '@/context/AppProviders';
import { fontVariables } from '@/fonts';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getContent('common');
  return {
    title: { default: t('meta.title'), template: t('meta.titleTemplate') },
    description: t('meta.description'),
    applicationName: t('meta.applicationName'),
    formatDetection: { telephone: false },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  themeColor: '#F3E8D8',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // What every page needs, fetched once at build time; pages render with it, the browser reuses it.
  const queryClient = makeQueryClient();
  await prefetchAppData(queryClient);
  const t = await getContent('common');
  const early = earlyReadsScript();
  return (
    <html lang="en" className={fontVariables}>
      {/* The server is reached, and asked for what the page starts with, while the app's scripts
          still download (api/earlyReads). */}
      <head>
        {early && (
          <>
            <link rel="preconnect" href={early.origin} crossOrigin="anonymous" />
            <script dangerouslySetInnerHTML={{ __html: early.script }} />
          </>
        )}
      </head>
      {/* Browser extensions (e.g. ColorZilla's cz-shortcut-listen) add attributes to <body>
          before React hydrates; ignore those attribute differences on this element only. */}
      <body suppressHydrationWarning>
        <a className="skip-link" href="#main">
          {t('skipLink')}
        </a>
        <AppProviders state={dehydrate(queryClient)}>{children}</AppProviders>
      </body>
    </html>
  );
}
