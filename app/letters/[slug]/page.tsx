import { createClient } from '@/lib/supabase/server';
import { notFound, redirect } from 'next/navigation';
import ReadMoreOrLoginClient from '@/components/letters/ReadMoreOrLoginClient';
import FlowIssueArticle from '@/components/flow-issues/FlowIssueArticle';
import { parseRichTextContent } from '@/lib/contentParser';
import { sanitizeMetadata } from '@/lib/metadataSanitize';
import { buildIssueTitle } from '@/lib/flow-issue/title';
import { flowIssueCanonicalUrl, flowIssuePath } from '@/lib/flow-issue/urls';
import { JsonLd } from '@/components/seo/JsonLd';
import { breadcrumbJsonLd } from '@/lib/structuredData';
import {
  findAdjacentFlowIssues,
  issuePageTitle,
  listPublicFlowIssues,
  type PublicFlowIssue,
} from '@/lib/flow-issue/public';
import type { IssuePayload } from '@/lib/flow-issue/types';

const SITE = 'https://www.merkurov.love';

type PageProps = {
  params: { slug: string } | Promise<{ slug: string }>;
};

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getIssueOgImage(payload: unknown): string {
  const data = isRecord(payload) ? payload : {};
  const lead = isRecord(data.lead) ? data.lead : {};
  const metadata = isRecord(lead.metadata) ? lead.metadata : {};
  const linkPreview = isRecord(metadata.link_preview)
    ? metadata.link_preview
    : isRecord(metadata.linkPreview)
      ? metadata.linkPreview
      : {};

  const firstLink = Array.isArray(data.links)
    ? data.links.find(
        (entry: unknown) => isRecord(entry) && typeof entry.image === 'string' && entry.image.trim()
      )
    : null;

  const firstVideo = Array.isArray(data.videos)
    ? data.videos.find(
        (entry: unknown) => isRecord(entry) && typeof entry.image === 'string' && entry.image.trim()
      )
    : null;

  const firstPhoto = Array.isArray(data.photos)
    ? data.photos.find(
        (entry: unknown) => isRecord(entry) && typeof entry.image === 'string' && entry.image.trim()
      )
    : null;

  const images = Array.isArray(metadata.images) ? metadata.images : [];

  const firstMetadataImage = images
    .map((entry: unknown) => {
      if (typeof entry === 'string') return entry;
      if (!isRecord(entry)) return null;

      return (
        entry.url ||
        entry.public_url ||
        entry.publicUrl ||
        entry.image_url ||
        entry.imageUrl ||
        entry.src ||
        null
      );
    })
    .find((value: unknown) => typeof value === 'string' && value.trim());

  const candidates: unknown[] = [
    metadata.og_image,
    metadata.ogImage,
    metadata.public_url,
    metadata.publicUrl,
    metadata.image_url,
    metadata.imageUrl,
    metadata.image,
    metadata.preview_image,
    metadata.previewImage,
    linkPreview.image,
    linkPreview.image_url,
    linkPreview.imageUrl,
    firstMetadataImage,
    firstLink && isRecord(firstLink) ? firstLink.image : null,
    firstVideo && isRecord(firstVideo) ? firstVideo.image : null,
    firstPhoto && isRecord(firstPhoto) ? firstPhoto.image : null,
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate.trim()) {
      continue;
    }

    try {
      const url = new URL(candidate.trim(), SITE);

      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.toString();
      }
    } catch {
      // Ignore invalid image paths and try the next candidate.
    }
  }

  return `${SITE}/default-og.png`;
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;

  try {
    const supabase = await createClient({ useServiceRole: true });

    const { data: issue } = await supabase
      .from('letters')
      .select('title,slug,kind,status,published,html_web,payload,content')
      .eq('slug', slug)
      .eq('published', true)
      .maybeSingle();

    if (issue?.kind === 'issue' && issue.status === 'published') {
      const issuePayload =
        issue.payload && typeof issue.payload === 'object' ? (issue.payload as IssuePayload) : null;
      const title =
        (issuePayload ? buildIssueTitle(issuePayload) : '') ||
        issue.title ||
        'Flow | Anton Merkurov';
      const lang = issue.payload?.lang === 'ru' ? 'ru' : 'en';
      const period = issue.payload?.period;

      const description = period
        ? lang === 'ru'
          ? `Выпуск Flow за период ${new Date(period.start).toLocaleDateString('ru-RU', {
              timeZone: 'UTC',
            })} — ${new Date(period.end).toLocaleDateString('ru-RU', {
              timeZone: 'UTC',
            })}.`
          : `Flow issue, ${new Date(period.start).toLocaleDateString('en-GB', {
              timeZone: 'UTC',
            })} — ${new Date(period.end).toLocaleDateString('en-GB', {
              timeZone: 'UTC',
            })}.`
        : 'Flow newspaper issue.';

      const canonical = flowIssueCanonicalUrl(slug, lang);
      const ogImage = getIssueOgImage(issue.payload);

      return sanitizeMetadata({
        title,
        description,
        alternates: { canonical },
        openGraph: {
          title,
          description,
          url: canonical,
          images: [
            {
              url: ogImage,
              alt: title,
              width: 1200,
              height: 630,
            },
          ],
          type: 'article',
        },
        twitter: {
          card: 'summary_large_image',
          title,
          description,
          images: [ogImage],
        },
      });
    }

    const { data: letter, error } = await supabase
      .from('letters')
      .select('title,content')
      .eq('slug', slug)
      .eq('published', true)
      .maybeSingle();

    if (error || !letter) {
      return sanitizeMetadata({
        title: 'Letter | Anton Merkurov',
      });
    }

    const title = letter.title || 'Letter';
    const description = String(parseRichTextContent(letter.content || '')).slice(0, 160);
    const canonical = `${SITE}/journal/${encodeURIComponent(slug)}`;
    const fallbackImage = `${SITE}/default-og.png`;

    return sanitizeMetadata({
      title,
      description,
      openGraph: {
        title,
        description,
        url: canonical,
        images: [fallbackImage],
        type: 'article',
      },
      alternates: { canonical },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [fallbackImage],
      },
    });
  } catch (error) {
    console.error('[Letters] Metadata generation failed:', error);

    return sanitizeMetadata({
      title: 'Letter | Anton Merkurov',
    });
  }
}

