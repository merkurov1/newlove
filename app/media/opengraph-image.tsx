import { OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = 'Media Archive — Anton Merkurov';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default function OpengraphImage() {
  return renderOgImage('Media Archive', 'Publications and citations, 25+ years');
}
