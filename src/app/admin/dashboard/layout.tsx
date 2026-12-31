import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';
import { AdminShell } from '@/components/admin/shell/AdminShell';

/**
 * Every /admin/dashboard/ route shares one shell (the access check, the navigation and the
 * bar), rendered once here so it stays mounted while the admin moves between pages. An area's
 * own words are added by its page, or its layout where it has several pages.
 */
export default function AdminDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <WithStaffCopy part="shell">
      <AdminShell>{children}</AdminShell>
    </WithStaffCopy>
  );
}
