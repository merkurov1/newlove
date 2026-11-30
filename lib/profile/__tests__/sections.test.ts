/** @jest-environment node */

import {
  enabledProfileSectionKeys,
  normalizeProfileRole,
  resolveProfileSections,
} from '@/lib/profile/sections';

describe('profile_sections policy', () => {
  it('always keeps the heart and doors spine', () => {
    const keys = enabledProfileSectionKeys({ role: null });

    expect(keys).toContain('heart');
    expect(keys).toContain('doors');
  });

  it('includes temple by default for the temple role', () => {
    const keys = enabledProfileSectionKeys({ role: 'temple' });

    expect(keys).toContain('temple');
    expect(normalizeProfileRole('temple')).toBe('TEMPLE');
    expect(normalizeProfileRole('priest')).toBe('TEMPLE');
  });

  it('preserves every existing right for ADMIN', () => {
    const sections = resolveProfileSections({ role: 'ADMIN' });

    expect(sections.every((section) => section.enabled)).toBe(true);
    expect(enabledProfileSectionKeys({ role: 'admin' })).toEqual([
      'heart',
      'doors',
      'flow',
      'temple',
      'chronicle',
    ]);
  });

  it('does not hide existing public content from a regular user', () => {
    const keys = enabledProfileSectionKeys({
      role: 'USER',
      hasFlow: true,
      hasTemple: true,
      hasChronicle: true,
    });

    expect(keys).toEqual(['heart', 'doors', 'flow', 'temple', 'chronicle']);
  });

  it('does not invent sections for an anonymous profile', () => {
    const keys = enabledProfileSectionKeys({ role: null });

    expect(keys).toEqual(['heart', 'doors']);
  });

  it('marks role-granted sections as byRole', () => {
    const temple = resolveProfileSections({ role: 'TEMPLE' }).find(
      (section) => section.key === 'temple'
    );

    expect(temple).toMatchObject({ enabled: true, byRole: true });
  });
});
