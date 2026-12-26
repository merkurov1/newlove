import Link from 'next/link';

import type {
  FacebookConnectionState,
  FacebookConnectionStatus,
} from '@/lib/meta/facebookConnection';

type FacebookCardConfig = {
  configured: boolean;
  missing: string[];
  redirectUri: string;
  requiredScopes: string[];
};

type FacebookConnectionCardProps = {
  state: FacebookConnectionState;
  config: FacebookCardConfig;
  pendingSelection: boolean;
};

const ERROR_EXPLANATIONS: Record<string, string> = {
  needs_reauthorization:
    'Сохранённый Page Access Token больше не принимается Meta. Нажмите «Переподключить Facebook» и подтвердите доступ заново.',
  token_invalid:
    'Page Access Token отозван или истёк. Публикация остановлена до повторной авторизации.',
  token_expired: 'Срок действия Page Access Token истёк. Нужна повторная авторизация.',
  insufficient_permissions:
    'У приложения или Page не хватает прав на публикацию. Проверьте pages_manage_posts и роль владельца Page.',
  page_permission_missing:
    'У выбранной Page нет роли, разрешающей создание контента. Нужна роль с CREATE_CONTENT или MANAGE.',
  page_not_found:
    'Page больше не доступна этому подключению. Переподключите Facebook и выберите Page заново.',
  permissions_unavailable:
    'Не удалось проверить разрешения Meta. Подключение не считается успешным; повторите попытку.',
  storage_failed:
    'Токен получен, но зашифрованное сохранение не удалось. Подключение не считается успешным.',
};

function statusLabel(
  state: FacebookConnectionState,
  config: FacebookCardConfig,
  pendingSelection: boolean
): string {
  if (!config.configured) return 'Meta App не настроено';
  if (state.connected) return pendingSelection ? 'подключено · выбор Page' : 'подключено';
  if (pendingSelection) return 'требуется выбрать Page';
  if (state.status === 'needs_reauthorization') return 'требуется переподключение';
  if (state.status === 'error') return 'ошибка доступа';
  if (state.status === 'disabled') return 'отключено';
  return 'требуется авторизация';
}

function statusTone(
  state: FacebookConnectionState,
  config: FacebookCardConfig,
  pendingSelection: boolean
): string {
  if (!config.configured) return 'missing';
  if (state.connected) return 'growth';
  if (pendingSelection || state.status === 'needs_reauthorization' || state.status === 'error') {
    return 'attention';
  }
  return 'missing';
}

function statusKey(status: FacebookConnectionStatus): string {
  return status;
}

