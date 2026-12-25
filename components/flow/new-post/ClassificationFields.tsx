'use client';

import { useEffect, useState } from 'react';
import { FLOW_CATEGORIES } from '@/lib/flow/categories';
import {
  FLOW_FORMATS,
  FLOW_PROJECTS,
  readFlowClassification,
  type FlowClassification,
} from '@/lib/flow/classification';
import { telegramAuthHeaders } from '@/lib/telegram/clientAuth';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const labelClass =
  'block text-[11px] uppercase leading-none tracking-[0.1em] text-[var(--mute-text)]';
const selectClass =
  'mt-2 w-full appearance-none border-0 border-b border-[var(--ln,rgba(0,0,0,0.12))] bg-transparent px-0 pb-1.5 text-sm text-[var(--ink)] outline-none focus-visible:border-[var(--ink)] disabled:opacity-30';

/**
 * Classification inside the existing Flow editor panel — edit mode only.
 * Category / Project / Format are independent axes; saving them is separate
 * from saving the post and never closes the editor.
 */
export default function ClassificationFields({
  itemId,
  metadata,
  onSaved,
}: {
  itemId: string;
  metadata: Record<string, unknown> | null | undefined;
  onSaved?: (classification: FlowClassification) => void;
}) {
  const [value, setValue] = useState<FlowClassification>(() =>
    readFlowClassification(metadata)
  );
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue(readFlowClassification(metadata));
    setState('idle');
    setError(null);
    // Re-seed only when a different item is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  const axes = [
    {
      key: 'category' as const,
      label: 'Category',
      options: FLOW_CATEGORIES,
    },
    { key: 'project' as const, label: 'Project', options: FLOW_PROJECTS },
    { key: 'format' as const, label: 'Format', options: FLOW_FORMATS },
  ];

  const save = async () => {
    setState('saving');
    setError(null);
    try {
      const res = await fetch(
        `/api/flow/items/${encodeURIComponent(itemId)}/classification`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...telegramAuthHeaders(),
          },
          body: JSON.stringify(value),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to save classification.');
      }
      const saved = readFlowClassification({
        category: data.classification?.category,
        project: data.classification?.project,
        format: data.classification?.format,
      });
      setValue(saved);
      setState('saved');
      onSaved?.(saved);
    } catch (err) {
      setState('error');
      setError(
        err instanceof Error ? err.message : 'Failed to save classification.'
      );
    }
  };

  return (
    <div className="mt-6" aria-label="Classification">
      <div className="flex flex-wrap gap-x-6 gap-y-4">
        {axes.map((axis) => (
          <label key={axis.key} className="min-w-[8rem] flex-1">
            <span className={labelClass}>{axis.label}</span>
            <select
              aria-label={axis.label}
              value={value[axis.key] ?? ''}
              disabled={state === 'saving'}
              onChange={(event) => {
                const next = event.target.value;
                setValue((current) => ({
                  ...current,
                  [axis.key]: next === '' ? null : next,
                }));
                setState('idle');
              }}
              className={selectClass}
            >
              <option value="">—</option>
              {axis.options.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-4">
        <button
          type="button"
          onClick={() => void save()}
          disabled={state === 'saving'}
          className="min-h-11 px-0 text-[11px] uppercase leading-none tracking-[0.1em] text-[var(--mute-text)] transition-colors hover:text-[var(--ink)] focus-visible:text-[var(--ink)] focus-visible:outline-none disabled:opacity-30"
        >
          Save classification
        </button>
        {state === 'saving' && (
          <span role="status" className={labelClass}>
            Saving…
          </span>
        )}
        {state === 'saved' && (
          <span role="status" className={labelClass}>
            Saved
          </span>
        )}
      </div>
      {error && (
        <p className="mt-2 text-xs leading-relaxed text-[var(--mute-text)]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
