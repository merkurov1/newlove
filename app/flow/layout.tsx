import type { Metadata } from 'next';
import { ROUTE_COPY, pageMetadata } from '@/lib/seo';

import { flowFontClassName } from './fonts';
import './flow.css';
import './flow-d.css';

const copy = ROUTE_COPY['/flow'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/flow',
  languages: {
    'x-default': '/flow',
    en: '/flow',
  },
  rssPath: '/flow/rss',
  jsonFeedPath: '/flow/feed.json',
});

export default function FlowLayout({ children }: { children: React.ReactNode }) {
  return <div className={`flow-d ${flowFontClassName}`}>{children}</div>;
}
