import KitchenPageView, { kitchenMetadata } from '@/app/kitchen/KitchenPageView';

export const metadata = kitchenMetadata('it');

export default function KitchenPage() {
  return <KitchenPageView language="it" />;
}
