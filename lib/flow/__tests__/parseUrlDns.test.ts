/** @jest-environment node */

import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('node:dns/promises', () => ({
  __esModule: true,
  default: {
    lookup: jest.fn(async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.7', family: 4 },
    ]),
  },
}));

import { parseUrl } from '../parseUrl';

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

describe('parseUrl DNS safety', () => {
  it('refuses to fetch a public host that also resolves into a private network', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl('https://mixed-addresses.example/article');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.url).toBe('https://mixed-addresses.example/article');
    expect(result.domain).toBe('mixed-addresses.example');
  });
});
