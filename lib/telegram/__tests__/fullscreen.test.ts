/** @jest-environment jsdom */

import { describe, expect, it, jest } from '@jest/globals';

import {
  __resetTelegramFullscreenForTests,
  enterTelegramFullscreen,
  exitTelegramFullscreen,
  isTelegramFullscreenRoute,
} from '../fullscreen';
import type { TelegramWebApp } from '../webApp';

function webApp(overrides: Partial<TelegramWebApp> = {}): TelegramWebApp {
  return {
    isFullscreen: false,
    ready: jest.fn(),
    expand: jest.fn(),
    ...overrides,
  };
}

describe('Telegram fullscreen route policy', () => {
  it('treats the Sanctuary, its rituals, the World and Flow as immersive', () => {
    for (const path of [
      '/temple',
      '/temple/',
      '/ru/temple',
      '/de/vigil',
      '/fr/cast',
      '/es/absolution',
      '/heartandangel',
      '/heartandangel/calm',
      '/flow',
      '/flow/a-publication',
    ]) {
      expect(isTelegramFullscreenRoute(path)).toBe(true);
    }
  });

  it('leaves ordinary web pages alone', () => {
    for (const path of ['/', '/journal', '/portfolio', '/admin']) {
      expect(isTelegramFullscreenRoute(path)).toBe(false);
    }
  });
});

describe('Telegram fullscreen request', () => {
  it('requests once and reaches fullscreen on a supported client', () => {
    const requestFullscreen = jest.fn(function (this: TelegramWebApp) {
      this.isFullscreen = true;
    });
    const app = webApp({ requestFullscreen });

    expect(enterTelegramFullscreen(app)).toMatchObject({
      status: 'requested',
      requested: true,
      expanded: false,
    });
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(app.isFullscreen).toBe(true);

    // The next route change / render sees the request latch, not a new call.
    expect(enterTelegramFullscreen(app)).toMatchObject({
      status: 'already-fullscreen',
      requested: false,
    });
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('never repeats a request when the client ignores the API', () => {
    const requestFullscreen = jest.fn();
    const app = webApp({ requestFullscreen });

    enterTelegramFullscreen(app);
    enterTelegramFullscreen(app);
    enterTelegramFullscreen(app);

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('falls back to expand when requestFullscreen is absent', () => {
    const expand = jest.fn();
    const app = webApp({ expand });

    expect(enterTelegramFullscreen(app)).toEqual({
      status: 'unsupported',
      requested: false,
      expanded: true,
    });
    expect(expand).toHaveBeenCalledTimes(1);

    // Re-entering the route must not keep asking or expanding in a loop.
    expect(enterTelegramFullscreen(app)).toEqual({
      status: 'unsupported',
      requested: false,
      expanded: false,
    });
    expect(expand).toHaveBeenCalledTimes(1);
  });

  it('falls back to expand when requestFullscreen throws', () => {
    const expand = jest.fn();
    const requestFullscreen = jest.fn(() => {
      throw new Error('unsupported');
    });
    const app = webApp({ expand, requestFullscreen });

    expect(enterTelegramFullscreen(app)).toEqual({
      status: 'failed',
      requested: false,
      expanded: true,
    });
    expect(expand).toHaveBeenCalledTimes(1);
  });

  it('does not request again after a user leaves fullscreen manually', () => {
    const requestFullscreen = jest.fn(function (this: TelegramWebApp) {
      this.isFullscreen = true;
    });
    const app = webApp({ requestFullscreen });

    enterTelegramFullscreen(app);
    // Telegram's own close control flips the flag without calling our module.
    app.isFullscreen = false;

    enterTelegramFullscreen(app);

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('exits only when the route policy leaves the immersive surfaces', () => {
    const exitFullscreen = jest.fn(function (this: TelegramWebApp) {
      this.isFullscreen = false;
    });
    const app = webApp({ isFullscreen: true, exitFullscreen });

    expect(exitTelegramFullscreen(app)).toEqual({
      status: 'exited',
      requested: false,
      expanded: false,
    });
    expect(exitFullscreen).toHaveBeenCalledTimes(1);

    // A client without exitFullscreen must not break navigation.
    const partial = webApp({ isFullscreen: true });

    expect(() => exitTelegramFullscreen(partial)).not.toThrow();
    expect(() => exitTelegramFullscreen(null)).not.toThrow();
  });

  it('is a safe no-op outside Telegram', () => {
    expect(enterTelegramFullscreen(null)).toEqual({
      status: 'not-telegram',
      requested: false,
      expanded: false,
    });
  });

  it('can forget a test instance without touching other WebApp objects', () => {
    const first = webApp({ requestFullscreen: jest.fn() });
    const second = webApp({ requestFullscreen: jest.fn() });

    enterTelegramFullscreen(first);
    enterTelegramFullscreen(second);

    __resetTelegramFullscreenForTests(first);

    enterTelegramFullscreen(first);
    enterTelegramFullscreen(second);

    expect(first.requestFullscreen).toHaveBeenCalledTimes(2);
    expect(second.requestFullscreen).toHaveBeenCalledTimes(1);
  });
});
