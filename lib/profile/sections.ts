/**
 * Profile section policy (`profile_sections`).
 *
 * The public profile is one route with a small set of independently addressable
 * sections. The policy is deliberately pure so the same result can be used by
 * the public page, the owner settings page and tests:
 *
 * - `heart` and `doors` are the profile spine and always present;
 * - `temple` is included by default for the `TEMPLE` role, and preserved for
 *   ADMIN (which keeps every existing right);
 * - content sections stay visible when the owner already has public content, so
 *   finishing this phase never hides an existing Flow or Temple entry;
 * - a visitor can never enable a section from the client.
 */

export const PROFILE_SECTION_KEYS = ['heart', 'doors', 'flow', 'temple', 'chronicle'] as const;

export type ProfileSectionKey = (typeof PROFILE_SECTION_KEYS)[number];

export type ProfileSection = {
  key: ProfileSectionKey;
  enabled: boolean;
  /** True when the section is part of the default role policy. */
  byRole: boolean;
};

export type ProfileSectionInput = {
  role: string | null | undefined;
  hasFlow?: boolean;
  hasTemple?: boolean;
  hasChronicle?: boolean;
};

export type NormalizedProfileRole = 'ADMIN' | 'TEMPLE' | 'USER' | 'GUEST';

export function normalizeProfileRole(role: unknown): NormalizedProfileRole {
  const normalized = typeof role === 'string' ? role.trim().toUpperCase() : '';

  if (normalized === 'ADMIN') return 'ADMIN';
  if (normalized === 'TEMPLE' || normalized === 'PRIEST' || normalized === 'PILGRIM') {
    return 'TEMPLE';
  }
  if (normalized === 'USER' || normalized === 'MEMBER') return 'USER';

  return 'GUEST';
}

export function resolveProfileSections(input: ProfileSectionInput): ProfileSection[] {
  const role = normalizeProfileRole(input.role);
  const isAdmin = role === 'ADMIN';
  const isTempleRole = role === 'TEMPLE' || isAdmin;

  const enabled: Record<ProfileSectionKey, { enabled: boolean; byRole: boolean }> = {
    heart: { enabled: true, byRole: true },
    doors: { enabled: true, byRole: true },
    flow: { enabled: isAdmin || input.hasFlow === true, byRole: isAdmin },
    temple: {
      enabled: isTempleRole || input.hasTemple === true,
      byRole: isTempleRole,
    },
    chronicle: {
      enabled: isAdmin || input.hasChronicle === true,
      byRole: isAdmin,
    },
  };

  return PROFILE_SECTION_KEYS.map((key) => ({
    key,
    ...enabled[key],
  }));
}

export function enabledProfileSectionKeys(input: ProfileSectionInput): ProfileSectionKey[] {
  return resolveProfileSections(input)
    .filter((section) => section.enabled)
    .map((section) => section.key);
}

export function isProfileSectionEnabled(
  input: ProfileSectionInput,
  key: ProfileSectionKey
): boolean {
  return resolveProfileSections(input).some((section) => section.key === key && section.enabled);
}
