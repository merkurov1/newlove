import RitualModal from '@/components/temple/RitualModal';
import CastClient from '@/app/cast/CastClient';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function CastModal() {
  return (
    <RitualModal
      title={getTempleCopy('de').cast.stageLabel}
      canonicalPath="/de/cast"
      lang="de"
    >
      <CastClient variant="modal" lang="de" />
    </RitualModal>
  );
}
