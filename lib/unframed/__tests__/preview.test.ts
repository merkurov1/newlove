/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { extractUnframedPreview } from '../preview';

const MANUSCRIPT = readFileSync(
  path.join(process.cwd(), 'app/unframed/Unframed.markdown'),
  'utf8'
);

describe('extractUnframedPreview', () => {
  it('serves the real Introduction and Prologue from the manuscript', () => {
    const preview = extractUnframedPreview(MANUSCRIPT);

    expect(preview).toBeTruthy();
    expect(preview).toContain('INTRODUCTION: UNFRAMED');
    expect(preview).toContain('The easiest thing in the world is to be a Noun.');
    expect(preview).toContain('PROLOGUE: THE LOOP');
    expect(preview).toContain('Kutuzovsky Prospect');
  });

  it('stops before Part I so no paid chapter text leaks', () => {
    const preview = extractUnframedPreview(MANUSCRIPT) as string;

    expect(preview).not.toContain('# PART I');
    expect(preview).not.toContain('CHAPTER 01');
    expect(preview).not.toContain('I was born in the long shadow of the Kremlin');
    // A preview, not the book: well under a tenth of the manuscript.
    expect(preview.length).toBeLessThan(MANUSCRIPT.length / 10);
  });

  it('does not start at the table of contents entry', () => {
    const preview = extractUnframedPreview(MANUSCRIPT) as string;
    expect(preview).not.toContain('Table of Contents');
  });

  it('returns null when the section is missing', () => {
    expect(extractUnframedPreview('# Something else\n\nText.')).toBeNull();
    expect(extractUnframedPreview('')).toBeNull();
  });
});
