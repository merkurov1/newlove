import {
  InvalidBreadcrumbError,
  breadcrumbJsonLd,
  validateBreadcrumbItems,
} from '../structuredData';
import { SITE_URL } from '../seo';

describe('BreadcrumbList validation', () => {
  it('builds sequential positions and absolute URLs from array order', () => {
    const data = breadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: 'Flow', path: '/flow' },
      { name: 'Spaceship Chronicles', path: '/flow/spaceship-chronicles' },
    ]);

    expect(data.itemListElement).toEqual([
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: `${SITE_URL}/`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Flow',
        item: `${SITE_URL}/flow`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Spaceship Chronicles',
        item: `${SITE_URL}/flow/spaceship-chronicles`,
      },
    ]);
  });

  it('rejects the single-item homepage breadcrumb that cannot qualify', () => {
    expect(() => breadcrumbJsonLd([{ name: 'Home', path: '/' }])).toThrow(InvalidBreadcrumbError);
    expect(validateBreadcrumbItems([{ name: 'Home', path: '/' }])).toContain(
      'a BreadcrumbList requires at least two items'
    );
  });

  it('rejects empty names, duplicate URLs and query/fragment URLs', () => {
    const errors = validateBreadcrumbItems([
      { name: 'Home', path: '/' },
      { name: '   ', path: '/flow' },
      { name: 'Flow again', path: '/flow?x=1' },
      { name: 'Duplicate', path: '/' },
    ]);

    expect(errors.join(' ')).toContain('empty name');
    expect(errors.join(' ')).toContain('query or fragment');
    expect(errors.join(' ')).toContain('duplicates an earlier breadcrumb URL');
  });

  it('rejects apex, external and trailing-slash duplicate URLs', () => {
    const errors = validateBreadcrumbItems([
      { name: 'Home', path: '/' },
      { name: 'Flow', path: '/flow' },
      { name: 'Apex', path: 'https://merkurov.love/flow' },
      { name: 'External', path: 'https://example.com/flow' },
      { name: 'Flow with slash', path: '/flow/' },
    ]);

    const messages = errors.join(' ');
    expect(messages).toContain('canonical origin');
    expect(messages).toContain('duplicates an earlier breadcrumb URL');
  });

  it('trims names before emitting them', () => {
    const data = breadcrumbJsonLd([
      { name: ' Home ', path: '/' },
      { name: ' Flow ', path: '/flow' },
    ]);

    expect(data.itemListElement).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Home' }),
        expect.objectContaining({ name: 'Flow' }),
      ])
    );
  });
});
