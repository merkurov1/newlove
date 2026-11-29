import AbsolutionModal from '@/components/temple/AbsolutionModal';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function AbsolutionModalRoute() {
  return (
    <TempleLocaleProvider language="es">
      <AbsolutionModal title={TEMPLE_COPY.es.sanctuary.ritualNames.absolution} canonicalPath="/es/absolution">
        <AbsolutionClient variant="modal" />
      </AbsolutionModal>
    </TempleLocaleProvider>
  );
}
