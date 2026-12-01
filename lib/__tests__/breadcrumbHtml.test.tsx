import { renderToStaticMarkup } from 'react-dom/server';
import * as cheerio from 'cheerio';

import { JsonLd } from '@/components/seo/JsonLd';
import FlowIssueDetail from '@/components/flow-issues/FlowIssueDetail';
import Home from '@/app/page';
import { articleJsonLd, breadcrumbJsonLd, type BreadcrumbItem } from '@/lib/structuredData';
import { validateJsonLdBlocks } from '@/lib/seo/schemaValidation';
import { absoluteUrl } from '@/lib/seo';

jest.mock('@/components/HomeClient', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/components/home/HomeIntro', () => ({
  HomeIntro: () => null,
}));

type ParsedBlock = Record<string, unknown>;

function jsonLdBlocks(html: string): ParsedBlock[] {
  const $ = cheerio.load(html);
  const blocks: ParsedBlock[] = [];

  $('script[type="application/ld+json"]').each((_, node) => {
    blocks.push(JSON.parse($(node).html() || '{}') as ParsedBlock);
  });

  return blocks;
}

function breadcrumbFrom(html: string) {
  return jsonLdBlocks(html).find((block) => block['@type'] === 'BreadcrumbList') as
    | (ParsedBlock & { itemListElement: Array<Record<string, unknown>> })
    | undefined;
}

describe('server-rendered JSON-LD', () => {
  it('escapes < and </script> while preserving the original value', () => {
    const name = '</script><script>alert("x")</script> & <b>unsafe</b>';
    const html = renderToStaticMarkup(
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Thing',
          name,
        }}
      />
    );

    const $ = cheerio.load(html);
    const raw = $('script[type="application/ld+json"]').html() || '';

    expect(raw).not.toContain('</script>');
    expect(raw).not.toContain('<script>');
    expect(raw).toContain('\\u003c');
    expect(JSON.parse(raw).name).toBe(name);
  });

  it('renders an article and BreadcrumbList without any hydration pass', () => {
    const path = '/article-with-script';
    const html = renderToStaticMarkup(
      <>
        <JsonLd
          data={articleJsonLd({
            path,
            headline: 'An article </script><script>alert(1)</script>',
            description: 'Description',
            datePublished: '2026-12-01T00:00:00Z',
            inLanguage: 'en',
          })}
        />
        <JsonLd
          data={breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Selection', path: '/selection' },
            { name: 'An article', path },
          ])}
        />
      </>
    );

    expect(html).toContain('application/ld+json');
    expect(html).not.toContain('</script><script>alert(1)</script>');

    const blocks = jsonLdBlocks(html);
    expect(blocks).toHaveLength(2);
    expect(
      validateJsonLdBlocks(blocks, absoluteUrl(path)).filter((issue) => issue.level === 'error')
    ).toEqual([]);
  });

  it('emits a valid three-level breadcrumb on a representative Flow issue page', () => {
    const canonical = 'https://www.merkurov.love/en/flow-issues/issue-one';
    const html = renderToStaticMarkup(
      <FlowIssueDetail
        issue={{
          id: '1',
          title: 'Flow Issue One',
          slug: 'issue-one',
          lang: 'en',
          number: 1,
          htmlWeb:
            '<html><head><style>.issue{color:#000}</style></head><body><h1>Flow Issue One</h1></body></html>',
          payload: null,
          publishedAt: null,
          createdAt: null,
        }}
        canonical={canonical}
        indexHref="/en/flow-issues"
      />
    );

    const breadcrumb = breadcrumbFrom(html);
    expect(breadcrumb).toBeDefined();
    expect(breadcrumb?.itemListElement).toHaveLength(3);
    expect(breadcrumb?.itemListElement.map((item) => item.position)).toEqual([1, 2, 3]);
    expect(breadcrumb?.itemListElement[2].item).toBe(canonical);

    expect(
      validateJsonLdBlocks(jsonLdBlocks(html), canonical).filter((issue) => issue.level === 'error')
    ).toEqual([]);
  });

  it('does not emit a one-item BreadcrumbList or visible breadcrumb UI on the homepage', () => {
    const html = renderToStaticMarkup(<Home />);
    const breadcrumb = breadcrumbFrom(html);

    expect(breadcrumb).toBeUndefined();

    const $ = cheerio.load(html);
    expect($('[aria-label="Breadcrumb"]').length).toBe(0);
  });
});

describe('representative route breadcrumbs', () => {
  const cases: Array<{ label: string; path: string; items: BreadcrumbItem[] }> = [
    {
      label: 'root artwork article',
      path: '/ren-magritte-essay',
      items: [
        { name: 'Home', path: '/' },
        { name: 'Selection', path: '/selection' },
        { name: 'Ren Magritte essay', path: '/ren-magritte-essay' },
      ],
    },
    {
      label: 'flow item',
      path: '/flow/spaceship-chronicles',
      items: [
        { name: 'Home', path: '/' },
        { name: 'Flow', path: '/flow' },
        { name: 'Spaceship Chronicles', path: '/flow/spaceship-chronicles' },
      ],
    },
    {
      label: 'journal article',
      path: '/journal/example',
      items: [
        { name: 'Home', path: '/' },
        { name: 'Journal', path: '/journal' },
        { name: 'Example', path: '/journal/example' },
      ],
    },
    {
      label: 'media record',
      path: '/media/record/example',
      items: [
        { name: 'Home', path: '/' },
        { name: 'Media Archive', path: '/media' },
        { name: 'Example', path: '/media/record/example' },
      ],
    },
    {
      label: 'tag',
      path: '/tags/auction',
      items: [
        { name: 'Home', path: '/' },
        { name: 'Tags', path: '/tags' },
        { name: '#auction', path: '/tags/auction' },
      ],
    },
    {
      label: 'english flow issue',
      path: '/en/flow-issues/issue-one',
      items: [
        { name: 'Home', path: '/' },
        { name: 'Flow Issues', path: '/en/flow-issues' },
        { name: 'Flow Issue One', path: '/en/flow-issues/issue-one' },
      ],
    },
  ];

  it.each(cases)('validates $label as canonical absolute JSON-LD', ({ path, items }) => {
    const data = breadcrumbJsonLd(items);
    const pageUrl = absoluteUrl(path);
    const errors = validateJsonLdBlocks([data], pageUrl).filter((issue) => issue.level === 'error');

    expect(errors).toEqual([]);
    expect(data.itemListElement[data.itemListElement.length - 1].item).toBe(pageUrl);
  });
});
