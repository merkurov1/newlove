import FlowIssueArticle from './FlowIssueArticle';
import {
  issueDescription,
  issuePageTitle,
  type PublicFlowIssue,
} from '@/lib/flow-issue/public';
import { flowIssuePath } from '@/lib/flow-issue/urls';
import { JsonLd } from '@/components/seo/JsonLd';
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/structuredData';

type FlowIssueDetailProps = {
  issue: PublicFlowIssue;
  canonical: string;
  indexHref: string;
  previousIssue?: PublicFlowIssue | null;
  nextIssue?: PublicFlowIssue | null;
};

export default function FlowIssueDetail({
  issue,
  canonical,
  indexHref,
  previousIssue = null,
  nextIssue = null,
}: FlowIssueDetailProps) {
  // An issue is an editorial collection of that period's materials, not a
  // single news report. NewsArticle made the title of one linked source look
  // like the article's own headline and attributed it to the wrong publisher.
  const items = (issue.payload?.items ?? [])
    .map((entry) => ({
      name: typeof entry.title === 'string' ? entry.title.trim() : '',
      url: typeof entry.url === 'string' ? entry.url.trim() : '',
    }))
    .filter((entry) => entry.name && entry.url);

  const issueSchema = collectionPageJsonLd({
    path: canonical,
    name: issuePageTitle(issue),
    description: issueDescription(issue),
    items,
    inLanguage: issue.lang,
  });

  const breadcrumbSchema = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: issue.lang === 'ru' ? 'Выпуски' : 'Flow Issues', path: indexHref },
    { name: issuePageTitle(issue), path: canonical },
  ]);

  return (
    <>
      <JsonLd data={issueSchema} />
      <JsonLd data={breadcrumbSchema} />
      <FlowIssueArticle
        htmlWeb={issue.htmlWeb}
        lang={issue.lang}
        slug={issue.slug}
        payload={issue.payload}
        title={issue.title}
        number={issue.number}
        indexHref={indexHref}
        previousIssue={
          previousIssue
            ? {
                href: flowIssuePath(previousIssue.slug, previousIssue.lang),
                title: issuePageTitle(previousIssue),
                lang: previousIssue.lang,
                number: previousIssue.number,
              }
            : null
        }
        nextIssue={
          nextIssue
            ? {
                href: flowIssuePath(nextIssue.slug, nextIssue.lang),
                title: issuePageTitle(nextIssue),
                lang: nextIssue.lang,
                number: nextIssue.number,
              }
            : null
        }
      />
    </>
  );
}
