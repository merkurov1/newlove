/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/lib/serverAuth', () => ({
  requireAdminFromRequest: jest.fn(async () => ({ id: 'admin-1', role: 'ADMIN' })),
  isAuthenticationError: jest.fn((error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    return message === 'Unauthorized';
  }),
  getServerSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/telegram/notifications', () => ({
  isNotificationOwner: jest.fn((userId: number) => userId === 42),
  getNotificationOwnerId: jest.fn(() => 42),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/store.server', () => ({
  createEditorialStore: jest.fn(() => ({})),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/service.server', () => ({
  reviewStoredDraft: jest.fn(),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/publication.server', () => ({
  deliverApprovedPreviewToOwner: jest.fn(async (_store, draft) => ({
    ok: true,
    draft: {
      ...draft,
      previewHash: 'preview-hash',
      previewParts: ['<b>final preview</b>'],
      previewedAt: '2026-11-29T10:00:00.000Z',
    },
    contentHash: 'preview-hash',
    delivered: 1,
    messageId: 77,
  })),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/reviewLinks.server', () => ({
  resolveEditorialReviewHref: jest.fn((url: string) => url),
}));

const { POST } = require('../route') as {
  POST: (req: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};
const serverAuth = require('@/lib/serverAuth') as { requireAdminFromRequest: jest.Mock };
const notifications = require('@/lib/telegram/notifications') as {
  getNotificationOwnerId: jest.Mock;
};
const service = require('@/lib/telegram/ecosystem/editorial/service.server') as {
  reviewStoredDraft: jest.Mock;
};
const previewDelivery = require('@/lib/telegram/ecosystem/editorial/publication.server') as {
  deliverApprovedPreviewToOwner: jest.Mock;
};

const DRAFT_ID = '11111111-1111-4111-8111-111111111111';

const DRAFT = {
  id: DRAFT_ID,
  channelKey: 'main',
  format: 'daily_summary',
  status: 'draft',
  body: 'Пьеро · сводка дня\n\nТекст.\n\n— Пьеро',
  bodyHash: 'hash',
  fingerprint: 'fingerprint',
  sourceKeys: ['main:flow:1'],
  sourceEventIds: [],
  topicKeys: [],
  mode: 'review',
  reason: null,
  approvedBy: null,
  approvedAt: null,
  delayedUntil: null,
  reviewChatId: null,
  reviewMessageId: null,
  validation: {
    ok: true,
    checkedAt: '',
    fingerprint: 'fingerprint',
    bodyHash: 'hash',
    violations: [],
  },
  createdAt: '2026-11-29T09:00:00.000Z',
  updatedAt: '2026-11-29T09:00:00.000Z',
};

const JOURNAL = {
  draftId: DRAFT_ID,
  eventIds: [],
  channelKey: 'main',
  action: 'approve',
  status: 'approved',
  actor: 'owner',
  actorTelegramId: 42,
  reason: null,
  bodyHash: 'hash',
  metadata: {},
  createdAt: '2026-11-29T10:00:00.000Z',
};

function request(body: unknown): Request {
  return new Request(`http://localhost/api/telegram/ecosystem/editorial/drafts/${DRAFT_ID}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function context(id = DRAFT_ID) {
  return { params: Promise.resolve({ id }) };
}

describe('POST /api/telegram/ecosystem/editorial/drafts/[id]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
    notifications.getNotificationOwnerId.mockReturnValue(42);
    service.reviewStoredDraft.mockResolvedValue({
      ok: true,
      code: null,
      draft: { ...DRAFT, status: 'approved' },
      journal: JOURNAL,
      published: false,
      publicSend: false,
    });
  });

  it('rejects an unauthenticated mutation before reading the body', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await POST(request({ action: 'approve' }), context());

    expect(response.status).toBe(401);
    expect(service.reviewStoredDraft).not.toHaveBeenCalled();
  });

  it('rejects a non-owner Telegram admin', async () => {
    serverAuth.requireAdminFromRequest.mockResolvedValueOnce({
      id: 'telegram-999',
      role: 'ADMIN',
      profile: { role: 'ADMIN', telegram_id: 999 },
    });

    const response = await POST(request({ action: 'approve' }), context());

    expect(response.status).toBe(403);
    expect(service.reviewStoredDraft).not.toHaveBeenCalled();
  });

  it('rejects an unknown action', async () => {
    const response = await POST(request({ action: 'publish' }), context());

    expect(response.status).toBe(400);
    expect(service.reviewStoredDraft).not.toHaveBeenCalled();
  });

  it('requires a non-empty body for edit', async () => {
    const response = await POST(request({ action: 'edit', body: '   ' }), context());

    expect(response.status).toBe(400);
    expect(service.reviewStoredDraft).not.toHaveBeenCalled();
  });

  it('approves with the server-derived owner and returns the audit entry', async () => {
    const response = await POST(request({ action: 'approve' }), context());
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(service.reviewStoredDraft).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        draftId: DRAFT_ID,
        action: 'approve',
        ownerId: 42,
        actorUserId: 42,
      })
    );
    expect(json).toMatchObject({
      ok: true,
      mode: 'review',
      action: 'approve',
      sent: true,
      publicSend: false,
      published: false,
      journal: { action: 'approve', actorTelegramId: 42 },
      preview: { delivered: 1, messageId: 77, contentHash: 'preview-hash' },
    });
    expect(previewDelivery.deliverApprovedPreviewToOwner).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'approved' }),
      expect.objectContaining({ ownerId: 42 })
    );
  });

  it('passes an edited body and version guard through server validation', async () => {
    await POST(
      request({
        action: 'edit',
        body: 'Новый проверенный текст.',
        expectedBodyHash: 'a1b2c3d4e5f60789',
      }),
      context()
    );

    expect(service.reviewStoredDraft).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'edit',
        editedBody: 'Новый проверенный текст.',
        expectedBodyHash: 'a1b2c3d4e5f60789',
        ownerId: 42,
      })
    );
    expect(previewDelivery.deliverApprovedPreviewToOwner).not.toHaveBeenCalled();
  });

  it('keeps the approval when preview delivery fails and never publishes', async () => {
    previewDelivery.deliverApprovedPreviewToOwner.mockResolvedValueOnce({
      ok: false,
      code: 'telegram_rejected',
      message: 'preview failed',
      delivered: 0,
      contentHash: 'preview-hash',
    });

    const response = await POST(request({ action: 'approve' }), context());
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(json).toMatchObject({
      ok: false,
      approved: true,
      error: 'preview_delivery_failed',
      publicSend: false,
      published: false,
    });
  });

  it('rejects a malformed version guard before touching storage', async () => {
    const response = await POST(
      request({ action: 'approve', expectedBodyHash: 'not-a-hash' }),
      context()
    );

    expect(response.status).toBe(400);
    expect(service.reviewStoredDraft).not.toHaveBeenCalled();
  });

  it('returns 422 and the violations when validation blocks a change', async () => {
    service.reviewStoredDraft.mockResolvedValueOnce({
      ok: false,
      code: 'validation_failed',
      draft: {
        ...DRAFT,
        validation: {
          ...DRAFT.validation,
          ok: false,
          violations: [{ code: 'too_long', message: 'Draft is too long.' }],
        },
      },
      journal: { ...JOURNAL, action: 'validation_blocked', status: 'blocked' },
      published: false,
      publicSend: false,
    });

    const response = await POST(request({ action: 'edit', body: 'long' }), context());
    const json = await response.json();

    expect(response.status).toBe(422);
    expect(json).toMatchObject({
      ok: false,
      code: 'validation_failed',
      publicSend: false,
      published: false,
      violations: [{ code: 'too_long' }],
    });
  });

  it('returns 404 when the draft does not exist', async () => {
    service.reviewStoredDraft.mockResolvedValueOnce(null);

    const response = await POST(request({ action: 'skip' }), context());

    expect(response.status).toBe(404);
  });
});
