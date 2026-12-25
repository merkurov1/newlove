import type { Metadata } from 'next';
import FlowIssuesArchive from '@/components/flow-issues/FlowIssuesArchive';
import { JsonLd } from '@/components/seo/JsonLd';
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/structuredData';
import { listPublicFlowIssues, issuePageTitle } from '@/lib/flow-issue/public';
import { flowIssuePath } from '@/lib/flow-issue/urls';
import { sanitizeMetadata } from '@/lib/metadataSanitize';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = sanitizeMetadata({
  title: 'Выпуски Flow | Anton Merkurov',
  description: 'Архив выпусков Flow: заметки, ссылки, изображения и сигналы, собранные в периоды.',
  alternates: {
    canonical: 'https://www.merkurov.love/flow-issues',
    languages: {
      'x-default': '/en/flow-issues',
      ru: 'https://www.merkurov.love/flow-issues',
      en: 'https://www.merkurov.love/en/flow-issues',
    },
  },
});

export default async function FlowIssuesPage() {
  const issues = await listPublicFlowIssues('ru');

  return (
    <>
      <JsonLd
        data={collectionPageJsonLd({
          path: '/flow-issues',
          name: 'Выпуски Flow',
          description: 'Архив выпусков Flow: заметки, ссылки, изображения и сигналы, собранные в периоды.',
          items: issues.slice(0, 100).map((issue) => ({
            name: issuePageTitle(issue),
            url: flowIssuePath(issue.slug, issue.lang),
          })),
          inLanguage: 'ru',
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Выпуски Flow', path: '/flow-issues' },
        ])}
      />
      <FlowIssuesArchive
        issues={issues}
        lang="ru"
        hrefFor={(issue) => flowIssuePath(issue.slug, issue.lang)}
        alternateHref="/en/flow-issues"
        alternateLabel="English"
      />
    </>
  );
}
