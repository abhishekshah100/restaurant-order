import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { StationsManager } from '@/components/admin/settings/stations/StationsManager';

export const generateMetadata = () => adminMetadata('stations');

export default function AdminStationsPage() {
  return <StationsManager />;
}
