'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { isBackendEnabled } from '@/api/backend';
import type { LegalDoc } from '@/api/contracts';
import { useBranches, useContent } from '@/api/hooks';
import { guestLegalQuery } from '@/api/queries';
import { Icon, Skeleton } from '@/components/ui';
import { createClock } from '@/lib/clock';
import { legalSavedOn, type LegalValues } from '@/lib/legalText';
import { readJSON, STORAGE_KEYS } from '@/lib/storage';
import { LegalBody } from './LegalBody';
import styles from './LegalPage.module.css';

const isString = (value: unknown): value is string => typeof value === 'string';
const noStore = () => () => undefined;
const lastOutlet = () => readJSON(STORAGE_KEYS.lastOutlet, isString);

/**
 * The outlet this device last visited (saved with every visit), so the page can name its
 * restaurant and phone; null with none (or while prerendering): neutral words then. One site
 * serves every restaurant, so it never names one the guest didn't visit.
 */
function useVisitedOutlet() {
  const id = useSyncExternalStore(noStore, lastOutlet, () => null);
  return { id, outlet: useBranches().find((b) => b.id === id) ?? null };
}

/**
 * /privacy/ and /terms/: the restaurant's privacy notice and terms of use, naming Restova as
 * the service it uses. Open to anyone (outside the guest pages' gate): a guest without a visit
 * can read them too. The text is the server's (the restaurant's own, else Restova's; edited in
 * Settings and the platform console, backend ADR-071), else the built-in copy of Restova's in
 * public/api/content/legal.json (the mock build, or the server unreachable).
 */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  const t = useContent('legal');
  const common = useContent('common');
  const router = useRouter();
  const { id, outlet } = useVisitedOutlet();
  const server = useQuery({ ...guestLegalQuery(doc, id), enabled: isBackendEnabled() });
  const saved = server.data?.body ? server.data : null;
  const values: LegalValues = saved?.values ?? {
    restaurant: outlet?.name ?? null,
    phone: outlet?.phone ?? null,
    company: null,
    address: null,
    email: null,
  };
  const other: LegalDoc = doc === 'privacy' ? 'terms' : 'privacy';

  // Back to where the guest came from (checkout, help); opened on its own, to the start.
  const back = () => (window.history.length > 1 ? router.back() : router.push('/'));

  return (
    <main id="main" className={styles.page}>
      <article className={styles.doc}>
        <button type="button" className={styles.back} onClick={back}>
          <Icon name="back" size="xs" />
          {t('back')}
        </button>
        <h1 className={styles.title}>{t(`${doc}.title`)}</h1>
        {server.isLoading ? (
          <Skeleton height={320} />
        ) : (
          <>
            <p className={styles.updated}>
              {t('updated', {
                // In the restaurant's calendar (Nepali where it shows that), once one is known.
                date: saved?.updatedAt
                  ? outlet
                    ? createClock(outlet).date(saved.updatedAt)
                    : legalSavedOn(saved.updatedAt)
                  : t('updatedOn'),
              })}
            </p>
            <LegalBody
              body={saved?.body ?? t.get(`${doc}.body`)}
              values={values}
              restaurantFallback={t('restaurantFallback')}
            />
          </>
        )}
        <p className={styles.other}>
          <Link href={`/${other}/`}>{common(`legal.${other}`)}</Link>
        </p>
      </article>
    </main>
  );
}
