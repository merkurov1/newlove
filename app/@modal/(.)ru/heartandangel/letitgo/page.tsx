import RitualModal from '@/components/temple/RitualModal';
import LetItGoAngel from '@/components/LetItGoAngel';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function LetItGoModal() {
  return (
    <RitualModal
      title={getTempleCopy('ru').rituals['/heartandangel/letitgo'].ritualTitle}
      canonicalPath="/ru/heartandangel/letitgo"
      lang="ru"
      scene
    >
      <LetItGoAngel lang="ru" />
    </RitualModal>
  );
}
