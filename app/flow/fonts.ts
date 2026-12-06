import { Manrope, Spectral } from 'next/font/google';

/**
 * Flow's two voices: Spectral carries the writing, Manrope only labels it.
 * Both are self-hosted by next/font; the browser never calls Google Fonts.
 */
export const flowSerif = Spectral({
  subsets: ['latin', 'cyrillic'],
  weight: ['300', '400'],
  style: ['normal', 'italic'],
  variable: '--font-flow-serif',
  display: 'swap',
});

export const flowSans = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500'],
  variable: '--font-flow-sans',
  display: 'swap',
});

export const flowFontClassName = `${flowSerif.variable} ${flowSans.variable}`;
