/**
 * Deterministic text normalization and fingerprinting.
 *
 * No model, no randomness, no async crypto: the same text always produces the
 * same fingerprint. Similarity is Jaccard over normalized word tokens and is
 * used only to block a draft that repeats a recent one.
 */

const SIGNATURE_LINES = new Set(['— пьеро', '— pierrot', '- пьеро', '- pierrot']);

function stripSignatureLines(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !SIGNATURE_LINES.has(line.trim().toLowerCase()))
    .join('\n');
}

function stripUrls(text: string): string {
  return text.replace(/https?:\/\/\S+/gi, ' ').replace(/\bt\.me\/\S+/gi, ' ');
}

/**
 * Lowercases, removes typographic noise and punctuation, collapses whitespace.
 * Numbers are preserved because a different number is a different fact.
 */
export function normalizeFingerprintText(text: string): string {
  return stripUrls(stripSignatureLines(String(text ?? '')))
    .replace(/\s*[—–-]\s*(?:пьеро|pierrot)\s*$/iu, '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function tokenizeForSimilarity(text: string): string[] {
  const normalized = normalizeFingerprintText(text);

  if (!normalized) return [];

  const tokens = normalized.split(' ').filter(Boolean);

  // Short posts have few unigrams. Word bigrams make a copied sentence stand
  // out without turning a shared format label into a duplicate.
  if (tokens.length < 2) return tokens;

  const bigrams = tokens.slice(0, -1).map((token, index) => `${token}_${tokens[index + 1]}`);

  return [...tokens, ...bigrams];
}

function fnv1a32(text: string, seed: number): string {
  let hash = seed >>> 0;

  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return hash.toString(16).padStart(8, '0');
}

/**
 * Two independent 32-bit FNV-1a passes rendered as 16 lowercase hex characters.
 * Deterministic and environment-independent; this is a dedupe fingerprint, not
 * a cryptographic signature.
 */
export function hashFingerprint(text: string): string {
  const normalized = normalizeFingerprintText(text);

  return `${fnv1a32(normalized, 0x811c9dc5)}${fnv1a32(normalized, 0x9e3779b9)}`;
}

export function jaccardSimilarity(left: string, right: string): number {
  const leftTokens = new Set(tokenizeForSimilarity(left));
  const rightTokens = new Set(tokenizeForSimilarity(right));

  if (leftTokens.size === 0 && rightTokens.size === 0) return 1;
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;

  let intersection = 0;

  for (const token of leftTokens) {
    if (rightTokens.has(token)) intersection += 1;
  }

  const union = leftTokens.size + rightTokens.size - intersection;

  return union === 0 ? 1 : intersection / union;
}

export const DEFAULT_SIMILARITY_THRESHOLD = 0.9;
export const DUPLICATE_WINDOW_DAYS = 14;

export type RecentFingerprint = {
  id?: string;
  fingerprint: string;
  body: string;
  createdAt: string;
};

export type DuplicateMatch = {
  id: string | null;
  kind: 'fingerprint' | 'similarity';
  similarity: number;
};

/**
 * Returns the first recent draft that repeats `body` inside the duplicate
 * window. An exact fingerprint match is enough; otherwise similarity must be
 * at or above the threshold. Recent drafts are ordered newest first by callers.
 */
export function findRecentDuplicate(input: {
  body: string;
  fingerprint?: string;
  recent: readonly RecentFingerprint[];
  now: string;
  windowDays?: number;
  threshold?: number;
}): DuplicateMatch | null {
  const nowMs = Date.parse(input.now);
  const windowMs = (input.windowDays ?? DUPLICATE_WINDOW_DAYS) * 24 * 60 * 60 * 1000;
  const threshold = input.threshold ?? DEFAULT_SIMILARITY_THRESHOLD;
  const fingerprint = input.fingerprint ?? hashFingerprint(input.body);

  for (const recent of input.recent) {
    const createdAt = Date.parse(recent.createdAt);

    if (!Number.isFinite(createdAt) || !Number.isFinite(nowMs)) continue;
    if (createdAt > nowMs) continue;
    if (nowMs - createdAt > windowMs) continue;

    if (recent.fingerprint && recent.fingerprint === fingerprint) {
      return { id: recent.id ?? null, kind: 'fingerprint', similarity: 1 };
    }

    const similarity = jaccardSimilarity(input.body, recent.body);

    if (similarity >= threshold) {
      return { id: recent.id ?? null, kind: 'similarity', similarity };
    }
  }

  return null;
}
