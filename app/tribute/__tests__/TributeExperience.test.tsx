import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TributeExperience from '../TributeExperience';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

jest.mock('next/navigation', () => ({
  usePathname: () => '/tribute',
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    refresh: jest.fn(),
  }),
}));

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

jest.mock('@/lib/tributes/analytics', () => ({
  trackTributeSupportView: jest.fn(),
  trackTributeAmountSelected: jest.fn(),
  trackTributeCheckoutCreated: jest.fn(),
  trackTributeCheckoutReturned: jest.fn(),
  trackTributePaymentAbandoned: jest.fn(),
  trackTributePaymentConfirmed: jest.fn(),
  trackTributePaymentFailed: jest.fn(),
  markTributeConfirmedOnce: jest.fn(() => true),
}));

jest.mock('@/lib/tributes/checkoutClient', () => ({
  createTributeCheckout: jest.fn(async () => ({
    url: 'https://checkout.stripe.com/c/pay/test',
    sessionId: 'cs_test_1234567890',
  })),
}));

type LiveHandler = (payload: { new: unknown }) => void;
const mockLiveHandlers: LiveHandler[] = [];

jest.mock('@/lib/supabase-browser', () => {
  const channel = {
    on: jest.fn((event: string, _filter: unknown, handler: LiveHandler) => {
      if (event === 'postgres_changes') mockLiveHandlers.push(handler);
      return channel;
    }),
    subscribe: jest.fn(() => channel),
  };

  return {
    createClient: () => ({
      channel: () => channel,
      removeChannel: jest.fn(),
    }),
  };
});

const analytics = require('@/lib/tributes/analytics') as {
  trackTributeSupportView: jest.Mock;
  trackTributeAmountSelected: jest.Mock;
  trackTributeCheckoutCreated: jest.Mock;
};

const checkoutClient = require('@/lib/tributes/checkoutClient') as {
  createTributeCheckout: jest.Mock;
};

async function renderTribute(language: 'en' | 'ru' = 'en') {
  let view: ReturnType<typeof render> | null = null;

  await act(async () => {
    view = render(
      <TempleLocaleProvider language={language}>
        <TributeExperience />
      </TempleLocaleProvider>
    );
    await Promise.resolve();
  });

  return view as unknown as ReturnType<typeof render>;
}

function mockFetch({
  verifyStatus = 'confirmed',
  amount = 20,
  total = 0,
}: {
  verifyStatus?: string;
  amount?: number;
  total?: number;
} = {}) {
  const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes('/api/tribute/summary')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ total }),
      } as Response;
    }

    if (url.includes('/api/tribute/verify')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: verifyStatus, amount }),
      } as Response;
    }

    throw new Error(`Unexpected fetch: ${url}`);
  });

  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

beforeEach(() => {
  checkoutClient.createTributeCheckout.mockClear();
  analytics.trackTributeSupportView.mockClear();
  analytics.trackTributeAmountSelected.mockClear();
  analytics.trackTributeCheckoutCreated.mockClear();
  mockLiveHandlers.length = 0;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/tribute');
  mockFetch();
  delete (window as Window & { Telegram?: unknown }).Telegram;
});

afterEach(() => {
  delete (window as Window & { Telegram?: unknown }).Telegram;
});

