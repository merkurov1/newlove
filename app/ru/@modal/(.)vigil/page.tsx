import RitualModal from '@/components/temple/RitualModal';
import VigilExperience from '@/app/vigil/VigilExperience';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function VigilModal() {
  return (
    <TempleLocaleProvider language="ru">
      <RitualModal title={TEMPLE_COPY.ru.vigil.title} canonicalPath="/ru/vigil">
        <VigilExperience presentation="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