export default function FacebookConnectionCard({
  state,
  config,
  pendingSelection,
}: FacebookConnectionCardProps) {
  const label = statusLabel(state, config, pendingSelection);
  const tone = statusTone(state, config, pendingSelection);
  const errorText = state.lastErrorCode
    ? ERROR_EXPLANATIONS[state.lastErrorCode] || state.lastErrorMessage || state.lastErrorCode
    : state.lastErrorMessage;
  // Circuit breaker open: Flow crosspost skips Facebook until reconnect.
  const disconnected =
    state.status === 'needs_reauthorization' ||
    state.status === 'error' ||
    state.status === 'disabled';
  const disconnectedSince = state.lastErrorAt
    ? new Date(state.lastErrorAt).toLocaleString('ru-RU')
    : null;

  return (
    <article className="pw-analytics-card" id="facebook-connection">
      <div className="pw-analytics-card-head">
        <div>
          <span className={`pw-dot pw-dot-${tone}`} aria-hidden="true" />
          <h2>Facebook Page</h2>
        </div>
        <span className="pw-analytics-badge">{label}</span>
      </div>

      <p className="pw-analytics-id">{state.pageName || state.pageId || 'Page ещё не выбран'}</p>

      <dl className="pw-analytics-facts">
        <div>
          <dt>Page</dt>
          <dd>
            {state.pageLink ? (
              <a
                className="pw-analytics-link"
                href={state.pageLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                {state.pageName || state.pageId}
              </a>
            ) : (
              state.pageName || state.pageId || '—'
            )}
          </dd>
        </div>
        <div>
          <dt>Page ID</dt>
          <dd>{state.pageId || '—'}</dd>
        </div>
        <div>
          <dt>Подключён</dt>
          <dd>{state.connectedAt ? new Date(state.connectedAt).toLocaleString('ru-RU') : '—'}</dd>
        </div>
        <div>
          <dt>Page Access Token</dt>
          <dd>
            {state.tokenStored && state.tokenReadable !== false
              ? 'зашифрован на сервере'
              : state.tokenStored
                ? 'сохранён, но недоступен — нужен reconnect'
                : 'не сохранён'}
          </dd>
        </div>
        <div>
          <dt>Состояние</dt>
          <dd data-status={statusKey(state.status)}>{label}</dd>
        </div>
      </dl>

      <p className="pw-analytics-hint">
        OAuth scopes:{' '}
        {state.scopes.length > 0 ? state.scopes.join(', ') : config.requiredScopes.join(', ')}
      </p>

      {errorText && (
        <p className="pw-analytics-error">
          {errorText}
          {state.lastErrorCode ? ` Код: ${state.lastErrorCode}.` : ''}
        </p>
      )}

      {disconnected && (
        <p className="pw-analytics-action" role="alert">
          <strong>
            Facebook disconnected{disconnectedSince ? ` since ${disconnectedSince}` : ''}.
          </strong>{' '}
          Кросспост Flow в Facebook остановлен (circuit breaker): новые записи помечаются
          skipped, а не failed, и Graph API не дёргается. Нажмите «Переподключить Facebook»
          ниже, чтобы возобновить публикацию; затем зависшие записи можно повторить кнопкой
          «Повторить» на странице записи в админке.
        </p>
      )}

      {pendingSelection && (
        <p className="pw-analytics-action">
          <strong>Действие владельца.</strong>{' '}
          {state.connected
            ? 'Meta вернула несколько Pages для нового подключения. Текущая Page остаётся активной, пока вы не сохраните новый выбор.'
            : 'Meta вернула несколько Pages. Выберите одну Page, чтобы сохранить её Page Access Token. До выбора Flow не публикует в Facebook.'}
        </p>
      )}

      {!config.configured && (
        <p className="pw-analytics-action">
          <strong>Нужна настройка Meta App.</strong> Не заданы:{' '}
          {config.missing.length > 0 ? config.missing.join(', ') : 'META_FACEBOOK_APP_ID/SECRET'}.
          Автоматическое создание приложения или секретов не выполняется.
        </p>
      )}

      <p className="pw-analytics-hint">
        Meta Developer Console → Facebook Login → Settings: Valid OAuth Redirect URI должен точно
        совпадать с <code>{config.redirectUri}</code>. Для реальных аккаунтов приложение должно быть
        в режиме Live; пока оно в Development, владелец должен быть в Testers/Developers. Права{' '}
        <code>pages_show_list</code>, <code>pages_read_engagement</code>,{' '}
        <code>pages_manage_posts</code> вне тестовых аккаунтов могут требовать Advanced Access / App
        Review.
      </p>

      <div className="pw-analytics-card-actions">
        {pendingSelection && (
          <>
            <Link className="pw-analytics-button" href="/admin/pierrot/analytics/facebook/select">
              Выбрать Page
            </Link>
            <form action="/api/admin/analytics/facebook/select" method="post">
              <input type="hidden" name="action" value="cancel" />
              <button className="pw-analytics-button pw-analytics-button--quiet" type="submit">
                Отменить выбор
              </button>
            </form>
          </>
        )}

        {!pendingSelection && config.configured && state.connected && (
          <>
            <a className="pw-analytics-link" href="/api/admin/analytics/facebook/authorize">
              Переподключить Facebook
            </a>
            <a className="pw-analytics-link" href="/api/admin/analytics/facebook/status">
              Проверить доступ
            </a>
            <form action="/api/admin/analytics/facebook/disconnect" method="post">
              <button className="pw-analytics-button pw-analytics-button--quiet" type="submit">
                Отключить
              </button>
            </form>
          </>
        )}

        {!pendingSelection && config.configured && !state.connected && (
          <>
            <a className="pw-analytics-button" href="/api/admin/analytics/facebook/authorize">
              {state.tokenStored || state.status === 'needs_reauthorization'
                ? 'Переподключить Facebook'
                : 'Подключить Facebook'}
            </a>
            {(state.tokenStored || state.lastErrorCode) && (
              <a className="pw-analytics-link" href="/api/admin/analytics/facebook/status">
                Проверить доступ
              </a>
            )}
          </>
        )}

        {pendingSelection && state.connected && (
          <>
            <a className="pw-analytics-link" href="/api/admin/analytics/facebook/status">
              Проверить текущий доступ
            </a>
            <form action="/api/admin/analytics/facebook/disconnect" method="post">
              <button className="pw-analytics-button pw-analytics-button--quiet" type="submit">
                Отключить
              </button>
            </form>
          </>
        )}

        {!config.configured && !pendingSelection && (
          <span className="pw-analytics-hint">
            Кнопка подключения появится после настройки META_FACEBOOK_APP_ID и
            META_FACEBOOK_APP_SECRET.
          </span>
        )}
      </div>

      <details className="pw-analytics-details">
        <summary>Вставить Page Access Token вручную</summary>
        <p className="pw-analytics-hint">
          Если OAuth недоступен: долгоживущий Page Access Token из Graph API Explorer
          (scopes pages_show_list, pages_read_engagement, pages_manage_posts) проверяется
          через Graph API и сохраняется зашифрованным в базе — env не нужен. Токен должен
          принадлежать самой Page, не пользователю.
        </p>
        <form
          className="pw-analytics-manual-token"
          action="/api/admin/analytics/facebook/manual-token"
          method="post"
        >
          <label>
            Page ID
            <input
              name="page_id"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={state.pageId || '102399058341936'}
              required
            />
          </label>
          <label>
            Page Access Token
            <input
              name="access_token"
              type="password"
              autoComplete="off"
              required
            />
          </label>
          <button className="pw-analytics-button" type="submit">
            Сохранить токен
          </button>
        </form>
      </details>
    </article>
  );
}
