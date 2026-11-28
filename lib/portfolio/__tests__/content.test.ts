import {
  AFTER_THE_MONUMENT,
  BIOGRAPHY,
  HEART_AND_ANGEL,
  PORTFOLIO_IMAGES,
  PRACTICE_CHRONOLOGY,
  RESIDENCY_PROPOSITIONS,
  SHARED_WORLD,
  STATEMENT,
  TEMPLE,
  WORK_KINDS,
  WORK_KIND_LABELS,
  type WorkKind,
} from '../content';

const validKinds = new Set<WorkKind>(WORK_KINDS.map((kind) => kind.id));

describe('/portfolio content integrity', () => {
  it('contains no retired residence claim or unsupported framing', () => {
    const content = JSON.stringify({
      AFTER_THE_MONUMENT,
      BIOGRAPHY,
      HEART_AND_ANGEL,
      PORTFOLIO_IMAGES,
      PRACTICE_CHRONOLOGY,
      RESIDENCY_PROPOSITIONS,
      SHARED_WORLD,
      STATEMENT,
      TEMPLE,
    });

    expect(content).not.toMatch(/between Moscow and London/i);
    expect(content).not.toMatch(/Moscow and London/i);
    expect(content).not.toMatch(/London and Moscow/i);
    expect(content).not.toMatch(/interdisciplinary/i);
    expect(content).not.toMatch(/lives and works in/i);
  });

  it('keeps every image record structured and honestly labelled', () => {
    for (const [, image] of Object.entries(PORTFOLIO_IMAGES)) {
      expect(image.record).toBeDefined();
      expect(validKinds.has(image.record.kind)).toBe(true);
      expect(image.record.title.trim().length).toBeGreaterThan(0);
      expect(image.record.series).toBe('Heart & Angel');
      expect(image.record.credit.trim().length).toBeGreaterThan(0);
      expect(WORK_KIND_LABELS[image.record.kind].length).toBeGreaterThan(0);

      const serialised = JSON.stringify(image.record);
      expect(serialised).not.toMatch(/\bundefined\b/);
      expect(serialised).not.toMatch(/\bTBD\b/i);
    }
  });

  it('separates originals, editions, interventions, digital works and documentation', () => {
    const kinds = new Set(Object.values(PORTFOLIO_IMAGES).map((image) => image.record.kind));

    expect(kinds).toEqual(
      new Set(['original', 'edition', 'intervention', 'digital', 'documentation'])
    );
  });

  it('marks Heart & Angel as the central practice, and Shared World as unfinished', () => {
    expect(HEART_AND_ANGEL.year).toBe('From 2015');
    expect(HEART_AND_ANGEL.title).toBe('Heart & Angel');
    expect(SHARED_WORLD.status).toBe('In development');
    expect(SHARED_WORLD.paragraphs.join(' ')).toMatch(/not presented here as a finished product/i);
  });

  it('marks After the Monument as a research direction with a question and methods', () => {
    expect(AFTER_THE_MONUMENT.status).toBe('Research direction');
    expect(AFTER_THE_MONUMENT.question).toMatch(/\?$/);
    expect(AFTER_THE_MONUMENT.methods.length).toBeGreaterThanOrEqual(3);
    expect(AFTER_THE_MONUMENT.outcomes.length).toBeGreaterThanOrEqual(3);
    expect(AFTER_THE_MONUMENT.lede).toMatch(/not a completed project/i);
    expect(AFTER_THE_MONUMENT.paragraphs.join(' ')).toMatch(/separate from Heart & Angel/i);
  });

  it('contains three clearly labelled residency proposals', () => {
    expect(RESIDENCY_PROPOSITIONS.items).toHaveLength(3);

    for (const proposal of RESIDENCY_PROPOSITIONS.items) {
      expect(proposal.status).toBe('Proposal');
      expect(proposal.question).toMatch(/\?$/);
      expect(proposal.method.length).toBeGreaterThan(40);
      expect(proposal.outcome.length).toBeGreaterThan(40);
    }
  });

  it('keeps a selected chronology with a first-party source for every entry', () => {
    expect(PRACTICE_CHRONOLOGY.entries.length).toBeGreaterThanOrEqual(8);
    expect(PRACTICE_CHRONOLOGY.note).toMatch(/not a conventional exhibition history/i);

    for (const entry of PRACTICE_CHRONOLOGY.entries) {
      expect(entry.source).toMatch(/^\/(portfolio|heritage|heartandangel)/);
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.body.trim().length).toBeGreaterThan(0);
    }
  });

  it('describes Temple features as implemented, and keeps the in-development world separate', () => {
    expect(TEMPLE.liveNote).toMatch(/implemented on \/temple/i);
    expect(TEMPLE.liveNote).toMatch(/separate work in development/i);
    expect(TEMPLE.relation).toMatch(/Heart & Angel/i);

    const templeText = JSON.stringify(TEMPLE);
    expect(templeText).not.toMatch(/followers|monthly users|audience of|unique visitors/i);
  });
});
