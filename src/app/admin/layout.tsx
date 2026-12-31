import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';

/** The staff app (/admin): login, branch picker, dashboard and kitchen board. Each adds its own words to these. */
export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <WithStaffCopy part="signIn">{children}</WithStaffCopy>;
}
