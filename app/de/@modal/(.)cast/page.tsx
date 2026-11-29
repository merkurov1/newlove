import RitualModal from '@/components/temple/RitualModal';
import CastClient from '@/app/cast/CastClient';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function CastModal() {
  return (
    <TempleLocaleProvider language="de">
      <RitualModal title={TEMPLE_COPY.de.sanctuary.ritualNames.cast} canonicalPath="/de/cast">
        <CastClient variant="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
