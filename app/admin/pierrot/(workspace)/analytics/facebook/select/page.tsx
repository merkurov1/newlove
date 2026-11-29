import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';

import { requireAdmin } from '@/lib/serverAuth';
import {
  FACEBOOK_OAUTH_PENDING_COOKIE,
  openFacebookPendingSelection,
} from '@/lib/meta/facebookOAuth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'FACEBOOK PAGE',
  robots: { index: false, follow: false },
};

export default async function FacebookPageSelection() {
  const user = await requireAdmin();
  const cookieStore = await cookies();
  const pending = openFacebookPendingSelection(
    cookieStore.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value
  );
  const valid = Boolean(pending && pending.uid === user.id);
  const pages = valid && pending ? pending.pages : [];

  return (
    <div className="pw-page pw-analytics">
      <div className="pw-page-inner">
        <header className="pw-analytics-head">
          <div>
            <p className="pw-kicker">ANALYTICS · FACEBOOK PAGE</p>
            <h1 className="pw-page-title">Выбор Facebook Page.</h1>
            <p className="pw-page-lede">
              Meta подтвердила доступ. Выберите Page, к которому Flow будет публиковать. Page Access
              Token сохраняется только на сервере в зашифрованном виде; токены не показываются и не
              передаются в браузер.
            </p>
          </div>

          <nav className="pw-segmented" aria-label="Разделы">
            <Link href="/admin/pierrot/analytics">ANALYTICS</Link>
          </nav>
        </header>

        {!valid && (
          <div className="pw-analytics-banner pw-analytics-banner--bad">
            Окно выбора Page истекло или не найдено. Начните подключение Facebook заново из
            аналитики.
          </div>
        )}

        {valid && pending && (
          <section className="pw-analytics-config" aria-labelledby="facebook-select-title">
            <h2 id="facebook-select-title">Доступные Pages</h2>
            <p>
              Найдено Pages: <strong>{pending.pages.length}</strong>
              {pending.truncated ? ' (список сокращён)' : ''}. Page будет сохранена как единственная
              активная для Flow crosspost.
            </p>

            <form action="/api/admin/analytics/facebook/select" method="post">
              <label htmlFor="facebook-page-id">Facebook Page</label>
              <select id="facebook-page-id" name="page_id" required defaultValue="">
                <option value="" disabled>
                  Выберите Page
                </option>
                {pages.map((page) => (
                  <option key={page.id} value={page.id}>
                    {page.name} · {page.id}
                  </option>
                ))}
              </select>

              {pending.truncated && (
                <p className="pw-analytics-hint">
                  Список Pages сокращён для безопасного размера cookie. Если нужной Page нет в
                  списке, введите её числовой Page ID — сервер проверит доступ через Meta перед
                  сохранением.
                </p>
              )}

              {pending.truncated && (
                <label htmlFor="facebook-page-id-manual">Page ID вручную</label>
              )}
              {pending.truncated && (
                <input
                  id="facebook-page-id-manual"
                  name="page_id_manual"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  placeholder="Например 1234567890"
                />
              )}

              <div className="pw-analytics-card-actions">
                <button className="pw-analytics-button" type="submit">
                  Сохранить Page
                </button>
              </div>
            </form>

            <form action="/api/admin/analytics/facebook/select" method="post">
              <input type="hidden" name="action" value="cancel" />
              <button className="pw-analytics-button pw-analytics-button--quiet" type="submit">
                Отменить выбор
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
