'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { ApiError, isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import {
  useContent,
  useIngredients,
  useInventoryStock,
  useRecipes,
  useSuppliers,
} from '@/api/hooks';
import { useStartCount } from '@/api/mutations';
import { useToast } from '@/context/ToastContext';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { Button, Chip, Dialog, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { ADMIN_NAV } from '@/lib/adminNav';
import type { StockFilter } from '@/lib/inventory';
import { hasFeature } from '@/lib/adminPlan';
import { setupState, type SetupStep } from '@/lib/inventorySetup';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CountsTab } from './CountsTab';
import { DashboardTab, type DashboardGo } from './DashboardTab';
import { IngredientsTab } from './IngredientsTab';
import { LedgerTab } from './LedgerTab';
import { RecipesTab } from './RecipesTab';
import { InventorySetup } from './setup/InventorySetup';
import { useSetupSkips } from './setup/useSetupSkips';
import type { StockEntryKind } from './StockEntryDialog';
import { StockTab } from './StockTab';
import { dailyJobs, JOB_ICONS, TodayTab, type DailyJob, type TodayGo } from './TodayTab';
import { TransfersTab } from './TransfersTab';
import { UsageTab } from './UsageTab';
import styles from './Inventory.module.css';

const StockEntryDialog = dynamic(
  () => import('./StockEntryDialog').then((m) => m.StockEntryDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const ProductionDialog = dynamic(
  () => import('./ProductionDialog').then((m) => m.ProductionDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const StockItemDialog = dynamic(() => import('./StockItemDialog').then((m) => m.StockItemDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const StartCountDialog = dynamic(
  () => import('./StartCountDialog').then((m) => m.StartCountDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const CountDialog = dynamic(() => import('./CountDialog').then((m) => m.CountDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const NotMadeDialog = dynamic(() => import('./NotMadeDialog').then((m) => m.NotMadeDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const PriceRisesDialog = dynamic(
  () => import('./PriceRisesDialog').then((m) => m.PriceRisesDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const RecipeDialog = dynamic(() => import('./RecipeDialog').then((m) => m.RecipeDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const QuickWasteDialog = dynamic(
  () => import('./QuickWasteDialog').then((m) => m.QuickWasteDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const ReadyOrdersDialog = dynamic(
  () => import('./ReadyOrdersDialog').then((m) => m.ReadyOrdersDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const ReceiveDialog = dynamic(
  () => import('../purchasing/ReceiveDialog').then((m) => m.ReceiveDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

const PURCHASING_PATH =
  ADMIN_NAV.find((item) => item.id === 'purchasing')?.href ?? '/admin/dashboard/';

type TabId = 'today' | 'stock' | 'recipes' | 'reports';
type ReportId = 'usage' | 'ledger' | 'wastage' | 'dashboard';
type StockView = 'levels' | 'ingredients' | 'counts' | 'transfers';

/**
 * /admin/dashboard/inventory/: the branch's stock, organised around jobs. Until ingredients and
 * what's on hand are in, the first screen is Get started (managers; others are told to ask one).
 * Then:
 * - Today: what needs someone, the four daily jobs (stock arrived, record wastage, count stock,
 *   correct a number), this week in numbers;
 * - Stock: every item, filterable (opened from Today already filtered), the ingredient list,
 *   stock counts and other branches;
 * - Recipes: what each dish uses;
 * - Reports: wastage, every stock change; with Inventory Advanced, where stock went and charts.
 * Each by permission, as before; the Advanced parts by the package (`inventoryAdvanced`; other
 * branches stay while stock is on its way from one). A link can open a tab (?tab=recipes) or a
 * report on some days (?tab=reports&report=ledger&from=&to=). Backend only.
 */
export function Inventory() {
  const t = useContent('common');
  const { branch, clock, can } = useAdminWorkspace();
  const backend = isBackendEnabled();
  const today = clock.dayKey(useNow() ?? new Date());
  const viewer = can('inventory.view');
  const manager = can('inventory.manage');
  const advanced = hasFeature(branch, 'inventoryAdvanced');

  const stock = useInventoryStock(branch.id, backend && viewer);
  const recipes = useRecipes(branch.id, backend && manager);
  const ingredients = useIngredients(branch.id, backend && manager);
  const suppliers = useSuppliers(branch.id, backend && can('purchase.receive', 'purchase.manage'));
  const { skips, skip } = useSetupSkips(branch.id);
  const setup = stock.data ? setupState(stock.data.items, recipes.data?.dishes, skips) : null;

  const reports = (
    [
      ['wastage', viewer || can('inventory.wastage')],
      ['ledger', viewer],
      ['usage', viewer && advanced],
      ['dashboard', viewer && advanced],
    ] as const
  )
    .filter(([, shown]) => shown)
    .map(([id]) => id as ReportId);
  const [stockView, setStockView] = useState<StockView>('levels');
  const stockViews = (
    [
      ['levels', viewer],
      ['ingredients', manager],
      ['counts', viewer || can('inventory.count', 'inventory.manage')],
      // Sending is Advanced; stock on its way here still arrives (Today opens it).
      ['transfers', viewer && (advanced || stockView === 'transfers')],
    ] as const
  )
    .filter(([, shown]) => shown)
    .map(([id]) => id as StockView);
  const tabs = (
    [
      ['today', true],
      ['stock', stockViews.length > 0],
      ['recipes', manager],
      ['reports', reports.length > 0],
    ] as const
  )
    .filter(([, shown]) => shown)
    .map(([id]) => id as TabId);

  const askedTab = useQueryParam('tab');
  const [chosen, setTab] = useState<TabId>();
  const tab = tabs.find((id) => id === (chosen ?? askedTab)) ?? 'today';
  const askedReport = useQueryParam('report');
  const [report, setReport] = useState<ReportId>();
  const shownReport = reports.find((id) => id === (report ?? askedReport)) ?? reports[0];
  const shownStock = stockViews.includes(stockView) ? stockView : stockViews[0];
  const [setupOpen, setSetupOpen] = useState<{ step?: SetupStep } | null>(null);
  const [stockStatus, setStockStatus] = useState<StockFilter>('all');
  const [entry, setEntry] = useState<{ kind: StockEntryKind; ids?: string[] } | null>(null);
  const [item, setItem] = useState<string | null>(null);
  const [producing, setProducing] = useState(false);
  const [startingCount, setStartingCount] = useState(false);
  const [countId, setCountId] = useState<string | null>(null);
  const [notMade, setNotMade] = useState(false);
  const startDaily = useStartCount();
  const { showToast } = useToast();
  const [arriving, setArriving] = useState<'receive' | 'noSupplier' | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [prices, setPrices] = useState(false);
  const [recipe, setRecipe] = useState<string | null>(null);
  const record = (kind: StockEntryKind, ids?: string[]) => setEntry({ kind, ids });

  const goTab = (next: TabId) => {
    setSetupOpen(null);
    setTab(next);
  };
  const go = (to: TodayGo) => {
    if (to.to === 'stock') {
      setStockStatus(to.status);
      setStockView('levels');
      goTab('stock');
    } else if (to.to === 'order') {
      setOrdering(true);
    } else if (to.to === 'prices') {
      setPrices(true);
    } else if (to.to === 'dailyCount') {
      if (to.countId) setCountId(to.countId);
      else if (!startDaily.isPending) {
        // Today's items in one tap: the count starts and opens.
        startDaily.mutate(
          { branchId: branch.id, body: { scope: 'daily' } },
          {
            onSuccess: (count) => setCountId(count.id),
            onError: (error) => {
              const openId = error instanceof ApiError ? error.body?.countId : undefined;
              if (isApiError(error, 'count_open') && typeof openId === 'string') setCountId(openId);
              else
                showToast(failedMessage(t, error, t('adminInventory.errors.failed')), {
                  tone: 'error',
                });
            },
          },
        );
      }
    } else if (to.to === 'notMade') {
      setNotMade(true);
    } else if (to.to === 'setup') {
      setTab('today');
      setSetupOpen({ ...(to.step ? { step: to.step } : {}) });
    } else {
      setStockView(to.to);
      goTab('stock');
    }
  };
  const goFromCharts = (to: DashboardGo) => {
    if (to === 'stock') go({ to: 'stock', status: 'all' });
    else if (to === 'expiring') go({ to: 'stock', status: 'expiring' });
    else if (to === 'usage') {
      setReport('usage');
      goTab('reports');
    } else go({ to });
  };
  const job = (which: DailyJob) => {
    if (which === 'waste') record('wastage');
    else if (which === 'correct') record('adjustment');
    else if (which === 'count') setStartingCount(true);
    // Not read yet isn't none: the delivery screen reads them itself.
    else setArriving(suppliers.data?.suppliers.length === 0 ? 'noSupplier' : 'receive');
  };

  // The guide is the first screen until ingredients and what's on hand are in.
  const guide = tab === 'today' && setup !== null && (setup.needed || setupOpen !== null);
  // On a phone, away from Today, the daily jobs stay one tap away in a bar above the menu.
  const jobs = dailyJobs(can);
  const jobBar = backend && !guide && tab !== 'today' && jobs.length > 0;

  let body;
  if (!backend) {
    body = <p className={styles.card}>{t('adminInventory.backendOnly')}</p>;
  } else if (guide) {
    body =
      manager && ingredients.data ? (
        <InventorySetup
          key={setupOpen?.step ?? 'setup'}
          state={setup}
          items={stock.data?.items ?? []}
          ingredients={ingredients.data.ingredients}
          categories={ingredients.data.categories}
          initialStep={setupOpen?.step}
          onSkip={skip}
          onRecipes={() => goTab('recipes')}
          onFinish={() => setSetupOpen(null)}
          onActive={() => setSetupOpen((open) => open ?? {})}
        />
      ) : manager ? (
        <p className={styles.muted} aria-busy="true">
          {t('adminInventory.loading')}
        </p>
      ) : (
        <p className={styles.card}>{t('adminInventory.setup.notAllowed')}</p>
      );
  } else if (tab === 'today') {
    body = <TodayTab setup={setup} onGo={go} onJob={job} />;
  } else if (tab === 'stock') {
    body = (
      <>
        <SubViews
          label={t('adminInventory.views.stock')}
          ids={stockViews}
          value={shownStock}
          onChange={setStockView}
        />
        {shownStock === 'levels' && (
          <StockTab
            key={stockStatus}
            initialStatus={stockStatus}
            onOpen={setItem}
            onRecord={record}
            onProduce={advanced ? () => setProducing(true) : undefined}
            onOrder={() => setOrdering(true)}
          />
        )}
        {shownStock === 'ingredients' && <IngredientsTab />}
        {shownStock === 'counts' && <CountsTab />}
        {shownStock === 'transfers' && <TransfersTab />}
      </>
    );
  } else if (tab === 'recipes') {
    body = <RecipesTab />;
  } else if (tab === 'reports') {
    body = (
      <>
        <SubViews
          label={t('adminInventory.views.reports')}
          ids={reports}
          value={shownReport}
          onChange={setReport}
        />
        {shownReport === 'usage' && <UsageTab today={today} />}
        {shownReport === 'ledger' && <LedgerTab today={today} />}
        {shownReport === 'dashboard' && <DashboardTab onGo={goFromCharts} />}
        {shownReport === 'wastage' && (
          <>
            {can('inventory.wastage') && (
              <div className={styles.actions}>
                <Button iconStart="trash" onClick={() => record('wastage')}>
                  {t('adminInventory.actions.waste')}
                </Button>
              </div>
            )}
            {viewer ? (
              <LedgerTab today={today} wastage />
            ) : (
              <p className={styles.muted}>{t('adminInventory.wastage.recordOnly')}</p>
            )}
          </>
        )}
      </>
    );
  }

  return (
    <div className={cx(styles.page, jobBar && styles.withJobBar)}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t('adminInventory.title')}</h1>
        <p className={styles.muted}>{t('adminInventory.subtitle')}</p>
      </header>
      {backend && tabs.length > 1 && (
        <div className={styles.tabs} role="tablist" aria-label={t('adminInventory.tabs.label')}>
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={styles.tab}
              onClick={() => goTab(id)}
            >
              {id === 'today' && setup?.needed && manager
                ? t('adminInventory.tabs.getStarted')
                : t(`adminInventory.tabs.${id}`)}
            </button>
          ))}
        </div>
      )}
      {body}
      {jobBar && (
        <nav className={styles.jobBar} aria-label={t('adminInventory.today.jobs')}>
          {jobs.map((j) => (
            <button key={j} type="button" className={styles.jobBarItem} onClick={() => job(j)}>
              <Icon name={JOB_ICONS[j]} size="sm" />
              <span>{t(`adminInventory.today.jobsList.${j}.short`)}</span>
            </button>
          ))}
        </nav>
      )}
      {entry?.kind === 'wastage' && (
        <QuickWasteDialog ingredientIds={entry.ids} onClose={() => setEntry(null)} />
      )}
      {entry && entry.kind !== 'wastage' && (
        <StockEntryDialog
          kind={entry.kind}
          ingredientIds={entry.ids}
          onClose={() => setEntry(null)}
        />
      )}
      {producing && <ProductionDialog onClose={() => setProducing(false)} />}
      {startingCount && (
        <StartCountDialog
          onClose={() => setStartingCount(false)}
          onStarted={(id) => {
            setStartingCount(false);
            setCountId(id);
          }}
        />
      )}
      {countId && <CountDialog id={countId} onClose={() => setCountId(null)} />}
      {notMade && <NotMadeDialog onClose={() => setNotMade(false)} />}
      {arriving === 'receive' && <ReceiveDialog onClose={() => setArriving(null)} />}
      {arriving === 'noSupplier' && (
        <Dialog
          open
          onClose={() => setArriving(null)}
          title={t('adminInventory.today.noSupplier.title')}
          description={t('adminInventory.today.noSupplier.body')}
          footer={
            <Button block href={PURCHASING_PATH}>
              {t('adminInventory.today.noSupplier.go')}
            </Button>
          }
        >
          {null}
        </Dialog>
      )}
      {item && (
        <StockItemDialog
          ingredientId={item}
          onRecord={(kind) => {
            setItem(null);
            record(kind, [item]);
          }}
          onOrder={() => {
            setItem(null);
            setOrdering(true);
          }}
          onClose={() => setItem(null)}
        />
      )}
      {ordering && <ReadyOrdersDialog onClose={() => setOrdering(false)} />}
      {prices && !recipe && (
        <PriceRisesDialog onRecipe={setRecipe} onClose={() => setPrices(false)} />
      )}
      {recipe && <RecipeDialog slug={recipe} onClose={() => setRecipe(null)} />}
    </div>
  );
}

/** The views inside Reports or More, as chips under the tabs. */
function SubViews<Id extends string>({
  label,
  ids,
  value,
  onChange,
}: {
  label: string;
  ids: readonly Id[];
  value: Id | undefined;
  onChange: (id: Id) => void;
}) {
  const t = useContent('common');
  if (ids.length < 2) return null;
  return (
    <div className={styles.subViews} role="group" aria-label={label}>
      {ids.map((id) => (
        <Chip key={id} pressed={value === id} onClick={() => onChange(id)}>
          {t(`adminInventory.tabs.${id as ReportId | StockView}`)}
        </Chip>
      ))}
    </div>
  );
}
