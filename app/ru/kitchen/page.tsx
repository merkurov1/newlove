import KitchenPageView, { kitchenMetadata } from '@/app/kitchen/KitchenPageView';

export const metadata = kitchenMetadata('ru');

export default function KitchenPage() {
  return <KitchenPageView language="ru" />;
}
