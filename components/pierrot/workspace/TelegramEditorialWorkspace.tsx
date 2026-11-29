'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import {
  isEditorialTestSendEligible,
  type EditorialDashboardSnapshot,
  type EditorialDraft,
  type EditorialFormat,
  type EditorialJournalEntry,
  type EditorialPublication,
  type EditorialRunRecord,
  type EditorialValidationViolation,
} from '@/lib/telegram/ecosystem/editorial/types';
import EditorialMessagePreview from './EditorialMessagePreview';
import {
  copy,
  formatGate,
  formatLabel,
  journalActionLabel,
  skipReasonLabel,
  sourceLabel,
  statusLabel,
  violationLabel,
  type EditorialLang,
} from '@/lib/telegram/ecosystem/editorial/uiCopy';

type RunDraftSummary = {
  id: string;
  format: string;
  status: string;
  sourceKeys: string[];
};

type RunBlocked = {
  format: string;
  reason: string;
  violations: EditorialValidationViolation[];
};

type RunSkipped = {
  format: string | null;
  action: string;
  reason: string;
  eventKeys: string[];
};

type RunResponse = {
  ok?: boolean;
  dryRun?: boolean;
  drafts?: RunDraftSummary[];
  blocked?: RunBlocked[];
  skipped?: RunSkipped[];
  sources?: Record<string, boolean>;
  delivery?: { ownerDrafts?: number; failures?: number };
  run?: EditorialRunRecord;
  error?: string;
};

type StatusResponse = {
  ok?: boolean;
  snapshot?: EditorialDashboardSnapshot;
  error?: string;
};

type DraftActionResponse = {
  ok?: boolean;
  draft?: EditorialDraft;
  journal?: EditorialJournalEntry | null;
  error?: string;
  violations?: EditorialValidationViolation[];
};

type TestSendResponse = {
  ok?: boolean;
  test?: boolean;
  sent?: boolean;
  error?: string;
  delivery?: {
    chatId?: number;
    parts?: number;
    delivered?: number;
    failures?: number;
  };
};

