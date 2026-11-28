/** @jest-environment node */

import {
  FLOW_ONE,
  FLOW_TWO,
  JOURNAL,
  PIERROT_NOTE,
  PROJECT,
  TEMPLE,
  allSourceEvents,
  normalized,
  NOW,
} from '../testing/fixtures';
import { composeDraft, ComposeError, FORMAT_LABELS, PIERROT_SIGNATURE } from '../compose';
import { validateDraft } from '../verify';
import { EDITORIAL_FORMATS, type EditorialEventInput, type EditorialFormat } from '../types';

const CASES: Record<EditorialFormat, EditorialEventInput[]> = {
  daily_summary: allSourceEvents(),
  project_update: [PROJECT],
  flow_selection: [FLOW_ONE, FLOW_TWO],
  temple_report: [TEMPLE],
  personal_activity: [FLOW_ONE],
  pierrot_note: [PIERROT_NOTE],
};

describe('six-format deterministic composer', () => {
  for (const format of EDITORIAL_FORMATS) {
    it(`composes ${format} only from source payload facts`, () => {
      const events = CASES[format].map(normalized);
      const composed = composeDraft({ format, events, now: NOW });
      const validation = validateDraft({
        id: '11111111-1111-4111-8111-111111111111',
        channelKey: 'main',
        format,
        body: composed.body,
        sourceKeys: composed.sourceKeys,
        events,
        recentDrafts: [],
        manualCovered: [],
        now: NOW,
      });

      expect(composed.body.startsWith(FORMAT_LABELS[format])).toBe(true);
      expect(composed.body.trim().endsWith(PIERROT_SIGNATURE)).toBe(true);
      expect(composed.body).not.toContain('— Антон');
      expect(composed.sourceKeys.length).toBeGreaterThan(0);
      if (!validation.ok) {
        throw new Error(`${format}: ${JSON.stringify(validation.violations)}`);
      }
      expect(validation).toMatchObject({ ok: true });
    });
  }

  it('is reproducible for the same input', () => {
    const events = allSourceEvents().map(normalized);

    expect(composeDraft({ format: 'daily_summary', events, now: NOW }).body).toBe(
      composeDraft({ format: 'daily_summary', events, now: NOW }).body
    );
  });

  it('uses a payload number, not an invented one', () => {
    const body = composeDraft({
      format: 'temple_report',
      events: [normalized(TEMPLE)],
      now: NOW,
    }).body;

    expect(body).toContain('31');
    expect(body).toContain('84');
  });

  it('refuses to invent a missing required fact', () => {
    const broken: EditorialEventInput = {
      ...PROJECT,
      payload: { project: 'Flow' },
    };

    expect(() =>
      composeDraft({ format: 'project_update', events: [normalized(broken)], now: NOW })
    ).toThrow(ComposeError);
  });

  it('keeps Pierrot in third person about Anton', () => {
    const body = composeDraft({
      format: 'personal_activity',
      events: [normalized(FLOW_ONE)],
      now: NOW,
    }).body;

    expect(body).toContain('Антон опубликовал');
    expect(body).not.toMatch(/\bя\s*[,—–-]?\s*Антон\b/u);
  });

  it('uses Journal facts without treating them as Anton first person', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(JOURNAL), normalized(FLOW_ONE)],
      now: NOW,
    }).body;

    expect(body).toContain('Journal');
    expect(body).not.toContain('— Антон');
  });
});
