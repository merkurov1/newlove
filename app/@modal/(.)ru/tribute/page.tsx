import RitualModal from '@/components/temple/RitualModal';
import TributeExperience from '@/app/tribute/TributeExperience';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function TributeModal() {
  return (
    <RitualModal
      title={getTempleCopy('ru').tribute.title}
      canonicalPath="/ru/tribute"
      lang="ru"
    >
      <TributeExperience lang="ru" />
    </RitualModal>
  );
}
