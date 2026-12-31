import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';

/** Reservations and their history, with their words. */
export default function ReservationsLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <WithStaffCopy part="reservations">{children}</WithStaffCopy>;
}
