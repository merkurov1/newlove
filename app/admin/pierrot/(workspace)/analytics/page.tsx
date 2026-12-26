import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { unstable_cache } from 'next/cache';

import { requireAdmin, getServerSupabaseClient } from '@/lib/serverAuth';
import { analyticsEncryptionKeySource } from '@/lib/analytics/website/tokenCrypto';
import {
  WEBSITE_ANALYTICS_MEASUREMENT_ID,
  getAnalyticsTimezone,
  getGoogleOAuthConfig,
  getUmamiConfig,
} from '@/lib/analytics/website/config';
import { loadSourceHealth } from '@/lib/analytics/website/dataset';
import {
  EXPECTED_GA4_PROPERTY_ID,
  EXPECTED_GSC_PROPERTY,
  GA4_MINIMUM_ROLE,
  GSC_MINIMUM_ROLE,
  redactGoogleSecrets,
} from '@/lib/analytics/website/googleAccess';
import { loadWebsiteDashboard } from '@/lib/analytics/website/dashboard';
import { normalizeWebsiteDashboard } from '@/lib/analytics/website/dashboardContract';
import { loadYouTubeConnectionState } from '@/lib/youtube/connection';
import { getYouTubeChannelId, getYouTubeDataApiKey } from '@/lib/youtube/config';
import {
  FACEBOOK_OAUTH_PENDING_COOKIE,
  getFacebookOAuthConfig,
  openFacebookPendingSelection,
} from '@/lib/meta/facebookOAuth';
import {
  emptyFacebookConnectionState,
  loadFacebookConnectionState,
} from '@/lib/meta/facebookConnection';
import type { ProviderHealth } from '@/lib/analytics/website/types';
import Sparkline from '@/components/pierrot/workspace/Sparkline';
import SearchConsoleMonitor from '@/components/analytics/SearchConsoleMonitor';
import FacebookConnectionCard from '@/components/analytics/FacebookConnectionCard';

import './analytics.css';

export const dynamic = 'force-dynamic';

const loadDashboardCached = unstable_cache(
  async (days: number) => loadWebsiteDashboard({ days: days as 7 | 30 | 90 }),
  // v2 matches the dashboard schema; v1 snapshots are never read as current.
  ['website-analytics-dashboard-v2'],
  { revalidate: 60 }
);

export const metadata: Metadata = {
  title: 'ANALYTICS',
};

type SearchParams = Record<string, string | string[] | undefined>;

function one(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value);
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: getAnalyticsTimezone(),
  }).format(date);
}

function statusLabel(source: ProviderHealth): string {
  if (source.status === 'connected') {
    return source.lastSyncStatus === 'partial' ? 'подключён · частично' : 'подключён';
  }
  if (source.status === 'error') return 'ошибка';
  if (source.status === 'needs_reauthorization') return 'нужно разрешение';
  if (source.status === 'not_configured') return 'не настроен';
  if (source.status === 'disabled') return 'отключён';
  return 'не подключён';
}

function tone(source: ProviderHealth): string {
  if (source.status === 'connected' && source.lastSyncStatus === 'partial') return 'attention';
  if (source.status === 'connected') return 'growth';
  if (source.status === 'error' || source.status === 'needs_reauthorization') return 'attention';
  return 'missing';
}

const ERROR_EXPLANATIONS: Record<string, string> = {
  unauthorized: 'Google-доступ истёк или отозван. Нужно заново подключить Google.',
  invalid_grant:
    'Google больше не принимает сохранённый refresh token: grant отозван или истёк. Нужна повторная авторизация. Это не ошибка роли на GA4 property или Search Console site.',
  insufficient_permissions:
    'Google-аккаунт авторизован, но у него нет нужной роли на resource (GA4 property или Search Console property) либо в grant не выдан read-only scope. Права на resource выдаёт владелец; scopes не ослабляются.',
  api_not_enabled: 'Нужный Google API не включён в Google Cloud Console для этого проекта.',
  resource_not_found:
    'Указанный ресурс не найден или не виден подключённому Google-аккаунту. Проверьте выбранный account и property.',
  account_mismatch:
    'GA4 Property принадлежит другому Account ID или подключён не тот Google-аккаунт. Account ID и Property ID — разные ресурсы.',
  measurement_id_mismatch:
    'У GA4 Property нет web data stream с ожидаемым Measurement ID. Property ID, Account ID и Measurement ID не взаимозаменяемы.',
  invalid_property_id:
    'В external_id сохранён не числовой GA4 Property ID. Нужен ID property, а не Measurement ID или Account ID.',
  invalid_site_url:
    'В external_id сохранён не URL ресурса Search Console. Нужен точный site URL из sites.list.',
  discovery_empty:
    'Google вернул пустой список ресурсов для этого аккаунта. Проверьте, что подключён правильный Google-аккаунт и ему выданы права.',
  network_error: 'Не удалось связаться с Google API. Повторите попытку позже.',
  timeout: 'Google API не ответил вовремя. Повторите попытку позже.',
  rate_limited: 'Google временно ограничил частоту запросов. Повторите позже.',
  upstream_error: 'Временная ошибка на стороне Google.',
  redirect_uri_mismatch: 'Redirect URI не зарегистрирован в Google Cloud Console.',
  invalid_client: 'OAuth client отклонён Google. Проверьте GOOGLE_CLIENT_ID/SECRET.',
  needs_reauthorization: 'Сохранённый Google-доступ непригоден. Нужна повторная авторизация.',
  ga4_property_discovery_failed:
    'Обнаружение GA4 не удалось. Нажмите «Повторить обнаружение»; если ошибка останется, проверьте Analytics Admin API.',
  gsc_site_discovery_failed:
    'Обнаружение Search Console не удалось. Нажмите «Повторить обнаружение»; если ошибка останется, проверьте Search Console API.',
};

