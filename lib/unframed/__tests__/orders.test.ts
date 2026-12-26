/** @jest-environment node */

import { describe, expect, it, jest } from '@jest/globals';

import {
  buyerEmailFromSession,
  findUnframedOrderByEmail,
  normalizeBuyerEmail,
  orderRowFromSession,
  recordUnframedOrder,
} from '../orders';

const SESSION = {
  id: 'cs_test_123',
  payment_status: 'paid',
  amount_total: 499,
  currency: 'usd',
  customer_details: { email: 'Buyer@Example.com' },
  payment_intent: 'pi_test_123',
  metadata: {
    type: 'unframed_book',
    utm_source: 'threads',
    utm_medium: 'social',
    utm_campaign: 'launch',
    pierrotAttribution: 'punf_11111111-1111-4111-8111-111111111111',
  },
};

describe('UNFRAMED order registry', () => {
  it('normalizes buyer emails', () => {
    expect(normalizeBuyerEmail('  Buyer@Example.COM ')).toBe('buyer@example.com');
    expect(normalizeBuyerEmail('not-an-email')).toBeNull();
    expect(normalizeBuyerEmail(undefined)).toBeNull();
    expect(buyerEmailFromSession(SESSION)).toBe('buyer@example.com');
    expect(
      buyerEmailFromSession({ id: 'cs_x', customer_email: 'Fallback@Example.com' })
    ).toBe('fallback@example.com');
  });

  it('builds an order row with email, amount and UTM from the Stripe session', () => {
    const row = orderRowFromSession(SESSION);

    expect(row).toMatchObject({
      email: 'buyer@example.com',
      stripe_session_id: 'cs_test_123',
      stripe_payment_intent_id: 'pi_test_123',
      amount_total: 499,
      currency: 'usd',
      status: 'paid',
      utm_source: 'threads',
      utm_medium: 'social',
      utm_campaign: 'launch',
      utm_content: null,
    });
  });

  it('refuses a session without a buyer email', () => {
    expect(orderRowFromSession({ id: 'cs_test_no_email' })).toBeNull();
  });

  it('upserts on the Stripe session id', async () => {
    const upsert = jest.fn(async () => ({ error: null }));
    const supabase = { from: jest.fn(() => ({ upsert })) };

    const result = await recordUnframedOrder(supabase as never, SESSION);

    expect(result).toEqual({ recorded: true });
    expect(supabase.from).toHaveBeenCalledWith('unframed_orders');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'buyer@example.com' }),
      { onConflict: 'stripe_session_id' }
    );
  });

  it('stays failure-tolerant before the migration is applied', async () => {
    const missingTable = {
      from: jest.fn(() => ({
        upsert: jest.fn(async () => ({
          error: { code: '42P01', message: 'relation "unframed_orders" does not exist' },
        })),
      })),
    };

    await expect(recordUnframedOrder(missingTable as never, SESSION)).resolves.toEqual({
      recorded: false,
      reason: 'db_error',
    });
    await expect(recordUnframedOrder(null, SESSION)).resolves.toEqual({
      recorded: false,
      reason: 'no_client',
    });
  });

  it('looks up a paid order by normalized email', async () => {
    const maybeSingle = jest.fn(async () => ({
      data: { email: 'buyer@example.com', stripe_session_id: 'cs_test_123', status: 'paid' },
      error: null,
    }));
    const chain = {
      select: jest.fn(() => chain),
      eq: jest.fn(() => chain),
      order: jest.fn(() => chain),
      limit: jest.fn(() => chain),
      maybeSingle,
    };
    const supabase = { from: jest.fn(() => chain) };

    const { order, lookupFailed } = await findUnframedOrderByEmail(
      supabase as never,
      'Buyer@Example.com'
    );

    expect(lookupFailed).toBe(false);
    expect(order?.stripe_session_id).toBe('cs_test_123');
    expect(chain.eq).toHaveBeenCalledWith('email', 'buyer@example.com');
  });
});
