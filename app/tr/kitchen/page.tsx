import KitchenPageView, { kitchenMetadata } from '@/app/kitchen/KitchenPageView';

export const metadata = kitchenMetadata('tr');

export default function KitchenPage() {
  return <KitchenPageView language="tr" />;
}
