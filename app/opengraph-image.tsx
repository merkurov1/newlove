import { DEFAULT_OG_ALT, SITE_NAME } from '@/lib/seo';
import { OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = DEFAULT_OG_ALT;
export const size = OG_SIZE;
export const contentType = 'image/png';

export default function OpengraphImage() {
  return renderOgImage('Anton Merkurov', 'Artist and art dealer, creator of Heart & Angel');
}
