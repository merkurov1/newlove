import RitualModal from '@/components/temple/RitualModal';
import CastClient from '@/app/cast/CastClient';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function CastModal() {
  return (
    <RitualModal
      title={getTempleCopy('ru').cast.stageLabel}
      canonicalPath="/ru/cast"
      lang="ru"
    >
      <CastClient variant="modal" lang="ru" />
    </RitualModal>
  );
}
