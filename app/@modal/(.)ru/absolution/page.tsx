import AbsolutionModal from '@/components/temple/AbsolutionModal';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';

export default function AbsolutionModalRoute() {
  return (
    <AbsolutionModal canonicalPath="/ru/absolution" lang="ru">
      <AbsolutionClient variant="modal" lang="ru" />
    </AbsolutionModal>
  );
}
