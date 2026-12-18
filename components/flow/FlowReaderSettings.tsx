'use client';

import { Check, FolderOpen, LayoutGrid, Minus, Plus, Rows3 } from 'lucide-react';

import { FLOW_CATEGORIES } from '@/lib/flow/categories';
import {
  FLOW_READER_FONT_SCALE_MAX,
  FLOW_READER_FONT_SCALE_MIN,
  FLOW_READER_LINE_HEIGHT_MAX,
  FLOW_READER_LINE_HEIGHT_MIN,
  type FlowReaderPrefs,
  type FlowReaderTheme,
  type FlowReaderView,
} from '@/lib/flow/readerState';

type Props = {
  prefs: FlowReaderPrefs;
  onChange: (patch: Partial<Omit<FlowReaderPrefs, 'version'>>) => void;
};

const THEMES: Array<{ value: FlowReaderTheme; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'sepia', label: 'Sepia' },
  { value: 'dark', label: 'Dark' },
];

const VIEWS: Array<{ value: FlowReaderView; label: string; Icon: typeof Rows3 }> = [
  { value: 'feed', label: 'Feed', Icon: Rows3 },
  { value: 'grid', label: 'Grid', Icon: LayoutGrid },
  { value: 'categories', label: 'Categories', Icon: FolderOpen },
];

const FONT_STEP = 0.1;

/**
 * Presentational appearance controls. Persistence and validation stay in
 * `lib/flow/readerState`; this component only emits small patches.
 */
export default function FlowReaderSettings({ prefs, onChange }: Props) {
  const percent = `${Math.round(prefs.fontScale * 100)}%`;
  const canDecrease = prefs.fontScale > FLOW_READER_FONT_SCALE_MIN + 0.001;
  const canIncrease = prefs.fontScale < FLOW_READER_FONT_SCALE_MAX - 0.001;

  return (
    <div className="flow-reader-settings">
      <fieldset className="flow-reader-settings__group">
        <legend className="flow-reader-settings__legend">View</legend>

        <div className="flow-reader-settings__views" role="group" aria-label="Flow view">
          {VIEWS.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              className="flow-reader-settings__view"
              aria-pressed={prefs.view === value}
              onClick={() => onChange({ view: value })}
            >
              <Icon size={15} strokeWidth={1.5} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {prefs.view === 'categories' && (
          <div className="flow-reader-settings__categories" role="group" aria-label="Category">
            {FLOW_CATEGORIES.map((category) => (
              <button
                key={category.slug}
                type="button"
                className="flow-reader-settings__category"
                aria-pressed={prefs.category === category.slug}
                onClick={() =>
                  onChange({
                    category: prefs.category === category.slug ? null : category.slug,
                  })
                }
              >
                {prefs.category === category.slug && <Check size={12} aria-hidden="true" />}
                {category.label}
              </button>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset className="flow-reader-settings__group">
        <legend className="flow-reader-settings__legend">Theme</legend>

        <div className="flow-reader-settings__themes">
          {THEMES.map((theme) => (
            <button
              key={theme.value}
              type="button"
              className="flow-reader-settings__theme"
              aria-pressed={prefs.theme === theme.value}
              onClick={() => onChange({ theme: theme.value })}
            >
              {prefs.theme === theme.value && <Check size={13} aria-hidden="true" />}
              {theme.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flow-reader-settings__group">
        <div className="flow-reader-settings__row">
          <span className="flow-reader-settings__legend" id="flow-reader-size-label">
            Text size
          </span>
          <span className="flow-reader-settings__value" aria-live="polite">
            {percent}
          </span>
        </div>

        <div
          className="flow-reader-settings__stepper"
          role="group"
          aria-labelledby="flow-reader-size-label"
        >
          <button
            type="button"
            className="flow-reader-settings__step"
            onClick={() =>
              onChange({
                fontScale: Math.round((prefs.fontScale - FONT_STEP) * 100) / 100,
              })
            }
            disabled={!canDecrease}
            aria-label="Decrease text size"
          >
            <Minus size={16} aria-hidden="true" />
          </button>

          <span className="flow-reader-settings__step-divider" aria-hidden="true" />

          <button
            type="button"
            className="flow-reader-settings__step"
            onClick={() =>
              onChange({
                fontScale: Math.round((prefs.fontScale + FONT_STEP) * 100) / 100,
              })
            }
            disabled={!canIncrease}
            aria-label="Increase text size"
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flow-reader-settings__group">
        <div className="flow-reader-settings__row">
          <label className="flow-reader-settings__legend" htmlFor="flow-reader-line-height">
            Line spacing
          </label>
          <span className="flow-reader-settings__value">{prefs.lineHeight.toFixed(2)}</span>
        </div>

        <input
          id="flow-reader-line-height"
          className="flow-reader-settings__range"
          type="range"
          min={FLOW_READER_LINE_HEIGHT_MIN}
          max={FLOW_READER_LINE_HEIGHT_MAX}
          step={0.05}
          value={prefs.lineHeight}
          onChange={(event) => onChange({ lineHeight: Number(event.target.value) })}
        />
      </div>

      <p className="flow-reader-settings__note">
        Appearance stays on this device. Nothing about you is stored.
      </p>
    </div>
  );
}
