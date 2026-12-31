import { WithStaffCopy } from '@/app/WithStaffCopy';
import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { KitchenTimesPage } from '@/components/admin/kitchenTimes/KitchenTimesPage';

export const generateMetadata = () => adminMetadata('kitchenTimes');

export default function AdminKitchenTimesPage() {
  return (
    <WithStaffCopy part="kitchenTimes">
      <KitchenTimesPage />
    </WithStaffCopy>
  );
}
