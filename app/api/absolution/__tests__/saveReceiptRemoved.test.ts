/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';

describe('legacy Absolution receipt upload', () => {
  it('does not expose a public PNG upload route', () => {
    const legacyRoute = path.join(
      process.cwd(),
      'app/api/absolution/save-receipt/route.ts'
    );

    expect(fs.existsSync(legacyRoute)).toBe(false);
  });
});
