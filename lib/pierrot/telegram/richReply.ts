/**
 * Typed, closed conversion from the shared Pierrot response contract to a
 * Telegram Rich Message.
 *
 * The model never emits Telegram API JSON. It emits Markdown (the historical
 * transport) and the backend may attach a validated `PierrotResponse`. This
 * adapter renders only known block types and supported Rich HTML tags. Unknown
 * or unsafe URLs are dropped, and the plain Markdown remains available as the
 * fallback for clients/methods without Rich Message support.
 */

import { parsePierrotResponse } from '@/lib/pierrot/response/schema';
import type {
  PierrotContentBlock,
  PierrotResponse,
  PierrotTableBlock,
} from '@/lib/pierrot/response/types';
import { buildPresentationResponseFromMarkdown } from '@/lib/pierrot/response/fromMarkdown';
import { toTelegramHtml } from '@/lib/telegram/format';

export const TELEGRAM_RICH_MESSAGE_MAX_CHARS = 30_000;
const MAX_BLOCKS_PER_CHUNK = 120;

export type TelegramRichChunk = {
  html: string;
  blockTypes: string[];
};

export type TelegramRichReply = {
  chunks: TelegramRichChunk[];
  plain: string;
  structured: boolean;
  blockTypes: string[];
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (trimmed.length > 2_000) return null;
  return trimmed.replace(/"/g, '%22');
}

function inlineMarkdown(value: string): string {
  let text = escapeHtml(value).replace(/\r\n?/g, '\n');

  const code: string[] = [];
  text = text.replace(/`([^`\n]+)`/g, (_match, content: string) => {
    code.push(`<code>${content}</code>`);
    return `\u0000C${code.length - 1}\u0000`;
  });

  // Remove unsafe link targets entirely; the visible label remains.
  text = text.replace(
    /\[([^\]]+)\]\(\s*(?:javascript|data|vbscript|file):[^)]*\)/gi,
    '$1'
  );

  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_match, label: string, href: string) => {
      const url = safeUrl(href);
      return url ? `<a href="${url}">${label}</a>` : label;
    }
  );

  text = text.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  text = text.replace(/__(.+?)__/g, '<b>$1</b>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>');
  text = text.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1<i>$2</i>');
  text = text.replace(/~~(.+?)~~/g, '<s>$1</s>');

  text = text.replace(/\u0000C(\d+)\u0000/g, (_match, index: string) => code[Number(index)] ?? '');
  return text;
}

/**
 * A conservative Markdown subset -> Rich HTML. It intentionally renders only
 * structures that are explicit in the text: headings, lists, quotes, fences and
 * tables. Numbers and link targets are never invented.
 */
export function markdownToRichHtml(markdown: string): string {
  const source = String(markdown || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '');
  if (!source.trim()) return '';

  const lines = source.split('\n');
  const output: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^\s*```([A-Za-z0-9_+-]{0,32})\s*$/);
    if (fence) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      index += 1;
      const language = fence[1] ? ` class="language-${escapeHtml(fence[1])}"` : '';
      output.push(`<pre><code${language}>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      output.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ''));
        index += 1;
      }
      output.push(`<blockquote>${inlineMarkdown(quote.join('\n'))}</blockquote>`);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        const content = lines[index].replace(/^\s*[-*+]\s+/, '');
        const task = content.match(/^\[([ xX])\]\s+(.*)$/);
        if (task) {
          items.push(
            `<li><input type="checkbox"${task[1].toLowerCase() === 'x' ? ' checked' : ''}>${inlineMarkdown(
              task[2]
            )}</li>`
          );
        } else {
          items.push(`<li>${inlineMarkdown(content)}</li>`);
        }
        index += 1;
      }
      output.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
        items.push(`<li>${inlineMarkdown(lines[index].replace(/^\s*\d+[.)]\s+/, ''))}</li>`);
        index += 1;
      }
      output.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    if (line.includes('|') && index + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[index + 1])) {
      const header = splitTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      output.push(renderHtmlTable(header, rows));
      continue;
    }

    if (/^\s*(?:---+|\*\*\*+)\s*$/.test(line)) {
      output.push('<hr/>');
      index += 1;
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !/^\s*(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|```)/.test(lines[index])) {
      paragraph.push(lines[index]);
      index += 1;
    }
    if (paragraph.length > 0) {
      output.push(`<p>${inlineMarkdown(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`);
    } else {
      index += 1;
    }
  }

  return output.join('\n');
}

