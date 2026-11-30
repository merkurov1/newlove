# Heart layout engine — implementation report

| Поле         | Значение                                                                 |
| ------------ | ------------------------------------------------------------------------ |
| Task ID      | `67a4787c-4de7-4b01-8a54-27b8ea6711f3`                                   |
| Статус       | Серверный модуль `lib/heart` реализован. UI, БД и ритуалы не подключены. |
| Дата         | 2026-11-30                                                               |
| Репозиторий  | `merkurov1/newlove`                                                      |
| Спецификация | [`docs/heart-profile-spec.md`](./heart-profile-spec.md)                  |
| План         | [`docs/heart-implementation-plan.md`](./heart-implementation-plan.md)    |

## 1. Границы этапа

Модуль `lib/heart` — независимый серверный генератор artwork-слоя профиля. В
этом этапе он **не** подключён к:

- Supabase, `public.users`, `casts`, `temple_log`, `vigil_hearts`;
- `/temple`, Vigil, Cast, ритуалам и наградам;
- `/you/[username]`, `/profile` и любому UI;
- авторизации, `temple_session`, RLS и service-role writes.

Это чистый детерминированный код: вход — seed, выход — layout, SVG и
декоративные pattern-пути.

## 2. Зафиксированный SVG-контур

Спецификация задаёт `viewBox="0 0 100 100"`. В модуле это единственная
система координат:

```ts
HEART_VIEWBOX_ATTR = '0 0 100 100';
HEART_CONTOUR_PATH =
  'M50 90 C34 76 4 56 4 30 C4 13 16 4 30 4 C39 4 46 10 50 25 C54 10 61 4 70 4 C84 4 96 13 96 30 C96 56 66 76 50 90 Z';
```

`HEART_CONTOUR_PATH` и `HEART_CONTOUR_SEGMENTS` — один и тот же контур:
layout сэмплирует кубические сегменты, renderer выводит тот же Bezier-path.
Никакой второй viewBox или случайный контур не используется.

В `heart-profile-spec.md` зафиксировано, что дизайн-ZIP в репозитории
отсутствует. Поэтому контур и палитра вынесены в константы, чтобы будущий
утверждённый макет менял только их, а не геометрию, PRNG и тесты.

## 3. Алгоритм layout

Файл: `lib/heart/layout.ts`.

1. **Seed-based PRNG.** `lib/heart/prng.ts` использует xmur3 + sfc32.
   `Math.random` не вызывается; это проверяется тестом.
2. **Инициализация.** Farthest-point sampling по детерминированной
   jitter-сетке внутри контура. Это не даёт двум сайтам заранее слипнуться в
   узком верхнем вырезе сердца.
3. **Centroidal Voronoi / Lloyd.** Ровно `40` итераций. На каждой итерации
   выпуклая Voronoi-ячейка каждого сайта пересекается с сердцем через
   triangle fan, затем сайт переносится в area-weighted centroid.
4. **Упрощение.** Итоговые кольца ячеек упрощаются closed-ring
   Douglas-Peucker (`HEART_SIMPLIFY_TOLERANCE = 0.015`) и округляются до
   `0.001` единицы viewBox.
5. **Anchors.** Для largest ring каждой ячейки вычисляется максимальная
   вписанная окружность (polylabel) — `anchor.x`, `anchor.y`, `anchor.radius`.
6. **Adjacency.** Общие рёбра ячеек после финального clipping собираются в
   симметричный граф; дополнительно экспортируются `edges` с длиной границы.
7. **layout_version.** В каждом layout есть `layout_version:
'heart-layout-v1'`, `layout_version_number: 1`, `viewBox`, `seed` и
   `fragment_total: 100`.

Выход содержит 100 ячеек, у каждой: `site`, `polygon`, `parts` (для ячеек,
разрезанных вырезом), `anchor`, `area`, `neighbors`.

## 4. Декоративные patterns

Файл: `lib/heart/patterns.ts`. Сигнатура: `pattern(seed, idx, anchor)`.

Семейства:

- `snowflake` — 5–10 лучей, ветвления, варианты 0–2;
- `branch-lsystem` — L-system turtle, разные правила/углы/глубина;
- `rosette` — 5–12 лепестков, Bezier-лепестки, внутренние кольца;
- `koch-star` — звезда с Koch-подразбиением, глубина 1–2.

