import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';

/** Tables: the floor, one table, the visits before and the QR codes, with their words. */
export default function TablesLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <WithStaffCopy part="tables">{children}</WithStaffCopy>;
}
