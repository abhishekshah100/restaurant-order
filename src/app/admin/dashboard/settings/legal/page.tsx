import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { LegalSettings } from '@/components/admin/settings/legal/LegalSettings';

export const generateMetadata = () => adminMetadata('legal');

export default function AdminLegalSettingsPage() {
  return <LegalSettings />;
}