function explainError(code: string | null, message?: string | null): string | null {
  const safeMessage = redactGoogleSecrets(message);
  if (!code) return safeMessage || null;
  const label = ERROR_EXPLANATIONS[code];
  if (label && safeMessage && !safeMessage.includes(label)) return `${label} ${safeMessage}`;
  return label || safeMessage || code;
}

function discoveryBanner(
  params: SearchParams
): { tone: 'ok' | 'warn' | 'bad'; text: string } | null {
  const discovery = one(params, 'discovery');
  if (!discovery) return null;

  if (discovery === 'error') {
    const reason = one(params, 'reason') || 'discovery_failed';
    return {
      tone: 'bad',
      text: `Повторное обнаружение не выполнено: ${explainError(reason) || reason}`,
    };
  }

  const rows = discovery
    .split(',')
    .map((entry) => {
      const [provider, status] = entry.split(':');
      const label = provider === 'search_console' ? 'GSC' : 'GA4';
      return `${label}: ${status || 'unknown'}`;
    })
    .join(' · ');

  const allConnected = discovery.split(',').every((entry) => entry.endsWith(':connected'));

  return {
    tone: allConnected ? 'ok' : 'warn',
    text: `Повторное обнаружение завершено: ${rows}. Повторная авторизация не потребовалась.`,
  };
}

function facebookBanner(
  params: SearchParams
): { tone: 'ok' | 'warn' | 'bad'; text: string } | null {
  const facebook = one(params, 'facebook');
  if (!facebook) return null;

  if (facebook === 'connected') {
    return {
      tone: 'ok',
      text: 'Facebook Page подключён. Page Access Token сохранён на сервере в зашифрованном виде; Flow crosspost использует его автоматически.',
    };
  }

  if (facebook === 'select') {
    return {
      tone: 'warn',
      text: 'Meta вернула несколько Pages. Выберите Page, чтобы сохранить новый Page Access Token. Если подключение уже было, текущая Page продолжает работать до сохранения нового выбора.',
    };
  }

  if (facebook === 'disconnected') {
    return {
      tone: 'warn',
      text: 'Facebook Page отключён. Сохранённый Page Access Token удалён; уже опубликованные записи Flow не изменены.',
    };
  }

  if (facebook === 'cancelled') {
    return {
      tone: 'warn',
      text: 'Выбор Page отменён. Сохранённое подключение Facebook не изменено.',
    };
  }

  if (facebook !== 'error') return null;

  const reason = one(params, 'reason') || 'unknown';
  const missing = one(params, 'missing');
  const config = getFacebookOAuthConfig();

  switch (reason) {
    case 'not_configured':
      return {
        tone: 'bad',
        text: `Meta App не настроено. Задайте ${
          missing || 'META_FACEBOOK_APP_ID и META_FACEBOOK_APP_SECRET'
        }. Redirect URI для Meta Developer Console: ${config.redirectUri}`,
      };
    case 'invalid_state':
    case 'expired_state':
      return {
        tone: 'bad',
        text: 'OAuth state недействителен или истёк. Начните подключение Facebook заново из этой страницы.',
      };
    case 'user_denied':
      return {
        tone: 'warn',
        text: 'Доступ к Facebook Page не подтверждён. Сохранённое подключение не изменено.',
      };
    case 'missing_code':
      return {
        tone: 'bad',
        text: 'Meta не вернула authorization code. Повторите подключение; успешное состояние не выставляется.',
      };
    case 'missing_permissions':
      return {
        tone: 'bad',
        text: `Meta не выдала обязательные права: ${
          missing || 'pages_show_list, pages_read_engagement, pages_manage_posts'
        }. Проверьте согласие и доступность прав в Meta Developer Console.`,
      };
    case 'permissions_unavailable':
      return {
        tone: 'bad',
        text: 'Не удалось проверить права Meta. Подключение не сохранено; повторите попытку позже.',
      };
    case 'no_pages':
      return {
        tone: 'bad',
        text: 'Meta не вернула ни одной Page с Page Access Token. Убедитесь, что подключённый Facebook-аккаунт является администратором Page и что выдано pages_show_list.',
      };
    case 'page_discovery_failed':
      return {
        tone: 'bad',
        text: 'Не удалось получить список Facebook Pages. Проверьте права pages_show_list и повторите попытку.',
      };
    case 'page_permission_missing':
      return {
        tone: 'bad',
        text: 'У выбранной Page нет роли, разрешающей публикацию. Нужна роль с CREATE_CONTENT или MANAGE; права автоматически не выдаются.',
      };
    case 'page_not_found':
      return {
        tone: 'bad',
        text: 'Выбранная Page больше не доступна этому подключению. Переподключите Facebook и выберите Page заново.',
      };
    case 'invalid_page':
      return {
        tone: 'bad',
        text: 'Page ID неверен. Выберите Page из списка или введите числовой Page ID.',
      };
    case 'pending_expired':
      return {
        tone: 'bad',
        text: 'Окно выбора Page истекло. Начните подключение Facebook заново.',
      };
    case 'storage_failed':
      return {
        tone: 'bad',
        text: 'Токен получен, но зашифрованное сохранение не удалось. Успешное подключение не выставляется; проверьте ANALYTICS_TOKEN_ENCRYPTION_KEY и доступ к Supabase.',
      };
    case 'redirect_uri_mismatch':
      return {
        tone: 'bad',
        text: `Meta отклонила callback: redirect URI не зарегистрирован. Добавьте ${config.redirectUri} в Valid OAuth Redirect URIs приложения Meta.`,
      };
    case 'invalid_client':
      return {
        tone: 'bad',
        text: 'Meta отклонила client. Проверьте META_FACEBOOK_APP_ID и META_FACEBOOK_APP_SECRET.',
      };
    case 'needs_reauthorization':
    case 'token_invalid':
    case 'token_expired':
      return {
        tone: 'bad',
        text: 'Facebook Page Access Token отозван или истёк. Нажмите «Переподключить Facebook» и подтвердите доступ заново.',
      };
    case 'manual_token_invalid':
      return {
        tone: 'bad',
        text: 'Ручной токен не принят: проверьте числовой Page ID и что вставлен именно Page Access Token целиком.',
      };
    case 'manual_token_not_page':
      return {
        tone: 'bad',
        text: 'Токен принадлежит не этой Page (или это user token). Нужен Page Access Token самой Page из Graph API Explorer.',
      };
    case 'manual_token_unverified':
      return {
        tone: 'bad',
        text: 'Meta не подтвердила токен. Проверьте права pages_manage_posts и повторите.',
      };
    case 'rate_limited':
      return {
        tone: 'warn',
        text: 'Meta временно ограничила запросы. Повторите подключение позже.',
      };
    case 'timeout':
    case 'network_error':
      return {
        tone: 'warn',
        text: 'Не удалось связаться с Meta. Подключение не сохранено; повторите попытку.',
      };
    default:
      return {
        tone: 'bad',
        text: 'Подключение Facebook завершилось ошибкой. Токены и коды не раскрываются; проверьте настройки Meta App и повторите попытку.',
      };
  }
}

