'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button } from '@/components/ui';
import { hasFeature } from '@/lib/adminPlan';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

// Downloaded the first time it opens.
const OrderPad = dynamic(() => import('./OrderPad').then((m) => m.OrderPad), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/**
 * Counter sale: a customer at the counter buys and pays, with no name, number or pickup time. For
 * staff who take orders and payments, where the package has takeaway (its settings and hours
 * don't matter: the customer is already here).
 */
export function CounterSaleButton() {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const [open, setOpen] = useState(false);
  if (!isBackendEnabled() || !can('orders.take') || !can('payments.collect')) return null;
  if (!hasFeature(branch, 'takeaway')) return null;
  return (
    <>
      <Button size="sm" variant="secondary" iconStart="bag" onClick={() => setOpen(true)}>
        {t('adminOrderPad.counter.button')}
      </Button>
      {open && <OrderPad target={{ kind: 'counter' }} onClose={() => setOpen(false)} />}
    </>
  );
}
