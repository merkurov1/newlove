import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin, getServerSupabaseClient } from '@/lib/serverAuth';
import {
  loadTempleAudienceSnapshot,
  type TempleAudienceSnapshot,
} from '@/lib/temple/audience.server';
import type { TempleAnalyticsBreakdown } from '@/lib/temple/analytics';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Temple · Audience',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(params: Record<string, string | string[] | undefined>, key: string) {
  const value = params[key];

  return Array.isArray(value) ? value[0] : value;
}

function windowDays(value: string | undefined): 7 | 30 | 90 {
  if (value === '7') return 7;
  if (value === '90') return 90;
  return 30;
}

function formatNumber(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value);
}

function formatPercent(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function channel(report: TempleAudienceSnapshot['report'], key: string): TempleAnalyticsBreakdown {
  return (
    report.byChannel[key] ?? {
      visitors: 0,
      sessions: 0,
      pageViews: 0,
      ritualStarts: 0,
      ritualCompletions: 0,
    }
  );
}

const PRIMARY_RITUALS = [
  'MEDITATION',
  'ASH',
  'VIGIL_SPARK',
  'ABSOLUTION',
  'CAST',
  'TRIBUTE',
] as const;

const RITUAL_LABELS: Record<string, string> = {
  MEDITATION: 'Calm',
  ASH: 'Let It Go',
  VIGIL_SPARK: 'Vigil',
  ABSOLUTION: 'Absolution',
  CAST: 'Cast',
  TRIBUTE: 'Tribute',
};

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="border-t border-[#D9D3CD] py-5">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#89827B]">{label}</p>
      <p className="mt-3 font-serif text-4xl font-normal tracking-tight text-[#211F1F]">{value}</p>
      <p className="mt-2 max-w-[28em] text-xs leading-5 text-[#746D66]">{hint}</p>
    </article>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-4 border-b border-[#D9D3CD] pb-3">
        <h2 className="font-serif text-2xl font-normal tracking-tight">{title}</h2>
        {description && (
          <p className="mt-2 max-w-4xl text-sm leading-6 text-[#746D66]">{description}</p>
        )}
      </div>
      {children}
    </section>
  );
}

