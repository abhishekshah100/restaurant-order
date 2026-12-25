import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { ReportsHub } from '@/components/admin/reports/ReportsHub';

export const generateMetadata = () => adminMetadata('reports');

export default function AdminReportsPage() {
  return <ReportsHub />;
}
