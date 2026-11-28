import AbsolutionModal from '@/components/temple/AbsolutionModal';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';

export default function AbsolutionModalRoute() {
  return (
    <AbsolutionModal canonicalPath="/de/absolution" lang="de">
      <AbsolutionClient variant="modal" lang="de" />
    </AbsolutionModal>
  );
}
