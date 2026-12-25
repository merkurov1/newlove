import type { Metadata } from 'next';
import FlowIssuesArchive from '@/components/flow-issues/FlowIssuesArchive';
import { JsonLd } from '@/components/seo/JsonLd';
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/structuredData';
import { listPublicFlowIssues, issuePageTitle } from '@/lib/flow-issue/public';
import { flowIssuePath } from '@/lib/flow-issue/urls';
import { sanitizeMetadata } from '@/lib/metadataSanitize';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = sanitizeMetadata({
  title: 'Flow Issues | Anton Merkurov',
  description: 'The Flow issue archive: notes, links, images and signals gathered into periods.',
  alternates: {
    canonical: 'https://www.merkurov.love/en/flow-issues',
    languages: {
      'x-default': '/en/flow-issues',
      ru: 'https://www.merkurov.love/flow-issues',
      en: 'https://www.merkurov.love/en/flow-issues',
    },
  },
});

export default async function EnFlowIssuesPage() {
  const issues = await listPublicFlowIssues('en');

  return (
    <>
      <JsonLd
        data={collectionPageJsonLd({
          path: '/en/flow-issues',
          name: 'Flow Issues',
          description: 'The Flow issue archive: notes, links, images and signals gathered into periods.',
          items: issues.slice(0, 100).map((issue) => ({
            name: issuePageTitle(issue),
            url: flowIssuePath(issue.slug, issue.lang),
          })),
          inLanguage: 'en',
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Flow Issues', path: '/en/flow-issues' },
        ])}
      />
      <FlowIssuesArchive
        issues={issues}
        lang="en"
        hrefFor={(issue) => flowIssuePath(issue.slug, issue.lang)}
        alternateHref="/flow-issues"
        alternateLabel="Русский"
      />
    </>
  );
}
