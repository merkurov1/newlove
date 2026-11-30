import Link from 'next/link';

import IndulgenceArchive from '@/components/absolution/IndulgenceArchive';
import type { AbsolutionCertificate } from '@/lib/absolution/certificate';
import type { HeartLimits } from '@/lib/heart/limits';
import type { HeartArtwork } from '@/lib/heart/limits.server';
import { localizedTemplePath } from '@/lib/i18n/config';
import { heartCopy, type HeartLanguage } from '@/lib/i18n/heart';
import { resolveProfileSections, type ProfileSection } from '@/lib/profile/sections';

import styles from './HeartProfile.module.css';

export type HeartProfileFlowItem = {
  id: string;
  title: string | null;
  slug: string | null;
  published_at: string | null;
};

export type HeartProfileTempleEvent = {
  id: string;
  event_type: string | null;
  message: string | null;
  created_at: string | null;
};

export type HeartProfileProps = {
  displayName: string;
  username: string | null;
  website: string | null;
  role: string | null;
  avatarUrl: string | null;
  language: HeartLanguage;
  basePath: string;
  isOwner: boolean;
  isAdmin: boolean;
  sections?: ProfileSection[];
  heart: HeartArtwork;
  heartSvg: string | null;
  limits: HeartLimits | null;
  flowItems: HeartProfileFlowItem[];
  templeEvents: HeartProfileTempleEvent[];
  indulgences?: AbsolutionCertificate[];
  showIndulgences?: boolean;
};

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const HEART_LANGUAGE_LINKS: HeartLanguage[] = ['en', 'ru', 'de', 'fr', 'es'];

function formatDate(value: string | null): string {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(date)
    .toUpperCase();
}

function templeLabel(eventType: string | null): string {
  switch ((eventType || '').toUpperCase()) {
    case 'VIGIL':
    case 'VIGIL_SPARK':
      return 'VIGIL';
    case 'CAST':
      return 'CAST';
    case 'ABSOLUTION':
      return 'ABSOLUTION';
    case 'ASH':
      return 'LET IT GO';
    case 'HEARTANDANGEL':
    case 'MEDITATION':
    case 'SILENCE':
      return 'CALM';
    case 'WHISPER':
      return 'WHISPER';
    case 'TRIBUTE':
      return 'TRIBUTE';
    default:
      return eventType ? eventType.toUpperCase() : 'ACTIVITY';
  }
}

function withLanguage(basePath: string, language: HeartLanguage): string {
  return `${basePath}?lang=${language}`;
}