class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(status: number, payload: unknown) {
    super(`Request failed with status ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
  });
  let payload: unknown = null;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) throw new ApiError(response.status, payload);

  return payload as T;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function payloadError(payload: unknown, fallback: string): string {
  const error = recordOf(payload).error;
  return typeof error === 'string' && error.trim() ? error : fallback;
}

function payloadViolations(payload: unknown): EditorialValidationViolation[] {
  const violations = recordOf(payload).violations;

  if (!Array.isArray(violations)) return [];

  return violations
    .map((entry) => {
      const row = recordOf(entry);
      const code = typeof row.code === 'string' ? row.code : '';
      const message = typeof row.message === 'string' ? row.message : '';

      if (!code && !message) return null;

      return {
        code: code || 'validation_failed',
        message,
        ...(typeof row.detail === 'string' ? { detail: row.detail } : {}),
      };
    })
    .filter((entry): entry is EditorialValidationViolation => entry !== null);
}

function formatDate(value: string | null | undefined, lang: EditorialLang): string {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(date);
}

function uniqueSkipReasons(skipped: RunSkipped[] = []): RunSkipped[] {
  const seen = new Set<string>();
  const unique: RunSkipped[] = [];

  for (const entry of skipped) {
    const key = `${entry.format ?? 'event'}:${entry.reason}`;

    if (seen.has(key)) continue;

    seen.add(key);
    unique.push(entry);
  }

  return unique;
}

function terminalStatus(status: string): boolean {
  return status === 'skipped' || status === 'rejected' || status === 'cancelled';
}

function ResultDetails({
  drafts,
  blocked,
  skipped,
  persisted,
  lang,
}: {
  drafts: RunDraftSummary[];
  blocked: RunBlocked[];
  skipped: RunSkipped[];
  persisted: boolean;
  lang: EditorialLang;
}) {
  const c = copy(lang);
  const uniqueSkipped = uniqueSkipReasons(skipped);

  return (
    <div className="pw-editorial-result-body">
      <div className="pw-editorial-result-counts">
        <span>
          {c.draftsCreated}: <strong>{drafts.length}</strong>
        </span>
        <span>
          {c.blockedCount}: <strong>{blocked.length}</strong>
        </span>
        <span>
          {c.skippedCount}: <strong>{skipped.length}</strong>
        </span>
        <span className="pw-editorial-result-mode">{persisted ? c.persisted : c.notPersisted}</span>
      </div>

      {drafts.length > 0 && (
        <ul className="pw-editorial-result-list">
          {drafts.map((draft) => (
            <li key={draft.id}>
              <strong>{formatLabel(draft.format as EditorialFormat, lang)}</strong>
              <span>{statusLabel(draft.status, lang)}</span>
              {draft.sourceKeys.length > 0 && <code>{draft.sourceKeys.join(' · ')}</code>}
            </li>
          ))}
        </ul>
      )}

      {blocked.length > 0 && (
        <div className="pw-editorial-result-block">
          <h4>{c.blockedTitle}</h4>
          <ul className="pw-editorial-result-list">
            {blocked.map((entry) => (
              <li key={`${entry.format}:${entry.reason}`}>
                <strong>{formatLabel(entry.format as EditorialFormat, lang)}</strong>
                <span>{skipReasonLabel(entry.reason, lang)}</span>
                {entry.violations.map((violation) => (
                  <em key={`${entry.format}:${violation.code}`}>
                    {violationLabel(violation.code, lang)}
                  </em>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {uniqueSkipped.length > 0 && (
        <div className="pw-editorial-result-block">
          <h4>{c.skippedTitle}</h4>
          <ul className="pw-editorial-result-list">
            {uniqueSkipped.map((entry) => (
              <li key={`${entry.format ?? 'event'}:${entry.reason}`}>
                <strong>
                  {entry.format
                    ? formatLabel(entry.format as EditorialFormat, lang)
                    : lang === 'ru'
                      ? 'События'
                      : 'Events'}
                </strong>
                <span>{skipReasonLabel(entry.reason, lang)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function DraftCard({
  draft,
  publication,
  journal,
  lang,
  editing,
  busy,
  notice,
  onStartEdit,
  onChangeEdit,
  onCancelEdit,
  onAction,
  onTestSend,
}: {
  draft: EditorialDraft;
  publication: EditorialPublication | null;
  journal: EditorialJournalEntry[];
  lang: EditorialLang;
  editing: { id: string; body: string } | null;
  busy: boolean;
  notice: string | null;
  onStartEdit: () => void;
  onChangeEdit: (body: string) => void;
  onCancelEdit: () => void;
  onAction: (action: 'approve' | 'edit' | 'skip' | 'delay', body?: string) => void;
  onTestSend: () => void;
}) {
  const c = copy(lang);
  const isEditing = editing?.id === draft.id;
  const canTestSend = isEditorialTestSendEligible(draft);

  return (
    <article className="pw-editorial-draft" data-draft-id={draft.id} data-status={draft.status}>
      <header className="pw-editorial-draft-head">
        <div>
          <h3>{formatLabel(draft.format, lang)}</h3>
          <p>
            {c.createdAt} {formatDate(draft.createdAt, lang)} · {draft.sourceKeys.length}{' '}
            {c.sources} · {draft.sourceEventIds.length} {c.events}
          </p>
        </div>
        <span className={`pw-editorial-status is-${draft.status}`}>
          {statusLabel(draft.status, lang)}
        </span>
      </header>

      <p className="pw-editorial-destination">{c.destination}</p>

      {publication && publication.status === 'sent' && (
        <p className="pw-editorial-draft-note" data-publication-status="sent">
          {lang === 'ru' ? 'Опубликовано в канал' : 'Published to channel'} · message_id:{' '}
          <code>{publication.telegramMessageId ?? '—'}</code>
        </p>
      )}

      {publication && publication.status === 'failed' && (
        <p className="pw-editorial-draft-note" data-publication-status="failed" role="alert">
          {lang === 'ru' ? 'Публикация не подтверждена' : 'Publication not confirmed'}
          {publication.error ? `: ${publication.error}` : ''}
        </p>
      )}

      {publication && publication.status === 'sending' && (
        <p className="pw-editorial-draft-note" data-publication-status="sending">
          {lang === 'ru' ? 'Публикация выполняется' : 'Publication in progress'}
        </p>
      )}

      <EditorialMessagePreview draft={draft} lang={lang} />

      {draft.sourceKeys.length > 0 && (
        <p className="pw-editorial-draft-sources">
          <span>{c.sources}:</span> <code>{draft.sourceKeys.join(' · ')}</code>
        </p>
      )}

      {(draft.validation.warnings ?? []).length > 0 && (
        <p className="pw-editorial-draft-note" role="note">
          <strong>{c.approvalWarnings}:</strong>{' '}
          {(draft.validation.warnings ?? [])
            .map((warning) => violationLabel(warning.code, lang))
            .join(' · ')}
        </p>
      )}

      {isEditing ? (
        <div className="pw-editorial-edit">
          <label htmlFor={`editorial-edit-${draft.id}`}>{c.editLabel}</label>
          <textarea
            id={`editorial-edit-${draft.id}`}
            value={editing.body}
            onChange={(event) => onChangeEdit(event.target.value)}
            rows={8}
            disabled={busy}
          />
          <div className="pw-editorial-draft-actions">
            <button
              type="button"
              className="pw-editorial-button is-primary"
              disabled={busy || !editing.body.trim()}
              onClick={() => onAction('edit', editing.body)}
            >
              {c.saveEdit}
            </button>
            <button
              type="button"
              className="pw-editorial-button"
              disabled={busy}
              onClick={onCancelEdit}
            >
              {c.cancelEdit}
            </button>
          </div>
        </div>
      ) : (
        <div className="pw-editorial-draft-actions">
          {canTestSend && (
            <button
              type="button"
              className="pw-editorial-button"
              disabled={busy}
              onClick={onTestSend}
              data-testid={`editorial-test-send-${draft.id}`}
            >
              {c.testSend}
            </button>
          )}
          {!terminalStatus(draft.status) && (
            <button
              type="button"
              className="pw-editorial-button is-primary"
              disabled={busy}
              onClick={() => onAction('approve')}
            >
              {c.approve}
            </button>
          )}
          <button
            type="button"
            className="pw-editorial-button"
            disabled={busy}
            onClick={onStartEdit}
          >
            {c.edit}
          </button>
          <button
            type="button"
            className="pw-editorial-button"
            disabled={busy}
            onClick={() => onAction('skip')}
          >
            {c.skip}
          </button>
          <button
            type="button"
            className="pw-editorial-button"
            disabled={busy}
            onClick={() => onAction('delay')}
          >
            {c.delay}
          </button>
        </div>
      )}

      {notice && <p className="pw-editorial-draft-notice">{notice}</p>}

      <div className="pw-editorial-draft-audit">
        <h4>{c.audit}</h4>
        {journal.length === 0 ? (
          <p>{c.noAudit}</p>
        ) : (
          <ul>
            {journal.slice(0, 4).map((entry, index) => (
              <li key={`${entry.createdAt}:${entry.action}:${index}`}>
                <span>{journalActionLabel(entry.action, lang)}</span>
                <time>{formatDate(entry.createdAt, lang)}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

export default function TelegramEditorialWorkspace({
  initialSnapshot,
  lang,
}: {
  initialSnapshot: EditorialDashboardSnapshot;
  lang: EditorialLang;
}) {
  const c = copy(lang);

  function friendlyError(payload: unknown, fallback: string): string {
    const code = payloadError(payload, fallback);

    if (code === 'editorial storage unavailable' || code === 'editorial storage unavailable.') {
      return c.storageUnavailable;
    }

    if (code === 'Owner Telegram id is not configured') return c.ownerIdMissing;
    if (code === 'editorial generation unavailable' || code === 'editorial lock unavailable') {
      return c.runFailed;
    }

    return code;
  }

  const [snapshot, setSnapshot] = useState<EditorialDashboardSnapshot>(initialSnapshot);
  const [running, setRunning] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingKey, setSavingKey] = useState<'editorial_enabled' | 'manual_day' | null>(null);
  const [runResult, setRunResult] = useState<RunResponse | null>(null);
  const [previewResult, setPreviewResult] = useState<RunResponse | null>(null);
  const [message, setMessage] = useState<{
    tone: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [draftBusy, setDraftBusy] = useState<string | null>(null);
  const [draftNotices, setDraftNotices] = useState<Record<string, string>>({});

  const runEnabled =
    snapshot.storage === 'available' &&
    snapshot.settings.editorialEnabled &&
    !snapshot.settings.manualDay &&
    !snapshot.activeRun;

  const journalByDraft = useMemo(() => {
    const map = new Map<string, EditorialJournalEntry[]>();

    for (const entry of snapshot.journal) {
      if (!entry.draftId) continue;
      const list = map.get(entry.draftId) ?? [];
      list.push(entry);
      map.set(entry.draftId, list);
    }

    return map;
  }, [snapshot.journal]);

  const publicationByDraft = useMemo(() => {
    const map = new Map<string, EditorialPublication>();

    for (const publication of snapshot.publications ?? []) {
      map.set(publication.draftId, publication);
    }

    return map;
  }, [snapshot.publications]);

  async function refreshStatus() {
    setRefreshing(true);

    try {
      const data = await requestJson<StatusResponse>('/api/telegram/ecosystem/editorial/status');
      if (data.snapshot) setSnapshot(data.snapshot);
    } catch (error) {
      setMessage({
        tone: 'error',
        text: friendlyError(error instanceof ApiError ? error.payload : null, c.refreshFailed),
      });
    } finally {
      setRefreshing(false);
    }
  }

  async function changeSetting(key: 'editorial_enabled' | 'manual_day', value: boolean) {
    if (savingKey) return;

    setSavingKey(key);
    setMessage(null);

    try {
      await requestJson('/api/telegram/ecosystem/editorial/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value }),
      });

      setSnapshot((current) => ({
        ...current,
        settings:
          key === 'editorial_enabled'
            ? { ...current.settings, editorialEnabled: value }
            : { ...current.settings, manualDay: value },
      }));
      setMessage({ tone: 'success', text: c.saved });
      await refreshStatus();
    } catch (error) {
      setMessage({
        tone: 'error',
        text: friendlyError(error instanceof ApiError ? error.payload : null, c.saveFailed),
      });
    } finally {
      setSavingKey(null);
    }
  }

  async function runEditorial() {
    if (running) return;

    setRunning(true);
    setRunResult(null);
    setPreviewResult(null);
    setMessage({ tone: 'info', text: c.runningNow });

    try {
      const data = await requestJson<RunResponse>('/api/telegram/ecosystem/editorial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      setRunResult(data);
      setMessage({ tone: 'success', text: c.runSuccess });
      await refreshStatus();
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setMessage({
        tone: 'error',
        text:
          status === 409
            ? c.runConflict
            : friendlyError(error instanceof ApiError ? error.payload : null, c.runFailed),
      });
    } finally {
      setRunning(false);
    }
  }

  async function previewEditorial() {
    if (previewing) return;

    setPreviewing(true);
    setPreviewResult(null);
    setMessage({ tone: 'info', text: c.previewNote });

    try {
      const data = await requestJson<RunResponse>('/api/telegram/ecosystem/editorial');
      setPreviewResult(data);
      setMessage({ tone: 'info', text: c.previewDone });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: friendlyError(error instanceof ApiError ? error.payload : null, c.previewFailed),
      });
    } finally {
      setPreviewing(false);
    }
  }

  async function actOnDraft(
    draft: EditorialDraft,
    action: 'approve' | 'edit' | 'skip' | 'delay',
    body?: string
  ) {
    if (draftBusy) return;

    setDraftBusy(draft.id);
    setDraftNotices((current) => {
      const next = { ...current };
      delete next[draft.id];
      return next;
    });

    try {
      const payload: Record<string, unknown> = { action };
      if (action === 'approve' || action === 'edit') payload.expectedBodyHash = draft.bodyHash;
      if (action === 'edit') payload.body = body ?? '';
      if (action === 'skip') payload.reason = 'owner_skipped_from_workspace';
      if (action === 'delay') payload.reason = 'owner_delayed_from_workspace';

      const data = await requestJson<DraftActionResponse>(
        `/api/telegram/ecosystem/editorial/drafts/${encodeURIComponent(draft.id)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      if (!data.draft) throw new ApiError(500, data);

      setSnapshot((current) => ({
        ...current,
        drafts: current.drafts.map((entry) => (entry.id === data.draft?.id ? data.draft! : entry)),
        journal: data.journal ? [data.journal, ...current.journal] : current.journal,
      }));
      setDraftNotices((current) => ({ ...current, [draft.id]: c.actionDone }));
      setEditing(null);
      await refreshStatus();
    } catch (error) {
      const violations = payloadViolations(error instanceof ApiError ? error.payload : null);
      const detail = violations.length
        ? violations.map((violation) => violationLabel(violation.code, lang)).join(' · ')
        : friendlyError(error instanceof ApiError ? error.payload : null, c.actionFailed);

      setDraftNotices((current) => ({ ...current, [draft.id]: `${c.actionFailed} ${detail}` }));
    } finally {
      setDraftBusy(null);
    }
  }

