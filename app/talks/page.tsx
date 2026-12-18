import { Cormorant_Garamond, JetBrains_Mono, Manrope } from 'next/font/google';
import BarClient from './BarClient';
import { sanitizeMetadata } from '@/lib/metadataSanitize';
import styles from './bar.module.css';

const cormorant = Cormorant_Garamond({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--bar-font-serif',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600', '700'],
  variable: '--bar-font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500'],
  variable: '--bar-font-mono',
  display: 'swap',
});

export const metadata = sanitizeMetadata({
  alternates: { canonical: 'https://www.merkurov.love/talks' },
  robots: { index: false, follow: false },
  title: 'Бар «У Пьеро» | Talks',
  description: 'Ночной бар на пятнадцать мест. Вход только для зарегистрированных.',
});

export default function TalksPage() {
  return (
    <div
      className={`${styles.shell} ${cormorant.variable} ${manrope.variable} ${jetbrainsMono.variable}`}
    >
      <BarClient />
    </div>
  );
}
