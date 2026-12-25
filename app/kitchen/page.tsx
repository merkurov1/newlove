import KitchenPageView, { kitchenMetadata } from './KitchenPageView';

export const metadata = kitchenMetadata('en');

export default function KitchenPage() {
  return <KitchenPageView language="en" />;
}
