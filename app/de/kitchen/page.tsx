import KitchenPageView, { kitchenMetadata } from '@/app/kitchen/KitchenPageView';

export const metadata = kitchenMetadata('de');

export default function KitchenPage() {
  return <KitchenPageView language="de" />;
}
