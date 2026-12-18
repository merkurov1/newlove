import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import HeartProfile from '@/components/profile/HeartProfile';
import { certificateFromRecord } from '@/lib/absolution/certificate';
import {
  listAbsolutionRecordsForViewer,
  resolveAbsolutionViewerFromCookies,
  viewerOwnsProfile as absolutionViewerOwnsProfile,
} from '@/lib/absolution/profile';
import { sanitizeMetadata } from '@/lib/metadataSanitize';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { normalizeTempleEventType } from '@/lib/temple/feed';
import { redactPublicTempleTrace } from '@/lib/temple/publicTrace';
import { readTelegramBrowserProfile } from '@/lib/tg/browserEntry.server';
import { resolveTempleIdentity, type TempleIdentity } from '@/lib/temple/identity';
import { createClient } from '@/lib/supabase/server';
import {
  deriveHeartSeed,
  ensureHeart,
  resolveHeartOwnerDetails,
} from '@/lib/heart/fragments.server';
import { loadHeartProfileData } from '@/lib/heart/limits.server';
import { generateHeartLayout } from '@/lib/heart/layout';
import { heartFragmentFillOrder, renderHeartSvg } from '@/lib/heart/svg';
import { heartCopy, resolveHeartLanguage } from '@/lib/i18n/heart';
import { resolveProfileSections } from '@/lib/profile/sections';

export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{ username: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

type Profile = {
  id: string;
  username: string | null;
  name: string | null;
  website: string | null;
  role: string | null;
  source: 'supabase' | 'telegram';
  telegramId?: string;
};

type ProfileOwnerResolution = Awaited<ReturnType<typeof resolveHeartOwnerDetails>>;

type FlowItem = {
  id: string;
  title: string | null;
  slug: string | null;
  published_at: string | null;
  metadata?: unknown;
};

type TempleEvent = {
  id: string;
  event_type: string | null;
  message: string | null;
  created_at: string | null;
};

type Viewer = {
  source: 'supabase' | 'telegram';
  id: string;
  role: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Small process-local layout cache. The layout is deterministic from the owner
 * seed; caching it keeps a profile request from spending ~180ms on Lloyd
 * relaxation. It contains generated geometry only, never owner data.
 */
const LAYOUT_CACHE_LIMIT = 24;
const layoutCache = new Map<string, ReturnType<typeof generateHeartLayout>>();
const SVG_CACHE_LIMIT = 12;
const svgCache = new Map<string, string>();

function getCachedLayout(seed: string) {
  const cached = layoutCache.get(seed);

  if (cached) return cached;

  const layout = generateHeartLayout(seed);

  if (layoutCache.size >= LAYOUT_CACHE_LIMIT) {
    const oldest = layoutCache.keys().next().value;

    if (typeof oldest === 'string') layoutCache.delete(oldest);
  }

  layoutCache.set(seed, layout);

  return layout;
}

function getCachedHeartSvg(key: string, render: () => string): string {
  const cached = svgCache.get(key);
  if (cached) return cached;

  const svg = render();

  if (svgCache.size >= SVG_CACHE_LIMIT) {
    const oldest = svgCache.keys().next().value;
    if (typeof oldest === 'string') svgCache.delete(oldest);
  }

  svgCache.set(key, svg);
  return svg;
}

function normalizeWebsite(value: string | null) {
  if (!value) return null;

  try {
    return new URL(value.trim()).toString();
  } catch {
    return null;
  }
}

const findProfile = cache(async (identifier: string): Promise<Profile | null> => {
  const supabase = getServerSupabaseClient({ useServiceRole: true });

  // `tg-<telegram_id>` is the reserved Telegram browser-profile namespace.
  const telegramMatch = /^tg-([1-9]\d{0,18})$/i.exec(identifier);

  if (telegramMatch) {
    const telegram = await readTelegramBrowserProfile(supabase, telegramMatch[1]);

    if (!telegram) return null;

    return {
      id: `tg:${telegram.telegramId}`,
      username: telegram.username,
      name: telegram.displayName,
      website: null,
      role: null,
      source: 'telegram',
      telegramId: telegram.telegramId,
    };
  }

  const query = supabase.from('users').select('id,username,name,website,role');

  const { data, error } = UUID_PATTERN.test(identifier)
    ? await query.eq('id', identifier).maybeSingle()
    : await query.eq('username', identifier.toLowerCase()).maybeSingle();

  if (error) {
    console.error('[public-profile] profile lookup failed:', error);
    return null;
  }

  return data ? ({ ...(data as Omit<Profile, 'source'>), source: 'supabase' } as Profile) : null;
});

async function getProfileAvatar(
  userId: string,
  supabaseAdmin: ReturnType<typeof getServerSupabaseClient>
) {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('avatar_url')
      .eq('id', userId)
      .maybeSingle();

    if (error) return null;

    const image = (data as { avatar_url?: unknown } | null)?.avatar_url;
    return typeof image === 'string' && image.trim() ? image.trim() : null;
  } catch (error) {
    console.error('[public-profile] avatar lookup failed:', error);
    return null;
  }
}

async function getFlowItems(
  userId: string,
  supabaseAdmin: ReturnType<typeof getServerSupabaseClient>
): Promise<FlowItem[]> {
  const { data, error } = await supabaseAdmin
    .from('items')
    .select('id,title,slug,published_at,metadata')
    .eq('status', 'published')
    .eq('visibility', 'public')
    .eq('metadata->flow->>author_id', userId)
    .order('published_at', { ascending: false })
    .limit(5);

  if (error) {
    console.error('[public-profile] Flow lookup failed:', error);
    return [];
  }

  return (data ?? []) as FlowItem[];
}

async function getTempleEvents(
  userId: string,
  supabaseAdmin: ReturnType<typeof getServerSupabaseClient>
): Promise<TempleEvent[]> {
  const eventTypes = [
    'VIGIL',
    'vigil',
    'VIGIL_SPARK',
    'vigil_spark',
    'ASH',
    'ash',
    'CAST',
    'cast',
    'TRIBUTE',
    'tribute',
    'ABSOLUTION',
    'absolution',
    'HEARTANDANGEL',
    'MEDITATION',
    'meditation',
    'SILENCE',
    'silence',
    'WHISPER',
    'whisper',
  ];

  const { data, error } = await supabaseAdmin
    .from('temple_log')
    .select('id,event_type,message,created_at')
    .eq('user_id', userId)
    .in('event_type', eventTypes)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    console.error('[public-profile] Temple lookup failed:', error);
    return [];
  }

  return ((data ?? []) as TempleEvent[]).map((event) => {
    const redacted = redactPublicTempleTrace({
      eventType: normalizeTempleEventType(event.event_type),
      author: '',
      message: String(event.message ?? ''),
    });

    return {
      ...event,
      message: redacted.message,
    };
  });
}

