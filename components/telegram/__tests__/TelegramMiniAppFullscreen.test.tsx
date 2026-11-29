import React from 'react';
import { render, waitFor } from '@testing-library/react';

import TelegramMiniApp from '@/components/TelegramMiniApp';
import type { TelegramWebApp } from '@/lib/telegram/webApp';

let mockPathname = '/temple';

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    refresh: jest.fn(),
  }),
}));

jest.mock('@/components/useIsTelegram', () => ({
  __esModule: true,
  default: () => true,
}));

jest.mock('@/components/pierrot/PierrotContext', () => ({
  usePierrot: () => ({ mode: 'site', closeConversation: jest.fn() }),
}));

jest.mock('@/components/telegram/TelegramNavigation', () => ({
  __esModule: true,
  default: () => null,
}));

type TelegramStub = {
  webApp: TelegramWebApp & Record<string, unknown>;
  calls: string[];
  handlers: Map<string, (payload?: unknown) => void>;
};

function installTelegram(
  options: { fullscreen?: 'supported' | 'missing' | 'rejected' } = {}
): TelegramStub {
  const calls: string[] = [];
  const handlers = new Map<string, (payload?: unknown) => void>();
  const mode = options.fullscreen ?? 'supported';

  const webApp: TelegramWebApp & Record<string, unknown> = {
    initData: 'query_id=fullscreen-test&user=%7B%22id%22%3A1%7D&auth_date=1&hash=test',
    platform: 'ios',
    version: '8.0',
    viewportHeight: 800,
    viewportStableHeight: 800,
    safeAreaInset: { top: 47, right: 0, bottom: 34, left: 0 },
    contentSafeAreaInset: { top: 59, right: 0, bottom: 34, left: 0 },
    isExpanded: true,
    isFullscreen: false,
    ready() {
      calls.push('ready');
    },
    expand() {
      calls.push('expand');
    },
    exitFullscreen() {
      calls.push('exitFullscreen');
      webApp.isFullscreen = false;
      handlers.get('fullscreenChanged')?.();
    },
    setHeaderColor() {},
    setBackgroundColor() {},
    setBottomBarColor() {},
    onEvent(event, handler) {
      handlers.set(event, handler);
    },
    offEvent(event) {
      handlers.delete(event);
    },
    BackButton: {
      show() {},
      hide() {},
      onClick() {},
      offClick() {},
    },
  };

  if (mode !== 'missing') {
    webApp.requestFullscreen = () => {
      calls.push('requestFullscreen');

      if (mode === 'rejected') {
        handlers.get('fullscreenFailed')?.({ error: 'UNSUPPORTED' });
        return;
      }

      webApp.isFullscreen = true;
      handlers.get('fullscreenChanged')?.();
    };
  }

  (window as unknown as { Telegram?: unknown }).Telegram = { WebApp: webApp };

  return { webApp, calls, handlers };
}

function clearSignals() {
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  document.body.className = '';
  delete document.documentElement.dataset.telegramFullscreen;
}

beforeEach(() => {
  mockPathname = '/temple';
  clearSignals();
});

afterEach(() => {
  clearSignals();
});

describe('TelegramMiniApp fullscreen policy', () => {
  it('requests fullscreen once on the Sanctuary and publishes the shell state', async () => {
    const telegram = installTelegram();

    const { rerender } = render(<TelegramMiniApp />);

    await waitFor(() => expect(telegram.calls).toContain('requestFullscreen'));
    expect(telegram.calls.filter((call) => call === 'requestFullscreen')).toHaveLength(1);
    await waitFor(() => expect(document.body).toHaveClass('telegram-fullscreen-close'));
    expect(document.body).toHaveClass('telegram-fullscreen');
    expect(document.documentElement.dataset.telegramFullscreen).toBe('true');

    // A localized Sanctuary route is still the same fullscreen session.
    mockPathname = '/ru/temple';
    rerender(<TelegramMiniApp />);

    await waitFor(() => expect(telegram.calls.filter((c) => c === 'requestFullscreen')).toHaveLength(1));
  });

  it('leaves fullscreen only when the route leaves the immersive surfaces', async () => {
    const telegram = installTelegram();

    mockPathname = '/temple';
    const { rerender } = render(<TelegramMiniApp />);

    await waitFor(() => expect(document.body).toHaveClass('telegram-fullscreen-close'));

    mockPathname = '/vigil';
    rerender(<TelegramMiniApp />);

    await waitFor(() => expect(telegram.calls).not.toContain('exitFullscreen'));

    mockPathname = '/journal';
    rerender(<TelegramMiniApp />);

    await waitFor(() => expect(telegram.calls).toContain('exitFullscreen'));
    await waitFor(() => expect(document.body).not.toHaveClass('telegram-fullscreen-close'));
  });

  it('stays expanded without requesting on a client without the API', async () => {
    const telegram = installTelegram({ fullscreen: 'missing' });

    render(<TelegramMiniApp />);

    await waitFor(() => expect(telegram.calls).toContain('expand'));
    expect(telegram.calls).not.toContain('requestFullscreen');
    expect(telegram.calls.filter((call) => call === 'expand').length).toBeGreaterThanOrEqual(1);
    expect(document.body).not.toHaveClass('telegram-fullscreen-close');
  });

  it('expands as the fallback when Telegram rejects fullscreen', async () => {
    const telegram = installTelegram({ fullscreen: 'rejected' });

    render(<TelegramMiniApp />);

    await waitFor(() => expect(telegram.calls).toContain('requestFullscreen'));
    await waitFor(() =>
      expect(telegram.calls.filter((call) => call === 'expand').length).toBeGreaterThanOrEqual(2)
    );
    expect(document.body).not.toHaveClass('telegram-fullscreen-close');
    expect(document.body).not.toHaveClass('telegram-fullscreen');
  });
});
