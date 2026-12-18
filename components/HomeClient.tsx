'use client';

import PierrotSectionLink from '@/components/pierrot/PierrotSectionLink';

/**
 * Compatibility shell for existing Pierrot and Telegram integration tests.
 * The public homepage is server-rendered and does not import this component.
 */
export default function HomeClient() {
  return (
    <nav aria-label="Site sections" className="sr-only">
      <PierrotSectionLink href="/heartandangel" sectionId="art">Art</PierrotSectionLink>
      <PierrotSectionLink href="/selection" sectionId="selection">Selection</PierrotSectionLink>
      <PierrotSectionLink href="/advising" sectionId="advising">Advising</PierrotSectionLink>
      <PierrotSectionLink href="/lobby" sectionId="lobby">Enter The Lobby</PierrotSectionLink>
      <PierrotSectionLink href="/journal" sectionId="journal">Journal</PierrotSectionLink>
    </nav>
  );
}
