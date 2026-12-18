import type { Metadata } from 'next';
import { ogImageUrl, pageMetadata } from '@/lib/seo';

export const TALKS_TITLE = "Pierrot's | Talks";
export const TALKS_DESCRIPTION =
  'Ночной бар на пятнадцать мест. Вход только для зарегистрированных.';
export const TALKS_IMAGE_ALT = "Pierrot's | Talks — ночной бар";

/**
 * Pierrot's Bar is private, but shared links still need their own social card
 * instead of inheriting the generic site preview from the root layout.
 */
export const TALKS_METADATA: Metadata = pageMetadata({
  title: TALKS_TITLE,
  description: TALKS_DESCRIPTION,
  path: '/talks',
  locale: 'ru_RU',
  image: ogImageUrl(TALKS_TITLE, 'Ночной бар на пятнадцать мест'),
  imageAlt: TALKS_IMAGE_ALT,
  noindex: true,
});
