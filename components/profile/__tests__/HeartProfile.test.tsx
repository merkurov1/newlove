/** @jest-environment jsdom */

import { render, screen } from '@testing-library/react';

import HeartProfile from '@/components/profile/HeartProfile';
import { generateHeartLayout } from '@/lib/heart/layout';
import { renderHeartSvg } from '@/lib/heart/svg';
import { buildHeartSummary } from '@/lib/heart/state';
import { buildHeartLimits } from '@/lib/heart/limits';
import { resolveProfileSections } from '@/lib/profile/sections';

jest.setTimeout(60_000);

const layout = generateHeartLayout('profile-component-test');
const summary = buildHeartSummary(38);
const heartSvg = renderHeartSvg(layout, {
  fragments: 38,
  latestFragmentIndex: 37,
});

const baseProps = {
  displayName: 'Anton Merkurov',
  username: 'anton',
  website: 'https://merkurov.love',
  role: 'TEMPLE',
  avatarUrl: null,
  language: 'en' as const,
  basePath: '/you/anton',
  isOwner: true,
  isAdmin: false,
  sections: resolveProfileSections({
    role: 'TEMPLE',
    hasFlow: true,
    hasTemple: true,
    hasChronicle: true,
  }),
  heart: {
    summary: { available: true as const, summary },
    filledIndices: [],
    latestFragmentIndex: 37,
    completedAt: null,
  },
  heartSvg,
  limits: buildHeartLimits({
    fragments: 38,
    dailyFragments: 2,
    lastCastAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  }),
  flowItems: [
    {
      id: 'flow-1',
      title: 'The quiet index',
      slug: 'the-quiet-index',
      published_at: '2026-11-24T12:00:00.000Z',
    },
  ],
  templeEvents: [
    {
      id: 'trace-1',
      event_type: 'VIGIL_SPARK',
      message: 'Sent a Vigil spark.',
      created_at: '2026-11-24T12:00:00.000Z',
    },
  ],
};

describe('HeartProfile', () => {
  it('renders the aggregate, section chips, doors and chronicle', () => {
    const { container } = render(<HeartProfile {...baseProps} />);

    expect(screen.getByText('Anton Merkurov')).toBeInTheDocument();
    expect(container.querySelector('[data-heart-fragments="38"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-filled="true"]')).toHaveLength(38);
    expect(container.querySelector('[data-profile-section="chronicle"]')).not.toBeNull();
    expect(container.querySelector('[data-profile-section="flow"]')).not.toBeNull();
    expect(container.querySelector('[data-profile-section="temple"]')).not.toBeNull();
    expect(screen.getByText('Edit profile')).toBeInTheDocument();
    expect(screen.getByText('Read-only')).toBeInTheDocument();
  });

  it('renders a disabled Cast door with next-in-N-days for the owner', () => {
    const { container } = render(<HeartProfile {...baseProps} />);
    const cast = container.querySelector('[data-cast-disabled="true"]');

    expect(cast).not.toBeNull();
    expect(cast?.textContent).toContain('Cast opens in 5 days');
    expect(cast?.getAttribute('aria-disabled')).toBe('true');
  });

  it('renders a read-only visitor state without owner controls', () => {
    render(
      <HeartProfile
        {...baseProps}
        isOwner={false}
        limits={null}
        role="USER"
        sections={resolveProfileSections({ role: 'USER', hasFlow: true })}
      />
    );

    expect(screen.queryByText('Edit profile')).not.toBeInTheDocument();
    expect(screen.getByText('Read-only visitor view')).toBeInTheDocument();
    expect(screen.queryByText('Owner controls')).not.toBeInTheDocument();
  });

  it('switches language copy without changing the profile URL', () => {
    render(<HeartProfile {...baseProps} language="ru" />);

    expect(screen.getAllByText('Сердце').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Хроника').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Язык')).toBeInTheDocument();
  });

  it('never renders private Cast fields', () => {
    const { container } = render(<HeartProfile {...baseProps} />);
    const html = container.innerHTML.toLowerCase();

    for (const forbidden of [
      'archetype',
      'answers',
      'executive_summary',
      'capturetoken',
      'agency_index',
    ]) {
      expect(html).not.toContain(forbidden);
    }
  });
});
