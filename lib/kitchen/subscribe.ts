import {
  KITCHEN_INTERESTS,
  isKitchenLanguage,
  type KitchenInterest,
  type KitchenLanguage,
} from './content';

export type KitchenSubscribeInput = {
  email: string;
  language: KitchenLanguage;
  interests: KitchenInterest[];
  source: string | null;
};

export type KitchenSubscribeValidation =
  | { ok: true; value: KitchenSubscribeInput }
  | { ok: false; error: 'invalid_email' | 'invalid_language' | 'invalid_interests' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Pure validation shared by the API route and its tests. */
export function validateKitchenSubscribe(body: unknown): KitchenSubscribeValidation {
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'invalid_email' };
  }

  if (!isKitchenLanguage(input.language)) {
    return { ok: false, error: 'invalid_language' };
  }

  const rawInterests = Array.isArray(input.interests) ? input.interests : [];
  const interests = [...new Set(rawInterests)].filter(
    (value): value is KitchenInterest =>
      typeof value === 'string' &&
      (KITCHEN_INTERESTS as readonly string[]).includes(value)
  );
  if (interests.length !== new Set(rawInterests).size) {
    return { ok: false, error: 'invalid_interests' };
  }

  const source =
    typeof input.source === 'string' && input.source.trim()
      ? input.source.trim().slice(0, 200)
      : null;

  return { ok: true, value: { email, language: input.language, interests, source } };
}