function banner(params: SearchParams): { tone: 'ok' | 'warn' | 'bad'; text: string } | null {
  const connect = one(params, 'connect');
  const sync = one(params, 'sync');
  const disconnected = one(params, 'disconnected');
  const discovery = discoveryBanner(params);
  const facebook = facebookBanner(params);

  if (discovery) return discovery;
  if (facebook) return facebook;

  if (connect === 'success') {
    return {
      tone: 'ok',
      text: 'Google-доступ получен. GA4, Search Console и общий YouTube-канал Pierrot + UNFRAMED настроены только на чтение.',
    };
  }
  if (connect === 'partial' || connect === 'error') {
    const reason = one(params, 'reason');
    const ga = one(params, 'ga');
    const gsc = one(params, 'gsc');
    const yt = one(params, 'yt');

    if (reason === 'redirect_uri_mismatch') {
      return {
        tone: 'bad',
        text: `Google отклонил callback: redirect URI не зарегистрирован. Добавьте ${getGoogleOAuthConfig().redirectUri} в Authorized redirect URIs того же OAuth 2.0 Client ID, который используется Supabase Auth. Без этого получить refresh token невозможно.`,
      };
    }

    if (reason === 'no_refresh_token') {
      return {
        tone: 'bad',
        text: 'Google не вернул refresh token. Повторите подключение и подтвердите доступ; при повторном согласии Google должен выдать offline-доступ.',
      };
    }

    if (reason === 'oauth_configuration_error' || reason === 'invalid_client') {
      return {
        tone: 'bad',
        text: 'Google отклонил OAuth-запрос. Проверьте OAuth consent screen, список test users (если приложение в Testing), включённые GA4 Data API и Search Console API, а также корректность GOOGLE_CLIENT_ID/SECRET.',
      };
    }

    const detail =
      explainError(reason ?? null) ||
      [ga && `GA4: ${ga}`, gsc && `GSC: ${gsc}`, yt && `YouTube: ${yt}`]
        .filter(Boolean)
        .join(' · ');

    return {
      tone: ga === 'connected' || gsc === 'connected' || yt === 'connected' ? 'warn' : 'bad',
      text: detail
        ? `Подключение завершилось не полностью: ${detail}. Источники можно подключить отдельно.`
        : 'Подключение завершилось не полностью. Проверьте разрешения и повторите.',
    };
  }
  if (sync) {
    const entries = sync
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const notCompleted = entries.filter((entry) => !entry.endsWith(':completed'));

    if (notCompleted.length > 0) {
      const summary = notCompleted.join(' · ').replace(/,/g, ' · ');
      return {
        tone: 'warn',
        text: `Синхронизация завершилась не полностью: ${summary}. Причина и действие владельца указаны в карточке источника ниже. Токены не показываются.`,
      };
    }

    return { tone: 'ok', text: `Синхронизация завершена: ${sync.replace(/,/g, ' · ')}.` };
  }
  if (disconnected) {
    const google =
      disconnected === 'google_analytics' ||
      disconnected === 'search_console' ||
      disconnected === 'youtube';

    return {
      tone: 'warn',
      text: google
        ? 'Google-разрешение отозвано, сохранённые токены удалены. Google Analytics, Search Console и общий YouTube-канал отключены вместе, потому что используют один grant.'
        : 'Источник Umami отключён. Сохранённые данные не удалены.',
    };
  }

  return null;
}

function metaRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function metaList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.map(metaRecord).filter((entry): entry is Record<string, unknown> => Boolean(entry))
    : [];
}

