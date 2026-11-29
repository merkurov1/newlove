import RitualModal from '@/components/temple/RitualModal';
import VigilExperience from '@/app/vigil/VigilExperience';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function VigilModal() {
  return (
    <TempleLocaleProvider language="fr">
      <RitualModal title={TEMPLE_COPY.fr.vigil.title} canonicalPath="/fr/vigil">
        <VigilExperience presentation="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
