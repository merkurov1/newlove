import RitualModal from '@/components/temple/RitualModal';
import CastClient from '@/app/cast/CastClient';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function CastModal() {
  return (
    <TempleLocaleProvider language="es">
      <RitualModal title={TEMPLE_COPY.es.sanctuary.ritualNames.cast} canonicalPath="/es/cast">
        <CastClient variant="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
