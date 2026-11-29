import RitualModal from '@/components/temple/RitualModal';
import HeartPhysics from '@/components/HeartPhysics';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function CalmModal() {
  return (
    <TempleLocaleProvider language="fr">
      <RitualModal title={TEMPLE_COPY.fr.sanctuary.ritualNames.calm} canonicalPath="/fr/heartandangel/calm" scene>
        <HeartPhysics
          daemonUrl="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Daemon.png"
          heartUrl="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png"
        />
      </RitualModal>
    </TempleLocaleProvider>
  );
}