/**
 * Resolves the viewer from the existing credentials only. A Supabase cookie
 * session wins; a signed `temple_session` is the Telegram fallback. Anonymous
 * visitors simply get a read-only profile.
 */
async function resolveViewer(): Promise<Viewer | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user?.id) {
      let role: string | null = null;

      try {
        const admin = getServerSupabaseClient({ useServiceRole: true });
        const { data } = await admin.from('users').select('role').eq('id', user.id).maybeSingle();

        role = typeof data?.role === 'string' ? data.role : null;
      } catch {
        role = null;
      }

      return { source: 'supabase', id: user.id, role };
    }
  } catch {
    // Missing Supabase cookies are the normal anonymous path.
  }

  try {
    const requestHeaders = await headers();
    const request = new Request('http://localhost/you', {
      headers: { cookie: requestHeaders.get('cookie') || '' },
    });
    const admin = getServerSupabaseClient({ useServiceRole: true });
    const identity = await resolveTempleIdentity(request, admin);

    if (identity?.source === 'telegram') {
      return { source: 'telegram', id: identity.userId, role: null };
    }
  } catch {
    // No signed Telegram session.
  }

  return null;
}

function identityForProfile(profile: Profile): TempleIdentity {
  return {
    key: `${profile.source === 'telegram' ? 'tg' : 'sb'}:${profile.source === 'telegram' ? profile.telegramId : profile.id}`,
    userId: profile.source === 'telegram' ? profile.telegramId || profile.id : profile.id,
    displayName: profile.name || profile.username || '',
    source: profile.source,
    email: null,
  };
}

async function resolveProfileOwner(
  supabaseAdmin: ReturnType<typeof getServerSupabaseClient>,
  profile: Profile
): Promise<ProfileOwnerResolution> {
  return resolveHeartOwnerDetails(supabaseAdmin, identityForProfile(profile));
}

function viewerOwnsProfile(
  viewer: Viewer | null,
  profile: Profile,
  link: ProfileOwnerResolution['link']
): boolean {
  if (!viewer) return false;

  if (viewer.source === 'supabase' && profile.source === 'supabase' && viewer.id === profile.id) {
    return true;
  }

  if (
    viewer.source === 'telegram' &&
    profile.source === 'telegram' &&
    viewer.id === profile.telegramId
  ) {
    return true;
  }

  return Boolean(
    link &&
      ((viewer.source === 'supabase' && viewer.id === link.supabaseUserId) ||
        (viewer.source === 'telegram' && viewer.id === link.telegramUserId))
  );
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const decoded = decodeURIComponent(username || '').trim();

  if (!decoded) {
    return sanitizeMetadata({
      title: 'Profile',
      robots: { index: false, follow: false },
    });
  }

  const profile = await findProfile(decoded);

  if (!profile) {
    return sanitizeMetadata({
      title: 'Profile not found',
      robots: { index: false, follow: false },
    });
  }

  const name = profile.name || profile.username || decoded;
  const canonicalUsername =
    profile.source === 'telegram' && profile.telegramId
      ? `tg-${profile.telegramId}`
      : profile.username || decoded;
  const canonical = `https://www.merkurov.love/you/${encodeURIComponent(canonicalUsername)}`;

  return sanitizeMetadata({
    title: `${name} | merkurov.love`,
    description: `${name} on merkurov.love.`,
    alternates: { canonical },
    robots: profile.source === 'telegram' ? { index: false, follow: false } : undefined,
    openGraph: {
      title: `${name} | merkurov.love`,
      description: `${name} on merkurov.love.`,
      type: 'profile',
      url: canonical,
    },
  });
}

