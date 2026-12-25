'use client';

import { useState } from 'react';
import Image from 'next/image';
import typography from './typography.module.css';

export type CatalogueVideo = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  durationLabel: string | null;
  dateLabel: string | null;
  thumbnailUrl: string;
  url: string;
};

/**
 * Video grid. The player mounts only after a click (youtube-nocookie,
 * no autoplay until the visitor asks for it).
 */
export default function VideoCatalogue({
  videos,
}: {
  videos: CatalogueVideo[];
}) {
  const [playingId, setPlayingId] = useState<string | null>(null);

  return (
    <ul className="mt-14 grid grid-cols-1 gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
      {videos.map((video) => (
        <li key={video.videoId}>
          {playingId === video.videoId ? (
            <div className="relative aspect-video w-full overflow-hidden bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=1&rel=0`}
                title={video.title}
                className="absolute inset-0 h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPlayingId(video.videoId)}
              aria-label={`Play: ${video.title}`}
              className="group relative block aspect-video w-full overflow-hidden bg-[#E7E1D7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141210]"
            >
              <Image
                src={video.thumbnailUrl}
                alt=""
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px"
                className="object-cover transition duration-500 group-hover:scale-[1.02]"
              />
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#FAF8F5]/95 text-[#141210] transition-transform duration-300 group-hover:scale-110">
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M7 4l13 8-13 8z" fill="currentColor" />
                  </svg>
                </span>
              </span>
              {video.durationLabel && (
                <span className="absolute bottom-2 right-2 bg-black/75 px-1.5 py-0.5 text-[11px] tracking-[0.08em] text-white">
                  {video.durationLabel}
                </span>
              )}
            </button>
          )}
          <p
            className={`${typography.serif} mt-4 text-xl font-light leading-snug`}
          >
            {video.title}
          </p>
          {video.dateLabel && (
            <p className="mt-1.5 text-[11px] uppercase tracking-[0.18em] text-[#8A8176]">
              {video.dateLabel}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
