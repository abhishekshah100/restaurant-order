'use client';

import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { useBranchConfig, useBranchSummary, useBranches, useContent } from '@/api/hooks';
import { branchConfigQuery } from '@/api/queries';
import { useBrandName } from '@/hooks/useBrandName';
import { BrandPanel } from '@/components/home/BrandPanel';
import { LegalLinks } from '@/components/legal/LegalLinks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Banner, Button, Dialog, Icon, Skeleton } from '@/components/ui';
import { useGuestSession, useVisit, useVisitActions } from '@/context/GuestSessionContext';
import { useCart } from '@/hooks/useCart';
import { useQueryParam } from '@/hooks/useQueryParam';
import { useRequestFailed } from '@/hooks/useRequestFailed';
import { cx } from '@/lib/cx';
import { joinBranch } from '@/lib/branchParts';
import { branchModes } from '@/lib/fulfilment';
import type { Branch, BranchSummary, OrderMode } from '@/types/branch';
import { DeliveryAreaSelect } from './DeliveryAreaSelect';
import { ModeOptions } from './ModeOptions';
import { OutletList } from './OutletList';
import styles from './StartView.module.css';

// Downloaded the first time it's needed.
const SwitchOutletDialog = dynamic(
  () => import('./SwitchOutletDialog').then((m) => m.SwitchOutletDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/** A branch with its rules (GET /branches/:id/config), for what's shown of the chosen outlet. */
function WithRules({
  branch,
  children,
}: {
  branch: BranchSummary;
  children: (branch: Branch) => ReactNode;
}) {
  return children(joinBranch(branch, useBranchConfig(branch.id)));
}

/** Where to go once the guest has chosen: `?next=` (a path in the app) or the menu. */
const safeNext = (next: string | null) =>
  next?.startsWith('/') && !next.startsWith('//') ? next : '/menu/';

/**
 * The start screen for guests without a table QR code (and for changing how they order, or
 * after scanning a table that's out of service, which it says):
 * choose an outlet, then dine-in (only after scanning a table's QR code), takeaway or
 * delivery (with the area). Starting at another outlet opens a new session, so it asks first
 * if that would empty the cart; another mode at the same outlet keeps the cart.
 */
export function StartView() {
  // Only the guest's restaurant's outlets (the active outlet's): one site serves every restaurant.
  const { restaurantId } = useBranchSummary();
  const branches = useBranches().filter((b) => b.restaurantId === restaurantId);
  const brand = useBrandName();
  const session = useGuestSession();
  const visit = useVisit();
  const { start, update } = useVisitActions();
  const { count, hydrated } = useCart();
  const router = useRouter();
  const next = useQueryParam('next');
  const requestFailed = useRequestFailed();
  const t = useContent('home');
  const common = useContent('common');
  const status = useContent('status');

  // What the guest picked; until then, what the link or their session already says.
  const [pickedBranch, setPickedBranch] = useState<string | null>(null);
  const [pickedMode, setPickedMode] = useState<OrderMode | null>(null);
  const [pickedArea, setPickedArea] = useState<string | null>(null);
  const [areaError, setAreaError] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tableErrorSeen, setTableErrorSeen] = useState(false);

  const { closedTable, invalidTable } = visit.choice;
  let tableError: string | null = null;
  if (invalidTable !== undefined) tableError = t('start.invalidTable', { table: invalidTable });
  else if (closedTable !== undefined) tableError = t('start.closedTable', { table: closedTable });

  const branchId =
    pickedBranch ??
    visit.choice.branchId ??
    session?.branchId ??
    (branches.length === 1 ? (branches[0]?.id ?? null) : null);
  const branch = branches.find((b) => b.id === branchId) ?? null;
  // The chosen outlet's own photo; none: the brand alone (never another restaurant's food).
  const photo = branch?.image ?? null;
  // Its rules (read in the background): a menu-only outlet (no ordering in its package,
  // suspended, or locked over the package's branches) takes no orders from here.
  const rules = useQuery({ ...branchConfigQuery(branchId ?? ''), enabled: branch !== null }).data;
  const menuOnly = rules?.menuOnly === true;
  const sameBranch = session !== null && session.branchId === branchId;
  const scannedTable = sameBranch ? (session.table ?? null) : null;
  const mode = pickedMode ?? visit.choice.mode ?? (sameBranch ? session.mode : null);
  const validMode =
    branch &&
    mode &&
    !menuOnly &&
    branchModes(branch).includes(mode) &&
    (mode !== 'dineIn' || scannedTable !== null)
      ? mode
      : null;
  const area = pickedArea ?? (sameBranch ? session.deliveryArea : undefined) ?? '';

  const chooseBranch = (id: string) => {
    setPickedBranch(id);
    setPickedArea(null);
    setAreaError(false);
  };

  const go = async () => {
    if (!branch || !validMode) return;
    setBusy(true);
    const deliveryArea = validMode === 'delivery' ? area : undefined;
    let ok = true;
    if (sameBranch) {
      if (session.mode !== validMode || (deliveryArea && deliveryArea !== session.deliveryArea)) {
        ok = await update({ mode: validMode, ...(deliveryArea ? { deliveryArea } : {}) });
      }
    } else if (validMode !== 'dineIn') {
      ok = await start({ branchId: branch.id, mode: validMode, deliveryArea });
    }
    if (ok) {
      router.push(safeNext(next));
    } else {
      setBusy(false);
      requestFailed();
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!validMode || busy) return;
    if (validMode === 'delivery' && !area) {
      setAreaError(true);
      document.getElementById('start-area')?.focus();
      return;
    }
    // Another outlet is another session: its cart starts empty.
    if (session && !sameBranch && hydrated && count > 0) setConfirming(true);
    else void go();
  };

  const cta = validMode
    ? t('start.continueMode', { mode: common(`modes.${validMode}`) })
    : t('start.continue');

  return (
    <div className={styles.page}>
      <BrandPanel caption={brand} photo={photo} />
      <div className={cx(styles.hero, !photo && styles.heroPlain, 'hide-desktop')}>
        {photo && (
          <Image
            className={styles.heroImg}
            src={photo.src}
            alt=""
            width={photo.width}
            height={photo.height}
            sizes="100vw"
            loading="eager"
            fetchPriority="high"
          />
        )}
        <div className={styles.heroShade} aria-hidden="true" />
        <div className={styles.heroBrand}>
          <Icon name="olive" />
          <span className={cx('t-caption', styles.heroCaption)}>{brand}</span>
        </div>
      </div>

      <main id="main" className={styles.main}>
        <form className={styles.form} onSubmit={submit} noValidate>
          <div className={styles.intro}>
            <p className={styles.eyebrow}>{t('start.eyebrow', { restaurant: brand })}</p>
            <h1 className={cx('t-display', styles.title)}>{t('start.title')}</h1>
            <p className={cx('t-body c2', styles.lede)}>{t('start.lede')}</p>
          </div>

          <section className={styles.section} aria-labelledby="start-outlets">
            <h2 id="start-outlets" className={styles.sectionTitle}>
              {t('start.outletsTitle')}
            </h2>
            <OutletList
              branches={branches}
              value={branchId}
              onChange={chooseBranch}
              label={t('start.outletsLabel')}
            />
          </section>

          {branch && (
            <section className={styles.section} aria-labelledby="start-modes">
              <h2 id="start-modes" className={styles.sectionTitle}>
                {t('start.modesTitle')}
              </h2>
              {/* The outlet's rules (kitchen time, delivery zones) are read once it's chosen. */}
              <Suspense fallback={<Skeleton shape="block" height={120} />}>
                <WithRules branch={branch}>
                  {(rules) =>
                    rules.menuOnly ? (
                      <Banner tone="info" icon="menu">
                        {status(
                          rules.suspended
                            ? 'banner.suspended'
                            : rules.branchLocked
                              ? 'banner.branchLocked'
                              : 'banner.menuOnly',
                        )}
                      </Banner>
                    ) : (
                      <>
                        <ModeOptions
                          branch={rules}
                          value={validMode}
                          onChange={setPickedMode}
                          scannedTable={scannedTable}
                          label={t('start.modesLabel')}
                          current={sameBranch ? session.mode : undefined}
                        />
                        {validMode === 'delivery' && (
                          <DeliveryAreaSelect
                            id="start-area"
                            branch={rules}
                            value={area}
                            onChange={(next) => {
                              setPickedArea(next);
                              setAreaError(false);
                            }}
                            error={areaError ? t('start.areaRequired') : undefined}
                          />
                        )}
                        {/* Only dine-in here, and no table scanned: nothing to choose. */}
                        {scannedTable === null &&
                          branchModes(rules).every((m) => m === 'dineIn') && (
                            <Banner tone="info" icon="qr">
                              {t('start.dineInOnly')}
                            </Banner>
                          )}
                      </>
                    )
                  }
                </WithRules>
              </Suspense>
            </section>
          )}

          <div className={cx(styles.cta, 'hide-mobile')}>
            <Button type="submit" block iconEnd="arrow" disabled={!validMode} loading={busy}>
              {cta}
            </Button>
          </div>
          <LegalLinks />
          <div className={cx(styles.actionbar, 'hide-desktop')}>
            <Button type="submit" block iconEnd="arrow" disabled={!validMode} loading={busy}>
              {cta}
            </Button>
          </div>
        </form>
      </main>

      {/* A table scan the server refused (bad QR token, table out of service). */}
      <Dialog
        open={tableError !== null && !tableErrorSeen}
        onClose={() => setTableErrorSeen(true)}
        title={t('start.tableError.title')}
        presentation="modal"
        footer={
          <Button block onClick={() => setTableErrorSeen(true)}>
            {t('start.tableError.ok')}
          </Button>
        }
      >
        <p className="t-body c2">{tableError}</p>
      </Dialog>

      {branch && confirming && (
        <SwitchOutletDialog
          open
          branch={branch}
          items={count}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void go();
          }}
        />
      )}
    </div>
  );
}
