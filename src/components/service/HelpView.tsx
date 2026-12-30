'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { BottomNav } from '@/components/layout/BottomNav';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Page } from '@/components/layout/Shells';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { LegalLinks } from '@/components/legal/LegalLinks';
import { Icon } from '@/components/ui';
import { VisitPill } from '@/components/layout/VisitPill';
import { useBranch, useContent, useHelpTopics, useRegion } from '@/api/hooks';
import { useVisit } from '@/context/GuestSessionContext';
import { useServiceRequest } from '@/context/ServiceRequestContext';
import { cx } from '@/lib/cx';
import { orderPath } from '@/lib/orders';
import type { HelpTopic } from '@/types/help';
import { billFor } from '@/lib/service';
import { useBranchTimes } from '@/hooks/useBranchTimes';
import { SocialFollow } from './SocialFollow';
import { WifiCard } from './WifiCard';
import { useTableVisit } from './useTableVisit';
import styles from './HelpView.module.css';

// Downloaded the first time the guest opens a topic.
const HelpTopicDialog = dynamic(() => import('./HelpTopicDialog').then((m) => m.HelpTopicDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/** Takeaway and delivery: no waiter or bill to call; directions, tracking and the phone instead. */
function ModeActions({ mode }: { mode: 'takeaway' | 'delivery' }) {
  const branch = useBranch();
  const t = useContent('service');
  const track = (
    <Link
      className={cx(styles.action, mode === 'delivery' ? styles.actionWarm : styles.actionSand)}
      href="/orders/"
    >
      <span
        className={cx(styles.actionIcon, mode === 'delivery' ? styles.brand : styles.dark)}
        aria-hidden="true"
      >
        <Icon name={mode === 'delivery' ? 'scooter' : 'clock'} />
      </span>
      <span className={styles.actionText}>
        <span className={styles.actionTitle}>{t('help.modeActions.track.title')}</span>
        <span className={styles.actionSub}>{t('help.modeActions.track.sub')}</span>
      </span>
      <Icon name="chev" className={cx(styles.actionChev, 'hide-mobile')} />
    </Link>
  );
  if (mode === 'takeaway') {
    return (
      <div className={styles.actions}>
        <a
          className={cx(styles.action, styles.actionWarm)}
          href={branch.mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('help.modeActions.directions.label', { branch: branch.shortName })}
        >
          <span className={cx(styles.actionIcon, styles.brand)} aria-hidden="true">
            <Icon name="pin" />
          </span>
          <span className={styles.actionText}>
            <span className={styles.actionTitle}>{t('help.modeActions.directions.title')}</span>
            <span className={styles.actionSub}>
              {t('help.modeActions.directions.sub', { branch: branch.shortName })}
            </span>
          </span>
          <Icon name="chev" className={cx(styles.actionChev, 'hide-mobile')} />
        </a>
        {track}
      </div>
    );
  }
  return (
    <div className={styles.actions}>
      {track}
      <a className={cx(styles.action, styles.actionSand)} href={`tel:${branch.phone}`}>
        <span className={cx(styles.actionIcon, styles.dark)} aria-hidden="true">
          <Icon name="phone" />
        </span>
        <span className={styles.actionText}>
          <span className={styles.actionTitle}>{t('help.modeActions.call.title')}</span>
          <span className={styles.actionSub}>{t('help.modeActions.call.sub')}</span>
        </span>
        <Icon name="chev" className={cx(styles.actionChev, 'hide-mobile')} />
      </a>
    </div>
  );
}

/** Service & help (17 · w17); takeaway and delivery guests get directions, tracking and the phone instead of table service. */
export function HelpView() {
  const branch = useBranch();
  const t = useContent('service');
  const { clock } = useRegion();
  const { mode } = useVisit();
  const { table, latest, orders, sessionId, hydrated } = useTableVisit();
  // Nothing left to pay at the table (or nothing ordered yet): no bill to ask for.
  const billDue = hydrated && billFor(orders, 'table', sessionId).balance > 0;
  const { openRequest, requests, available } = useServiceRequest();
  const topics = useHelpTopics();
  const faqTopic = useFaqTopic(topics.faqs);
  const [topicId, setTopicId] = useState<HelpTopic['id']>('payment');
  const [topicOpen, setTopicOpen] = useState(false);
  const showTopic = (id: HelpTopic['id']) => {
    setTopicId(id);
    setTopicOpen(true);
  };
  const orderHref = latest ? orderPath(latest.id) : '/orders/';

  return (
    <Page>
      <SiteHeader />
      <main id="main" className={styles.main}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <h1 className={styles.title}>{t('help.title')}</h1>
            <p className={cx('t-body c2 hide-mobile')}>
              {mode === 'dineIn'
                ? t('help.lede', { table })
                : t(`help.modeLede.${mode}`, { branch: branch.shortName })}
            </p>
          </div>
          <VisitPill className="hide-desktop" />
        </div>

        {mode !== 'dineIn' ? (
          <ModeActions mode={mode} />
        ) : !available ? null : (
          <div className={styles.actions}>
            <button
              type="button"
              className={cx(styles.action, styles.actionWarm)}
              onClick={() => openRequest('waiter')}
            >
              <span className={cx(styles.actionIcon, styles.brand)} aria-hidden="true">
                <Icon name="bell" />
              </span>
              <span className={styles.actionText}>
                <span className={styles.actionTitle}>
                  <span className="hide-desktop">{t('waiterDialog.reasons.waiter')}</span>
                  <span className="hide-mobile">{t('shared.callAWaiter')}</span>
                </span>
                <span className={styles.actionSub}>
                  {requests.waiter ? (
                    <span className={styles.pending}>
                      {t('shared.requestedAt', {
                        time: clock.dateTime(requests.waiter.requestedAt),
                      })}
                    </span>
                  ) : (
                    <>
                      <span className="hide-desktop">{t('help.waiter.subMobile')}</span>
                      <span className="hide-mobile">{t('help.waiter.subDesktop')}</span>
                    </>
                  )}
                </span>
              </span>
              <Icon name="chev" className={cx(styles.actionChev, 'hide-mobile')} />
            </button>

            {billDue && (
              <button
                type="button"
                className={cx(styles.action, styles.actionSand)}
                onClick={() => openRequest('bill')}
              >
                <span className={cx(styles.actionIcon, styles.dark)} aria-hidden="true">
                  <Icon name="receipt" />
                </span>
                <span className={styles.actionText}>
                  <span className={styles.actionTitle}>
                    <span className="hide-desktop">{t('shared.requestBill')}</span>
                    <span className="hide-mobile">{t('shared.requestTheBill')}</span>
                  </span>
                  <span className={styles.actionSub}>
                    {requests.bill ? (
                      <span className={styles.pending}>
                        {t('shared.requestedAt', {
                          time: clock.dateTime(requests.bill.requestedAt),
                        })}
                      </span>
                    ) : (
                      <>
                        <span className="hide-desktop">{t('help.bill.subMobile', { table })}</span>
                        <span className="hide-mobile">{t('help.bill.subDesktop')}</span>
                      </>
                    )}
                  </span>
                </span>
                <Icon name="chev" className={cx(styles.actionChev, 'hide-mobile')} />
              </button>
            )}
          </div>
        )}

        <div className={styles.grid}>
          <section className={styles.more} aria-labelledby="more-help">
            <h2 id="more-help" className={cx('t-caption c3', styles.moreTitle)}>
              {t('help.more.title')}
            </h2>
            <ul className={styles.list}>
              <li>
                <a className={styles.row} href={`tel:${branch.phone}`}>
                  <RowContent icon="phone" title={t('help.more.call')} sub={branch.phone} />
                </a>
              </li>
              <li>
                <Link className={styles.row} href={orderHref}>
                  <RowContent
                    icon="flag"
                    title={t('help.more.problem')}
                    sub={t('help.more.problemSub')}
                  />
                </Link>
              </li>
              <li>
                <button type="button" className={styles.row} onClick={() => showTopic('payment')}>
                  <RowContent
                    icon="card"
                    title={t('help.more.payment')}
                    sub={t('help.more.paymentSub')}
                  />
                </button>
              </li>
              <li>
                <button type="button" className={styles.row} onClick={() => showTopic('faqs')}>
                  <RowContent
                    icon="help"
                    title={t('help.more.faqs')}
                    sub={t('help.more.faqsSub')}
                  />
                </button>
              </li>
            </ul>
          </section>
          <div className={styles.sideCol}>
            <WifiCard />
            {/* Hidden when the restaurant has no social links (the card renders nothing). */}
            <div className={styles.side}>
              <SocialFollow />
            </div>
          </div>
        </div>
        <LegalLinks className={styles.legal} />
      </main>
      <BottomNav />
      {topicOpen && (
        <HelpTopicDialog
          topic={topicId === 'faqs' ? faqTopic : topics[topicId]}
          open
          onClose={() => setTopicOpen(false)}
        />
      )}
    </Page>
  );
}

function RowContent({
  icon,
  title,
  sub,
}: {
  icon: 'phone' | 'flag' | 'card' | 'help';
  title: string;
  sub: string;
}) {
  return (
    <>
      <span className={styles.rowIcon} aria-hidden="true">
        <Icon name={icon} size="sm" />
      </span>
      <span className={styles.rowText}>
        <span className={styles.rowTitle}>{title}</span>
        <span className={styles.rowSub}>{sub}</span>
      </span>
      <Icon name="chev" size="sm" className={styles.rowChev} />
    </>
  );
}

/**
 * "Allergens & FAQs" for this branch: staff's own questions (Settings › Guest info; the help.json
 * ones stand in without the server's), then today's hours and the address from its settings, so
 * they're never out of date.
 */
function useFaqTopic(base: HelpTopic): HelpTopic {
  const branch = useBranch();
  const t = useContent('service');
  const times = useBranchTimes(branch);
  const own = branch.help
    ? branch.help.faqs.map((f) => ({ heading: f.question, body: f.answer }))
    : base.sections;
  return {
    ...base,
    sections: [
      ...own,
      ...(times
        ? [
            {
              heading: t('faq.hours'),
              body: t('faq.hoursBody', {
                hours: times.hoursToday,
                lastOrders: times.lastOrdersNote,
              }),
            },
          ]
        : []),
      { heading: t('faq.address'), body: branch.address },
    ],
  };
}
