import { render, screen } from '@testing-library/react';

import IndulgenceArchive from '@/components/absolution/IndulgenceArchive';
import type { AbsolutionCertificate } from '@/lib/absolution/certificate';
import { TEMPLE_COPY } from '@/lib/i18n/temple';

const base: AbsolutionCertificate = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  ceremonyId: '11111111-1111-4111-8111-111111111111',
  certificateNumber: 'IND-11111111',
  pilgrimName: 'Pilgrim',
  burdenKey: 'doomscroll',
  language: 'en',
  designVersion: 'absolution-v1',
  issuedAt: '2026-11-30T12:00:00.000Z',
};

describe('IndulgenceArchive', () => {
  it('lists the owner certificates newest first with a link to the record', () => {
    render(
      <IndulgenceArchive
        indulgences={[
          { ...base, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', certificateNumber: 'IND-NEW' },
          { ...base, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', certificateNumber: 'IND-OLD' },
        ]}
      />
    );

    expect(screen.getByTestId('indulgence-archive')).toBeInTheDocument();
    const links = screen.getAllByRole('link');

    expect(links[0]).toHaveAttribute(
      'href',
      '/absolution/certificate/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    );
    expect(screen.getByText('IND-NEW')).toBeInTheDocument();
    expect(screen.getByText('IND-OLD')).toBeInTheDocument();
    expect(
      screen.getAllByText(TEMPLE_COPY.en.absolution.burdenOptions.doomscroll)
    ).toHaveLength(2);
  });

  it('provides a restrained empty state', () => {
    render(<IndulgenceArchive indulgences={[]} />);

    expect(screen.getByText(/No indulgences yet/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Enter Absolution/i })
    ).toHaveAttribute('href', '/absolution');
    expect(screen.queryByTestId('indulgence-archive')).not.toBeInTheDocument();
  });
});
