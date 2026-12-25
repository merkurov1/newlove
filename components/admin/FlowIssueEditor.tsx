'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';

export type EditableIssueEntryData = {
  id: string;
  type: string;
  title: string;
  body: string;
  description: string;
  alt: string;
  caption: string;
  url: string | null;
  publishedAt: string;
};

export type EditableIssueData = {
  id: string;
  title: string;
  slug: string;
  lang: 'ru' | 'en';
  number: number | null;
  previewHtml: string;
  previewEmailHtml?: string;
  previewText?: string;
  journal?: {
    theme: string; column: string[]; subject: string; preheader: string;
    offer: 'temple' | 'card' | 'kitchen' | 'bar'; selectedIds: string[];
    coverId: string | null; pierrotLine: string;
  };
  allMaterials?: EditableIssueEntryData[];
  summary: string;
  pierrotIntro: string[];
  lead: EditableIssueEntryData | null;
  latest: EditableIssueEntryData[];
  links: EditableIssueEntryData[];
  videos: EditableIssueEntryData[];
  photos: EditableIssueEntryData[];
  composition?: {
    concept: string;
    parts: { title: string; kind: string; count: number }[];
    ledger: {
      id: string;
      title: string;
      type: string;
      role: string;
      reason: string;
      partIndex: number | null;
    }[];
    complete: boolean;
    diagnostics: {
      source_count: number;
      assigned_count: number;
      unassigned_count: number;
      duplicate_count: number;
      other_edition_count: number;
      ai_allowed_count: number;
      model_analysis_count: number;
      heuristic_analysis_count: number;
      column_source: 'model' | 'fallback';
      issues: string[];
    } | null;
  } | null;
};

type ArraySection = 'latest' | 'links' | 'videos' | 'photos';

type SectionsState = {
  lead: EditableIssueEntryData | null;
  latest: EditableIssueEntryData[];
  links: EditableIssueEntryData[];
  videos: EditableIssueEntryData[];
  photos: EditableIssueEntryData[];
};

const SECTION_LABELS: Record<ArraySection, string> = {
  latest: 'Последнее в потоке',
  links: 'Ссылки',
  videos: 'Видео',
  photos: 'Кадры',
};

function formatDate(value: string): string {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function cloneIssue(issue: EditableIssueData): SectionsState {
  return {
    lead: issue.lead ? { ...issue.lead } : null,
    latest: issue.latest.map((entry) => ({ ...entry })),
    links: issue.links.map((entry) => ({ ...entry })),
    videos: issue.videos.map((entry) => ({ ...entry })),
    photos: issue.photos.map((entry) => ({ ...entry })),
  };
}

function editableEntry(entry: EditableIssueEntryData) {
  return {
    id: entry.id,
    title: entry.title,
    body: entry.body,
    description: entry.description,
    alt: entry.alt,
    caption: entry.caption,
  };
}

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <span className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-[#89827B]">
      {children}
    </span>
  );
}

