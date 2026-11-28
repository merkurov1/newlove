/** @jest-environment node */

import { sendOwnerDigest } from '../ownerDigest';

describe('owner-only digest delivery', () => {
  it('sends only to the server-resolved owner id', async () => {
    const send = jest.fn(async (chatId: number, text: string) => ({
      chatId,
      messageId: text.includes('digest') ? 99 : 0,
    }));

    const result = await sendOwnerDigest({
      ownerId: 12345,
      text: 'owner digest',
      send,
    });

    expect(result).toEqual({ ok: true, chatId: 12345, messageId: 99 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(12345, 'owner digest');
  });

  it('never sends when the server-side owner id is missing or invalid', async () => {
    const send = jest.fn(async () => ({ messageId: 1 }));

    await expect(sendOwnerDigest({ ownerId: null, text: 'digest', send })).resolves.toEqual({
      ok: false,
      reason: 'owner_not_configured',
    });

    await expect(sendOwnerDigest({ ownerId: '-100999', text: 'digest', send })).resolves.toEqual({
      ok: false,
      reason: 'owner_not_configured',
    });

    expect(send).not.toHaveBeenCalled();
  });

  it('does not send an empty digest', async () => {
    const send = jest.fn(async () => ({ messageId: 1 }));

    await expect(sendOwnerDigest({ ownerId: 12345, text: '   ', send })).resolves.toEqual({
      ok: false,
      reason: 'empty_digest',
    });

    expect(send).not.toHaveBeenCalled();
  });

  it('reports a failed send without exposing a fallback public recipient', async () => {
    const send = jest.fn(async () => null);

    await expect(sendOwnerDigest({ ownerId: 12345, text: 'digest', send })).resolves.toEqual({
      ok: false,
      reason: 'send_failed',
    });

    expect(send).toHaveBeenCalledWith(12345, 'digest');
    expect(send).toHaveBeenCalledTimes(1);
  });
});
