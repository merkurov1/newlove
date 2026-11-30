import { headers } from 'next/headers';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import ProfileForm from '@/components/profile/ProfileForm';
import SubscriptionToggle from '@/components/profile/SubscriptionToggle';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { resolveTempleIdentity } from '@/lib/temple/identity';
import { readTelegramBrowserProfile } from '@/lib/tg/browserEntry.server';
import { ensureHeart } from '@/lib/heart/fragments.server';
import { loadHeartArtwork, loadHeartLimits } from '@/lib/heart/limits.server';
import { UserCircle, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Profile Settings | Anton Merkurov',
  description: 'Manage your public profile and account preferences.',
  robots: { index: false, follow: false },
};

function TelegramProfileSettings({
  telegramId,
  displayName,
  username,
}: {
  telegramId: string;
  displayName: string;
  username: string | null;
}) {
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#111111] font-sans selection:bg-black selection:text-white pt-36 md:pt-44 pb-24 px-6 relative overflow-x-hidden">
      <div className="max-w-2xl mx-auto space-y-8">
        <div className="border-b border-zinc-200/80 pb-6 space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/70 border border-zinc-200/80 text-zinc-700 font-mono text-[10px] uppercase tracking-[0.2em] shadow-sm backdrop-blur-md">
            <UserCircle size={14} />
            <span>Telegram profile</span>
          </div>
          <h1 className="text-3xl lg:text-4xl font-serif font-medium text-[#111111] tracking-tight">
            Your Profile
          </h1>
          <p className="text-zinc-600 text-sm font-serif leading-relaxed">
            You are signed in through Telegram. No Google account or separate registration is
            required.
          </p>
        </div>

        <div className="p-8 rounded-3xl bg-white/80 backdrop-blur-2xl border border-zinc-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.04)] space-y-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Display name
            </div>
            <div className="mt-2 font-serif text-2xl text-zinc-900">{displayName}</div>
          </div>

          {username && (
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                Telegram username
              </div>
              <div className="mt-2 font-mono text-sm text-zinc-700">@{username}</div>
            </div>
          )}

          <p className="font-serif text-sm leading-relaxed text-zinc-600">
            Your public profile is available at the address below. The Telegram username is display
            metadata maintained by the bot; your stable profile key is the numeric Telegram id.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href={`/you/tg-${telegramId}`}
              className="inline-flex items-center justify-center rounded-full bg-stone-900 px-5 py-3 font-mono text-[10px] uppercase tracking-[0.18em] text-stone-100 transition-colors hover:bg-stone-700"
            >
              View public profile
            </Link>
            <Link
              href="/temple"
              className="inline-flex items-center justify-center rounded-full border border-stone-300 px-5 py-3 font-mono text-[10px] uppercase tracking-[0.18em] text-stone-700 transition-colors hover:border-stone-900 hover:text-stone-900"
            >
              Enter Temple
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function ProfilePage() {
  const supabase = await createClient();

  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser?.id) {
    let telegramSettings: {
      telegramId: string;
      displayName: string;
      username: string | null;
    } | null = null;

    try {
      const requestHeaders = await headers();
      const request = new Request('http://localhost/profile', {
        headers: { cookie: requestHeaders.get('cookie') || '' },
      });
      const supabaseAdmin = getServerSupabaseClient({ useServiceRole: true });
      const identity = await resolveTempleIdentity(request, supabaseAdmin);

      if (identity?.source === 'telegram') {
        const telegram = await readTelegramBrowserProfile(supabaseAdmin, identity.userId);

        telegramSettings = {
          telegramId: identity.userId,
          displayName: telegram?.displayName || identity.displayName,
          username: telegram?.username ?? null,
        };
      }
    } catch (error) {
      console.error(
        '[profile] Telegram session lookup failed:',
        error instanceof Error ? error.message : 'unknown error'
      );
    }

    if (telegramSettings) {
      return <TelegramProfileSettings {...telegramSettings} />;
    }

    const { default: ProfileGuest } = await import('@/components/profile/ProfileGuest');
    return <ProfileGuest />;
  }

  const { data: userData } = await supabase
    .from('users')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  const profile = userData || {
    id: authUser.id,
    email: authUser.email,
    name: authUser.user_metadata?.name || '',
    username: null,
    bio: null,
    website: null,
    is_subscribed: false,
  };

  const admin = getServerSupabaseClient({ useServiceRole: true });
  const heartOwner = {
    type: 'supabase' as const,
    id: authUser.id,
    supabaseUserId: authUser.id,
  };

  // The owner's settings visit is also a lazy-creation point: the first visit
  // creates the empty heart row, never an award.
  await ensureHeart(admin, heartOwner);
  const [heartArtwork, heartLimits] = await Promise.all([
    loadHeartArtwork(admin, heartOwner),
    loadHeartLimits(admin, heartOwner),
  ]);
  const heartSummary = heartArtwork.summary.available ? heartArtwork.summary.summary : null;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#111111] font-sans selection:bg-black selection:text-white pt-36 md:pt-44 pb-24 px-6 relative overflow-x-hidden">
      <div className="max-w-2xl mx-auto space-y-8">
        {/* Page Header */}
        <div className="border-b border-zinc-200/80 pb-6 space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/70 border border-zinc-200/80 text-zinc-700 font-mono text-[10px] uppercase tracking-[0.2em] shadow-sm backdrop-blur-md">
            <UserCircle size={14} />
            <span>Account Management</span>
          </div>
          <h1 className="text-3xl lg:text-4xl font-serif font-medium text-[#111111] tracking-tight">
            Your Profile
          </h1>
          <p className="text-zinc-600 text-sm font-serif leading-relaxed">
            Manage your public identity, archetype settings, and digital preferences across the
            ecosystem.
          </p>
        </div>

        {/* Read-only heart progress. Fragments are server-awarded only. */}
        <div className="p-6 rounded-3xl bg-white/75 backdrop-blur-2xl border border-zinc-200/80 shadow-[0_16px_40px_rgba(0,0,0,0.03)] space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Heart
            </div>
            {profile?.username && (
              <Link
                href={`/you/${encodeURIComponent(profile.username)}`}
                className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500 transition-colors hover:text-zinc-900"
              >
                View public profile →
              </Link>
            )}
          </div>

          {heartSummary ? (
            <>
              <div className="font-serif text-3xl text-zinc-900">
                {heartSummary.fragments}
                <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                  of {heartSummary.total} fragments
                </span>
              </div>
              <p className="font-serif text-sm text-zinc-600">
                {heartSummary.state === 'complete'
                  ? 'Your heart is complete.'
                  : heartSummary.state === 'empty'
                    ? 'Your heart is waiting for its first fragment.'
                    : 'Your heart is gathering fragments.'}
              </p>
              {heartLimits.available && (
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                  {heartLimits.limits.daily.remaining} of {heartLimits.limits.daily.max} fragments
                  left today
                  {heartLimits.limits.cast.nextInDays
                    ? ` · Cast opens in ${heartLimits.limits.cast.nextInDays} days`
                    : ''}
                </p>
              )}
            </>
          ) : (
            <p className="font-serif text-sm text-zinc-600">
              Heart progress is temporarily unavailable.
            </p>
          )}
        </div>

        {/* Main Content Sections */}
        <div className="space-y-6">
          {/* Subscription / Status Card */}
          <div className="p-6 rounded-3xl bg-white/75 backdrop-blur-2xl border border-zinc-200/80 shadow-[0_16px_40px_rgba(0,0,0,0.03)] space-y-3">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              <Sparkles size={14} className="text-amber-600" />
              <span>Ecosystem Status</span>
            </div>
            <SubscriptionToggle initialSubscribed={profile?.is_subscribed || false} />
          </div>

          {/* Profile Form Card */}
          <div className="p-8 rounded-3xl bg-white/80 backdrop-blur-2xl border border-zinc-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.04)] space-y-6">
            <ProfileForm user={profile} />
          </div>
        </div>
      </div>
    </div>
  );
}
