import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import AbsolutionCertificatePage from '@/components/absolution/AbsolutionCertificatePage';
import { certificateFromRecord } from '@/lib/absolution/certificate';
import {
  absolutionProfileUrlForViewer,
  getAbsolutionRecordForViewer,
  resolveAbsolutionViewerFromCookies,
} from '@/lib/absolution/profile';
import { getServerSupabaseClient } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Absolution certificate · Digital Temple',
  robots: { index: false, follow: false },
};

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function AbsolutionCertificateRoute({
  params,
}: PageProps) {
  const { id } = await params;

  const supabaseAdmin = getServerSupabaseClient({
    useServiceRole: true,
    requestTimeoutMs: 10_000,
    retry: false,
  });

  const viewer = await resolveAbsolutionViewerFromCookies(supabaseAdmin).catch(
    () => null
  );

  if (!viewer) notFound();

  const record = await getAbsolutionRecordForViewer(
    supabaseAdmin,
    viewer,
    id
  ).catch(() => null);

  if (!record) notFound();

  const backHref =
    (await absolutionProfileUrlForViewer(supabaseAdmin, viewer).catch(
      () => null
    )) || '/temple';

  return (
    <AbsolutionCertificatePage
      certificate={certificateFromRecord(record)}
      backHref={backHref}
    />
  );
}
