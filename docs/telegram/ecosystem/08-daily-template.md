# 08 — Database-editable Daily Summary template

Status: **implemented in code and migration artifact; not applied or deployed.**
Publishing remains manual. This note covers only the presentation template of
the `daily_summary` editorial format.

## 1. What is configurable

The template owns presentation only:

- block order and inclusion;
- section headings and heading levels;
- static phrases, prefixes, separators and the observation text;
- fallback titles for source types that have no headline;
- per-block display limits.

Source facts are never stored in the template. The composer still reads Flow,
Temple, Journal, owner notes and every number, date, title, summary and link
from the current normalized events. The observation block keeps its editorial
text in the template, but the choice between the “one fact” and “several facts”
variants remains a deterministic computation over the selected events.

The stored format label (`Вечерний Перо`) and the Pierrot signature remain code
constants because the existing validation and duplicate fingerprint depend on
them. The pre-redesign label (`Пьеро · сводка дня`) is still recognised when
parsing already-stored drafts, so no migration is required.

### 1.1 «Вечерний Перо» layout

The Daily Summary now renders the approved evening digest:

1. title `Вечерний Перо`;
2. subtitle `Ежедневные хроники`;
3. `Комментарий Пьеро`;
4. `Сегодня в Flow` with linked originals and no per-item commentary;
5. `Храм` with the canonical daily metrics line;
6. the Pierrot signature.

The optional `eveningDigest` object in the same config owns the title,
subtitle, section headings, limit of Flow items and fallback/unavailable copy.
When it is absent (including every config stored before this layout), the
built-in evening defaults apply. If it is present but invalid, the whole config
falls back safely. The hero photo is not a template setting: the composer picks
at most one original Flow photo and stores it on the draft, so preview and
publication use the same media reference. No generated card, preview thumbnail
or placeholder can be selected.

The legacy `blocks` array remains in the schema so old configs still validate;
it no longer drives the Daily Summary body.

## 2. Storage

Migration: `migrations/2026-11-29_telegram_editorial_templates.sql`

Table: `public.telegram_editorial_templates`

| Column         | Purpose                                                     |
| -------------- | ----------------------------------------------------------- |
| `format`       | Editorial format key; currently seeded for `daily_summary`. |
| `version`      | Monotonic version per format, unique with `format`.         |
| `config`       | Complete JSON template validated by the application loader. |
| `is_active`    | Exactly one active row per format (partial unique index).   |
| `note`         | Human note; never rendered in the issue.                    |
| `activated_at` | Set by the activation helper.                               |

RLS is enabled. No policy is created and no privilege is granted to `public`,
`anon` or `authenticated`. Only `service_role` may read or write the table and
execute the activation helper.

## 3. Owner workflow without a deploy

1. Insert a new version as inactive:

   ```sql
   insert into public.telegram_editorial_templates (format, version, config, is_active, note)
   values ('daily_summary', 2, '<full JSON config>'::jsonb, false, 'my changes');
   ```

2. Review the JSON. The next reader validates it; an invalid config falls back
   to the built-in template and does not break the issue.

3. Activate it atomically:

   ```sql
   select * from public.telegram_editorial_activate_template('daily_summary', 2);
   ```

4. The next owner-triggered editorial run composes the Daily Summary with the
   active version. There is no cache and no deploy.

To revert, activate the previous version. To roll back the whole feature, use
`migrations/rollback/2026-11-29_telegram_editorial_templates.rollback.sql`; the
application then uses its built-in template.

## 4. Validation and fallback

The loader reads the active row on every generation. It falls back to the
built-in template when:

- the row is absent (`not_configured`);
- the table or database is unavailable (`database_error` / `database_unavailable`);
- `version` is not a positive integer (`invalid_version`);
- the JSON is not an object or fails schema validation (`invalid_config`).

Schema validation rejects unknown/duplicate block types, missing or disabled
required blocks (`headline`, `context`, `observation`, `sources`), invalid
heading levels, invalid limits, missing `{title}` placeholders, overlong text,
URLs, numbers and credential-like values. A rejected config is replaced as a
whole; a half-edited template is never applied.

## 5. Tests

Focused commands:

```bash
pnpm typecheck
pnpm exec eslint lib/telegram/ecosystem/editorial
pnpm jest lib/telegram/ecosystem/editorial --runInBand
```

The tests cover schema validation, active-version selection, empty/unreachable
database fallback, composition from the database config, and preservation of
dynamic Flow/Temple/project/source data.
