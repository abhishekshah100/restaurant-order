'use client';

import { useEffect } from 'react';
import type { Order } from '@/types/order';
import { usePaymentPrint } from './PaymentPrint';

/** The shell's receipt printer (shell/ReceiptPrints): the Payments page's bill print, kept ready. */
export function ReceiptPrinter({
  register,
}: {
  register: (print: ((orders: Order[]) => void) | null) => void;
}) {
  const print = usePaymentPrint();
  const { bill } = print;
  useEffect(() => {
    register(bill);
    return () => register(null);
  }, [bill, register]);
  return print.sheet;
}
