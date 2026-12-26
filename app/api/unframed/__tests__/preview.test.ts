/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

const { GET } = require('../preview/route') as {
  GET: () => Promise<Response>;
};

describe('GET /api/unframed/preview', () => {
  it('serves the Introduction and Prologue without access, and nothing past Part I', async () => {
    const response = await GET();
    const body = (await response.json()) as { content: string; label: string };

    expect(response.status).toBe(200);
    expect(body.label).toBe('Introduction & Prologue');
    expect(body.content).toContain('The easiest thing in the world is to be a Noun.');
    expect(body.content).toContain('PROLOGUE: THE LOOP');
    expect(body.content).not.toContain('CHAPTER 01');
    expect(body.content).not.toContain('I was born in the long shadow of the Kremlin');
  });
});
