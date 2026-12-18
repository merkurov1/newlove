import React from 'react';
import { render, screen } from '@testing-library/react';

import FlowLinkCard from '../FlowLinkCard';
import type { FlowLink } from '@/lib/flow/content';

jest.mock('next/link', () => {
  return function MockLink({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: React.ReactNode;
  }) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  };
});

function link(overrides: Partial<FlowLink> = {}): FlowLink {
  return {
    url: 'https://example.com/article',
    title: 'Example article',
    description: 'A preview description',
    image: null,
    siteName: 'Example',
    domain: 'example.com',
    inBody: false,
    ...overrides,
  };
}

describe('Flow link cards', () => {
  it('keeps external cards unchanged: Flow post plus external source', () => {
    render(
      <FlowLinkCard
        link={link()}
        itemHref="/flow/example"
        variant="card"
      />
    );

    const card = document.querySelector('[data-link-kind="external"]');

    expect(card).not.toBeNull();
    expect(screen.getByText('Example article').closest('a')).toHaveAttribute(
      'href',
      '/flow/example'
    );
    expect(screen.getByText('Example ↗').closest('a')).toHaveAttribute(
      'href',
      'https://example.com/article'
    );
    expect(screen.getByText('Example ↗').closest('a')).toHaveAttribute(
      'target',
      '_blank'
    );
    expect(screen.getByText('Example ↗').closest('a')).not.toHaveAttribute('onClick');
  });

  it('renders Telegram links as their own card that opens Telegram', () => {
    render(
      <FlowLinkCard
        link={link({
          url: 'https://t.me/unframed_am/42',
          title: 'A Telegram post',
          siteName: 'Telegram',
          domain: 't.me',
        })}
        itemHref="/flow/example"
        variant="card"
      />
    );

    const card = document.querySelector('[data-link-kind="telegram"]');

    expect(card).not.toBeNull();
    expect(screen.queryByText('t.me ↗')).not.toBeInTheDocument();
    expect(screen.getByText('A Telegram post').closest('a')).toHaveAttribute(
      'href',
      'https://t.me/unframed_am/42'
    );
    expect(screen.getByText('Telegram ↗').closest('a')).toHaveAttribute(
      'target',
      '_blank'
    );
  });

  it('renders merkurov.love links as an internal route without a new tab', () => {
    render(
      <FlowLinkCard
        link={link({
          url: 'https://www.merkurov.love/flow/note?from=feed#top',
          title: 'An internal note',
          siteName: null,
          domain: 'merkurov.love',
        })}
        itemHref="/flow/example"
        variant="card"
      />
    );

    const card = document.querySelector('[data-link-kind="internal"]');

    expect(card).not.toBeNull();
    expect(card).toHaveAttribute('href', '/flow/note?from=feed#top');
    expect(card).not.toHaveAttribute('target');
    expect(screen.getByText('merkurov.love →')).toBeInTheDocument();
  });

  it('keeps the reader variant distinct for all three families', () => {
    const { rerender } = render(
      <FlowLinkCard link={link()} itemHref="/flow/example" variant="reader" />
    );

    expect(document.querySelector('[data-link-kind="external"]')).not.toBeNull();

    rerender(
      <FlowLinkCard
        link={link({ url: 'https://t.me/unframed_am/42', title: 'Telegram reader' })}
        itemHref="/flow/example"
        variant="reader"
      />
    );

    const telegram = document.querySelector('[data-link-kind="telegram"]');
    expect(telegram).toHaveAttribute('href', 'https://t.me/unframed_am/42');
    expect(telegram).toHaveAttribute('target', '_blank');

    rerender(
      <FlowLinkCard
        link={link({ url: 'https://merkurov.love/flow/note', title: 'Internal reader' })}
        itemHref="/flow/example"
        variant="reader"
      />
    );

    const internal = document.querySelector('[data-link-kind="internal"]');
    expect(internal).toHaveAttribute('href', '/flow/note');
    expect(internal).not.toHaveAttribute('target');
  });

  it('renders IMDb titles as curated cards with sourced metadata', () => {
    render(
      <FlowLinkCard
        link={link({
          url: 'https://www.imdb.com/title/tt0133093/',
          title: 'The Matrix',
          description: 'A hacker learns the truth about his reality.',
          image: 'https://m.media-amazon.com/images/M/matrix.jpg',
          siteName: 'IMDb',
          domain: 'imdb.com',
          provider: 'imdb',
          imdb: {
            id: 'tt0133093',
            url: 'https://www.imdb.com/title/tt0133093/',
            title: 'The Matrix',
            year: 1999,
            endYear: null,
            type: 'movie',
            typeLabel: 'Film',
            rating: 8.7,
            poster: 'https://m.media-amazon.com/images/M/matrix.jpg',
            description: 'A hacker learns the truth about his reality.',
          },
        })}
        itemHref="/flow/example"
        variant="card"
      />
    );

    const card = document.querySelector('[data-imdb-card]');

    expect(card).toHaveAttribute('data-link-kind', 'imdb');
    expect(card).toHaveAttribute(
      'href',
      'https://www.imdb.com/title/tt0133093/'
    );
    expect(card).toHaveAttribute('target', '_blank');
    expect(screen.getByText('The Matrix')).toBeInTheDocument();
    expect(screen.getByText('Film · 1999')).toBeInTheDocument();
    expect(screen.getByText('8.7')).toBeInTheDocument();
    expect(
      screen.getByText('A hacker learns the truth about his reality.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('View on IMDb ↗').closest('a')
    ).toHaveAttribute('href', 'https://www.imdb.com/title/tt0133093/');
  });

  it('recognizes IMDb in existing Flow entries without inventing missing metadata', () => {
    render(
      <FlowLinkCard
        link={link({
          url: 'https://www.imdb.com/title/tt0903747/',
          title: 'Breaking Bad',
          description: 'A chemistry teacher turns to crime.',
          image: 'https://m.media-amazon.com/images/M/breaking-bad.jpg',
          siteName: 'IMDb',
          domain: 'imdb.com',
        })}
        itemHref="/flow/example"
        variant="card"
      />
    );

    const card = document.querySelector('[data-imdb-card]');

    expect(card).not.toBeNull();
    expect(screen.getByText('Breaking Bad')).toBeInTheDocument();
    expect(screen.queryByText(/\b\d{4}\b/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d\.\d$/)).not.toBeInTheDocument();
  });

  it('uses the same three families in compact rows', () => {    const { rerender } = render(
      <FlowLinkCard link={link()} itemHref="/flow/example" variant="row" />
    );

    expect(document.querySelector('[data-link-kind="external"]')).not.toBeNull();

    rerender(
      <FlowLinkCard
        link={link({ url: 'https://t.me/unframed_am/42', title: 'Telegram row' })}
        itemHref="/flow/example"
        variant="row"
      />
    );

    expect(document.querySelector('[data-link-kind="telegram"]')).not.toBeNull();

    rerender(
      <FlowLinkCard
        link={link({ url: 'https://merkurov.love/flow/note', title: 'Internal row' })}
        itemHref="/flow/example"
        variant="row"
      />
    );

    expect(document.querySelector('[data-link-kind="internal"]')).toHaveAttribute(
      'href',
      '/flow/note'
    );
  });

  it('shows the large plate: cover image, description and favicon', () => {
    render(
      <FlowLinkCard
        link={{
          ...link({
            image: 'https://example.com/og.jpg',
            siteName: 'Example Magazine',
          }),
          favicon: 'https://example.com/icon.png',
        }}
        itemHref="/flow/example"
        variant="card"
      />
    );

    const card = document.querySelector('[data-link-kind="external"]');

    expect(card?.querySelector('.flow-link__media img')).not.toBeNull();
    expect(screen.getByText('A preview description')).toBeInTheDocument();
    expect(screen.getByText('Example Magazine · example.com')).toBeInTheDocument();
    expect(card?.querySelector('.flow-link__favicon')).toHaveAttribute(
      'src',
      'https://example.com/icon.png'
    );
  });

  it('derives the origin favicon for existing records without one', () => {
    render(<FlowLinkCard link={link()} itemHref="/flow/example" variant="reader" />);

    expect(document.querySelector('.flow-link__favicon')).toHaveAttribute(
      'src',
      'https://example.com/favicon.ico'
    );
  });

  it('opens the destination itself in external mode (reader and composer)', () => {
    render(
      <FlowLinkCard
        link={link({ image: 'https://example.com/og.jpg' })}
        itemHref="/flow/example"
        variant="reader"
        hrefMode="external"
      />
    );

    const titleLink = screen.getByText('Example article').closest('a');

    expect(titleLink).toHaveAttribute('href', 'https://example.com/article');
    expect(titleLink).toHaveAttribute('target', '_blank');
  });

  it('renders a bare existing record gracefully without image or description', () => {
    render(
      <FlowLinkCard
        link={link({
          title: null,
          description: null,
          image: null,
          siteName: null,
        })}
        itemHref="/flow/example"
        variant="card"
      />
    );

    const card = document.querySelector('[data-link-kind="external"]');

    expect(card).toHaveClass('flow-link--no-media');
    expect(card?.querySelector('.flow-link__initial')).toHaveTextContent('E');
    expect(screen.getByText('example.com ↗').closest('a')).toHaveAttribute(
      'href',
      'https://example.com/article'
    );
  });
});
