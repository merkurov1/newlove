import KitchenPageView, { kitchenMetadata } from '@/app/kitchen/KitchenPageView';

export const metadata = kitchenMetadata('ar');

export default function KitchenPage() {
  return <KitchenPageView language="ar" />;
}
