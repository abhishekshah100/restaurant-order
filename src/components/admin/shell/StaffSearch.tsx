'use client';

import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { branchOrderQuery, useBranchOrder, useContent } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { useToast } from '@/context/ToastContext';
import { useAdminToken } from '@/hooks/useAdminSession';
import { useAdminWorkspace } from './AdminWorkspace';

// Downloaded the first time each opens.
const SearchWindow = dynamic(() => import('./SearchWindow').then((m) => m.SearchWindow), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const OrderDetailDialog = dynamic(
  () => import('../orders/OrderDetailDialog').then((m) => m.OrderDetailDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/**
 * Staff's one search box (API ADR-131), over whatever page they're on: the bar's Search button or
 * Ctrl+K (Cmd+K) opens it. An order found opens right here, in the same dialog as Orders ›
 * History; everything else goes to its page. Nothing typed is kept: devices are shared.
 */
export function StaffSearch({
  open,
  onOpen,
  onClose,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const token = useAdminToken();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [orderId, setOrderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const order = useBranchOrder(branch.id, orderId).data;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || event.altKey || event.shiftKey) return;
      if (event.ctrlKey === event.metaKey) return;
      // Not the browser's own search, even when it can't open now.
      event.preventDefault();
      // Over an open dialog (a payment half entered), the dialog stays in front.
      if (!event.repeat && !document.querySelector('[role="dialog"]')) onOpen();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onOpen]);

  /** Reads the order, then opens it in the search's place (one that can't be read is said so). */
  const openOrder = async (id: string) => {
    onClose();
    setLoading(true);
    try {
      await queryClient.fetchQuery(branchOrderQuery(token, branch.id, id));
      setOrderId(id);
    } catch {
      showToast(t('adminOrders.history.openFailed'), { tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {open && <SearchWindow onClose={onClose} onOrder={(id) => void openOrder(id)} />}
      {loading && <LoadingSignal />}
      {orderId && order && <OrderDetailDialog order={order} onClose={() => setOrderId(null)} />}
    </>
  );
}