Каждый pattern детерминирован, возвращает SVG path data и стиль. Renderer
оборачивает его в `<g clip-path="url(#heart-cell-N)">`, поэтому рисунок
всегда обрезан по ячейке. Все четыре семейства и все три варианта проверяются
тестом на 100 индексах.

## 5. Палитра и стили

Файл: `lib/heart/palette.ts`. Дизайн-ZIP отсутствует, поэтому использованы
существующие токены Temple, а не новая выдуманная палитра:

- `night #080817`, `surface #100e24`, `stone #161236`;
- `gold #c7a25e`, `goldBright #ebd29a`;
- `oxblood #d27b78`, `coral #ff9d8a`, `ink #f1e7d2`.

Стили `empty` / `filled` / `complete` и pattern-stroke вынесены в
`HEART_STYLES`; renderer не содержит магических цветов.

## 6. SVG renderer

Файл: `lib/heart/svg.ts`:

- `renderHeartSvg(layout, { fragments })` — standalone SVG;
- `viewBox="0 0 100 100"`, `role="img"`, `aria-label` с числом фрагментов;
- 100 групп `data-cell-index` / `data-fragment-index`, каждая с
  `data-filled="true|false"`;
- 100 уникальных `<clipPath id="heart-cell-N">`;
- опциональные patterns и контур;
- `clampHeartFragments` ограничивает значение 0..100;
- `serializeHeartLayout` — стабильная сериализация для cache/gzip.

Fill order детерминирован seed-ом (`heartFragmentFillOrder`), поэтому
состояния `0/3/38/100` воспроизводимы.

## 7. Инварианты и измерения

Проверка на 200 seed-ах (`property-0` … `property-199`):

| Метрика                            | Значение                       |
| ---------------------------------- | ------------------------------ |
| Ячеек                              | 100                            |
| Максимальный `max(area)/min(area)` | `1.582`                        |
| Порог спецификации                 | `<= 2.0`                       |
| Время генерации одного layout      | `≈ 182 ms` (Node 22, warm)     |
| Raw JSON layout                    | `65 750 B`                     |
| Gzip JSON layout                   | `12 087 B`                     |
| Adjacency                          | симметричный граф, > 100 рёбер |

Дополнительно проверены 200 seed-ов `heart-0` … `heart-199`:
максимальное отношение площадей `1.6465`, и 200 числовых seed-ов `0` … `199`:
`1.6874`. Порог `<= 2.0` не нарушен ни в одном наборе.

Время и gzip измеряются тестом
`lib/heart/__tests__/layout.test.ts` и печатаются в лог; тест падает, если
`areaRatio > 2`, gzip > 64 KiB или raw > 512 KiB.

## 8. Тесты

```text
lib/heart/__tests__/prng.test.ts      — repeatability, ranges, forks, no Math.random
lib/heart/__tests__/geometry.test.ts  — area, centroid, clipping, simplify, polylabel, merge
lib/heart/__tests__/layout.test.ts    — 100 cells, adjacency, repeatability, 200 seeds, time/gzip
lib/heart/__tests__/patterns.test.ts  — 4 families, 3 variants, deterministic, clipped
lib/heart/__tests__/svg.test.ts       — valid SVG, viewBox, 0/3/38/100, clip paths
```

Команды и результат этого этапа:

| Команда                                          | Результат       |
| ------------------------------------------------ | --------------- |
| `pnpm typecheck`                                 | passed, exit 0  |
| `pnpm exec eslint lib/heart --max-warnings=0`    | passed, exit 0  |
| `pnpm test --runInBand lib/heart --verbose`      | 38 tests passed |
| `pnpm exec prettier --check "lib/heart/**/*.ts"` | passed          |

Не выполнялось: production build, deploy, Preview, миграции, Supabase/Vercel
management API, реальный Telegram 390px E2E.

## 9. Открытые риски

- Утверждённый дизайн-ZIP всё ещё отсутствует; контур и палитра — текущая
  каноническая реализация, а не финальный макет.
- Layout engine не подключён к наградам и профилю: это следующий этап и
  отдельное решение владельца.
- Площадная метрика проверена на 400 seed-ах в двух наборах; экзотические
  seed-ы и будущая смена контура требуют повторного прогона property-теста.
