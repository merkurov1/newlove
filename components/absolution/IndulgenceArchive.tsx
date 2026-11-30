import Link from 'next/link';

import {
  burdenLabel,
  formatCertificateDate,
  type AbsolutionCertificate,
} from '@/lib/absolution/certificate';
import { TEMPLE_COPY } from '@/lib/i18n/temple';

/**
 * Owner-only Indulgences section for the Temple profile.
 *
 * The records are already filtered by verified participant server-side. This
 * component never receives another participant's row.
 */
export default function IndulgenceArchive({
  indulgences,
}: {
  indulgences: AbsolutionCertificate[];
}) {
  return (
    <section className="mt-16" aria-labelledby="indulgences-heading">
      <div className="flex items-baseline justify-between gap-4">
        <h2
          id="indulgences-heading"
          className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--nave-muted)]"
        >
          Indulgences
        </h2>
        {indulgences.length > 0 && (
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--nave-muted)]">
            {indulgences.length}
          </span>
        )}
      </div>

      {indulgences.length === 0 ? (
        <div className="mt-4 border-t border-[var(--nave-line)] pt-4">
          <p className="font-serif text-[16px] leading-6 text-[var(--nave-gold)]">
            No indulgences yet. Complete an Absolution in the Temple to begin
            your collection.
          </p>
          <Link
            href="/absolution"
            className="mt-3 inline-flex font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--nave-gold)] underline underline-offset-4 transition-colors hover:text-[var(--nave-gold-bright)]"
          >
            Enter Absolution
          </Link>
        </div>
      ) : (
        <div className="mt-4" data-testid="indulgence-archive">
          {indulgences.map((indulgence) => {
            const copy =
              TEMPLE_COPY[indulgence.language] || TEMPLE_COPY.en;
            const burden = burdenLabel(copy, indulgence.burdenKey);
            const date = formatCertificateDate(
              indulgence.issuedAt,
              indulgence.language
            );

            const content = (
              <>
                <time
                  dateTime={indulgence.issuedAt}
                  className="pt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--nave-muted)]"
                >
                  {date}
                </time>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--nave-ink)]">
                      {indulgence.certificateNumber}
                    </span>
                    <span className="font-serif text-[16px] leading-6 text-[var(--nave-gold)]">
                      {burden}
                    </span>
                  </div>
                </div>
              </>
            );

            return indulgence.id ? (
              <Link
                key={indulgence.id}
                href={`/absolution/certificate/${encodeURIComponent(
                  indulgence.id
                )}`}
                className="grid grid-cols-[6.25rem_minmax(0,1fr)] gap-3 border-b border-[var(--nave-line)] py-2.5 transition-colors hover:text-[var(--nave-muted)] sm:grid-cols-[7.5rem_minmax(0,1fr)]"
              >
                {content}
              </Link>
            ) : (
              <div
                key={indulgence.certificateNumber}
                className="grid grid-cols-[6.25rem_minmax(0,1fr)] gap-3 border-b border-[var(--nave-line)] py-2.5 sm:grid-cols-[7.5rem_minmax(0,1fr)]"
              >
                {content}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