function EntryCard({
  entry,
  index,
  section,
  total,
  onMove,
  onRemove,
  onChange,
}: {
  entry: EditableIssueEntryData;
  index: number;
  section: ArraySection;
  total: number;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onChange: (field: 'title' | 'body' | 'description' | 'alt' | 'caption', value: string) => void;
}) {
  return (
    <article className="border-t border-[#EAE6E1] py-5 first:border-t-0 first:pt-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
          <span className="rounded bg-[#F4EFEA] px-2 py-0.5 text-[#1C1A1B]">
            {entry.type || 'item'}
          </span>
          <span>{formatDate(entry.publishedAt)}</span>
          {entry.url && (
            <a
              href={entry.url}
              target="_blank"
              rel="noreferrer"
              className="normal-case tracking-normal text-[#990F3D] hover:underline"
            >
              источник ↗
            </a>
          )}
        </div>

        <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em]">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            className="text-[#89827B] hover:text-[#1C1A1B] disabled:opacity-25"
            aria-label="Переместить выше"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            className="text-[#89827B] hover:text-[#1C1A1B] disabled:opacity-25"
            aria-label="Переместить ниже"
          >
            ↓
          </button>
          <button type="button" onClick={onRemove} className="text-[#89827B] hover:text-red-700">
            убрать
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <label className="block">
          <FieldLabel>Заголовок</FieldLabel>
          <input
            value={entry.title}
            onChange={(event) => onChange('title', event.target.value)}
            className="w-full border border-[#D9D3CD] bg-white px-3 py-2 text-sm outline-none focus:border-[#990F3D]"
          />
        </label>

        <label className="block">
          <FieldLabel>Текст</FieldLabel>
          <textarea
            value={entry.body}
            onChange={(event) => onChange('body', event.target.value)}
            rows={3}
            className="w-full resize-y border border-[#D9D3CD] bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-[#990F3D]"
          />
        </label>

        {section === 'links' && (
          <label className="block">
            <FieldLabel>Описание ссылки</FieldLabel>
            <textarea
              value={entry.description}
              onChange={(event) => onChange('description', event.target.value)}
              rows={2}
              className="w-full resize-y border border-[#D9D3CD] bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-[#990F3D]"
            />
          </label>
        )}

        {section === 'photos' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <FieldLabel>Alt</FieldLabel>
              <input
                value={entry.alt}
                onChange={(event) => onChange('alt', event.target.value)}
                className="w-full border border-[#D9D3CD] bg-white px-3 py-2 text-sm outline-none focus:border-[#990F3D]"
              />
            </label>
            <label className="block">
              <FieldLabel>Подпись</FieldLabel>
              <input
                value={entry.caption}
                onChange={(event) => onChange('caption', event.target.value)}
                className="w-full border border-[#D9D3CD] bg-white px-3 py-2 text-sm outline-none focus:border-[#990F3D]"
              />
            </label>
          </div>
        )}
      </div>
    </article>
  );
}

