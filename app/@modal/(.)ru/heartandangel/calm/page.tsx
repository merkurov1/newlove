import RitualModal from '@/components/temple/RitualModal';
import HeartPhysics from '@/components/HeartPhysics';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function CalmModal() {
  return (
    <RitualModal
      title={getTempleCopy('ru').rituals['/heartandangel/calm'].ritualTitle}
      canonicalPath="/ru/heartandangel/calm"
      lang="ru"
      scene
    >
      <HeartPhysics
        daemonUrl="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Daemon.png"
        heartUrl="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png"
        lang="ru"
      />
    </RitualModal>
  );
}