export default async function LetterPage({ params }: PageProps) {
  const { slug } = await params;

  // Published Flow issues are public and do not use ordinary-letter auth rules.
  const supabasePublic = await createClient({ useServiceRole: true });

  const { data: issue, error: issueError } = await supabasePublic
    .from('letters')
    .select('id,title,slug,kind,status,published,html_web,payload,publishedAt,createdAt,number,lang')
    .eq('slug', slug)
    .eq('kind', 'issue')
    .eq('status', 'published')
    .eq('published', true)
    .maybeSingle();

  if (issueError) {
    console.error('[Flow issue] Failed to load issue:', issueError);
  }

  if (issue) {
    const html = String(issue.html_web || '');

    if (!/<body\b[^>]*>/i.test(html) && !issue.payload) {
      console.error(`[Flow issue] Published issue ${slug} has no HTML body`);
      notFound();
    }

    const issueDate = issue.publishedAt || issue.createdAt || undefined;
    const lang =
      issue.payload?.lang === 'ru' || issue.lang === 'ru' ? 'ru' : 'en';
    const period = issue.payload?.period;
    const ogImage = getIssueOgImage(issue.payload);

    const headline =
      issue.payload && typeof issue.payload === 'object'
        ? buildIssueTitle(issue.payload as IssuePayload)
        : issue.title || 'Flow';

    // The canonical route for an issue is the Flow Issues detail page, not the
    // legacy /letters permalink. Keep both the document identity and the
    // breadcrumb leaf aligned with that canonical URL.
    const canonical = flowIssueCanonicalUrl(slug, lang);
    const issueTitle = String(headline || 'Flow issue').trim() || 'Flow issue';

    const articleSchema = {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: issueTitle,
      datePublished: issueDate,
      image: [ogImage],
      inLanguage: lang,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': canonical,
      },
      author: {
        '@type': 'Person',
        name: 'Anton Merkurov',
        url: SITE,
      },
      publisher: {
        '@type': 'Person',
        name: 'Anton Merkurov',
        url: SITE,
      },
      ...(period
        ? {
            temporalCoverage: `${period.start}/${period.end}`,
          }
        : {}),
    };

    const breadcrumbSchema = breadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: lang === 'ru' ? 'Выпуски' : 'Flow Issues', path: lang === 'ru' ? '/flow-issues' : '/en/flow-issues' },
      { name: issueTitle, path: canonical },
    ]);

    const currentIssue: PublicFlowIssue = {
      id: String(issue.id),
      title: issue.title || 'Flow',
      slug,
      lang,
      number: typeof issue.number === 'number' ? issue.number : null,
      htmlWeb: html,
      payload: issue.payload && typeof issue.payload === 'object' ? issue.payload : null,
      publishedAt: issue.publishedAt || null,
      createdAt: issue.createdAt || null,
    };
    const catalogue = await listPublicFlowIssues(lang);
    const { previous, next } = findAdjacentFlowIssues(catalogue, currentIssue);

    return (
      <>
        <JsonLd data={articleSchema} />
        <JsonLd data={breadcrumbSchema} />
        <FlowIssueArticle
          htmlWeb={html}
          lang={lang}
          slug={slug}
          payload={issue.payload}
          title={issue.title}
          number={typeof issue.number === 'number' ? issue.number : null}
          indexHref={lang === 'ru' ? '/flow-issues' : '/en/flow-issues'}
          previousIssue={
            previous
              ? {
                  href: flowIssuePath(previous.slug, previous.lang),
                  title: issuePageTitle(previous),
                  lang: previous.lang,
                  number: previous.number,
                }
              : null
          }
          nextIssue={
            next
              ? {
                  href: flowIssuePath(next.slug, next.lang),
                  title: issuePageTitle(next),
                  lang: next.lang,
                  number: next.number,
                }
              : null
          }
        />
      </>
    );
  }

  // Original behaviour for ordinary letters remains unchanged.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect(`/letters/${slug}/full`);
  }

  const { data: letter, error } = await supabasePublic
    .from('letters')
    .select('id,title,slug,content,published,publishedAt,createdAt,authorId,users(name)')
    .eq('slug', slug)
    .eq('published', true)
    .maybeSingle();

  if (error || !letter) {
    notFound();
  }

  const letterAuthor = Array.isArray(letter.users) ? letter.users[0] : letter.users;

  const plainContent = parseRichTextContent(letter.content || '');
  const previewContent = plainContent.slice(0, 300);
  const hasMore = plainContent.length > 300;
  const datePublished = letter.publishedAt || letter.createdAt;
  // Ordinary letters canonicalise to /journal/<slug> (see generateMetadata),
  // so their breadcrumb leaf must use that URL instead of the legacy
  // /letters/<slug> permalink.
  const canonicalPath = `/journal/${encodeURIComponent(slug)}`;
  const letterTitle = String(letter.title || 'Letter').trim() || 'Letter';

  const breadcrumbSchema = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Journal', path: '/journal' },
    { name: letterTitle, path: canonicalPath },
  ]);

  const letterArticleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: letterTitle,
    description: previewContent,
    datePublished,
    author: {
      '@type': 'Person',
      name: letterAuthor?.name || 'Anton Merkurov',
      url: SITE,
    },
    publisher: {
      '@type': 'Person',
      name: 'Anton Merkurov',
      url: SITE,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${SITE}${canonicalPath}`,
    },
  };

  return (
    <>
      <JsonLd data={letterArticleSchema} />
      <JsonLd data={breadcrumbSchema} />

      <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <article className="rounded-2xl border border-blue-100 bg-white p-8 shadow-sm">
            <header className="mb-8">
              <h1 className="mb-3 text-3xl font-bold text-gray-900">{letter.title}</h1>

              <div className="flex items-center gap-4 text-sm text-gray-500">
                <span>{letterAuthor?.name || 'Author'}</span>
                <span>•</span>
                <time dateTime={datePublished}>
                  {datePublished
                    ? new Date(datePublished).toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })
                    : ''}
                </time>
              </div>
            </header>

            <div className="prose prose-lg max-w-none">
              <div className="leading-relaxed text-gray-700">
                {previewContent}
                {hasMore && '...'}
              </div>
            </div>

            {hasMore && (
              <div className="mt-8 border-t border-gray-200 pt-8">
                <ReadMoreOrLoginClient />
              </div>
            )}
          </article>
        </div>
      </div>
    </>
  );
}
