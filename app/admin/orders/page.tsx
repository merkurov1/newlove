import { getServerSupabaseClient } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

/**
 * Postcard orders. Reads postcard_orders — the table the checkout
 * actually writes (this page previously read a legacy `orders` table
 * that checkout never touches, so paid orders were invisible).
 * Tolerates the pre-migration schema without buyerEmail/stateProvince.
 */

type OrderRow = {
  id: string;
  status: string;
  recipientName: string | null;
  buyerEmail?: string | null;
  address: string | null;
  city: string | null;
  stateProvince?: string | null;
  postalCode: string | null;
  country: string | null;
  phone: string | null;
  customMessage: string | null;
  amount: number | null;
  stripePaymentIntentId: string | null;
  createdAt: string | null;
};

const FULL_COLUMNS =
  'id, status, recipientName, buyerEmail, address, city, stateProvince, postalCode, country, phone, customMessage, amount, stripePaymentIntentId, createdAt';
const LEGACY_COLUMNS =
  'id, status, recipientName, address, city, postalCode, country, phone, customMessage, amount, stripePaymentIntentId, createdAt';

async function getOrders(): Promise<{ orders: OrderRow[]; error: string | null }> {
  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const full = await supabase
      .from('postcard_orders')
      .select(FULL_COLUMNS)
      .order('createdAt', { ascending: false })
      .limit(200);
    if (!full.error) {
      return { orders: (full.data || []) as OrderRow[], error: null };
    }
    const legacy = await supabase
      .from('postcard_orders')
      .select(LEGACY_COLUMNS)
      .order('createdAt', { ascending: false })
      .limit(200);
    if (legacy.error) {
      return { orders: [], error: legacy.error.message };
    }
    return { orders: (legacy.data || []) as OrderRow[], error: null };
  } catch (e) {
    return {
      orders: [],
      error: e instanceof Error ? e.message : 'Could not load orders',
    };
  }
}

function formatAmount(amount: number | null): string {
  if (typeof amount !== 'number') return '—';
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
  }).format(amount / 100);
}

export default async function AdminOrdersPage() {
  const { orders, error } = await getOrders();
  const paid = orders.filter((o) =>
    ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'].includes(o.status)
  ).length;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">Заказы открыток</h1>
      <p className="text-sm text-gray-600 mb-6">
        Таблица postcard_orders · всего {orders.length} · оплачено {paid}
      </p>
      {error && (
        <p role="alert" className="mb-6 text-sm text-red-700">
          Не удалось загрузить заказы: {error}
        </p>
      )}
      {orders.length === 0 && !error ? (
        <p className="text-sm text-gray-500">Заказов пока нет.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full bg-white border rounded-lg overflow-hidden text-sm">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="p-3">Дата</th>
                <th className="p-3">Статус</th>
                <th className="p-3">Покупатель</th>
                <th className="p-3">Получатель и адрес</th>
                <th className="p-3">Сообщение</th>
                <th className="p-3">Сумма</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-t align-top hover:bg-gray-50">
                  <td className="p-3 whitespace-nowrap">
                    {order.createdAt
                      ? new Date(order.createdAt).toLocaleString('ru-RU')
                      : '—'}
                    <div className="text-xs text-gray-400">#{String(order.id).slice(-8)}</div>
                  </td>
                  <td className="p-3 font-medium">{order.status}</td>
                  <td className="p-3">
                    {order.buyerEmail || '—'}
                    {order.phone && (
                      <div className="text-xs text-gray-500">{order.phone}</div>
                    )}
                  </td>
                  <td className="p-3">
                    {[
                      order.recipientName,
                      order.address,
                      [order.city, order.stateProvince, order.postalCode]
                        .filter(Boolean)
                        .join(', '),
                      order.country,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </td>
                  <td className="p-3">{order.customMessage || '—'}</td>
                  <td className="p-3 whitespace-nowrap">
                    {formatAmount(order.amount)}
                    {order.stripePaymentIntentId && (
                      <div className="text-xs text-gray-400">
                        {order.stripePaymentIntentId}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
