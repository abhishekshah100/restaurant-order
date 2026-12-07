import type { ReactNode } from 'react';
import { getStaffCopy } from '@/api/server';
import { StaffCopyProvider } from '@/context/StaffCopyContext';

/** The platform console (/platform). Adds the staff screens' copy, which guest pages never load. */
export default async function PlatformLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <StaffCopyProvider common={await getStaffCopy()}>{children}</StaffCopyProvider>;
}
