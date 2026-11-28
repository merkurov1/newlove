import RitualModal from '@/components/temple/RitualModal';
import HeartPhysics from '@/components/HeartPhysics';
import { getTempleCopy } from '@/lib/i18n/temple';

export default function CalmModal() {
  return (
    <RitualModal
      title={getTempleCopy('de').rituals['/heartandangel/calm'].ritualTitle}
      canonicalPath="/de/heartandangel/calm"
      lang="de"
      scene
    >
      <HeartPhysics
        daemonUrl="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Daemon.png"
        heartUrl="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png"
        lang="de"
      />
    </RitualModal>
  );
}
