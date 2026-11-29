import RitualModal from '@/components/temple/RitualModal';
import VigilExperience from '@/app/vigil/VigilExperience';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function VigilModal() {
  return (
    <TempleLocaleProvider language="es">
      <RitualModal title={TEMPLE_COPY.es.vigil.title} canonicalPath="/es/vigil">
        <VigilExperience presentation="modal" />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
