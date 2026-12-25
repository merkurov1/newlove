import KitchenPageView, { kitchenMetadata } from '@/app/kitchen/KitchenPageView';

export const metadata = kitchenMetadata('fr');

export default function KitchenPage() {
  return <KitchenPageView language="fr" />;
}
