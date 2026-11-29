import RitualModal from '@/components/temple/RitualModal';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function AbsolutionModalRoute() {
  return (
    <TempleLocaleProvider language="de">
      <RitualModal
        title={TEMPLE_COPY.de.sanctuary.ritualNames.absolution}
        canonicalPath="/de/absolution"
      >
        <AbsolutionClient variant="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