function TrendTable({
  title,
  points,
  empty,
}: {
  title: string;
  points: TempleAudienceSnapshot['report']['trends']['daily']['points'];
  empty: string;
}) {
  if (points.length === 0) {
    return (
      <div className="border border-[#E5E1DC] bg-white/60 p-4 text-sm text-[#746D66]">{empty}</div>
    );
  }

  return (
    <div className="overflow-x-auto border border-[#E5E1DC] bg-white/60">
      <table className="w-full min-w-[680px] border-collapse text-left text-sm">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr className="border-b border-[#D9D3CD] font-mono text-[9px] uppercase tracking-[0.12em] text-[#89827B]">
            <th className="px-3 py-2 font-normal">Период</th>
            <th className="px-3 py-2 font-normal">Новые</th>
            <th className="px-3 py-2 font-normal">Активные</th>
            <th className="px-3 py-2 font-normal">Web сессии</th>
            <th className="px-3 py-2 font-normal">Mini App сессии</th>
            <th className="px-3 py-2 font-normal">Ритуалы</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.key} className="border-b border-[#EAE6E1] last:border-0">
              <td className="px-3 py-2 font-mono text-xs text-[#625D58]">{point.key}</td>
              <td className="px-3 py-2">{formatNumber(point.newVisitors)}</td>
              <td className="px-3 py-2">{formatNumber(point.activeVisitors)}</td>
              <td className="px-3 py-2">{formatNumber(point.byChannel.web?.sessions ?? 0)}</td>
              <td className="px-3 py-2">{formatNumber(point.byChannel.telegram?.sessions ?? 0)}</td>
              <td className="px-3 py-2">{formatNumber(point.ritualCompletions)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function TempleAudiencePage({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  await requireAdmin();

  const params = (await searchParams) ?? {};
  const days = windowDays(one(params, 'days'));

  let snapshot: TempleAudienceSnapshot | null = null;

  try {
    const client = getServerSupabaseClient({ useServiceRole: true });
    snapshot = await loadTempleAudienceSnapshot(client, {
      windowDays: days,
    });
  } catch (error) {
    console.error('Temple audience page failed:', error instanceof Error ? error.message : error);
  }

  if (!snapshot) {
    return (
      <div className="space-y-6 pb-12">
        <header className="border-b border-[#D9D3CD] pb-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#89827B]">
            Temple · audience
          </p>
          <h1 className="mt-3 font-serif text-4xl font-normal tracking-tight">
            Аудитория недоступна.
          </h1>
        </header>
        <p className="max-w-3xl text-sm leading-6 text-[#746D66]">
          Источники аналитики не ответили. Это не влияет на вход в Temple, ритуалы, Vigil или оплату
          Tribute. Повторите позже.
        </p>
      </div>
    );
  }

  const { report, telegram, sources } = snapshot;
  const web = channel(report, 'web');
  const miniApp = channel(report, 'telegram');
  const dailyPoints = report.trends.daily.points.slice(-31);
  const monthlyPoints = report.trends.monthly.points;
  const active7 = telegram.active.week;
  const active30 = telegram.active.month;

  return (
    <div className="space-y-12 pb-16">
      <header className="border-b border-[#D9D3CD] pb-6">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#89827B]">
              Temple · audience · {days} дней
            </p>
            <h1 className="mt-3 font-serif text-4xl font-normal tracking-tight sm:text-5xl">
              Тихая аудитория.
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-[#746D66]">
              Профили Telegram, веб-визиты и Telegram Mini App считаются раздельно. Это идентичности
              и события, не «уникальные люди».
            </p>
          </div>

          <nav className="flex flex-wrap gap-2" aria-label="Период аналитики">
            {[7, 30, 90].map((value) => (
              <Link
                key={value}
                href={`/admin/temple?days=${value}`}
                aria-current={days === value ? 'page' : undefined}
                className={[
                  'border px-3 py-2 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors',
                  days === value
                    ? 'border-[#990F3D] bg-[#F8EAF0] text-[#7E0C33]'
                    : 'border-[#D9D3CD] bg-white/70 text-[#625D58] hover:border-[#990F3D]',
                ].join(' ')}
              >
                {value} дней
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <section className="border-l-2 border-[#C8A15A] bg-white/60 px-4 py-3 text-sm leading-6 text-[#625D58]">
        <strong className="font-medium text-[#211F1F]">Граница истории.</strong> Базовое
        свидетельство аудита: {telegram.baseline.totalProfiles} профилей Telegram и{' '}
        {telegram.baseline.telegramEntryRecords} записей входа в temple_log на{' '}
        {formatDate(`${telegram.baseline.capturedOn}T00:00:00.000Z`)}. Это не полная история
        визитов: строки temple_log — сообщения, а не уникальные посещения. Пропущенная история не
        восстанавливается.
      </section>

      <section className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Всего профилей Telegram"
          value={sources.telegramProfiles ? formatNumber(telegram.totalProfiles) : '—'}
          hint="Уникальные строки приватного temple_users. Не подписчики канала и не веб-визиты."
        />
        <MetricCard
          label="Активные 7 дней"
          value={sources.telegramProfiles ? formatNumber(active7) : '—'}
          hint="last_seen_at обновляется только при проверенной авторизации Telegram Mini App."
        />
        <MetricCard
          label="Активные 30 дней"
          value={sources.telegramProfiles ? formatNumber(active30) : '—'}
          hint="Скользящее окно 30 дней. Не DAU по календарным дням, потому что история last_seen не хранится."
        />
        <MetricCard
          label="Возвращения D1 / D7"
          value={`${formatNumber(report.d1ReturningVisitors)} / ${formatNumber(report.d7ReturningVisitors)}`}
          hint="Псевдонимные visitor keys, активные на следующий день / на 7-й день и позже."
        />
      </section>

      <Section
        title="Поверхности: web и Telegram Mini App"
        description="Одна и та же псевдонимная сессия не суммируется между поверхностями. Если посетитель был и в web, и в Mini App, это два отдельных поверхностных наблюдения; это не два человека."
      >
        <div className="overflow-x-auto border border-[#E5E1DC] bg-white/60">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#D9D3CD] font-mono text-[9px] uppercase tracking-[0.12em] text-[#89827B]">
                <th className="px-3 py-2 font-normal">Поверхность</th>
                <th className="px-3 py-2 font-normal">Посетители</th>
                <th className="px-3 py-2 font-normal">Сессии</th>
                <th className="px-3 py-2 font-normal">Просмотры</th>
                <th className="px-3 py-2 font-normal">Старты ритуалов</th>
                <th className="px-3 py-2 font-normal">Завершения</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  { label: 'Web', row: web },
                  { label: 'Telegram Mini App', row: miniApp },
                ] satisfies Array<{ label: string; row: TempleAnalyticsBreakdown }>
              ).map(({ label, row }) => (
                <tr key={label} className="border-b border-[#EAE6E1] last:border-0">
                  <td className="px-3 py-3 font-medium">{label}</td>
                  <td className="px-3 py-3">{formatNumber(row.visitors)}</td>
                  <td className="px-3 py-3">{formatNumber(row.sessions)}</td>
                  <td className="px-3 py-3">{formatNumber(row.pageViews)}</td>
                  <td className="px-3 py-3">{formatNumber(row.ritualStarts)}</td>
                  <td className="px-3 py-3">{formatNumber(row.ritualCompletions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-5 text-[#89827B]">
          {`Источник поверхности: ${
            sources.analyticsEvents ? 'temple_analytics_events' : 'недоступен'
          }. Канал определяется по проверенному Telegram initData / Telegram WebView, иначе web.`}
        </p>
      </Section>

      <Section
        title="Ритуалы"
        description="Старты — только ritual_open. Завершения — только доверенные серверные события. Tribute берётся из проверенного ledger оплат, а не из клиентского события."
      >
        <div className="overflow-x-auto border border-[#E5E1DC] bg-white/60">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#D9D3CD] font-mono text-[9px] uppercase tracking-[0.12em] text-[#89827B]">
                <th className="px-3 py-2 font-normal">Ритуал</th>
                <th className="px-3 py-2 font-normal">Старты</th>
                <th className="px-3 py-2 font-normal">Завершения</th>
                <th className="px-3 py-2 font-normal">Определение</th>
              </tr>
            </thead>
            <tbody>
              {PRIMARY_RITUALS.map((key) => {
                const value = report.byRitual[key];
                return (
                  <tr key={key} className="border-b border-[#EAE6E1] last:border-0 align-top">
                    <td className="px-3 py-3 font-medium">{RITUAL_LABELS[key]}</td>
                    <td className="px-3 py-3">{value ? formatNumber(value.starts) : '—'}</td>
                    <td className="px-3 py-3">{value ? formatNumber(value.completions) : '—'}</td>
                    <td className="px-3 py-3 text-xs leading-5 text-[#746D66]">
                      {report.ritualDefinitions[key] ?? 'Определение недоступно.'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-5 text-[#89827B]">
          Конверсия старт → завершение: {formatPercent(report.conversionRate)}. Она не включает
          Tribute, где старт — это открытие поверхности, а не начало checkout, и не считается по
          окнам с неполным покрытием источника.
        </p>
      </Section>

      <Section
        title="Новые профили Telegram"
        description="Доступно только при наличии first_seen_at или legacy created_at в приватном temple_users. Иначе история явно недоступна и не заменяется догадкой."
      >
        {telegram.newProfiles.available ? (
          <div className="grid gap-5 xl:grid-cols-2">
            <div>
              <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
                По дням · {telegram.newProfiles.sourceField}
              </h3>
              <div className="max-h-[360px] overflow-auto border border-[#E5E1DC] bg-white/60">
                <table className="w-full border-collapse text-left text-sm">
                  <tbody>
                    {telegram.newProfiles.daily
                      .filter((point) => point.newProfiles > 0)
                      .map((point) => (
                        <tr key={point.key} className="border-b border-[#EAE6E1] last:border-0">
                          <td className="px-3 py-2 font-mono text-xs text-[#625D58]">
                            {point.key}
                          </td>
                          <td className="px-3 py-2 text-right">{point.newProfiles}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#89827B]">
                По месяцам · {telegram.newProfiles.sourceField}
              </h3>
              <div className="border border-[#E5E1DC] bg-white/60">
                <table className="w-full border-collapse text-left text-sm">
                  <tbody>
                    {telegram.newProfiles.monthly.map((point) => (
                      <tr key={point.key} className="border-b border-[#EAE6E1] last:border-0">
                        <td className="px-3 py-2 font-mono text-xs text-[#625D58]">{point.key}</td>
                        <td className="px-3 py-2 text-right">{point.newProfiles}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="border border-[#E5E1DC] bg-white/60 p-4 text-sm leading-6 text-[#746D66]">
            {telegram.newProfiles.reason}
          </div>
        )}
      </Section>

      <Section
        title="Ежедневная динамика"
        description="Показываются только дни внутри покрытия источника. Новые — впервые увиденные в окне; активные — различные visitor keys за день."
      >
        <TrendTable
          title="Ежедневная динамика Temple"
          points={dailyPoints}
          empty={
            sources.analyticsEvents
              ? 'Нет надёжных событий аналитики в выбранном окне. Нули не подставляются.'
              : 'Источник событий аналитики недоступен.'
          }
        />
        <p className="mt-3 text-xs leading-5 text-[#89827B]">
          Надёжно с: {formatDate(report.trends.daily.reliableSince)}. До этой даты история визитов
          считается неизвестной, а не нулевой.
        </p>
      </Section>

      <Section
        title="Месячная динамика"
        description="Месяцы агрегируются по UTC. Неполный первый месяц начинается с даты, где источник стал надёжным."
      >
        <TrendTable
          title="Месячная динамика Temple"
          points={monthlyPoints}
          empty={
            sources.analyticsEvents
              ? 'Нет надёжных событий аналитики в выбранном окне.'
              : 'Источник событий аналитики недоступен.'
          }
        />
      </Section>

      <Section
        title="Что точно, что приблизительно, что недоступно"
        description="Метрики разделены по происхождению, чтобы малое число не выглядело как полная аудитория."
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="border-t border-[#D9D3CD] pt-3">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#356B4D]">
              Точно
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-[#625D58]">
              <li>Число строк Telegram-профилей в приватном temple_users.</li>
              <li>Активные 7 / 30 дней по last_seen_at проверенной авторизации.</li>
              <li>Оплаченные Tribute из ledger.</li>
              <li>Дедупликация событий по event_key.</li>
            </ul>
          </div>
          <div className="border-t border-[#D9D3CD] pt-3">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#A9752C]">
              Приблизительно
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-[#625D58]">
              <li>Посетители и сессии: псевдонимные идентичности, не люди.</li>
              <li>Новые visitor keys: только с даты надёжного источника.</li>
              <li>Ritual starts: клиентский beacon может потеряться.</li>
              <li>Гость и вошедший пользователь — две разные идентичности.</li>
            </ul>
          </div>
          <div className="border-t border-[#D9D3CD] pt-3">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B1E3F]">
              Недоступно
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-[#625D58]">
              <li>Визиты и ритуалы до запуска temple_analytics_events.</li>
              <li>Исторические DAU/WAU/MAU профилей Telegram: last_seen перезаписывается.</li>
              <li>Новые профили Telegram без first-seen timestamp.</li>
              <li>Подписчики Telegram-канала и просмотры постов.</li>
              <li>Слияние Telegram и Supabase без явной связи.</li>
            </ul>
          </div>
        </div>
      </Section>

      <footer className="border-t border-[#D9D3CD] pt-4 text-xs leading-6 text-[#89827B]">
        <p>{report.methodology}</p>
        <p className="mt-2">{telegram.methodology}</p>
        <p className="mt-2">
          Аналитика не блокирует вход, ритуал или Vigil: запись и чтение являются дополнительными и
          не меняют результат Temple.
        </p>
      </footer>
    </div>
  );
}
