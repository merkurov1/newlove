import RitualModal from '@/components/temple/RitualModal';
import TributeExperience from '@/app/tribute/TributeExperience';

export default function TributeModal() {
  return (
    <RitualModal title="Tribute" canonicalPath="/tribute">
      <TributeExperience embedded />
    </RitualModal>
  );
}
