import {
  applyFlowClassification,
  normalizeFlowFormat,
  normalizeFlowProject,
  parseClassificationInput,
  readFlowClassification,
} from '../classification';

describe('flow classification', () => {
  it('normalizes known project and format slugs only', () => {
    expect(normalizeFlowProject(' Heart-And-Angel ')).toBe('heart-and-angel');
    expect(normalizeFlowProject('unknown')).toBeNull();
    expect(normalizeFlowFormat('strip')).toBe('strip');
    expect(normalizeFlowFormat('photo')).toBeNull();
    expect(normalizeFlowFormat(undefined)).toBeNull();
  });

  it('reads old items without classification as empty', () => {
    expect(readFlowClassification({ category: 'diary' })).toEqual({
      category: 'diary',
      project: null,
      format: null,
    });
    expect(readFlowClassification(null)).toEqual({
      category: null,
      project: null,
      format: null,
    });
  });

  it('keeps axes independent and preserves other metadata', () => {
    const metadata = {
      category: 'heart-and-angel',
      images: ['a.png', 'b.png'],
      crosspost: { telegram: 'done' },
    };
    const next = applyFlowClassification(metadata, {
      project: 'heart-and-angel',
      format: 'strip',
    });
    expect(next).toEqual({
      ...metadata,
      project: 'heart-and-angel',
      format: 'strip',
    });
    expect(metadata).not.toHaveProperty('project');
  });

  it('reset removes only that field', () => {
    const next = applyFlowClassification(
      { category: 'diary', project: 'temple', format: 'text', keep: 1 },
      { format: null }
    );
    expect(next).toEqual({ category: 'diary', project: 'temple', keep: 1 });
  });

  it('rejects invalid values instead of clearing silently', () => {
    expect(parseClassificationInput({ project: 'nope' })).toEqual({
      ok: false,
      error: 'Invalid project.',
    });
    expect(parseClassificationInput({ format: 'strip' })).toEqual({
      ok: true,
      value: { format: 'strip' },
    });
    expect(parseClassificationInput({ category: null })).toEqual({
      ok: true,
      value: { category: null },
    });
  });
});