export default async function UserProfilePage({ params, searchParams }: PageProps) {
  const { username } = await params;
  const decoded = decodeURIComponent(username || '').trim();

  if (!decoded) notFound();

  const profile = await findProfile(decoded);

  if (!profile) notFound();

  const supabaseAdmin = getServerSupabaseClient({ useServiceRole: true });
  const [viewer, requestHeaders, resolvedSearchParams, profileOwner] = await Promise.all([
    resolveViewer(),
    headers(),
    (searchParams ?? Promise.resolve({})) as Promise<Record<string, string | string[] | undefined>>,
    resolveProfileOwner(supabaseAdmin, profile),
  ]);

  const requestedLanguage = Array.isArray(resolvedSearchParams?.lang)
    ? resolvedSearchParams?.lang[0]
    : resolvedSearchParams?.lang;
  const language = resolveHeartLanguage(requestedLanguage, requestHeaders.get('accept-language'));
  const copy = heartCopy(language);
  const isTelegramProfile = profile.source === 'telegram';
  const isOwner = viewerOwnsProfile(viewer, profile, profileOwner.link);
  const isAdmin = viewer?.role?.trim().toUpperCase() === 'ADMIN';
  const owner = profileOwner.owner;
  let avatarUrl: string | null = null;
  let flowItems: FlowItem[] = [];
  let templeEvents: TempleEvent[] = [];

  const absolutionViewerPromise = viewer
    ? resolveAbsolutionViewerFromCookies(supabaseAdmin).catch(() => null)
    : Promise.resolve(null);

  if (!isTelegramProfile) {
    [avatarUrl, flowItems, templeEvents] = await Promise.all([
      getProfileAvatar(profile.id, supabaseAdmin),
      getFlowItems(profile.id, supabaseAdmin),
      getTempleEvents(profile.id, supabaseAdmin),
    ]);
  }

  const absolutionViewer = await absolutionViewerPromise;
  const showIndulgences = absolutionViewerOwnsProfile(absolutionViewer, profile.id);
  const indulgences =
    showIndulgences && absolutionViewer
      ? (await listAbsolutionRecordsForViewer(supabaseAdmin, absolutionViewer).catch(() => [])).map(
          certificateFromRecord
        )
      : [];

  // Lazy creation happens only for the authenticated owner's first visit. A
  // public visitor or an ADMIN viewing someone else never creates a heart and
  // never writes an award.
  if (isOwner) {
    await ensureHeart(supabaseAdmin, owner);
  }

  const { artwork, limits: limitsResult } = await loadHeartProfileData(
    supabaseAdmin,
    profileOwner.owner,
    isOwner
  );

  let heartSvg: string | null = null;

  if (artwork.summary.available) {
    try {
      const seed = deriveHeartSeed(owner.type, owner.id);
      const layout = getCachedLayout(seed);
      const summary = artwork.summary.summary;
      const latestFragmentIndex =
        artwork.latestFragmentIndex ??
        (summary.fragments > 0
          ? (heartFragmentFillOrder(layout)[summary.fragments - 1] ?? null)
          : null);

      const svgCacheKey = [
        seed,
        language,
        summary.fragments,
        latestFragmentIndex ?? 'none',
        artwork.filledIndices.join(','),
      ].join(':');
      heartSvg = getCachedHeartSvg(svgCacheKey, () =>
        renderHeartSvg(layout, {
          fragments: summary.fragments,
          filledIndices: artwork.filledIndices,
          latestFragmentIndex,
          ariaLabel: copy.heartAria(summary.fragments, summary.total),
          includePatterns: true,
          includeContour: true,
        })
      );
    } catch (error) {
      console.error(
        '[public-profile] heart artwork generation failed:',
        error instanceof Error ? error.message : 'unknown error'
      );
      heartSvg = null;
    }
  }

  const sections = resolveProfileSections({
    role: profile.role,
    hasFlow: flowItems.length > 0,
    hasTemple: isTelegramProfile || templeEvents.length > 0,
    hasChronicle: templeEvents.length > 0,
  });

  const displayName = profile.name || profile.username || decoded;
  const website = normalizeWebsite(profile.website);
  const basePath = `/you/${encodeURIComponent(
    isTelegramProfile && profile.telegramId
      ? `tg-${profile.telegramId}`
      : profile.username || decoded
  )}`;

  return (
    <HeartProfile
      displayName={displayName}
      username={profile.username}
      website={website}
      role={profile.role}
      avatarUrl={avatarUrl}
      language={language}
      basePath={basePath}
      isOwner={isOwner}
      isAdmin={isAdmin}
      sections={sections}
      heart={artwork}
      heartSvg={heartSvg}
      limits={limitsResult?.available ? limitsResult.limits : null}
      flowItems={flowItems}
      templeEvents={templeEvents}
      indulgences={indulgences}
      showIndulgences={showIndulgences}
    />
  );
}
