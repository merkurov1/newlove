import TributeExperience from './TributeExperience';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

export default function TributePage() {
  return (
    <TempleLocaleProvider language="en">
      <TributeExperience />
    </TempleLocaleProvider>
  );
}
