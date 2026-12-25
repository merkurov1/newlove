import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { JsonLd } from '@/components/seo/JsonLd';
import {
  KITCHEN_COPY,
  KITCHEN_LANGUAGES,
  kitchenAlternates,
  kitchenPath,
  type KitchenLanguage,
} from '@/lib/kitchen/content';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbJsonLd, creativeWorkJsonLd, webPageJsonLd } from '@/lib/structuredData';
import KitchenForm from './KitchenForm';
import styles from './kitchen.module.css';

const OG_LOCALES: Record<KitchenLanguage, string> = {
  en: 'en_US',
  ru: 'ru_RU',
  fr: 'fr_FR',
  de: 'de_DE',
  it: 'it_IT',
  ar: 'ar_AR',
  tr: 'tr_TR',
};

const LANG_LABELS: Record<KitchenLanguage, { short: string; native: string }> = {
  ru: { short: 'RU', native: 'Русский' },
  en: { short: 'EN', native: 'English' },
  fr: { short: 'FR', native: 'Français' },
  de: { short: 'DE', native: 'Deutsch' },
  it: { short: 'IT', native: 'Italiano' },
  ar: { short: 'AR', native: 'العربية' },
  tr: { short: 'TR', native: 'Türkçe' },
};

export function kitchenMetadata(language: KitchenLanguage): Metadata {
  const copy = KITCHEN_COPY[language];
  return pageMetadata({
    title: copy.title,
    description: copy.desc,
    path: kitchenPath(language),
    image: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/kitchen/anton.jpg',
    imageAlt: copy.altA,
    imageWidth: 600,
    imageHeight: 800,
    locale: OG_LOCALES[language],
    alternateLocale: KITCHEN_LANGUAGES.filter((value) => value !== language).map(
      (value) => OG_LOCALES[value]
    ),
    languages: kitchenAlternates(),
    keywords: [
      "Merkurov's Kitchen",
      'Anton Merkurov',
      'Piero',
      'cooking series',
      'recipe cards',
    ],
  });
}

export default function KitchenPageView({ language }: { language: KitchenLanguage }) {
  const copy = KITCHEN_COPY[language];
  const path = kitchenPath(language);
  const cards = [
    { n: '1', title: copy.c1t, text: copy.c1d, className: styles.card1 },
    { n: '2', title: copy.c2t, text: copy.c2d, className: styles.card2 },
    { n: '3', title: copy.c3t, text: copy.c3d, className: styles.card3 },
    { n: '4', title: copy.c4t, text: copy.c4d, className: styles.card1 },
  ];

  return (
    <div className={styles.page}>
      <JsonLd
        data={webPageJsonLd({
          path,
          name: copy.title,
          description: copy.desc,
          inLanguage: language,
        })}
      />
      <JsonLd
        data={creativeWorkJsonLd({
          path,
          name: "Merkurov's Kitchen",
          description: copy.desc,
          genre: 'Cooking series',
          image: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/kitchen/anton.jpg',
          inLanguage: language,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Anton Merkurov', path: '/' },
          { name: "Merkurov's Kitchen", path },
        ])}
      />
      <div className={styles.wrap}>
        <header className={styles.header}>
          <div className={`${styles.logo} ${styles.serif}`} lang="en">
            Merkurov’s Kitchen
          </div>
          <nav className={styles.lang} aria-label="Language">
            {(['ru', 'en', 'fr', 'de', 'it', 'ar', 'tr'] as KitchenLanguage[]).map(
              (value) => (
                <Link
                  key={value}
                  href={kitchenPath(value)}
                  hrefLang={value}
                  lang={value}
                  aria-label={LANG_LABELS[value].native}
                  aria-current={value === language ? 'true' : undefined}
                >
                  {LANG_LABELS[value].short}
                </Link>
              )
            )}
          </nav>
        </header>
        <main>
          <section className={styles.hero}>
            <div>
              <span className={styles.badge}>{copy.badge}</span>
              <h1 className={`${styles.title} ${styles.serif}`} lang="en">
                Merkurov’s
                <br />
                <i>Kitchen</i>
              </h1>
              {copy.local ? (
                <p className={`${styles.local} ${styles.serif}`}>{copy.local}</p>
              ) : null}
              <p className={styles.lead}>{copy.lead}</p>
              <KitchenForm language={language} copy={copy} />
            </div>
            <div className={styles.photos}>
              <figure>
                <Image
                  className={styles.ph}
                  src="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/kitchen/anton.jpg"
                  alt={copy.altA}
                  width={600}
                  height={800}
                  sizes="(max-width: 820px) 45vw, 260px"
                  priority
                />
                <figcaption className={styles.serif}>{copy.anton}</figcaption>
              </figure>
              <figure>
                <Image
                  className={styles.ph}
                  src="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/kitchen/piero.jpg"
                  alt={copy.altP}
                  width={600}
                  height={800}
                  sizes="(max-width: 820px) 45vw, 260px"
                />
                <figcaption className={styles.serif}>{copy.piero}</figcaption>
              </figure>
            </div>
          </section>
          <section>
            <h2 className={`${styles.h2} ${styles.serif}`}>{copy.h2}</h2>
            <div className={styles.grid}>
              {cards.map((card) => (
                <div key={card.n} className={`${styles.card} ${card.className}`}>
                  <div className={`${styles.n} ${styles.serif}`}>{card.n}</div>
                  <h3 className={styles.serif}>{card.title}</h3>
                  <p>{card.text}</p>
                </div>
              ))}
            </div>
            <div className={styles.paid}>
              <div>
                <h2 className={`${styles.h2} ${styles.serif}`}>{copy.ph}</h2>
                <p>{copy.pp}</p>
              </div>
              <div>
                <h2 className={`${styles.h2} ${styles.serif}`}>{copy.lh}</h2>
                <p>{copy.lp}</p>
              </div>
            </div>
            <div className={styles.cta}>
              <h2 className={`${styles.h2} ${styles.serif}`}>{copy.h3}</h2>
              <a className={styles.go} href="#kitchen-email">
                {copy.btn}
              </a>
            </div>
          </section>
        </main>
        <footer className={styles.footer}>
          <span>{copy.foot}</span>
          <span>merkurov.love</span>
        </footer>
      </div>
    </div>
  );
}
