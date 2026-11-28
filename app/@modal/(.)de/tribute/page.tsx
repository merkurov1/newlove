import RitualModal from '@/components/temple/RitualModal';
import TributeExperience from '@/app/tribute/TributeExperience';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function TributeModal() {
  return (
    <RitualModal
      title={getTempleCopy('de').tribute.title}
      canonicalPath="/de/tribute"
      lang="de"
    >
      <TributeExperience lang="de" />
    </RitualModal>
  );
}
