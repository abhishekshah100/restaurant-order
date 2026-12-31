import { WithStaffCopy } from '@/app/WithStaffCopy';
import { KitchenStock } from '@/components/kitchen/stock/KitchenStock';
import { kitchenMetadata } from '../kitchenMetadata';

export const generateMetadata = () => kitchenMetadata('stock');

export default function KitchenStockPage() {
  return (
    <WithStaffCopy part="kitchenStock">
      <KitchenStock />
    </WithStaffCopy>
  );
}