function splitTableRow(line: string): string[] {
  let value = line.trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|')) value = value.slice(0, -1);
  return value.split('|').map((cell) => cell.trim());
}

function renderHtmlTable(header: string[], rows: string[][]): string {
  const head = header.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join('');
  const body = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${inlineMarkdown(cell)}</td>`).join('')}</tr>`)
    .join('');
  return `<table><tr>${head}</tr>${body}</table>`;
}

function renderScalar(value: unknown): string {
  if (value === null || value === undefined) return '—';
  return escapeHtml(value);
}

function renderTableBlock(block: PierrotTableBlock): string {
  const head = block.columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('');
  const rows = block.rows
    .slice(0, 100)
    .map(
      (row) =>
        `<tr>${block.columns.map((column) => `<td>${renderScalar(row[column.key])}</td>`).join('')}</tr>`
    )
    .join('');
  const caption = block.caption ? `<caption>${escapeHtml(block.caption)}</caption>` : '';
  return `<table>${caption}<tr>${head}</tr>${rows}</table>`;
}

function renderSources(
  sources: Array<{ label?: string; source?: string; url?: string | null; date?: string | null }>
): string {
  const items = sources
    .slice(0, 12)
    .map((source) => {
      const label = escapeHtml(source.label || source.source || 'Source');
      const url = safeUrl(source.url);
      const date = source.date ? ` <i>${escapeHtml(source.date)}</i>` : '';
      return `<li>${url ? `<a href="${url}">${label}</a>` : label}${date}</li>`;
    })
    .join('');
  return items ? `<p><b>Sources</b></p><ul>${items}</ul>` : '';
}

function renderBlock(block: PierrotContentBlock): string {
  switch (block.type) {
    case 'heading':
      return `<h${block.level}>${escapeHtml(block.text)}</h${block.level}>`;
    case 'text':
      return markdownToRichHtml(block.markdown);
    case 'metric': {
      const rows = block.metrics
        .map(
          (metric) =>
            `<tr><td>${escapeHtml(metric.label)}</td><td>${renderScalar(metric.value)}${
              metric.unit && metric.unit !== 'text' ? ` ${escapeHtml(metric.unit)}` : ''
            }</td></tr>`
        )
        .join('');
      return `<table><tr><th>Metric</th><th>Value</th></tr>${rows}</table>`;
    }
    case 'table':
      return renderTableBlock(block);
    case 'comparison': {
      const head = block.columns.map((column) => `<th>${escapeHtml(column.title)}</th>`).join('');
      const rows = block.rows
        .slice(0, 80)
        .map(
          (row) =>
            `<tr><td>${escapeHtml(row.label)}</td>${block.columns
              .map((column) => `<td>${renderScalar(row.values[column.id])}</td>`)
              .join('')}</tr>`
        )
        .join('');
      return `<table><tr><th></th>${head}</tr>${rows}</table>`;
    }
    case 'steps':
      return `<ol>${block.items
        .slice(0, 40)
        .map(
          (item) =>
            `<li>${item.title ? `<b>${escapeHtml(item.title)}</b> ` : ''}${inlineMarkdown(item.text)}</li>`
        )
        .join('')}</ol>`;
    case 'checklist':
      return `<ul>${block.items
        .slice(0, 60)
        .map(
          (item) =>
            `<li><input type="checkbox"${item.checked ? ' checked' : ''}>${inlineMarkdown(item.text)}</li>`
        )
        .join('')}</ul>`;
    case 'quote':
      return `<blockquote>${inlineMarkdown(block.text)}${
        block.attribution ? `<cite>${escapeHtml(block.attribution)}</cite>` : ''
      }</blockquote>`;
    case 'code': {
      const language = block.language ? ` class="language-${escapeHtml(block.language)}"` : '';
      return `<pre><code${language}>${escapeHtml(block.code)}</code></pre>`;
    }
    case 'insight':
      return `<blockquote>${block.label ? `<b>${escapeHtml(block.label)}</b><br>` : ''}${inlineMarkdown(
        block.text
      )}</blockquote>`;
    case 'warning':
      return `<blockquote><b>${escapeHtml(block.level)}</b><br>${inlineMarkdown(block.text)}</blockquote>`;
    case 'source':
      return renderSources(block.sources);
    case 'timeline':
      return `<ul>${block.events
        .slice(0, 40)
        .map(
          (event) =>
            `<li><b>${escapeHtml(event.date)}</b> — ${escapeHtml(event.title)}${
              event.description ? `<br>${inlineMarkdown(event.description)}` : ''
            }</li>`
        )
        .join('')}</ul>`;
    case 'progress':
      return `<ul>${block.items
        .slice(0, 40)
        .map(
          (item) =>
            `<li>${escapeHtml(item.label)}: ${item.value}${item.unit ? ` ${escapeHtml(item.unit)}` : ''}</li>`
        )
        .join('')}</ul>`;
    case 'project_status':
      return `<h2>${escapeHtml(block.projectName)}</h2><p>${escapeHtml(block.status)}${
        block.statusReason ? ` — ${escapeHtml(block.statusReason)}` : ''
      }</p>`;
    case 'gallery': {
      const images = block.images
        .map((image) => safeUrl(image.src))
        .filter((url): url is string => Boolean(url))
        .slice(0, 10)
        .map((url) => `<img src="${url}"/>`)
        .join('');
      return images ? `<tg-collage>${images}</tg-collage>` : '';
    }
    case 'chart':
    case 'diagram':
      return block.title ? `<h3>${escapeHtml(block.title)}</h3>` : '';
    default:
      return '';
  }
}