function SourceCard({
  source,
  provider,
}: {
  source: ProviderHealth;
  provider: 'google_analytics' | 'search_console' | 'umami' | 'bluesky';
}) {
  const connectHref =
    provider === 'bluesky' ? null : `/api/admin/analytics/connect?provider=${provider}`;
  const external = metaRecord(source.externalMeta);
  const discovery = metaRecord(external?.discovery);
  const properties = metaList(external?.discovered_properties);
  const sites = metaList(external?.discovered_sites);
  const scopes = source.scopes;
  const googleProvider = provider === 'google_analytics' || provider === 'search_console';
  const canRetryDiscovery =
    googleProvider &&
    source.status !== 'not_connected' &&
    source.status !== 'not_configured' &&
    source.status !== 'disabled';
  const propertyId =
    typeof external?.property_id === 'string' ? external.property_id : source.externalId;
  const accountId = typeof external?.account_id === 'string' ? external.account_id : null;
  const measurementId =
    typeof external?.matched_measurement_id === 'string' ? external.matched_measurement_id : null;
  const permissionLevel =
    typeof external?.permission_level === 'string' ? external.permission_level : null;
  const googleAccountEmail =
    typeof external?.google_account_email === 'string' ? external.google_account_email : null;
  const gscProperty =
    typeof external?.site_url === 'string'
      ? external.site_url
      : typeof external?.selected_site_url === 'string'
        ? external.selected_site_url
        : provider === 'search_console'
          ? source.externalId
          : null;
  const lastDiscoverySuccess =
    typeof discovery?.last_success_at === 'string' ? discovery.last_success_at : null;

  return (
    <article className="pw-analytics-card">
      <div className="pw-analytics-card-head">
        <div>
          <span className={`pw-dot pw-dot-${tone(source)}`} aria-hidden="true" />
          <h2>{source.label}</h2>
        </div>
        <span className="pw-analytics-badge">{statusLabel(source)}</span>
      </div>

      <p className="pw-analytics-id">
        {source.accountLabel || source.externalId || 'Источник не выбран'}
      </p>

      <dl className="pw-analytics-facts">
        <div>
          <dt>Последняя проверка</dt>
          <dd>{formatDate(source.lastCheckedAt)}</dd>
        </div>
        <div>
          <dt>Успешная проверка</dt>
          <dd>{formatDate(lastDiscoverySuccess)}</dd>
        </div>
        <div>
          <dt>Последняя синхронизация</dt>
          <dd>{formatDate(source.lastSyncAt)}</dd>
        </div>
        <div>
          <dt>Успешная синхронизация</dt>
          <dd>{formatDate(source.lastSuccessAt)}</dd>
        </div>
        <div>
          <dt>Данные доступны за</dt>
          <dd>
            {source.dataFrom && source.dataTo ? `${source.dataFrom} — ${source.dataTo}` : '—'}
          </dd>
        </div>
        {googleProvider && (
          <div>
            <dt>Google account</dt>
            <dd>{googleAccountEmail || 'не сохранён — переподключите Google'}</dd>
          </div>
        )}
        {provider === 'google_analytics' && accountId && (
          <div>
            <dt>GA4 account ID</dt>
            <dd>{accountId}</dd>
          </div>
        )}
        {provider === 'google_analytics' && propertyId && (
          <div>
            <dt>GA4 property</dt>
            <dd>
              {propertyId}
              {measurementId ? ` · ${measurementId}` : ''}
            </dd>
          </div>
        )}
        {provider === 'search_console' && gscProperty && (
          <div>
            <dt>Search Console property</dt>
            <dd>{gscProperty}</dd>
          </div>
        )}
        {provider === 'search_console' && permissionLevel && (
          <div>
            <dt>Уровень доступа</dt>
            <dd>{permissionLevel}</dd>
          </div>
        )}
        {googleProvider && source.minimumRole && (
          <div>
            <dt>Минимальная роль</dt>
            <dd>{source.minimumRole}</dd>
          </div>
        )}
      </dl>

      <p className="pw-analytics-hint">
        OAuth scopes:{' '}
        {scopes.length
          ? scopes.map((scope) => scope.replace('https://www.googleapis.com/auth/', '')).join(', ')
          : '—'}
      </p>

      {provider === 'google_analytics' && properties.length > 0 && (
        <details className="pw-analytics-details">
          <summary>Найденные GA4 properties: {properties.length}</summary>
          <ul>
            {properties.map((property) => (
              <li key={String(property.property_id)}>
                {String(property.display_name || property.property_id)}
                {property.account_name ? ` · ${String(property.account_name)}` : ''}
                {Array.isArray(property.measurement_ids) && property.measurement_ids.length
                  ? ` · ${property.measurement_ids.join(', ')}`
                  : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      {provider === 'search_console' && sites.length > 0 && (
        <details className="pw-analytics-details">
          <summary>Найденные Search Console sites: {sites.length}</summary>
          <ul>
            {sites.map((site) => (
              <li key={String(site.site_url)}>
                {String(site.site_url)}
                {site.permission_level ? ` · ${String(site.permission_level)}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      {source.actionRequired && (
        <p className="pw-analytics-action">
          <strong>Действие владельца.</strong> {redactGoogleSecrets(source.actionRequired)}
        </p>
      )}

      {source.lastErrorCode && (
        <p className="pw-analytics-error">
          {explainError(source.lastErrorCode, source.lastErrorMessage)}
        </p>
      )}

      {source.lastErrorCode && source.lastErrorMessage && (
        <p className="pw-analytics-hint">
          Код: {source.lastErrorCode}
          {typeof discovery?.http_status === 'number' ? ` · HTTP ${discovery.http_status}` : ''}
          {typeof discovery?.google_error_code === 'string'
            ? ` · Google: ${discovery.google_error_code}`
            : ''}
          {typeof discovery?.stage === 'string' ? ` · этап: ${discovery.stage}` : ''}
        </p>
      )}

      <div className="pw-analytics-card-actions">
        {provider === 'umami' || provider === 'bluesky' ? (
          <span className="pw-analytics-hint">
            {provider === 'bluesky'
              ? 'Настраивается через BLUESKY_IDENTIFIER / BLUESKY_PASSWORD; синхронизация — кнопкой ниже.'
              : 'Настраивается переменными окружения; синхронизация — кнопкой ниже.'}
          </span>
        ) : source.connected && connectHref ? (
          <>
            {googleProvider && (
              <form action="/api/admin/analytics/sync" method="post">
                <input type="hidden" name="provider" value={provider} />
                <input type="hidden" name="mode" value="manual" />
                <input type="hidden" name="days" value="30" />
                <button className="pw-analytics-button" type="submit">
                  Повторить синхронизацию
                </button>
              </form>
            )}
            <a className="pw-analytics-link" href={connectHref}>
              Переподключить
            </a>
            {canRetryDiscovery && (
              <form action="/api/admin/analytics/retry-discovery" method="post">
                <input type="hidden" name="provider" value={provider} />
                <button className="pw-analytics-button pw-analytics-button--quiet" type="submit">
                  Повторить обнаружение
                </button>
              </form>
            )}
            <form action="/api/admin/analytics/disconnect" method="post">
              <input type="hidden" name="provider" value={provider} />
              <button className="pw-analytics-button pw-analytics-button--quiet" type="submit">
                Отключить
              </button>
            </form>
          </>
        ) : (
          <a className="pw-analytics-button" href={connectHref ?? '#'}>
            Подключить Google
          </a>
        )}
      </div>
    </article>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams?: SearchParams }) {
  const admin = await requireAdmin();

  const params = searchParams ?? {};
  const health = await loadSourceHealth();
  const cachedDashboard = await loadDashboardCached(30).catch(() => null);
  const dashboard = normalizeWebsiteDashboard(cachedDashboard);
  // A cached snapshot from an older schema is never rendered as current data.
  const dashboardOutdated = Boolean(cachedDashboard) && !dashboard;
  const google = getGoogleOAuthConfig();
  const umami = getUmamiConfig();
  const message = banner(params);
  const encryption = analyticsEncryptionKeySource();

  const sourceFor = (provider: ProviderHealth['provider']) =>
    health.sources.find((source) => source.provider === provider);

  const ga = sourceFor('google_analytics');
  const gsc = sourceFor('search_console');
  const um = sourceFor('umami');
  const bs = sourceFor('bluesky');
  const youtube = await (async () => {
    try {
      return await loadYouTubeConnectionState(getServerSupabaseClient({ useServiceRole: true }));
    } catch {
      return null;
    }
  })();
  const youtubeTone = youtube?.connected
    ? 'growth'
    : youtube?.status === 'error' || youtube?.status === 'needs_reauthorization'
      ? 'attention'
      : 'missing';
  const youtubeStatus = youtube?.connected
    ? 'подключён'
    : youtube?.status === 'needs_reauthorization'
      ? 'нужно разрешение'
      : youtube?.status === 'error'
        ? 'ошибка'
        : youtube?.status === 'disabled'
          ? 'отключён'
          : 'не подключён';
  const blueskyDashboard = dashboard?.dataset.bluesky ?? null;
  const blueskyPeriodPosts = blueskyDashboard?.period.posts ?? [];
  const newsletterSignals = dashboard?.dataset.internal.newsletter.signals ?? null;
  const newsletterSignalsAvailable = newsletterSignals?.available === true;
  const recentRuns = health.runs.slice(0, 12);
  const youtubeStatusHref = '/api/admin/pierrot/youtube/status';

  const facebookConfig = getFacebookOAuthConfig();
  const facebook = await (async () => {
    try {
      return await loadFacebookConnectionState(getServerSupabaseClient({ useServiceRole: true }));
    } catch {
      return emptyFacebookConnectionState();
    }
  })();

  let facebookPendingSelection = false;
  try {
    const cookieStore = await cookies();
    const pending = openFacebookPendingSelection(
      cookieStore.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value
    );
    facebookPendingSelection = Boolean(pending && pending.uid === admin.id);
  } catch {
    // The page is also rendered in unit tests outside a request scope.
    facebookPendingSelection = false;
  }

  return (
    <div className="pw-page pw-analytics">
      <div className="pw-page-inner">
        <header className="pw-analytics-head">
          <div>
            <p className="pw-kicker">ANALYTICS · WEBSITE INTELLIGENCE</p>
            <h1 className="pw-page-title">Сайт под наблюдением.</h1>
            <p className="pw-page-lede">
              Google Analytics, Search Console, Umami, Bluesky, общий YouTube-канал и Facebook Page
              остаются независимыми источниками. Пьеро сопоставляет их с рассылками, Supabase и
              Brain, но не выдаёт отсутствие данных за ноль.
            </p>
          </div>

          <nav className="pw-segmented" aria-label="Разделы">
            <Link href="/admin/pierrot/dash">DASH</Link>
            <Link href="/admin/pierrot/youtube">YOUTUBE</Link>
            <Link href="/admin/observatory">OBSERVATORY</Link>
          </nav>
        </header>

        {message && (
          <div className={`pw-analytics-banner pw-analytics-banner--${message.tone}`}>
            {message.text}
          </div>
        )}

        {(facebook.status === 'needs_reauthorization' ||
          facebook.status === 'error' ||
          facebook.status === 'disabled') && (
          <div className="pw-analytics-banner pw-analytics-banner--warn" role="alert">
            Facebook disconnected
            {facebook.lastErrorAt
              ? ` since ${new Date(facebook.lastErrorAt).toLocaleString('ru-RU')}`
              : ''}
            : кросспост Flow в Facebook остановлен до переподключения.{' '}
            <a href="#facebook-connection">Переподключить Facebook ↓</a>
          </div>
        )}

        {dashboardOutdated && (
          <div className="pw-analytics-banner pw-analytics-banner--warn">
            Сохранённый снимок аналитики создан по старой схеме и не отображается как актуальный.
            Показатели не подставляются; дождитесь обновления кеша или запустите синхронизацию.
          </div>
        )}

        {!google.configured && (
          <section className="pw-analytics-config" aria-labelledby="pw-analytics-config-title">
            <h2 id="pw-analytics-config-title">Нужна настройка Google OAuth</h2>
            <p>
              Не заданы: <strong>{google.missing.join(', ')}</strong>. Без них подключение
              невозможно; имитация доступа не выполняется.
            </p>
            <p>
              Redirect URI для Google Cloud Console: <code>{google.redirectUri}</code>
            </p>
            <p>
              Добавьте этот URI в тот же OAuth 2.0 Client ID, который используется Supabase Auth.
              Пользовательская авторизация сайта не меняется.
            </p>
          </section>
        )}

        {google.configured && (
          <section className="pw-analytics-config pw-analytics-config--quiet">
            <p>
              <strong>OAuth настроен.</strong> Redirect URI: <code>{google.redirectUri}</code>.
              Запрашиваются identity-scopes <code>openid</code>, <code>email</code> и только
              read-only scopes: <code>analytics.readonly</code>, <code>webmasters.readonly</code>,{' '}
              <code>youtube.readonly</code> и <code>yt-analytics.readonly</code>. Один grant
              обслуживает сайт и общий канал Pierrot + UNFRAMED.
            </p>
            {encryption === 'derived' && (
              <p>
                Ключ шифрования refresh token выводится из серверного секрета. Для независимой
                ротации задайте <code>ANALYTICS_TOKEN_ENCRYPTION_KEY</code>.
              </p>
            )}
          </section>
        )}

        {google.configured && (
          <section
            className="pw-analytics-config pw-analytics-config--quiet"
            aria-labelledby="pw-analytics-google-permissions-title"
          >
            <h2 id="pw-analytics-google-permissions-title">Права Google-аккаунта</h2>
            <p>
              GA4 property <code>{EXPECTED_GA4_PROPERTY_ID}</code>: подключённому Google-аккаунту
              нужна роль <strong>{GA4_MINIMUM_ROLE}</strong> (минимум) в Property access management.
            </p>
            <p>
              Search Console property <code>{EXPECTED_GSC_PROPERTY}</code>: нужна роль{' '}
              <strong>{GSC_MINIMUM_ROLE}</strong> в Users and permissions.
            </p>
            <p>
              Если нужен другой Google-аккаунт или прав нет, остановитесь и передайте действие
              владельцу. Права автоматически не выдаются, OAuth scopes не ослабляются, токены не
              показываются. После выдачи прав нажмите «Повторить синхронизацию» — reconnect не
              обязателен, если grant не отозван.
            </p>
          </section>
        )}

        <section className="pw-analytics-grid" aria-label="Источники">
          {ga && <SourceCard source={ga} provider="google_analytics" />}
          {gsc && <SourceCard source={gsc} provider="search_console" />}
          {um && <SourceCard source={um} provider="umami" />}
          {bs && <SourceCard source={bs} provider="bluesky" />}
        </section>

        <section className="pw-analytics-grid" aria-label="Facebook Page">
          <FacebookConnectionCard
            state={facebook}
            pendingSelection={facebookPendingSelection}
            config={{
              configured: facebookConfig.configured,
              missing: facebookConfig.missing,
              redirectUri: facebookConfig.redirectUri,
              requiredScopes: facebookConfig.scopes,
            }}
          />
        </section>

        {youtube && (
          <section className="pw-analytics-grid" aria-label="Общий YouTube-канал">
            <article className="pw-analytics-card">
              <div className="pw-analytics-card-head">
                <div>
                  <span className={`pw-dot pw-dot-${youtubeTone}`} aria-hidden="true" />
                  <h2>YouTube · Pierrot + UNFRAMED</h2>
                </div>
                <span className="pw-analytics-badge">{youtubeStatus}</span>
              </div>

              <p className="pw-analytics-id">
                {youtube.accountLabel || youtube.channelId || 'Общий канал ещё не подключён'}
              </p>

              <dl className="pw-analytics-facts">
                <div>
                  <dt>Channel ID</dt>
                  <dd>{youtube.channelId || getYouTubeChannelId() || '—'}</dd>
                </div>
                <div>
                  <dt>Подключён</dt>
                  <dd>{formatDate(youtube.connectedAt)}</dd>
                </div>
                <div>
                  <dt>Последняя проверка</dt>
                  <dd>{formatDate(youtube.lastCheckedAt)}</dd>
                </div>
                <div>
                  <dt>Публичный Data API ключ</dt>
                  <dd>{getYouTubeDataApiKey() ? 'настроен' : 'используется OAuth'}</dd>
                </div>
              </dl>

              <p className="pw-analytics-hint">
                Один канал и один Google grant для обоих проектов. OAuth scopes:{' '}
                {youtube.scopes.length
                  ? youtube.scopes
                      .map((scope) => scope.replace('https://www.googleapis.com/auth/', ''))
                      .join(', ')
                  : '—'}
              </p>

              {youtube.missingScopes.length > 0 && (
                <p className="pw-analytics-action">
                  Не хватает read-only scopes: {youtube.missingScopes.join(', ')}. Приватная
                  аналитика недоступна до повторного read-only consent.
                </p>
              )}

              {youtube.lastErrorCode && (
                <p className="pw-analytics-error">
                  {explainError(youtube.lastErrorCode, youtube.lastErrorMessage)}
                </p>
              )}

              <p className="pw-analytics-hint">
                Диагностика без секретов:{' '}
                <a className="pw-analytics-link" href={youtubeStatusHref}>
                  /api/admin/pierrot/youtube/status
                </a>
              </p>

              <p className="pw-analytics-hint">
                Подключение Google-аккаунтов, обнаружение каналов и привязка проектов выполняются в
                отдельном workspace <code>/admin/pierrot/youtube</code>.
              </p>
            </article>
          </section>
        )}

        <section className="pw-analytics-grid" aria-label="Рассылки и инфраструктура">
          <article className="pw-analytics-card">
            <div className="pw-analytics-card-head">
              <div>
                <span className="pw-dot pw-dot-growth" aria-hidden="true" />
                <h2>Рассылки</h2>
              </div>
              <span className="pw-analytics-badge">Supabase</span>
            </div>
            <p className="pw-analytics-id">Русская и английская — отдельные продукты</p>
            <dl className="pw-analytics-facts">
              <div>
                <dt>Подтверждённые подписчики</dt>
                <dd>
                  {formatNumber(dashboard?.dataset.internal.newsletter.subscribers.confirmed)}
                </dd>
              </div>
              <div>
                <dt>Ожидают подтверждения</dt>
                <dd>{formatNumber(dashboard?.dataset.internal.newsletter.subscribers.pending)}</dd>
              </div>
              <div>
                <dt>RU / EN (подтверждённые)</dt>
                <dd>
                  {formatNumber(dashboard?.dataset.internal.newsletter.subscribers.ru)} /{' '}
                  {formatNumber(dashboard?.dataset.internal.newsletter.subscribers.en)}
                </dd>
              </div>
              <div>
                <dt>Доля подтверждений</dt>
                <dd>
                  {newsletterSignals?.confirmationRate == null
                    ? '—'
                    : `${Math.round(newsletterSignals.confirmationRate * 100)}%`}
                </dd>
              </div>
              <div>
                <dt>Всплеск регистраций</dt>
                <dd>
                  {!newsletterSignalsAvailable || newsletterSignals?.signupSpike == null
                    ? '—'
                    : newsletterSignals.signupSpike.detected
                      ? `да — ${formatNumber(
                          newsletterSignals.signupSpike.latestHourCount
                        )} за час`
                      : 'нет'}
                </dd>
              </div>
              <div>
                <dt>Писем за 30 дней</dt>
                <dd>{formatNumber(dashboard?.dataset.internal.newsletter.jobs.emailsSent)}</dd>
              </div>
              <div>
                <dt>Ошибки доставки писем</dt>
                <dd>{formatNumber(dashboard?.dataset.internal.newsletter.jobs.emailsFailed)}</dd>
              </div>
              <div>
                <dt>Ошибки отправки подтверждения</dt>
                <dd>{formatNumber(newsletterSignals?.deliveryFailures)}</dd>
              </div>
              <div>
                <dt>Заблокировано ботов (эвристика)</dt>
                <dd>{formatNumber(newsletterSignals?.suspectedAutomated)}</dd>
              </div>
            </dl>
            {dashboard && !newsletterSignalsAvailable && (
              <p className="pw-analytics-hint">
                {newsletterSignals?.unavailableReason ??
                  'Сигналы рассылки недоступны в этом снимке. Значения не подставляются нулём.'}
              </p>
            )}
            <p className="pw-analytics-hint">
              Аудитория — только подтверждённые адреса. Ожидающие подтверждения и ошибки доставки
              показаны отдельно и не считаются ростом аудитории. Подозрительные регистрации — это
              только серверные срабатывания защиты, а не приговор адресу.
            </p>
            <p className="pw-analytics-hint">
              Открытия и клики не сохраняются в текущем Resend-логе; они не рассчитываются и не
              подставляются.
            </p>
          </article>

          <article className="pw-analytics-card">
            <div className="pw-analytics-card-head">
              <div>
                <span className="pw-dot pw-dot-growth" aria-hidden="true" />
                <h2>Bluesky</h2>
              </div>
              <span className="pw-analytics-badge">public AT Protocol</span>
            </div>
            <p className="pw-analytics-id">
              Профиль — всего; публикации и текущие счётчики — за 30 дней.
            </p>
            <dl className="pw-analytics-facts">
              <div>
                <dt>Подписчики (всего)</dt>
                <dd>
                  {blueskyDashboard?.available
                    ? formatNumber(blueskyDashboard?.profile.followers)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Постов за период</dt>
                <dd>
                  {blueskyDashboard?.period.available
                    ? formatNumber(blueskyDashboard?.period.totals.posts)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Лайки на постах периода</dt>
                <dd>
                  {blueskyDashboard?.period.available
                    ? formatNumber(blueskyDashboard?.period.totals.likes)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Архив постов</dt>
                <dd>
                  {blueskyDashboard?.available
                    ? formatNumber(blueskyDashboard?.archive.total)
                    : '—'}
                </dd>
              </div>
            </dl>
            {blueskyPeriodPosts.length ? (
              <ul className="mt-3 space-y-2 border-t border-[#E7DFD4] pt-3 text-sm">
                {blueskyPeriodPosts.slice(0, 3).map((post) => (
                  <li key={post.uri}>
                    {post.url ? (
                      <a
                        className="underline decoration-[#C9BBA8] underline-offset-2 hover:text-[#211F1F]"
                        href={post.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {post.text.replace(/\s+/g, ' ').slice(0, 110) || 'Bluesky post'}
                      </a>
                    ) : (
                      post.text.replace(/\s+/g, ' ').slice(0, 110) || 'Bluesky post'
                    )}
                    <span className="ml-1 font-mono text-[10px] text-[#948A7D]">
                      {post.createdAt?.slice(0, 10) || '—'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pw-analytics-hint">
                {blueskyDashboard?.period.available !== true
                  ? 'Архив Bluesky недоступен или ещё не прочитан. Ноль не подставляется: отсутствие данных не равно отсутствию публикаций.'
                  : blueskyDashboard?.period.coverageComplete
                    ? 'За выбранный период собственных публикаций нет. Это подтверждённый ноль для доступного архива.'
                    : 'Постов за период не найдено, но архив покрывает не весь период — отсутствие не подтверждено.'}
              </p>
            )}
            <p className="pw-analytics-hint">
              Лайки и репосты — текущие счётчики постов периода, а не события за период.
              {blueskyDashboard?.archive.truncated
                ? ' Последняя загрузка архива была частичной.'
                : ''}
            </p>
          </article>

          <article className="pw-analytics-card">
            <div className="pw-analytics-card-head">
              <div>
                <span className="pw-dot pw-dot-growth" aria-hidden="true" />
                <h2>Vercel</h2>
              </div>
              <span className="pw-analytics-badge">instrumentation</span>
            </div>
            <p className="pw-analytics-id">@vercel/analytics · @vercel/speed-insights</p>
            <p className="pw-analytics-hint">
              Скрипты Analytics и Speed Insights присутствуют в production-бандле. Vercel API Web
              Analytics / Speed Insights на текущем тарифе недоступен; эти данные не подменяются
              оценками.
            </p>
          </article>
        </section>

        <section className="pw-analytics-charts" aria-labelledby="pw-analytics-charts-title">
          <div className="pw-analytics-charts-head">
            <div>
              <p className="pw-kicker">ДИНАМИКА · 30 ДНЕЙ</p>
              <h2 id="pw-analytics-charts-title">Что уже сохранено</h2>
            </div>
            <span className="pw-analytics-hint">
              Графики строятся только по сохранённым данным; API при открытии страницы не
              вызывается.
            </span>
          </div>

          <div className="pw-analytics-chart-grid">
            <article className="pw-analytics-chart">
              <div className="pw-analytics-chart-label">
                <span>Сессии GA4</span>
                <strong>{formatNumber(dashboard?.dataset.ga4.totals.sessions.value)}</strong>
              </div>
              <Sparkline series={dashboard?.sessionsSeries ?? null} label="Сессии GA4" />
              <p>
                {dashboard?.dataset.ga4.available
                  ? `Период: ${dashboard.period.label}.`
                  : 'Нет сохранённых данных GA4. Это не ноль.'}
              </p>
            </article>

            <article className="pw-analytics-chart">
              <div className="pw-analytics-chart-label">
                <span>Клики Google Search</span>
                <strong>{formatNumber(dashboard?.dataset.gsc.totals.clicks.value)}</strong>
              </div>
              <Sparkline series={dashboard?.clicksSeries ?? null} label="Клики Google Search" />
              <p>
                {dashboard?.dataset.gsc.available
                  ? `Период: ${dashboard.period.label}.`
                  : 'Нет сохранённых данных Search Console. Это не ноль.'}
              </p>
            </article>
          </div>
        </section>

        {dashboard && <SearchConsoleMonitor dataset={dashboard.dataset} />}

        <section className="pw-analytics-sync" aria-labelledby="pw-analytics-sync-title">
          <div>
            <p className="pw-kicker">СИНХРОНИЗАЦИЯ</p>
            <h2 id="pw-analytics-sync-title">Ручной запуск</h2>
            <p>
              Работает независимо от scheduler. Повторная загрузка периода идемпотентна: дубликаты
              не создаются, история сохраняется. Последние дни перезагружаются повторно, потому что
              Google отдаёт их с задержкой.
            </p>
            <p className="pw-analytics-hint">
              Автоматическое расписание не создаётся. Совместимый endpoint:{' '}
              <code>/api/cron/analytics-sync</code> с заголовком{' '}
              <code>Authorization: Bearer CRON_SECRET</code>.
            </p>
          </div>

          <form action="/api/admin/analytics/sync" method="post" className="pw-analytics-sync-form">
            <label>
              Период
              <select name="days" defaultValue="30">
                <option value="7">7 дней</option>
                <option value="30">30 дней</option>
                <option value="90">90 дней</option>
              </select>
            </label>
            <button className="pw-analytics-button" type="submit">
              Синхронизировать всё
            </button>
          </form>
        </section>

        {!umami.configured && (
          <section className="pw-analytics-config pw-analytics-config--quiet">
            <h2>Umami</h2>
            <p>
              Не подключён. Для независимой проверки посещаемости задайте{' '}
              {umami.missing.map((name, index) => (
                <span key={name}>
                  <code>{name}</code>
                  {index < umami.missing.length - 1 ? ', ' : ''}
                </span>
              ))}
              . Источник остаётся подготовленным и не считается работающим.
            </p>
          </section>
        )}

        <section className="pw-analytics-history" aria-labelledby="pw-analytics-history-title">
          <div className="pw-dash-panel-head">
            <h2 id="pw-analytics-history-title">Журнал синхронизации</h2>
            <span>{recentRuns.length === 0 ? 'пусто' : `${recentRuns.length} записей`}</span>
          </div>

          {recentRuns.length === 0 ? (
            <p className="pw-dash-missing">Синхронизаций ещё не было.</p>
          ) : (
            <div className="pw-table-wrap">
              <table className="pw-analytics-table">
                <thead>
                  <tr>
                    <th>Источник</th>
                    <th>Режим</th>
                    <th>Статус</th>
                    <th>Период</th>
                    <th>Записей</th>
                    <th>Начало</th>
                    <th>Ошибка</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRuns.map((run) => (
                    <tr key={run.id}>
                      <td>
                        {run.provider === 'google_analytics'
                          ? 'GA4'
                          : run.provider === 'search_console'
                            ? 'GSC'
                            : 'Umami'}
                      </td>
                      <td>{run.mode}</td>
                      <td>{run.status}</td>
                      <td>
                        {run.range_start && run.range_end
                          ? `${run.range_start} — ${run.range_end}`
                          : '—'}
                      </td>
                      <td>{run.rows_written}</td>
                      <td>{formatDate(run.started_at)}</td>
                      <td>{run.error_code || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="pw-analytics-note">
          <h2>Что именно считается</h2>
          <ul>
            <li>
              GA4: сессии, пользователи, просмотры, каналы, источники, страницы, устройства, страны,
              события.
            </li>
            <li>
              Search Console: клики, показы, CTR, средняя позиция, запросы, страницы, страны,
              устройства.
            </li>
            <li>
              Umami: независимые просмотры, визиты и посетители — только для сравнения, не для
              суммирования.
            </li>
            <li>
              Supabase: подтверждённые подписки, пожертвования, покупки и внутренние диалоги
              Pierrot.
            </li>
          </ul>
          <p>
            Measurement ID <code>{WEBSITE_ANALYTICS_MEASUREMENT_ID}</code> — это не GA4 Property ID.
            Числовой Property ID определяется автоматически через Google Admin API при подключении.
          </p>
          <p>
            Первичная загрузка: до 90 дней (настраивается <code>ANALYTICS_BACKFILL_DAYS</code>).
            Search Console может отдавать данные с задержкой 2–3 дня; это указывается в отчётах.
          </p>
        </section>
      </div>
    </div>
  );
}
