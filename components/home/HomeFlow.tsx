import Link from 'next/link';

type FlowItem = Record<string, unknown>;

function value(item: FlowItem, key: string): string {
  const candidate = item[key];
  return typeof candidate === 'string' ? candidate.trim() : '';
}

function excerptFor(item: FlowItem): string {
  const source = value(item, 'bodyText') || value(item, 'bodyExcerpt') || value(item, 'description') || value(item, 'title');
  const words = source.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.slice(0, 42).join(' ') + (words.length > 42 ? '…' : '');
}

function formatDate(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function FlowEntry({ item, lead }: { item: FlowItem; lead: boolean }) {
  const slug = value(item, 'slug');
  const title = value(item, 'title');
  const text = excerptFor(item);
  const date = formatDate(value(item, 'published_at') || value(item, 'updated_at'));
  const content = (
    <article className={`grid min-w-0 gap-3 py-5 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-6 ${lead ? 'sm:py-7' : ''}`}>
      <time dateTime={value(item, 'published_at')} className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#847E73]">
        {date || '—'}
      </time>
      <p className={`${lead ? 'line-clamp-3 text-2xl leading-[1.12] sm:text-[34px]' : 'text-xl leading-[1.2] sm:text-[22px]'} font-serif text-[#1D1B18]`}>
        {text || title || 'Untitled note'}
      </p>
    </article>
  );

  return slug ? (
    <Link href={`/flow/${encodeURIComponent(slug)}`} className="group block min-w-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18]">
      {content}
    </Link>
  ) : content;
}

export default function HomeFlow({ items }: { items: FlowItem[] }) {
  return (
    <section aria-labelledby="home-flow-heading" className="min-w-0">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="home-flow-heading" className="font-serif text-[44px] leading-none tracking-tight text-[#1D1B18]">Flow</h2>
          <p className="mt-3 font-serif text-xl italic text-[#6F6A60]">Notes, links and images as they come.</p>
        </div>
        <Link href="/flow" className="min-h-11 shrink-0 pt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#1D1B18] underline decoration-[#1D1B18]/30 underline-offset-4 hover:decoration-[#1D1B18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18]">
          All notes
        </Link>
      </div>

      <div className="mt-8 border-t border-[rgba(29,27,24,0.13)]">
        {items.length > 0 ? items.map((item, index) => (
          <div key={value(item, 'id') || value(item, 'slug') || `${index}`} className="border-b border-[rgba(29,27,24,0.13)]">
            <FlowEntry item={item} lead={index === 0} />
          </div>
        )) : (
          <p className="py-8 font-serif text-xl italic text-[#6F6A60]">No notes yet.</p>
        )}
      </div>
    </section>
  );
}