export function HeartProfile({
  displayName,
  username,
  website,
  role,
  avatarUrl,
  language,
  basePath,
  isOwner,
  isAdmin,
  sections,
  heart,
  heartSvg,
  limits,
  flowItems,
  templeEvents,
  indulgences = [],
  showIndulgences = false,
}: HeartProfileProps) {
  const copy = heartCopy(language);
  const resolvedSections =
    sections ??
    resolveProfileSections({
      role,
      hasFlow: flowItems.length > 0,
      hasTemple: templeEvents.length > 0,
      hasChronicle: templeEvents.length > 0,
    });
  const enabled = new Set(
    resolvedSections.filter((section) => section.enabled).map((section) => section.key)
  );
  const summary = heart.summary.available ? heart.summary.summary : null;
  const fragments = summary?.fragments ?? 0;
  const total = summary?.total ?? 100;
  const progress = total > 0 ? Math.min(1, Math.max(0, fragments / total)) : 0;
  const ringValue = progress * RING_CIRCUMFERENCE;
  const stateLabel = summary
    ? summary.state === 'complete'
      ? copy.complete
      : summary.state === 'empty'
        ? copy.empty
        : copy.partial
    : copy.unavailable;
  const roleLabel = role?.trim() || null;
  const castLimit = limits?.cast ?? null;
  const castDisabled = castLimit ? !castLimit.available : false;
  const castLockedLabel = castLimit
    ? castLimit.reason === 'complete'
      ? copy.complete
      : castLimit.nextInDays
        ? copy.castLocked(castLimit.nextInDays)
        : castLimit.nextAt
          ? copy.castLockedAt(formatDate(castLimit.nextAt))
          : copy.castDoorNote
    : copy.castDoorNote;
  const vigilsPath = localizedTemplePath('vigil', language);
  const castPath = localizedTemplePath('cast', language);
  const templePath = localizedTemplePath('sanctuary', language);
  const visibleSections = resolvedSections.filter((section) => section.enabled);

  return (
    <div className={styles.page} data-profile-language={language}>
      <div className={styles.shell}>
        <div className={styles.topbar}>
          <Link href="/heartandangel/world" className={styles.back}>
            ← Back to World
          </Link>

          <nav className={styles.languages} aria-label={copy.language}>
            {HEART_LANGUAGE_LINKS.map((item) => (
              <Link
                key={item}
                href={withLanguage(basePath, item)}
                className={`${styles.languageLink} ${
                  item === language ? styles.languageCurrent : ''
                }`}
                aria-current={item === language ? 'true' : undefined}
                hrefLang={item}
              >
                {item.toUpperCase()}
              </Link>
            ))}
          </nav>
        </div>

        <div className={styles.layout}>
          <aside className={styles.rail} aria-label={copy.ownerView}>
            <section className={styles.identityCard}>
              <div className={styles.identityTop}>
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- profile avatar is an arbitrary Supabase/Telegram URL
                  <img src={avatarUrl} alt="" className={styles.avatar} />
                ) : (
                  <div className={styles.avatarFallback} aria-hidden="true">
                    {(displayName || '?').slice(0, 1).toUpperCase()}
                  </div>
                )}

                <div>
                  <div className={styles.eyebrow}>
                    {isOwner ? copy.ownerProfile : copy.publicProfile}
                  </div>
                  <h1 className={styles.name}>{displayName}</h1>
                  {username && <div className={styles.handle}>@{username}</div>}
                  {website && (
                    <a
                      href={website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.website}
                    >
                      {website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                    </a>
                  )}
                </div>
              </div>

              <div className={styles.chips}>
                {roleLabel && (
                  <span className={`${styles.chip} ${styles.chipRole}`}>
                    {copy.role}: {roleLabel}
                  </span>
                )}
                {isAdmin && roleLabel?.toUpperCase() !== 'ADMIN' && (
                  <span className={`${styles.chip} ${styles.chipRole}`}>ADMIN</span>
                )}
                <span className={`${styles.chip} ${styles.chipQuiet}`}>
                  {isOwner ? copy.ownerView : copy.visitorView}
                </span>
                {visibleSections.map((section) => (
                  <span
                    key={section.key}
                    className={styles.chip}
                    data-profile-section={section.key}
                  >
                    {copy.sectionLabels[section.key]}
                  </span>
                ))}
              </div>
            </section>

            <section className={styles.ringCard} aria-label={copy.heart}>
              <svg
                viewBox="0 0 120 120"
                className={styles.ring}
                role="img"
                aria-label={copy.heartAria(fragments, total)}
                data-ring-progress={progress.toFixed(4)}
              >
                <circle className={styles.ringTrack} cx="60" cy="60" r={RING_RADIUS} />
                <circle
                  className={styles.ringValue}
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  strokeDasharray={`${ringValue} ${RING_CIRCUMFERENCE}`}
                />
                <text className={styles.ringText} x="60" y="58">
                  {fragments}
                </text>
                <text className={styles.ringCaption} x="60" y="76">
                  / {total}
                </text>
              </svg>
              <div className={styles.ringMeta}>
                <div className={styles.ringTitle}>{copy.heart}</div>
                <div className={styles.ringNote}>{stateLabel}</div>
                {limits && (
                  <div className={styles.ringNote}>
                    {copy.dailyRemaining(limits.daily.remaining, limits.daily.max)}
                  </div>
                )}
              </div>
            </section>

            <section className={styles.controlsCard}>
              <div className={styles.controlsTitle}>
                {isOwner ? copy.ownerControls : copy.publicProfile}
              </div>
              <div className={styles.controlsRow}>
                {isOwner ? (
                  <>
                    <Link href="/profile" className={styles.controlLink}>
                      {copy.editProfile}
                    </Link>
                    <span className={`${styles.chip} ${styles.chipQuiet}`}>{copy.readOnly}</span>
                  </>
                ) : (
                  <span className={`${styles.chip} ${styles.chipQuiet}`}>{copy.readOnly}</span>
                )}
              </div>
            </section>
          </aside>

          <main className={styles.main}>
            <section
              className={styles.heartCard}
              aria-labelledby="profile-heart-title"
              data-heart-state={summary?.state ?? 'unavailable'}
              data-heart-fragments={summary?.fragments ?? 0}
            >
              <div className={styles.heartArt}>
                {heartSvg ? (
                  <div dangerouslySetInnerHTML={{ __html: heartSvg }} />
                ) : (
                  <div className={styles.unavailable}>{copy.unavailable}</div>
                )}
              </div>

              <div className={styles.heartMeta}>
                <div id="profile-heart-title" className={styles.heartCount}>
                  {summary ? (
                    <>
                      {fragments}
                      <small> / {total}</small>
                    </>
                  ) : (
                    '—'
                  )}
                </div>
                <div className={styles.heartState}>{stateLabel}</div>
                <div className={styles.heartLatest}>
                  {copy.fragments(fragments, total)}
                  {heart.latestFragmentIndex !== null && summary ? (
                    <>
                      <br />
                      {copy.latestFragment} #{heart.latestFragmentIndex + 1}
                    </>
                  ) : null}
                </div>
              </div>
            </section>

            {enabled.has('doors') && (
              <section aria-labelledby="profile-doors-title" data-profile-section="doors">
                <h2 id="profile-doors-title" className={styles.sectionTitle}>
                  <span>{copy.doors}</span>
                </h2>
                <div className={styles.doors}>
                  <Link href={vigilsPath} className={styles.doorCard}>
                    <span className={styles.doorLabel}>Vigil</span>
                    <span className={styles.doorTitle}>{copy.vigilDoor}</span>
                    <span className={styles.doorNote}>{copy.vigilDoorNote}</span>
                  </Link>

                  {castDisabled ? (
                    <span
                      className={`${styles.doorCard} ${styles.doorDisabled}`}
                      aria-disabled="true"
                      data-cast-disabled="true"
                    >
                      <span className={styles.doorLabel}>Cast</span>
                      <span className={styles.doorTitle}>{copy.castDoor}</span>
                      <span className={styles.locked}>{castLockedLabel}</span>
                    </span>
                  ) : (
                    <Link href={castPath} className={styles.doorCard}>
                      <span className={styles.doorLabel}>Cast</span>
                      <span className={styles.doorTitle}>{copy.castDoor}</span>
                      <span className={styles.doorNote}>{copy.castDoorNote}</span>
                    </Link>
                  )}
                </div>
              </section>
            )}

            {enabled.has('temple') && (
              <section data-profile-section="temple">
                <Link href={templePath} className={`${styles.doorCard} ${styles.flowCard}`}>
                  <span className={styles.doorLabel}>{copy.temple}</span>
                  <span className={styles.doorTitle}>{copy.temple}</span>
                  <span className={styles.doorNote}>{copy.templeNote}</span>
                </Link>
              </section>
            )}

            {enabled.has('flow') && (
              <section className={styles.flowCard} data-profile-section="flow">
                <h2 className={styles.sectionTitle}>
                  <span>{copy.flow}</span>
                </h2>

                {flowItems.length > 0 ? (
                  flowItems.map((item) => (
                    <Link
                      key={item.id}
                      href={item.slug ? `/flow/${item.slug}` : '/flow'}
                      className={`${styles.entry} ${styles.link}`}
                    >
                      <time dateTime={item.published_at || undefined} className={styles.entryDate}>
                        {formatDate(item.published_at)}
                      </time>
                      <span className={`${styles.entryBody} ${styles.entryTitle}`}>
                        {item.title || 'Untitled'}
                      </span>
                    </Link>
                  ))
                ) : (
                  <p className={styles.empty}>{copy.flowEmpty}</p>
                )}
              </section>
            )}

            {enabled.has('chronicle') && (
              <section className={styles.chronicleCard} data-profile-section="chronicle">
                <h2 className={styles.sectionTitle}>
                  <span>{copy.chronicle}</span>
                </h2>

                {templeEvents.length > 0 ? (
                  templeEvents.map((event) => (
                    <div key={event.id} className={styles.entry}>
                      <time dateTime={event.created_at || undefined} className={styles.entryDate}>
                        {formatDate(event.created_at)}
                      </time>
                      <div className={styles.entryBody}>
                        <span className={styles.entryLabel}>{templeLabel(event.event_type)}</span>
                        {event.message && <span> {event.message}</span>}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className={styles.empty}>{copy.chronicleEmpty}</p>
                )}
              </section>
            )}

            {showIndulgences && (
              <section data-profile-section="indulgences">
                <IndulgenceArchive indulgences={indulgences} />
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export default HeartProfile;
