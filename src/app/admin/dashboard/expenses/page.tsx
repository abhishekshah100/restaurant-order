import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { Expenses } from '@/components/admin/expenses/Expenses';

export const generateMetadata = () => adminMetadata('expenses');

export default function AdminExpensesPage() {
  return <Expenses />;
}
