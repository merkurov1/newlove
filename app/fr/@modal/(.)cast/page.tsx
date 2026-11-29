import RitualModal from '@/components/temple/RitualModal';
import CastClient from '@/app/cast/CastClient';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function CastModal() {
  return (
    <TempleLocaleProvider language="fr">
      <RitualModal title={TEMPLE_COPY.fr.sanctuary.ritualNames.cast} canonicalPath="/fr/cast">
        <CastClient variant="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
