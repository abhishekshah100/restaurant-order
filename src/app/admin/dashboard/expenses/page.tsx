import { WithStaffCopy } from '@/app/WithStaffCopy';
import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { Expenses } from '@/components/admin/expenses/Expenses';

export const generateMetadata = () => adminMetadata('expenses');

export default function AdminExpensesPage() {
  return (
    <WithStaffCopy part="expenses">
      <Expenses />
    </WithStaffCopy>
  );
}
