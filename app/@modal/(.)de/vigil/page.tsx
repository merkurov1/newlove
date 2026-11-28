import RitualModal from '@/components/temple/RitualModal';
import VigilExperience from '@/app/vigil/VigilExperience';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function VigilModal() {
  return (
    <RitualModal
      title={getTempleCopy('de').vigil.title}
      canonicalPath="/de/vigil"
      lang="de"
    >
      <VigilExperience presentation="modal" lang="de" />
    </RitualModal>
  );
}