  async function testSendDraft(draft: EditorialDraft) {
    if (draftBusy) return;

    setDraftBusy(draft.id);
    setDraftNotices((current) => {
      const next = { ...current };
      delete next[draft.id];
      return next;
    });

    try {
      const data = await requestJson<TestSendResponse>(
        `/api/telegram/ecosystem/editorial/drafts/${encodeURIComponent(draft.id)}/test-send`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }
      );

      setDraftNotices((current) => ({
        ...current,
        [draft.id]: data.sent ? c.testSent : c.testFailed,
      }));
    } catch (error) {
      setDraftNotices((current) => ({
        ...current,
        [draft.id]: `${c.testFailed} ${friendlyError(
          error instanceof ApiError ? error.payload : null,
          ''
        )}`.trim(),
      }));
    } finally {
      setDraftBusy(null);
    }
  }

  return (
    <div className="pw-page pw-editorial">
      <div className="pw-page-inner pw-editorial-inner">
        <header className="pw-editorial-head">
          <div>
            <p className="pw-kicker">{c.kicker}</p>
            <h1 className="pw-page-title">{c.title}</h1>
            <p className="pw-page-lede">{c.lede}</p>
          </div>
          <div className="pw-editorial-head-links">
            <Link className="pw-dash-infra-link" href="/admin/pierrot/dash">
              ← DASH
            </Link>
            <nav className="pw-segmented pw-editorial-lang" aria-label="Language">
              <Link href="?lang=ru" aria-current={lang === 'ru' ? 'page' : undefined}>
                {c.langRu}
              </Link>
              <Link href="?lang=en" aria-current={lang === 'en' ? 'page' : undefined}>
                {c.langEn}
              </Link>
            </nav>
          </div>
        </header>

        <div className="pw-editorial-badges">
          <span>{c.reviewBadge}</span>
          <span>{c.ownerBadge}</span>
          <button type="button" onClick={refreshStatus} disabled={refreshing}>
            {refreshing ? c.refreshing : c.refresh}
          </button>
        </div>

        {snapshot.storage !== 'available' && (
          <p className="pw-editorial-alert is-error" role="alert">
            {c.storageUnavailable}
          </p>
        )}

        {message && (
          <p
            className={`pw-editorial-alert is-${message.tone}`}
            role={message.tone === 'error' ? 'alert' : 'status'}
          >
            {message.text}
          </p>
        )}

        <section className="pw-editorial-grid" aria-label={c.live}>
          <section className="pw-editorial-panel">
            <header>
              <h2>{c.settingsTitle}</h2>
              <p>{c.settingsHint}</p>
            </header>

            <div className="pw-editorial-setting">
              <div>
                <strong>{c.editorialEnabled}</strong>
                <p>{c.editorialEnabledHint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={snapshot.settings.editorialEnabled}
                aria-label={c.editorialEnabled}
                className={`pw-editorial-switch ${
                  snapshot.settings.editorialEnabled ? 'is-on' : ''
                }`}
                disabled={savingKey !== null || snapshot.storage !== 'available'}
                onClick={() =>
                  changeSetting('editorial_enabled', !snapshot.settings.editorialEnabled)
                }
              >
                <span aria-hidden="true" />
                {savingKey === 'editorial_enabled'
                  ? c.saving
                  : snapshot.settings.editorialEnabled
                    ? c.on
                    : c.off}
              </button>
            </div>

            <div className="pw-editorial-setting">
              <div>
                <strong>{c.manualDay}</strong>
                <p>{c.manualDayHint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={snapshot.settings.manualDay}
                aria-label={c.manualDay}
                className={`pw-editorial-switch ${snapshot.settings.manualDay ? 'is-on' : ''}`}
                disabled={savingKey !== null || snapshot.storage !== 'available'}
                onClick={() => changeSetting('manual_day', !snapshot.settings.manualDay)}
              >
                <span aria-hidden="true" />
                {savingKey === 'manual_day' ? c.saving : snapshot.settings.manualDay ? c.on : c.off}
              </button>
            </div>

            {!snapshot.settings.editorialEnabled && (
              <p className="pw-editorial-note">{c.cycleOff}</p>
            )}
            {snapshot.settings.manualDay && <p className="pw-editorial-note">{c.manualDayOn}</p>}
          </section>

          <section className="pw-editorial-panel" aria-label={c.lastRunTitle}>
            <header>
              <h2>{c.lastRunTitle}</h2>
              <p>{c.lastRunHint}</p>
            </header>

            {snapshot.activeRun && (
              <p className="pw-editorial-running">
                {c.runningNow} · {c.started} {formatDate(snapshot.activeRun.startedAt, lang)}
              </p>
            )}

            {!snapshot.lastRun ? (
              <p className="pw-editorial-empty">{c.lastRunNever}</p>
            ) : (
              <div className="pw-editorial-last-run" data-run-status={snapshot.lastRun.status}>
                <p className="pw-editorial-last-run-status">
                  <span
                    className={`pw-dot ${
                      snapshot.lastRun.status === 'completed' ? 'pw-dot-growth' : 'pw-dot-missing'
                    }`}
                  />
                  {snapshot.lastRun.status === 'completed' ? c.completed : c.statusFailed}
                </p>
                <dl>
                  <div>
                    <dt>{c.started}</dt>
                    <dd>{formatDate(snapshot.lastRun.startedAt, lang)}</dd>
                  </div>
                  <div>
                    <dt>{c.finished}</dt>
                    <dd>{formatDate(snapshot.lastRun.finishedAt, lang)}</dd>
                  </div>
                  <div>
                    <dt>{c.draftsCount}</dt>
                    <dd>{snapshot.lastRun.draftCount}</dd>
                  </div>
                  <div>
                    <dt>{c.blockedCount}</dt>
                    <dd>{snapshot.lastRun.blockedCount}</dd>
                  </div>
                  <div>
                    <dt>{c.skippedCount}</dt>
                    <dd>{snapshot.lastRun.skippedCount}</dd>
                  </div>
                  <div>
                    <dt>{c.deliveredCount}</dt>
                    <dd>{snapshot.lastRun.delivered}</dd>
                  </div>
                </dl>
                <p className="pw-editorial-last-run-sources">
                  {(['flow', 'journal', 'temple'] as const).map((source) => (
                    <span key={source}>
                      {sourceLabel(source, lang)}: {snapshot.lastRun?.sources[source] ? '✓' : '—'}
                    </span>
                  ))}
                </p>
                {snapshot.lastRun.error && (
                  <p className="pw-editorial-error-code">{snapshot.lastRun.error}</p>
                )}
              </div>
            )}
          </section>
        </section>

        <section className="pw-editorial-grid" aria-label={c.sourcesTitle}>
          <section className="pw-editorial-panel">
            <header>
              <h2>{c.sourcesTitle}</h2>
              <p>{c.sourcesHint}</p>
            </header>
            <div className="pw-editorial-rows">
              {snapshot.sources.map((source) => (
                <div className="pw-editorial-row" key={source.key}>
                  <div>
                    <strong>{sourceLabel(source.key, lang)}</strong>
                    <p>
                      {source.eventCount} {c.sourceCount}
                      {source.lastEventAt
                        ? ` · ${c.sourceLast} ${formatDate(source.lastEventAt, lang)}`
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`pw-editorial-source-state ${source.eventCount > 0 ? 'is-ok' : ''}`}
                  >
                    {source.lastRunFoundEvents === null
                      ? source.eventCount > 0
                        ? c.sourceHasEvents
                        : c.sourceNotRun
                      : source.lastRunFoundEvents
                        ? c.sourceLastRunFound
                        : c.sourceLastRunEmpty}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="pw-editorial-panel" aria-label={c.formatsTitle}>
            <header>
              <h2>{c.formatsTitle}</h2>
              <p>{c.formatsHint}</p>
            </header>
            <div className="pw-editorial-formats">
              {snapshot.formats.map((format) => (
                <div className={`pw-editorial-format is-${format.state}`} key={format.format}>
                  <div>
                    <strong>{formatLabel(format.format, lang)}</strong>
                    <p>{formatGate(format.format, lang)}</p>
                    {format.reason && (
                      <p className="pw-editorial-format-reason">
                        {skipReasonLabel(format.reason, lang)}
                      </p>
                    )}
                    {format.violations.length > 0 && (
                      <ul className="pw-editorial-violations">
                        {format.violations.map((violation) => (
                          <li key={violation.code}>{violationLabel(violation.code, lang)}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <span>
                    {format.state === 'ready'
                      ? c.formatReady
                      : format.state === 'blocked'
                        ? c.formatBlocked
                        : c.formatSkipped}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </section>

        <section className="pw-editorial-panel pw-editorial-run" aria-label={c.runTitle}>
          <header>
            <h2>{c.runTitle}</h2>
            <p>{c.runHint}</p>
          </header>

          <div className="pw-editorial-run-actions">
            <button
              type="button"
              className="pw-editorial-button is-primary is-large"
              disabled={running || !runEnabled}
              onClick={runEditorial}
              data-testid="editorial-run"
            >
              {running ? c.runningButton : c.runButton}
            </button>
            <button
              type="button"
              className="pw-editorial-button is-large"
              disabled={previewing}
              onClick={previewEditorial}
              data-testid="editorial-preview"
            >
              {previewing ? c.previewingButton : c.previewButton}
            </button>
          </div>

          {!runEnabled && !running && (
            <p className="pw-editorial-note">
              {snapshot.storage !== 'available'
                ? c.storageUnavailable
                : snapshot.activeRun
                  ? c.runConflict
                  : c.runDisabled}
            </p>
          )}
          <p className="pw-editorial-note">{c.previewHint}</p>

          {runResult && (
            <div className="pw-editorial-result" data-testid="editorial-run-result">
              <header>
                <h3>{c.runResultTitle}</h3>
                <span>{c.persisted}</span>
              </header>
              {runResult.delivery && (
                <p className="pw-editorial-delivery">
                  {c.deliveredCount}: {runResult.delivery.ownerDrafts ?? 0} · {c.deliveryFailed}:{' '}
                  {runResult.delivery.failures ?? 0}
                </p>
              )}
              <ResultDetails
                drafts={runResult.drafts ?? []}
                blocked={runResult.blocked ?? []}
                skipped={runResult.skipped ?? []}
                persisted
                lang={lang}
              />
            </div>
          )}

          {previewResult && (
            <div className="pw-editorial-result is-preview" data-testid="editorial-preview-result">
              <header>
                <h3>{c.previewTitle}</h3>
                <span>{c.notPersisted}</span>
              </header>
              <p className="pw-editorial-note">{c.previewNote}</p>
              <ResultDetails
                drafts={previewResult.drafts ?? []}
                blocked={previewResult.blocked ?? []}
                skipped={previewResult.skipped ?? []}
                persisted={false}
                lang={lang}
              />
            </div>
          )}
        </section>

        <section className="pw-editorial-drafts" aria-label={c.draftsTitle}>
          <header className="pw-editorial-section-head">
            <div>
              <h2>{c.draftsTitle}</h2>
              <p>{c.draftsHint}</p>
            </div>
            <span>{snapshot.drafts.length}</span>
          </header>

          {snapshot.drafts.length === 0 ? (
            <div className="pw-editorial-empty-state">
              <p>{c.noDrafts}</p>
              <p>{c.noDraftsHint}</p>
            </div>
          ) : (
            <div className="pw-editorial-draft-list">
              {snapshot.drafts.map((draft) => (
                <DraftCard
                  key={draft.id}
                  draft={draft}
                  publication={publicationByDraft.get(draft.id) ?? null}
                  journal={journalByDraft.get(draft.id) ?? []}
                  lang={lang}
                  editing={editing}
                  busy={draftBusy === draft.id}
                  notice={draftNotices[draft.id] ?? null}
                  onStartEdit={() => setEditing({ id: draft.id, body: draft.body })}
                  onChangeEdit={(body) => setEditing({ id: draft.id, body })}
                  onCancelEdit={() => setEditing(null)}
                  onAction={(action, body) => actOnDraft(draft, action, body)}
                  onTestSend={() => testSendDraft(draft)}
                />
              ))}
            </div>
          )}
        </section>

        <section className="pw-editorial-panel pw-editorial-journal" aria-label={c.audit}>
          <header>
            <h2>{c.audit}</h2>
            <p>{c.lastRunHint}</p>
          </header>
          {snapshot.journal.length === 0 ? (
            <p className="pw-editorial-empty">{c.noAudit}</p>
          ) : (
            <ul>
              {snapshot.journal.slice(0, 12).map((entry, index) => (
                <li key={`${entry.createdAt}:${entry.action}:${index}`}>
                  <span>{journalActionLabel(entry.action, lang)}</span>
                  <span>{statusLabel(entry.status, lang)}</span>
                  {entry.reason && <span>{skipReasonLabel(entry.reason, lang)}</span>}
                  <time>{formatDate(entry.createdAt, lang)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
