import RitualModal from '@/components/temple/RitualModal';
import CastClient from '@/app/cast/CastClient';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function CastModal() {
  return (
    <TempleLocaleProvider language="ru">
      <RitualModal title={TEMPLE_COPY.ru.sanctuary.ritualNames.cast} canonicalPath="/ru/cast">
        <CastClient variant="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
