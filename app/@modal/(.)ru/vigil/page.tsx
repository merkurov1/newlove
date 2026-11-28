import RitualModal from '@/components/temple/RitualModal';
import VigilExperience from '@/app/vigil/VigilExperience';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function VigilModal() {
  return (
    <RitualModal
      title={getTempleCopy('ru').vigil.title}
      canonicalPath="/ru/vigil"
      lang="ru"
    >
      <VigilExperience presentation="modal" lang="ru" />
    </RitualModal>
  );
}
