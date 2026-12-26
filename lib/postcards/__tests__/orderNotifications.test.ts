/** @jest-environment node */
import { describe, expect, it } from '@jest/globals';
import {
  buildAntonEmail,
  buildBuyerEmail,
  sendPostcardOrderNotifications,
} from '../orderNotifications';
import { parseUtmFromSearch, sanitizeUtm } from '../utm';

const order = {
  id: '12345678-order-1',
  recipientName: 'Recipient <script>',
  buyerEmail: 'buyer@example.com',
  address: '1 Example Street',
  city: 'London',
  stateProvince: 'Greater London',
  postalCode: 'SW1A 1AA',
  country: 'United Kingdom',
  customMessage: 'Hello',
  amount: 2900,
};

describe('postcard order notifications', () => {
  it('builds an Anton email with buyer, address and message, escaped', () => {
    const mail = buildAntonEmail(order);
    expect(mail.subject).toContain('£29');
    expect(mail.text).toContain('buyer@example.com');
    expect(mail.text).toContain('Greater London');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });

  it('builds a buyer confirmation without internal details', () => {
    const mail = buildBuyerEmail(order);
    expect(mail.subject).toContain('confirmed');
    expect(mail.text).toContain('London');
  });

  it('skips sending when Resend is not configured', async () => {
    const prev = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      await expect(sendPostcardOrderNotifications(order)).resolves.toEqual({
        anton: 'skipped',
        buyer: 'skipped',
      });
    } finally {
      if (prev) process.env.RESEND_API_KEY = prev;
    }
  });
});

describe('postcard UTM', () => {
  it('parses and sanitizes campaign params', () => {
    expect(
      parseUtmFromSearch('?utm_source=threads&utm_campaign=x%0Ay&foo=bar')
    ).toEqual({ utm_source: 'threads', utm_campaign: 'x y' });
    expect(sanitizeUtm({ utm_source: '  a  ', evil: 'b' })).toEqual({
      utm_source: 'a',
    });
  });
});