describe('canonical Tribute page', () => {
  it('is a Sanctuary page with no dialog and no required payment fields', async () => {
    await renderTribute();

    expect(screen.getByTestId('tribute-page')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('link', { name: /Back to Temple/ })).toHaveAttribute('href', '/temple');

    // The only field is the optional custom amount.
    const fields = screen.getAllByRole('textbox');
    expect(fields).toHaveLength(1);
    expect(fields[0]).not.toBeRequired();

    expect(analytics.trackTributeSupportView).toHaveBeenCalledWith('tribute');
  });

  it('starts Stripe Checkout from one preset selection', async () => {
    const openLink = jest.fn();

    (window as Window & { Telegram?: unknown }).Telegram = {
      WebApp: { initData: 'audit-init-data', openLink },
    };

    await renderTribute();

    fireEvent.click(screen.getByRole('button', { name: /Offer \$20 for the Temple/ }));

    await waitFor(() => expect(checkoutClient.createTributeCheckout).toHaveBeenCalledTimes(1));

    expect(checkoutClient.createTributeCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 20,
        locale: 'en',
        publicIdentity: false,
      })
    );
    expect(openLink).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/test', {
      try_instant_view: false,
    });
    expect(analytics.trackTributeAmountSelected).toHaveBeenCalledWith(20, true);
    expect(analytics.trackTributeCheckoutCreated).toHaveBeenCalledWith(20);
  });

  it('creates only one checkout session when a preset is clicked twice', async () => {
    const openLink = jest.fn();

    (window as Window & { Telegram?: unknown }).Telegram = {
      WebApp: { initData: 'audit-init-data', openLink },
    };

    await renderTribute();

    const preset = screen.getByRole('button', {
      name: /Offer \$5 for the Temple/,
    });

    fireEvent.click(preset);
    fireEvent.click(preset);

    await waitFor(() => expect(checkoutClient.createTributeCheckout).toHaveBeenCalledTimes(1));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(checkoutClient.createTributeCheckout).toHaveBeenCalledTimes(1);
  });

  it('opens a custom amount through the same single checkout action', async () => {
    const openLink = jest.fn();

    (window as Window & { Telegram?: unknown }).Telegram = {
      WebApp: { initData: 'audit-init-data', openLink },
    };

    await renderTribute();

    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'Custom tribute amount',
      }),
      { target: { value: '7.50' } }
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(checkoutClient.createTributeCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 7.5 })
      )
    );
  });

  it('rejects a malformed custom amount before calling the server', async () => {
    await renderTribute();

    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'Custom tribute amount',
      }),
      { target: { value: '0' } }
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter an amount between $1 and $999999.99'
    );
    expect(checkoutClient.createTributeCheckout).not.toHaveBeenCalled();
  });

  it('offers an explicit browser hand-off when Telegram cannot open the link', async () => {
    (window as Window & { Telegram?: unknown }).Telegram = {
      WebApp: { initData: 'audit-init-data' },
    };

    await renderTribute();

    fireEvent.click(screen.getByRole('button', { name: /Offer \$100 for the Temple/ }));

    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Open checkout in browser' })).toHaveAttribute(
        'href',
        'https://checkout.stripe.com/c/pay/test'
      )
    );
    expect(checkoutClient.createTributeCheckout).toHaveBeenCalledTimes(1);
  });

  it('verifies a success return against the server before confirming', async () => {
    window.history.replaceState({}, '', '/tribute?status=success&session_id=cs_test_1234567890');
    const fetchMock = mockFetch({ verifyStatus: 'confirmed', amount: 20 });

    await renderTribute();

    await waitFor(() => expect(screen.getByText('Tribute received')).toBeInTheDocument());

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tribute/verify?session_id=cs_test_1234567890',
      expect.objectContaining({ method: 'GET', cache: 'no-store' })
    );
  });

  it('never treats status=success alone as payment proof', async () => {
    window.history.replaceState({}, '', '/tribute?status=success&session_id=cs_test_1234567890');
    mockFetch({ verifyStatus: 'processing' });

    await renderTribute();

    await waitFor(() => expect(screen.getByText('Awaiting confirmation')).toBeInTheDocument());
    expect(screen.queryByText('Tribute received')).toBeNull();
  });

  it('shows a realtime donor signal without exposing private rows', async () => {
    await renderTribute();

    await act(async () => {
      mockLiveHandlers.forEach((handler) =>
        handler({ new: { event_type: 'TRIBUTE', author: 'Ada' } })
      );
    });

    await waitFor(() => expect(screen.getByText(/Ada offered a tribute/)).toBeInTheDocument());
  });

  it('localizes the canonical page and its validation', async () => {
    await renderTribute('ru');

    expect(screen.getByRole('heading', { name: 'Дар' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Назад в Храм/ })).toHaveAttribute(
      'href',
      '/ru/temple'
    );
  });
});
