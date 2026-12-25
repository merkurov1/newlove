import { HOST_QUESTION_MAX_LENGTH, askPierrotHost, parseHostAnswer } from '../hostAsk';

function okFetch(payload: unknown) {
  return jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => payload,
  }));
}

describe('homepage host panel ask', () => {
  it('sends one short question with no history and returns text plus one CTA', async () => {
    const fetchFn = okFetch({
      reply: 'The Kitchen opens soon. Leave an email and I will write.',
      cta: { label: 'Open the Kitchen', href: '/kitchen', kind: 'internal' },
      links: [{ label: 'Temple', href: '/temple' }],
    });

    const answer = await askPierrotHost('Что с кухней?', fetchFn as never);

    expect(answer).toEqual({
      text: 'The Kitchen opens soon. Leave an email and I will write.',
      action: { label: 'Open the Kitchen', href: '/kitchen', external: false },
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe('/api/pierrot-web');
    expect(JSON.parse(init.body)).toEqual({
      message: 'Что с кухней?',
      mode: 'site',
      stream: false,
      context: { pathname: '/' },
    });
  });

  it('caps the question length before sending', async () => {
    const fetchFn = okFetch({ reply: 'Short answer.' });
    await askPierrotHost('x'.repeat(HOST_QUESTION_MAX_LENGTH + 200), fetchFn as never);
    const init = (fetchFn.mock.calls[0] as unknown as [string, { body: string }])[1];
    expect(JSON.parse(init.body).message).toHaveLength(HOST_QUESTION_MAX_LENGTH);
  });

  it('falls back (null) on 429, network failure and empty replies', async () => {
    const limited = jest.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
    }));
    await expect(askPierrotHost('temple?', limited as never)).resolves.toBeNull();

    const broken = jest.fn(async () => {
      throw new Error('offline');
    });
    await expect(askPierrotHost('temple?', broken as never)).resolves.toBeNull();

    await expect(askPierrotHost('temple?', okFetch({ reply: '   ' }) as never)).resolves.toBeNull();
    await expect(askPierrotHost('   ', okFetch({}) as never)).resolves.toBeNull();
  });

  it('falls back (null) when the request times out', async () => {
    const hanging = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );
    await expect(askPierrotHost('temple?', hanging as never, 10)).resolves.toBeNull();
  });

  it('turns the first markdown link into the single action and strips markup', () => {
    expect(
      parseHostAnswer({
        reply: 'Come to [my bar](/talks) tonight, or the [Temple](/temple).',
      })
    ).toEqual({
      text: 'Come to my bar tonight, or the Temple.',
      action: { label: 'my bar', href: '/talks', external: false },
    });
  });

  it('rejects unsafe action destinations', () => {
    expect(
      parseHostAnswer({
        reply: 'Look here.',
        cta: { label: 'Click', href: '//evil.example' },
        links: [{ label: 'Also click', href: 'https://evil.example' }],
      })
    ).toEqual({ text: 'Look here.', action: null });
  });
});
