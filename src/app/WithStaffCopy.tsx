import type { ReactNode } from 'react';
import { getStaffCopy } from '@/api/server';
import type { StaffCopyPart } from '@/api/staffCopy';
import { StaffCopyProvider } from '@/context/StaffCopyContext';

/**
 * A staff layout's or page's own words (api/staffCopy › STAFF_COPY), built into its HTML and added
 * to those of the layouts above it.
 */
export async function WithStaffCopy({
  part,
  children,
}: Readonly<{ part: StaffCopyPart; children: ReactNode }>) {
  return <StaffCopyProvider copy={await getStaffCopy(part)}>{children}</StaffCopyProvider>;
}
