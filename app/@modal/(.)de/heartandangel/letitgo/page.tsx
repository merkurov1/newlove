import RitualModal from '@/components/temple/RitualModal';
import LetItGoAngel from '@/components/LetItGoAngel';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function LetItGoModal() {
  return (
    <RitualModal
      title={getTempleCopy('de').rituals['/heartandangel/letitgo'].ritualTitle}
      canonicalPath="/de/heartandangel/letitgo"
      lang="de"
      scene
    >
      <LetItGoAngel lang="de" />
    </RitualModal>
  );
}
