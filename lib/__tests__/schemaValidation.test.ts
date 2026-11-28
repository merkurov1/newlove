import {
  validateJsonLdBlocks,
  validateJsonLdNodes,
  flattenJsonLd,
} from '../seo/schemaValidation';

const PAGE = 'https://www.merkurov.love/flow/example';

function errorsFor(blocks: unknown[]) {
  return validateJsonLdBlocks(blocks, PAGE).filter((issue) => issue.level === 'error');
}

describe('Schema.org validation', () => {
  it('accepts a valid BreadcrumbList that ends at the canonical page', () => {
    const issues = validateJsonLdBlocks(
      [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.merkurov.love/' },
            { '@type': 'ListItem', position: 2, name: 'Flow', item: 'https://www.merkurov.love/flow' },
            { '@type': 'ListItem', position: 3, name: 'Example', item: PAGE },
          ],
        },
      ],
      PAGE
    );

    expect(issues.filter((issue) => issue.level === 'error')).toEqual([]);
  });

  it('rejects short, misnumbered and non-canonical breadcrumbs', () => {
    const issues = errorsFor([
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 2, name: 'Home', item: 'https://www.merkurov.love/' },
        ],
      },
    ]);

    expect(issues.map((issue) => issue.message).join(' ')).toContain('at least two');
  });

  it('rejects multiple BreadcrumbList blocks on one page', () => {
    const crumb = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.merkurov.love/' },
        { '@type': 'ListItem', position: 2, name: 'Example', item: PAGE },
      ],
    };

    expect(errorsFor([crumb, crumb]).map((issue) => issue.message).join(' ')).toContain(
      'expected at most one BreadcrumbList'
    );
  });

  it('rejects an Article without headline, author, publisher or date', () => {
    const issues = errorsFor([
      {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        url: PAGE,
      },
    ]);
    const messages = issues.map((issue) => issue.message).join(' ');

    expect(messages).toContain('Article requires headline');
    expect(messages).toContain('Article requires author');
    expect(messages).toContain('Article requires publisher');
    expect(messages).toContain('Article requires datePublished');
  });

  it('detects conflicting @id reuse inside one page graph', () => {
    const issues = validateJsonLdNodes(
      [
        { '@type': 'Person', '@id': 'https://www.merkurov.love/#entity', name: 'Anton' },
        { '@type': 'Organization', '@id': 'https://www.merkurov.love/#entity', name: 'Studio' },
      ],
      PAGE
    );

    expect(issues.map((issue) => issue.message).join(' ')).toContain('conflicting types');
  });

  it('flattens @graph containers', () => {
    expect(
      flattenJsonLd({
        '@context': 'https://schema.org',
        '@graph': [{ '@type': 'Person', name: 'Anton' }],
      })
    ).toHaveLength(1);
  });
});
