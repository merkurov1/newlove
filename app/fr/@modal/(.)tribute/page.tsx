import RitualModal from '@/components/temple/RitualModal';
import TributeExperience from '@/app/tribute/TributeExperience';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function TributeModal() {
  return (
    <TempleLocaleProvider language="fr">
      <RitualModal title={TEMPLE_COPY.fr.tribute.title} canonicalPath="/fr/tribute">
        <TributeExperience embedded />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
