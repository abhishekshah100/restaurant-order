import { PrintDesk } from '@/components/kitchen/printDesk/PrintDesk';
import { kitchenMetadata } from '../kitchenMetadata';

export const generateMetadata = () => kitchenMetadata('printDesk');

export default function PrintDeskPage() {
  return <PrintDesk />;
}
