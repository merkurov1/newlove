import type { Metadata } from 'next';

import TgEnterClient from './TgEnterClient';

export const metadata: Metadata = {
  title: 'Enter the Temple',
  description: 'Open your one-time Telegram entrance to merkurov.love.',
  robots: { index: false, follow: false },
};

export default function TelegramEnterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-6 py-24 text-[#111111]">
      <div className="w-full max-w-lg">
        <TgEnterClient />
      </div>
    </main>
  );
}
