/* eslint-disable @next/next/no-img-element */
import fs from 'node:fs';
import path from 'node:path';

import { render, screen, within } from '@testing-library/react';

import PortfolioPage, { metadata } from '../page';

jest.mock('@/components/seo/JsonLd', () => ({
  JsonLd: () => null,
}));

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({
    src,
    alt,
    loading,
    preload,
  }: {
    src: string;
    alt: string;
    loading?: string;
    preload?: boolean;
  }) => (
    <img src={src} alt={alt} data-loading={loading} data-preload={preload ? 'true' : undefined} />
  ),
}));

describe('/portfolio', () => {
  it('publishes a self-canonical English portfolio page', () => {
    expect(metadata.alternates?.canonical).toBe('https://www.merkurov.love/portfolio');
    expect(metadata.title).toEqual({
      absolute: 'Anton Merkurov — Selected Works | Artist Portfolio',
    });
    expect(metadata.openGraph?.images).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: expect.stringContaining('heartandangel/World.png'),
        }),
      ])
    );
  });

  it('keeps one h1 and presents the work as one developing practice', () => {
    render(<PortfolioPage />);

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Anton Merkurov');

    const sequence = [
      'IMAGE',
      'OBJECT',
      'PUBLIC SPACE',
      'DIGITAL ENVIRONMENT',
      'SACRED SPACE',
      'SHARED WORLD',
    ];
    const sequenceList = screen.getByRole('list', {
      name: 'The development of Heart & Angel',
    });
    const sequenceItems = within(sequenceList).getAllByRole('listitem');

    expect(sequenceItems.map((item) => item.textContent?.replace(/^\d{2}/, ''))).toEqual(sequence);

    for (const heading of [
      'Heart & Angel',
      'Painting & Drawing',
      'Physical Objects',
      'Street Interventions',
      'Digital Artifacts',
      'The Temple',
      'A Shared World',
      'UNFRAMED',
      'Heritage Archive',
      'Media Archive',
    ]) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    }
  });

  it('marks the multiplayer world as in development and shows no fake product UI', () => {
    render(<PortfolioPage />);

    const sharedWorld = screen.getByRole('heading', { name: 'A Shared World' }).closest('section');
    expect(sharedWorld).not.toBeNull();
    expect(sharedWorld).toHaveTextContent('In development');
    expect(sharedWorld).toHaveTextContent('not presented here as a finished product');
    expect(screen.queryByText(/screenshot/i)).not.toBeInTheDocument();
  });

  it('exposes exactly one Save as PDF action', () => {
    render(<PortfolioPage />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName('Save this portfolio as a PDF');
  });

  it('eager-loads every artwork on the editorial page', () => {
    render(<PortfolioPage />);

    const artworks = screen
      .getAllByRole('img')
      .filter((image) => image.getAttribute('src')?.includes('heartandangel'));

    expect(artworks.length).toBe(14);

    for (const artwork of artworks) {
      const eager = artwork.getAttribute('data-loading') === 'eager';
      const preloaded = artwork.getAttribute('data-preload') === 'true';
      expect(eager || preloaded).toBe(true);
    }
  });

  it('documents works, statuses and proposals without inventing metadata', () => {
    render(<PortfolioPage />);

    const body = document.body.textContent ?? '';
    expect(body).not.toMatch(/between Moscow and London|Moscow and London|London and Moscow/i);
    expect(body).not.toMatch(/\bundefined\b/);
    expect(body).not.toMatch(/interdisciplinary/i);

    expect(screen.getByRole('heading', { name: 'Work and image register' })).toBeInTheDocument();
    const register = screen.getByRole('list', { name: 'Work and image register' });
    expect(within(register).getAllByRole('listitem')).toHaveLength(14);
    expect(within(register).getAllByText('Image credit')).toHaveLength(14);

    const after = screen.getByRole('heading', { name: 'After the Monument' }).closest('section');
    expect(after).not.toBeNull();
    expect(after).toHaveTextContent('Research direction');
    expect(after).toHaveTextContent('not a completed project');
    expect(after).toHaveTextContent('Possible methods');
    expect(after).toHaveTextContent('Possible outcomes');

    const residencies = screen
      .getByRole('heading', { name: 'Research propositions' })
      .closest('section');
    expect(residencies).not.toBeNull();
    expect(within(residencies as HTMLElement).getAllByText('Proposal')).toHaveLength(3);
    expect(within(residencies as HTMLElement).getAllByText('Question')).toHaveLength(3);
    expect(within(residencies as HTMLElement).getAllByText('Possible method')).toHaveLength(3);
    expect(within(residencies as HTMLElement).getAllByText('Possible outcome')).toHaveLength(3);

    expect(
      screen.getByRole('heading', { name: 'Selected projects and practice' })
    ).toBeInTheDocument();
    expect(screen.getByText(/not a conventional exhibition history/i)).toBeInTheDocument();
  });

  it('keeps the web stylesheet free of a competing browser print edition', () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), 'app', 'portfolio', 'portfolio.module.css'),
      'utf8'
    );

    expect(css).not.toContain('@media print');
    expect(css).not.toContain('size: A4');
    expect(css).not.toContain('page-break-before');
    expect(css).toContain('.portfolio-save-pdf');
  });

  it('uses the standalone PDF route instead of window.print', () => {
    const button = fs.readFileSync(
      path.join(process.cwd(), 'components', 'portfolio', 'SaveAsPdfButton.tsx'),
      'utf8'
    );

    expect(button).toContain("from '@/lib/portfolio/pdf-meta'");
    expect(button).not.toContain('window.print');
    expect(button).toContain('PORTFOLIO_PDF_PATH');
  });
});
