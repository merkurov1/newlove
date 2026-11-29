/**
 * Contrast audit for the Temple's text tokens.
 *
 * The surfaces use a small set of literal colours. This test records the
 * measured pairs so a future palette edit that drops below WCAG AA fails here
 * before it reaches a device. Large display type may use 3:1; every pair below
 * is normal-sized text and therefore held to 4.5:1.
 */

function relativeLuminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));

  const [r, g, b] = channels.map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);

  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const NORMAL_TEXT_PAIRS: Array<[name: string, foreground: string, background: string]> = [
  ['Temple faint ink on canvas', '#716558', '#f6f1e8'],
  ['Temple muted ink on canvas', '#665b4f', '#f6f1e8'],
  ['Temple ink on canvas', '#251f1a', '#f6f1e8'],
  ['Temple gold on canvas', '#7d5e2c', '#f6f1e8'],
  ['Temple error on canvas', '#8d2f28', '#f6f1e8'],
  ['Vigil ink on chapel', '#f3e9d7', '#13100d'],
  ['Vigil muted on chapel', '#b9aa95', '#13100d'],
  ['Vigil faint on chapel', '#95846e', '#13100d'],
  ['Vigil gold on chapel', '#e7b766', '#13100d'],
  ['Cast page muted on parchment', '#665b4f', '#f6f1e8'],
  ['Cast page faint on parchment', '#716558', '#f6f1e8'],
  ['Cast lamplight ink on stone', '#f6f1e8', '#1c1713'],
  ['Cast lamplight muted on stone', '#cfc0a8', '#1c1713'],
  ['Cast lamplight faint on stone', '#b8a78f', '#1c1713'],
  ['Cast lamplight gold on stone', '#e4bc72', '#1c1713'],
  ['Cast lamplight error on stone', '#f0a79f', '#1c1713'],
  ['Chronicles ink on stone', '#f6f1e8', '#443521'],
  ['Chronicles muted on stone', '#cfc0a8', '#443521'],
  ['Chronicles faint on stone', '#b8a78f', '#443521'],
  ['Chronicles gold on stone', '#e4bc72', '#443521'],
  ['Chronicles focus on stone', '#a9c8f0', '#443521'],
  ['Night chapel ink on void', '#f1e9d8', '#080817'],
  ['Night chapel heading on void', '#fbf1de', '#080817'],
  ['Night chapel muted on void', '#c1bbd8', '#080817'],
  ['Night chapel faint on void', '#b2adcc', '#080817'],
  ['Night chapel gold on void', '#e2c58b', '#080817'],
  ['Night chapel coral on void', '#ff9d8a', '#080817'],
  ['Night chapel soft coral on void', '#ffb3a4', '#080817'],
  ['Night chapel muted on violet', '#c1bbd8', '#161236'],
  ['Night chapel muted on rose', '#c1bbd8', '#3a1530'],
  ['Night chapel primary ink on coral', '#2a0f1c', '#ff9d8a'],
  ['Absolution paper ink', '#2a1626', '#f8f2e6'],
  ['Absolution paper muted', '#6b5a63', '#f8f2e6'],
  ['Absolution paper plum', '#43224a', '#f8f2e6'],
  ['Absolution paper gold', '#7f5b26', '#f8f2e6'],
  ['Absolution paper coral', '#9c3f3a', '#f8f2e6'],
];

describe('Temple contrast tokens', () => {
  it.each(NORMAL_TEXT_PAIRS)(
    '%s meets WCAG AA for normal text',
    (_name, foreground, background) => {
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
    }
  );
});
