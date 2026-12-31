import { WithStaffCopy } from '@/app/WithStaffCopy';
import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { ProfitLossPage } from '@/components/admin/profitLoss/ProfitLossPage';

export const generateMetadata = () => adminMetadata('profitLoss');

/** /admin/dashboard/profit-loss/: what the branch earned, what it cost, and what was left. */
export default function AdminProfitLossPage() {
  return (
    <WithStaffCopy part="profitLoss">
      <ProfitLossPage />
    </WithStaffCopy>
  );
}