export default function FlowIssueEditor({ issue }: { issue: EditableIssueData }) {
  const [title, setTitle] = useState(issue.title);
  const [summary, setSummary] = useState(issue.summary || '');
  const [pierrotIntro, setPierrotIntro] = useState((issue.pierrotIntro || []).join('\n\n'));
  const [sections, setSections] = useState<SectionsState>(() => cloneIssue(issue));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [previewHtml, setPreviewHtml] = useState(issue.previewHtml);
  const [previewEmailHtml, setPreviewEmailHtml] = useState(issue.previewEmailHtml || '');
  const [previewText, setPreviewText] = useState(issue.previewText || '');
  const [previewMode, setPreviewMode] = useState<'web' | 'email' | 'text'>('web');
  const [theme, setTheme] = useState(issue.journal?.theme || issue.summary || '');
  const [column, setColumn] = useState((issue.journal?.column || issue.pierrotIntro || []).join('\n\n'));
  const [subject, setSubject] = useState(issue.journal?.subject || '');
  const [preheader, setPreheader] = useState(issue.journal?.preheader || '');
  const [offer, setOffer] = useState(issue.journal?.offer || 'temple');
  const [pierrotLine, setPierrotLine] = useState(issue.journal?.pierrotLine || '');
  const [selectedIds, setSelectedIds] = useState<string[]>(issue.journal?.selectedIds || []);
  const [coverId, setCoverId] = useState<string | null>(issue.journal?.coverId || null);
  const [showPreview, setShowPreview] = useState(false);

  const counts = useMemo(
    () => ({
      latest: sections.latest.length,
      links: sections.links.length,
      videos: sections.videos.length,
      photos: sections.photos.length,
    }),
    [sections]
  );

  function updateLead(field: 'title' | 'body', value: string) {
    setSections((current) =>
      current.lead
        ? {
            ...current,
            lead: { ...current.lead, [field]: value },
          }
        : current
    );
  }

  function updateEntry(
    section: ArraySection,
    index: number,
    field: 'title' | 'body' | 'description' | 'alt' | 'caption',
    value: string
  ) {
    setSections((current) => ({
      ...current,
      [section]: current[section].map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, [field]: value } : entry
      ),
    }));
  }

  function moveEntry(section: ArraySection, index: number, direction: -1 | 1) {
    setSections((current) => {
      const next = [...current[section]];
      const target = index + direction;

      if (target < 0 || target >= next.length) return current;

      [next[index], next[target]] = [next[target], next[index]];

      return { ...current, [section]: next };
    });
  }

  function removeEntry(section: ArraySection, index: number) {
    setSections((current) => ({
      ...current,
      [section]: current[section].filter((_, entryIndex) => entryIndex !== index),
    }));
  }

  async function save() {
    setSaving(true);
    setError('');
    setMessage('');

    try {
      const response = await fetch(`/api/admin/flow-issues/${encodeURIComponent(issue.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title,
          sections: {
            summary: theme,
            journal: {
              theme,
              column: column.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean),
              subject,
              preheader,
              offer,
              selectedIds,
              coverId,
              pierrotLine,
            },
            pierrotIntro: pierrotIntro
              .split(/\n{2,}/)
              .map((paragraph) => paragraph.trim())
              .filter(Boolean),
            lead: sections.lead ? editableEntry(sections.lead) : null,
            latest: sections.latest.map(editableEntry),
            links: sections.links.map(editableEntry),
            videos: sections.videos.map(editableEntry),
            photos: sections.photos.map(editableEntry),
          },
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Не удалось сохранить выпуск.');
      }

      if (typeof data.htmlWeb === 'string') setPreviewHtml(data.htmlWeb);
      if (typeof data.htmlEmail === 'string') setPreviewEmailHtml(data.htmlEmail);
      if (typeof data.textEmail === 'string') setPreviewText(data.textEmail);
      setShowPreview(true);

      setMessage('Сохранено. Веб-версия, email и текст пересобраны.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить выпуск.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <header className="border-b border-[#1C1A1B]/15 pb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#990F3D]">
              Flow / Issue editor
            </p>
            <h1 className="mt-3 font-serif text-4xl tracking-tight">Редактура выпуска</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#1C1A1B]/60">
              Можно править текст, менять порядок и убирать материалы. Состав источников фиксирован,
              а оригинальные записи Flow не изменяются.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Link href="/admin/flow-issues" className="text-[#89827B] hover:text-[#1C1A1B]">
              ← К выпускам
            </Link>
            <button
              type="button"
              onClick={() => setShowPreview((current) => !current)}
              disabled={!previewHtml}
              className="border border-[#1C1A1B]/20 px-3 py-2 font-mono uppercase tracking-wider hover:border-[#990F3D] disabled:opacity-40"
            >
              {showPreview ? 'Скрыть предпросмотр' : 'Предпросмотр'}
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
          <span>{issue.lang.toUpperCase()}</span>
          {issue.number != null && <span>№ {issue.number}</span>}
          <span>{issue.slug}</span>
        </div>
      </header>

      {issue.composition && (
        <section className="mt-6 border border-[#1C1A1B]/15 bg-[#FCFAF7] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE6E1] pb-3">
            <h2 className="font-serif text-xl">Редакционная композиция</h2>
            <span
              className={`font-mono text-[10px] uppercase tracking-[0.12em] ${
                issue.composition.complete ? 'text-[#356B4D]' : 'text-red-700'
              }`}
            >
              {issue.composition.complete ? 'Покрытие полное' : 'Покрытие неполное'}
            </span>
          </div>

          <p className="mt-3 text-sm leading-6 text-[#1C1A1B]/70">
            {issue.composition.concept || 'Концепция не задана.'}
          </p>

          {issue.composition.diagnostics && (
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#89827B]">
              <span>Источников: {issue.composition.diagnostics.source_count}</span>
              <span>Учтено: {issue.composition.diagnostics.assigned_count}</span>
              <span>Без места: {issue.composition.diagnostics.unassigned_count}</span>
              <span>Дубликатов: {issue.composition.diagnostics.duplicate_count}</span>
              <span>Другое издание: {issue.composition.diagnostics.other_edition_count}</span>
              <span>
                Колонка: {issue.composition.diagnostics.column_source === 'model' ? 'модель' : 'локальная'}
              </span>
            </div>
          )}

          {issue.composition.parts.length > 0 && (
            <ol className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              {issue.composition.parts.map((part, index) => (
                <li key={`${part.kind}-${index}`} className="border border-[#EAE6E1] bg-white px-3 py-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
                    {part.kind} · {part.count}
                  </span>
                  <p className="mt-1 leading-5">{part.title}</p>
                </li>
              ))}
            </ol>
          )}

          {!issue.composition.complete && issue.composition.diagnostics?.issues.length ? (
            <div role="alert" className="mt-4 border-l-2 border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
              {issue.composition.diagnostics.issues.slice(0, 5).map((problem) => (
                <p key={problem}>{problem}</p>
              ))}
            </div>
          ) : null}

          <details className="mt-4">
            <summary className="cursor-pointer font-mono text-xs text-[#89827B]">
              Реестр материалов ({issue.composition.ledger.length})
            </summary>
            <ul className="mt-3 max-h-72 divide-y divide-[#EAE6E1] overflow-y-auto text-xs">
              {issue.composition.ledger.map((entry) => (
                <li key={entry.id} className="py-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#990F3D]">
                    {entry.role} · {entry.type}
                  </span>
                  <p className="mt-1 leading-5 text-[#1C1A1B]/80">{entry.title || entry.id}</p>
                  <p className="mt-0.5 leading-5 text-[#89827B]">{entry.reason}</p>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      {showPreview && (
        <div className="mt-6 border border-[#1C1A1B]/15 bg-white">
          <div className="flex gap-2 border-b border-[#EAE6E1] p-3">
            {([['web', 'Выпуск'], ['email', 'Письмо'], ['text', 'Текст']] as const).map(([mode, label]) => (
              <button key={mode} type="button" onClick={() => setPreviewMode(mode)}
                className={`px-3 py-2 font-mono text-xs uppercase tracking-wider ${previewMode === mode ? 'bg-[#990F3D] text-white' : 'text-[#89827B]'}`}>
                {label}
              </button>
            ))}
            <span className="ml-auto self-center text-xs text-[#89827B]">{subject} · {preheader}</span>
          </div>
          {previewMode === 'text' ? (
            <pre className="max-h-[720px] overflow-auto whitespace-pre-wrap p-5 font-mono text-xs leading-6">{previewText || 'Текст появится после сохранения.'}</pre>
          ) : (previewMode === 'email' ? previewEmailHtml : previewHtml) ? (
            <iframe title="Предпросмотр" srcDoc={previewMode === 'email' ? previewEmailHtml : previewHtml} sandbox="" className="h-[720px] w-full border-0 bg-white" />
          ) : (
            <p className="p-5 text-sm text-[#89827B]">Предпросмотр появится после сохранения.</p>
          )}
        </div>
      )}

      <section className="mt-8">
        <label className="block">
          <FieldLabel>Заголовок выпуска</FieldLabel>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full border border-[#D9D3CD] bg-white px-4 py-3 font-serif text-2xl outline-none focus:border-[#990F3D]"
          />
        </label>

        <label className="mt-4 block">
          <FieldLabel>Summary / О чём выпуск</FieldLabel>
          <input
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={240}
            className="w-full border border-[#D9D3CD] bg-white px-4 py-3 text-sm outline-none focus:border-[#990F3D]"
          />
        </label>

        <label className="mt-4 block">
          <FieldLabel>Колонка Пьеро (legacy, синхронизируется с колонкой ниже)</FieldLabel>
          <textarea
            value={pierrotIntro}
            onChange={(event) => setPierrotIntro(event.target.value)}
            rows={7}
            className="w-full resize-y border border-[#D9D3CD] bg-white px-4 py-3 text-sm leading-6 outline-none focus:border-[#990F3D]"
          />
        </label>
      </section>


      <section className="mt-8 border border-[#1C1A1B]/15 bg-white p-5 sm:p-7">
        <h2 className="font-serif text-2xl">Journal: тема, письмо, оффер</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2"><FieldLabel>Тема одной фразой</FieldLabel>
            <input value={theme} onChange={(e) => setTheme(e.target.value)} className="w-full border border-[#D9D3CD] px-3 py-2 text-sm outline-none focus:border-[#990F3D]" /></label>
          <label className="block"><FieldLabel>Subject письма</FieldLabel>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full border border-[#D9D3CD] px-3 py-2 text-sm outline-none focus:border-[#990F3D]" /></label>
          <label className="block"><FieldLabel>Preheader</FieldLabel>
            <input value={preheader} onChange={(e) => setPreheader(e.target.value)} className="w-full border border-[#D9D3CD] px-3 py-2 text-sm outline-none focus:border-[#990F3D]" /></label>
          <label className="block"><FieldLabel>Оффер недели</FieldLabel>
            <select value={offer} onChange={(e) => setOffer(e.target.value as typeof offer)} className="w-full border border-[#D9D3CD] bg-white px-3 py-2 text-sm outline-none focus:border-[#990F3D]">
              <option value="temple">Temple</option><option value="card">Открытка £29</option>
              <option value="kitchen">Kitchen</option><option value="bar">Pierrot’s Bar</option>
            </select></label>
          <label className="block"><FieldLabel>Пьеро одной строкой</FieldLabel>
            <input value={pierrotLine} onChange={(e) => setPierrotLine(e.target.value)} className="w-full border border-[#D9D3CD] px-3 py-2 text-sm outline-none focus:border-[#990F3D]" /></label>
          <label className="block sm:col-span-2"><FieldLabel>Колонка (120–180 слов, пустая строка между абзацами)</FieldLabel>
            <textarea value={column} onChange={(e) => setColumn(e.target.value)} rows={7} className="w-full resize-y border border-[#D9D3CD] px-3 py-2 text-sm leading-6 outline-none focus:border-[#990F3D]" />
            <span className="mt-1 block text-xs text-[#89827B]">{column.trim() ? column.trim().split(/\s+/).length : 0} слов</span></label>
        </div>
      </section>

      <section className="mt-8 border border-[#1C1A1B]/15 bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#EAE6E1] pb-3">
          <h2 className="font-serif text-2xl">Отбор в выпуск</h2>
          <span className={`font-mono text-xs ${selectedIds.length >= 7 && selectedIds.length <= 9 ? 'text-[#356B4D]' : 'text-red-700'}`}>
            {selectedIds.length} из 7–9
          </span>
        </div>
        <p className="mt-3 text-sm text-[#89827B]">Чекбокс — в выпуск, стрелки — порядок, радио — обложка. Остальное уйдёт строкой «Ещё во Flow».</p>
        <ul className="mt-4 divide-y divide-[#EAE6E1]">
          {(issue.allMaterials || []).map((entry) => {
            const index = selectedIds.indexOf(entry.id);
            const checked = index >= 0;
            return (
              <li key={entry.id} className="flex items-center gap-3 py-3">
                <input type="checkbox" checked={checked} aria-label={`В выпуск: ${entry.title}`}
                  onChange={() => setSelectedIds((cur) => checked ? cur.filter((id) => id !== entry.id) : cur.length >= 9 ? cur : [...cur, entry.id])} />
                <span className="w-6 font-mono text-xs text-[#990F3D]">{checked ? index + 1 : '—'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{entry.title || entry.body.slice(0, 90) || entry.id}</span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#89827B]">{entry.type} · {formatDate(entry.publishedAt)}</span>
                </span>
                <label className="flex items-center gap-1 text-xs text-[#89827B]">
                  <input type="radio" name="journal-cover" checked={coverId === entry.id} onChange={() => setCoverId(entry.id)} /> обложка
                </label>
                <button type="button" disabled={!checked || index === 0} aria-label="Выше"
                  onClick={() => setSelectedIds((cur) => { const next=[...cur]; [next[index-1],next[index]]=[next[index],next[index-1]]; return next; })}
                  className="disabled:opacity-25">↑</button>
                <button type="button" disabled={!checked || index === selectedIds.length - 1} aria-label="Ниже"
                  onClick={() => setSelectedIds((cur) => { const next=[...cur]; [next[index+1],next[index]]=[next[index],next[index+1]]; return next; })}
                  className="disabled:opacity-25">↓</button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-10 border border-[#1C1A1B]/15 bg-white p-5 sm:p-7">
        <div className="mb-4 flex items-baseline justify-between border-b border-[#EAE6E1] pb-3">
          <h2 className="font-serif text-2xl">Lead</h2>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
            {sections.lead ? '1 материал' : 'нет'}
          </span>
        </div>

        {sections.lead ? (
          <article>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
                <span className="rounded bg-[#F4EFEA] px-2 py-0.5 text-[#1C1A1B]">
                  {sections.lead.type || 'item'}
                </span>
                <span>{formatDate(sections.lead.publishedAt)}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSections((current) => ({
                    ...current,
                    lead: null,
                  }))
                }
                className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B] hover:text-red-700"
              >
                убрать lead
              </button>
            </div>

            <div className="space-y-3">
              <label className="block">
                <FieldLabel>Заголовок</FieldLabel>
                <input
                  value={sections.lead.title}
                  onChange={(event) => updateLead('title', event.target.value)}
                  className="w-full border border-[#D9D3CD] bg-white px-3 py-2 text-sm outline-none focus:border-[#990F3D]"
                />
              </label>
              <label className="block">
                <FieldLabel>Текст</FieldLabel>
                <textarea
                  value={sections.lead.body}
                  onChange={(event) => updateLead('body', event.target.value)}
                  rows={6}
                  className="w-full resize-y border border-[#D9D3CD] bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-[#990F3D]"
                />
              </label>
            </div>
          </article>
        ) : (
          <p className="text-sm text-[#89827B]">Lead удалён. Выпуск будет начинаться с рубрик.</p>
        )}
      </section>

      {(Object.keys(SECTION_LABELS) as ArraySection[]).map((section) => (
        <section key={section} className="mt-8 border border-[#1C1A1B]/15 bg-white p-5 sm:p-7">
          <div className="mb-4 flex items-baseline justify-between border-b border-[#EAE6E1] pb-3">
            <h2 className="font-serif text-2xl">{SECTION_LABELS[section]}</h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
              {counts[section]} материалов
            </span>
          </div>

          {sections[section].length === 0 ? (
            <p className="text-sm text-[#89827B]">Пусто. Раздел будет скрыт в выпуске.</p>
          ) : (
            sections[section].map((entry, index) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                index={index}
                section={section}
                total={sections[section].length}
                onMove={(direction) => moveEntry(section, index, direction)}
                onRemove={() => removeEntry(section, index)}
                onChange={(field, value) => updateEntry(section, index, field, value)}
              />
            ))
          )}
        </section>
      ))}

      <div className="sticky bottom-4 z-10 mt-8 border border-[#1C1A1B]/15 bg-[#FAF8F5]/95 p-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 text-sm">
            {error && (
              <p className="text-red-800" role="alert">
                {error}
              </p>
            )}
            {!error && message && (
              <p className="text-[#356B4D]" role="status">
                {message}
              </p>
            )}
            {!error && !message && (
              <p className="text-[#89827B]">Правки сохраняются только в выпуске, не в Flow.</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !title.trim() || ((issue.allMaterials?.length || 0) >= 7 && (selectedIds.length < 7 || selectedIds.length > 9))}
            className="inline-flex min-h-11 items-center bg-[#990F3D] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#7E0C33] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Сохраняю…' : 'Сохранить выпуск'}
          </button>
        </div>
      </div>
    </div>
  );
}
