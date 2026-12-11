'use client';

import dynamic from 'next/dynamic';
import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import type { Order } from '@/types/order';

// Downloaded once a collect form opens (`prepare`), so it's there by the time the money is in.
const ReceiptPrinter = dynamic(
  () => import('../payments/ReceiptPrinter').then((m) => m.ReceiptPrinter),
  { ssr: false },
);

type PrintBill = (orders: Order[]) => void;

interface ReceiptPrints {
  /** Loads the printer (a collect form opened). */
  prepare: () => void;
  /** Prints the bill for these orders, from the person's own tap. */
  print: PrintBill;
}

const ReceiptPrintsContext = createContext<ReceiptPrints>({ prepare: () => {}, print: () => {} });

/**
 * Receipts printed after collecting (audit Phase 3c): the printer lives in the shell, so the
 * "collected" message's Print receipt still works after the collect form has closed.
 */
export function ReceiptPrintProvider({ children }: { children: ReactNode }) {
  const [prepared, setPrepared] = useState(false);
  const printer = useRef<PrintBill | null>(null);
  const register = useCallback((print: PrintBill | null) => {
    printer.current = print;
  }, []);
  const value = useMemo<ReceiptPrints>(
    () => ({ prepare: () => setPrepared(true), print: (orders) => printer.current?.(orders) }),
    [],
  );
  return (
    <ReceiptPrintsContext.Provider value={value}>
      {children}
      {/* Its own boundary (see TicketPrints: suspending outside one froze the page). */}
      {prepared && (
        <Suspense fallback={null}>
          <ReceiptPrinter register={register} />
        </Suspense>
      )}
    </ReceiptPrintsContext.Provider>
  );
}

/**
 * For a collect form: loads the printer, and gives the "collected" message its Print receipt
 * button for the orders just paid (as the server answered, so the receipt shows them paid).
 */
export function useReceiptAfterCollect() {
  const { prepare, print } = useContext(ReceiptPrintsContext);
  const t = useContent('common');
  useEffect(() => prepare(), [prepare]);
  return (orders: Order[]) => ({
    actionLabel: t('adminPayments.order.print'),
    onAction: () => print(orders),
  });
}
