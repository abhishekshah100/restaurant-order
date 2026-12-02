'use client';

import { useMemo } from 'react';
import { numberLocale } from '@/lib/money';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * The ways besides cash a drawer is checked against, by their own names: "Card & UPI" in India,
 * "Card & Fonepay" in Nepal (never a method the branch doesn't take).
 */
export function useWaysLabel(): (methods: readonly string[]) => string {
  const { region } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  return useMemo(() => {
    const list = new Intl.ListFormat(numberLocale(region), { type: 'conjunction' });
    return (methods) => list.format(methods.map(methodName));
  }, [region, methodName]);
}
