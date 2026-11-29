import RitualModal from '@/components/temple/RitualModal';
import LetItGoAngel from '@/components/LetItGoAngel';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function LetItGoModal() {
  return (
    <TempleLocaleProvider language="ru">
      <RitualModal title={TEMPLE_COPY.ru.sanctuary.ritualNames.letitgo} canonicalPath="/ru/heartandangel/letitgo" scene>
        <LetItGoAngel />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
