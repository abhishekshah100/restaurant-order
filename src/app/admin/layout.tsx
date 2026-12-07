import type { ReactNode } from 'react';
import { getStaffCopy } from '@/api/server';
import { StaffCopyProvider } from '@/context/StaffCopyContext';

/** The staff app (/admin): login, branch picker, dashboard and kitchen board. Adds the staff screens' copy, which guest pages never load. */
export default async function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <StaffCopyProvider common={await getStaffCopy()}>{children}</StaffCopyProvider>;
}
