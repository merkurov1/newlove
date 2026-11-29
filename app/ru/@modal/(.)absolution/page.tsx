import AbsolutionModal from '@/components/temple/AbsolutionModal';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';
import { TEMPLE_COPY } from '@/lib/i18n/temple';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function AbsolutionModalRoute() {
  return (
    <TempleLocaleProvider language="ru">
      <AbsolutionModal title={TEMPLE_COPY.ru.sanctuary.ritualNames.absolution} canonicalPath="/ru/absolution">
        <AbsolutionClient variant="modal" />
      </AbsolutionModal>
    </TempleLocaleProvider>
  );
}
