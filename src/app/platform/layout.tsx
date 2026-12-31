import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';

/** The platform console (/platform), with its own words. */
export default function PlatformLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <WithStaffCopy part="platform">{children}</WithStaffCopy>;
}
