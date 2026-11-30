import RitualModal from '@/components/temple/RitualModal';
import TributeExperience from '@/app/tribute/TributeExperience';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function TributeModal() {
  return (
    <TempleLocaleProvider language="de">
      <RitualModal title={TEMPLE_COPY.de.tribute.title} canonicalPath="/de/tribute">
        <TributeExperience embedded />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
