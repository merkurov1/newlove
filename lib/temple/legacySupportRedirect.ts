import { parseTributeAmountInput } from '@/lib/tributes/amount';
import { legacyTempleRedirectPath } from '@/lib/i18n/config';

/**
 * Query parameters that may survive the legacy `/temple/support` redirect.
 *
 * `amount` keeps the Sanctuary's "support with $20" links working. `pierrot`
 * is the opaque attribution ref. Everything else — in particular Stripe
 * `session_id` and `status` — is dropped so a redirect can never become payment
 * proof or leak a checkout reference into a canonical page URL.
 */
const SAFE_QUERY_PARAMS = ['amount', 'pierrot'] as const;

const PIERROT_REF = /^ptri_[A-Za-z0-9_-]{1,80}$/;

function safeParamValue(key: (typeof SAFE_QUERY_PARAMS)[number], value: string) {
  if (key === 'amount') {
    const amount = parseTributeAmountInput(value);
    return amount === null ? null : String(amount);
  }

  return PIERROT_REF.test(value) ? value : null;
}

/**
 * Builds the permanent redirect target for a legacy support URL.
 *
 * The target is the localized canonical Tribute page. Unknown paths fall back
 * to English `/tribute` rather than inventing a locale.
 */
export function buildTempleSupportRedirect(
  pathname: string,
  search: string | null | undefined
): string {
  const target = legacyTempleRedirectPath(pathname) ?? '/tribute';
  const source = new URLSearchParams(search || '');
  const safe = new URLSearchParams();

  for (const key of SAFE_QUERY_PARAMS) {
    for (const value of source.getAll(key)) {
      const normalized = safeParamValue(key, value);

      if (normalized !== null) safe.append(key, normalized);
    }
  }

  const query = safe.toString();
  return query ? `${target}?${query}` : target;
}
