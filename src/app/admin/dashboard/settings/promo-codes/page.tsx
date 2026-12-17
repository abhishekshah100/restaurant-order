import { adminMetadata } from '@/app/admin/dashboard/adminMetadata';
import { PromoCodesManager } from '@/components/admin/settings/offers/PromoCodesManager';

export const generateMetadata = () => adminMetadata('promoCodes');

export default function AdminPromoCodesPage() {
  return <PromoCodesManager />;
}
