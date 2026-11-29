import TemplePageTransition from '@/components/TemplePageTransition';

export default function Template({ children }: { children: React.ReactNode }) {
  return <TemplePageTransition>{children}</TemplePageTransition>;
}
