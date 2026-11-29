import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import TelegramEditorialWorkspace from '@/components/pierrot/workspace/TelegramEditorialWorkspace';
import { getServerSupabaseClient, requireAdmin } from '@/lib/serverAuth';
import { isEditorialOwner } from '@/lib/telegram/ecosystem/editorial/access.server';
import {
  loadEditorialDashboardSnapshot,
  unavailableEditorialSnapshot,
} from '@/lib/telegram/ecosystem/editorial/dashboard.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';
import type { EditorialDashboardSnapshot } from '@/lib/telegram/ecosystem/editorial/types';
import type { EditorialLang } from '@/lib/telegram/ecosystem/editorial/uiCopy';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'TELEGRAM EDITORIAL',
  robots: { index: false, follow: false },
};

type SearchParams =
  | Promise<Record<string, string | string[] | undefined>>
  | Record<string, string | string[] | undefined>;

function resolveLang(value: string | string[] | undefined): EditorialLang {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === 'en' ? 'en' : 'ru';
}

export default async function TelegramEditorialPage({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  const user = await requireAdmin();

  // ADMIN alone is not enough for this owner-only surface. A verified Telegram
  // administrator who is not the configured owner is sent to the existing 403
  // page; the server routes repeat the same check independently.
  if (!isEditorialOwner(user)) redirect('/403');

  const params = (await searchParams) ?? {};
  const lang = resolveLang(params.lang);

  let snapshot: EditorialDashboardSnapshot;

  try {
    const store = createEditorialStore(getServerSupabaseClient({ useServiceRole: true }));
    snapshot = await loadEditorialDashboardSnapshot(store);
  } catch (error) {
    snapshot = unavailableEditorialSnapshot(error);
  }

  return <TelegramEditorialWorkspace initialSnapshot={snapshot} lang={lang} />;
}
