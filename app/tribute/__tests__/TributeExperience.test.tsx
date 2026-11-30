import React from 'react';
import { render, screen } from '@testing-library/react';
import TributeExperience from '../TributeExperience';

const mockChannel = {
  on: jest.fn(function on() {
    return mockChannel;
  }),
  subscribe: jest.fn(function subscribe() {
    return mockChannel;
  }),
};

jest.mock('@/lib/supabase-browser', () => ({
  createClient: () => ({
    channel: () => mockChannel,
    removeChannel: jest.fn(),
  }),
}));

jest.mock('@/components/TempleTopBar', () => ({
  __esModule: true,
  default: () => <div data-testid="temple-topbar" />,
}));

jest.mock('@/lib/tributes/analytics', () => ({
  markTributeConfirmedOnce: jest.fn(() => true),
  trackTributeAmountSelected: jest.fn(),
  trackTributeCheckoutCreated: jest.fn(),
  trackTributeCheckoutReturned: jest.fn(),
  trackTributePaymentAbandoned: jest.fn(),
  trackTributePaymentConfirmed: jest.fn(),
  trackTributePaymentFailed: jest.fn(),
  trackTributeSupportView: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn(async () => ({
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => ({ total: 42 }),
  })) as unknown as typeof fetch;
});

describe('TributeExperience Sanctuary surfaces', () => {
  it('renders the standalone editorial header and the same altar controls', async () => {
    const { container } = render(<TributeExperience />);

    expect(screen.getByRole('heading', { name: 'Tribute' })).toBeInTheDocument();
    expect(screen.getByTestId('temple-topbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '$5' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '$20' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '$100' })).toBeInTheDocument();

    const surface = container.querySelector('[data-tribute-surface="night-chapel"]');

    expect(surface).toHaveAttribute('data-tribute-variant', 'page');
    expect(surface).toHaveAttribute('data-temple-theme', 'dark');

    await screen.findByText(/Tributes in the last 24 hours: \$42/);
  });

  it('does not add a second header or top bar inside the shared modal', async () => {
    const { container } = render(<TributeExperience embedded />);

    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByTestId('temple-topbar')).toBeNull();
    expect(screen.getByRole('button', { name: '$20' })).toBeInTheDocument();

    const surface = container.querySelector('[data-tribute-surface="night-chapel"]');

    expect(surface).toHaveAttribute('data-tribute-variant', 'modal');
    expect(surface).not.toHaveAttribute('data-temple-theme');

    await screen.findByText(/Tributes in the last 24 hours: \$42/);
  });
});
