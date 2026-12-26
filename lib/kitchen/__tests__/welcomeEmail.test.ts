import { KITCHEN_LANGUAGES } from '../content';
import { kitchenWelcomeCopy, sendKitchenWelcome } from '../welcomeEmail';

const mockSend = jest.fn();

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: (...args: unknown[]) => mockSend(...args) },
  })),
}));

beforeEach(() => {
  mockSend.mockReset();
  mockSend.mockResolvedValue({ data: { id: 'email_1' }, error: null });
});

describe('kitchen welcome copy', () => {
  it('exists and is non-empty for every form language', () => {
    for (const language of KITCHEN_LANGUAGES) {
      const copy = kitchenWelcomeCopy(language);
      expect(copy.subject.length).toBeGreaterThan(3);
      expect(copy.heading.length).toBeGreaterThan(3);
      expect(copy.body.length).toBeGreaterThan(20);
      expect(copy.button.length).toBeGreaterThan(3);
    }
  });
});

describe('sendKitchenWelcome', () => {
  it('sends in the form language with a UTM-tagged kitchen link', async () => {
    const result = await sendKitchenWelcome({
      email: 'reader@example.com',
      language: 'ru',
      resendApiKey: 'test-key',
    });

    expect(result).toEqual({ status: 'sent', providerId: 'email_1' });
    expect(mockSend).toHaveBeenCalledTimes(1);
    const payload = mockSend.mock.calls[0][0] as Record<string, string>;
    expect(payload.to).toBe('reader@example.com');
    expect(payload.subject).toContain('Кухня Меркурова');
    expect(payload.html).toContain(
      'https://merkurov.love/ru/kitchen?utm_source=kitchen_welcome'
    );
    expect(payload.text).toContain('Антон и Пьеро');
  });

  it('marks Arabic mail RTL and links the Arabic landing', async () => {
    await sendKitchenWelcome({
      email: 'reader@example.com',
      language: 'ar',
      resendApiKey: 'test-key',
    });
    const payload = mockSend.mock.calls[0][0] as Record<string, string>;
    expect(payload.html).toContain('dir="rtl"');
    expect(payload.html).toContain('https://merkurov.love/ar/kitchen');
  });

  it('skips silently without a Resend key', async () => {
    const original = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      await expect(
        sendKitchenWelcome({ email: 'reader@example.com', language: 'en' })
      ).resolves.toEqual({ status: 'skipped', reason: 'missing_api_key' });
      expect(mockSend).not.toHaveBeenCalled();
    } finally {
      if (original !== undefined) process.env.RESEND_API_KEY = original;
    }
  });

  it('reports provider errors instead of throwing', async () => {
    mockSend.mockResolvedValue({ data: null, error: { message: 'nope' } });
    await expect(
      sendKitchenWelcome({
        email: 'reader@example.com',
        language: 'en',
        resendApiKey: 'test-key',
      })
    ).resolves.toEqual({ status: 'error', reason: 'provider_error' });
  });
});
