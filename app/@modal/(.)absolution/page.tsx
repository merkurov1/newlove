import RitualModal from '@/components/temple/RitualModal';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';

/**
 * Absolution uses the same full-screen RitualModal shell as Cast, Vigil and
 * Tribute: one dialog layer, one header, one dock and one reveal. The ceremony
 * receives `variant="modal"` so it does not render its own top bar or a
 * second dialog inside the shared content slot.
 */
export default function AbsolutionModalRoute() {
  return (
    <RitualModal title="Absolution" canonicalPath="/absolution">
      <AbsolutionClient variant="modal" />
    </RitualModal>
  );
}
