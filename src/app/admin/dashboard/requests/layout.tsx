import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';

/** Requests and their history, with their words. */
export default function RequestsLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <WithStaffCopy part="requests">{children}</WithStaffCopy>;
}