function chunkBlocks(response: PierrotResponse): TelegramRichChunk[] {
  const chunks: TelegramRichChunk[] = [];
  let html = '';
  let types: string[] = [];
  let count = 0;

  const flush = () => {
    if (html.trim()) chunks.push({ html, blockTypes: types });
    html = '';
    types = [];
    count = 0;
  };

  for (const block of response.blocks) {
    const rendered = renderBlock(block);
    if (!rendered) continue;

    if (
      html &&
      (html.length + rendered.length > TELEGRAM_RICH_MESSAGE_MAX_CHARS ||
        count >= MAX_BLOCKS_PER_CHUNK)
    ) {
      flush();
    }

    html += rendered + '\n';
    types.push(block.type);
    count += 1;
  }

  flush();
  return chunks;
}

/**
 * Builds Rich Message chunks from a validated server payload. When no payload
 * is supplied (or it fails validation), the adapter derives a closed structure
 * from the Markdown itself. The original Markdown is always retained verbatim
 * as the fallback.
 */
export function buildTelegramRichReply(input: {
  reply: string;
  response?: unknown;
  language?: 'ru' | 'en';
}): TelegramRichReply {
  const plain = String(input.reply || '').trim();
  const parsed = parsePierrotResponse(input.response);
  const derived = parsed ? null : buildPresentationResponseFromMarkdown(plain, { language: input.language });
  const response = parsed || derived;
  const chunks = response ? chunkBlocks(response) : [];

  if (chunks.length === 0 && plain) {
    const html = markdownToRichHtml(plain);
    if (html) {
      return {
        chunks: [{ html, blockTypes: ['text'] }],
        plain,
        structured: false,
        blockTypes: ['text'],
      };
    }
  }

  return {
    chunks,
    plain,
    structured: Boolean(parsed),
    blockTypes: response?.blocks.map((block) => block.type) ?? [],
  };
}

/**
 * Legacy HTML for clients or methods that reject Rich Messages. It reuses the
 * established Markdown -> Telegram HTML converter so a fallback never loses
 * the answer.
 */
export function buildLegacyTelegramHtml(reply: string): string {
  return toTelegramHtml(String(reply || ''));
}
