import RitualModal from '@/components/temple/RitualModal';
import VigilExperience from '@/app/vigil/VigilExperience';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function VigilModal() {
  return (
    <TempleLocaleProvider language="de">
      <RitualModal title={TEMPLE_COPY.de.vigil.title} canonicalPath="/de/vigil">
        <VigilExperience presentation="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
