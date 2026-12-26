import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RitualSupportLine from '../RitualSupportLine';
import { TempleLocaleProvider } from '../TempleLocaleProvider';

jest.mock('@/lib/tributes/analytics', () => ({
  trackTributeSupportView: jest.fn(),
  trackTributeAmountSelected: jest.fn(),
  trackTributeCheckoutCreated: jest.fn(),
}));

jest.mock('@/lib/tributes/checkoutClient', () => ({
  captureTributeUtm: jest.fn(),
  createTributeCheckout: jest.fn(async () => ({
    url: 'https://checkout.stripe.com/c/pay/test',
    sessionId: 'cs_test_1234567890',
  })),
  openSecureCheckout: jest.fn(() => 'browser'),
}));

const analytics = require('@/lib/tributes/analytics') as {
  trackTributeSupportView: jest.Mock;
  trackTributeAmountSelected: jest.Mock;
  trackTributeCheckoutCreated: jest.Mock;
};
const checkoutClient = require('@/lib/tributes/checkoutClient') as {
  createTributeCheckout: jest.Mock;
  openSecureCheckout: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('RitualSupportLine', () => {
  it('shows one quiet line with $5/$10/$25 and reports the ritual-completion view once', () => {
    render(<RitualSupportLine ritual="calm" />);

    expect(screen.getByTestId('ritual-support-calm')).toHaveTextContent(
      /If this moment helped, a tribute keeps the Temple open\./
    );
    expect(
      screen.getByRole('button', { name: /Support the Temple with \$5/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Support the Temple with \$10/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Support the Temple with \$25/ })
    ).toBeInTheDocument();
    expect(analytics.trackTributeSupportView).toHaveBeenCalledTimes(1);
    expect(analytics.trackTributeSupportView).toHaveBeenCalledWith(
      'ritual_complete_calm'
    );
  });

  it('starts the existing tribute checkout in one click with ritual attribution', async () => {
    render(<RitualSupportLine ritual="absolution" />);

    fireEvent.click(
      screen.getByRole('button', { name: /Support the Temple with \$10/ })
    );

    await waitFor(() =>
      expect(checkoutClient.createTributeCheckout).toHaveBeenCalledTimes(1)
    );
    expect(checkoutClient.createTributeCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 10,
        locale: 'en',
        source: 'ritual_complete:absolution',
      })
    );
    expect(analytics.trackTributeAmountSelected).toHaveBeenCalledWith(
      10,
      true,
      'ritual_complete:absolution'
    );
    expect(analytics.trackTributeCheckoutCreated).toHaveBeenCalledWith(
      10,
      'ritual_complete:absolution'
    );
    expect(checkoutClient.openSecureCheckout).toHaveBeenCalledWith(
      'https://checkout.stripe.com/c/pay/test'
    );
  });

  it('speaks the Temple language of the ritual', () => {
    render(
      <TempleLocaleProvider language="ru">
        <RitualSupportLine ritual="cast" />
      </TempleLocaleProvider>
    );

    expect(screen.getByTestId('ritual-support-cast')).toHaveTextContent(
      /Если этот момент помог/
    );
    expect(
      screen.getByRole('button', { name: /Поддержать храм на \$25/ })
    ).toBeInTheDocument();
  });
});
