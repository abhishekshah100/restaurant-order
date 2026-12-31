import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';

/** The developer setup page (/dev-setup), with the platform console's words. */
export default function DevSetupLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <WithStaffCopy part="platform">{children}</WithStaffCopy>;
}
