import type { ReactNode } from 'react';
import { WithStaffCopy } from '@/app/WithStaffCopy';
import { TeamFrame } from '@/components/admin/team/TeamFrame';

/** Team: Rota, Attendance and Requests, as tabs. */
export default function TeamLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <WithStaffCopy part="team">
      <TeamFrame>{children}</TeamFrame>
    </WithStaffCopy>
  );
}
