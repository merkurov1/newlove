/**
 * A4 PDF edition of /portfolio.
 *
 * This module is the only place that knows about the print/PDF composition.
 * It reads the same editorial content as the web page (`./content`) and lays
 * it out as a fixed A4 document. Nothing here is shared with the responsive
 * web stylesheet: the web page is not printed, and the PDF is not a browser
 * print dialog.
 */

import {
  PDFDocument,
  PDFString,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import sharp from 'sharp';

import {
  BIOGRAPHY,
  CONTACT,
  HEART_AND_ANGEL,
  MEDIUM_SEQUENCE,
  MOVEMENTS,
  OTHER_PROJECTS,
  PORTFOLIO_IMAGES,
  SHARED_WORLD,
  STATEMENT,
  TEMPLE,
  type PortfolioImage,
} from './content';
import { PORTFOLIO_PDF_FILENAME, PORTFOLIO_PDF_MIME } from './pdf-meta';

const PORTFOLIO_SITE_ORIGIN = 'https://www.merkurov.love';

const A4 = { width: 595.28, height: 841.89 } as const;
const MARGIN = { top: 54, right: 54, bottom: 52, left: 54 } as const;
const CONTENT_LEFT = MARGIN.left;
const CONTENT_RIGHT = A4.width - MARGIN.right;
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT;
const CONTENT_TOP = A4.height - MARGIN.top;
const CONTENT_BOTTOM = MARGIN.bottom;

const PAPER = rgb(0.98, 0.972, 0.958);
const PAPER_DEEP = rgb(0.949, 0.929, 0.898);
const INK = rgb(0.078, 0.071, 0.063);
const INK_SOFT = rgb(0.184, 0.165, 0.141);
const MUTED = rgb(0.4, 0.369, 0.325);
const RULE = rgb(0.78, 0.76, 0.72);
const RULE_DARK = rgb(0.52, 0.49, 0.44);
const RUST = rgb(0.608, 0.239, 0.173);

const BODY_SIZE = 9.2;
const BODY_LEADING = 13.4;
const CAPTION_SIZE = 6.3;
const CAPTION_LEADING = 8.4;

/** Supabase Storage serves the originals used by the web page. The PDF keeps
 * the same assets but downsamples them for a predictable file size. */
const IMAGE_MAX_WIDTH = 1200;
const IMAGE_JPEG_QUALITY = 80;
const IMAGE_TIMEOUT_MS = 12_000;
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

type ImageKey = keyof typeof PORTFOLIO_IMAGES;

export type PortfolioPdfImageReport = {
  loaded: ImageKey[];
  failed: ImageKey[];
};

export type PortfolioPdfResult = {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  pageCount: number;
  images: PortfolioPdfImageReport;
};

export type PortfolioPdfOptions = {
  /** Override for tests or alternate storage. Returns the raw response body. */
  fetchImage?: (url: string) => Promise<{ data: ArrayBuffer; contentType?: string | null }>;
  /** Per-image network timeout. */
  imageTimeoutMs?: number;
  /** Optional logger; never receives secrets. */
  onImageError?: (key: ImageKey, error: Error) => void;
};

type Fonts = {
  serif: PDFFont;
  serifBold: PDFFont;
  serifItalic: PDFFont;
  sans: PDFFont;
  sansBold: PDFFont;
};

type SectionDestination = {
  page: PDFPage;
  y: number;
};

type ImageBox = {
  width: number;
  height: number;
};

const IMAGE_KEY_LABEL: Record<ImageKey, string> = {
  heroPainting: 'Cover image',
  framedDrawing: 'Framed drawing',
  studioDrawing: 'Drawing on paper',
  tshirts: 'Printed t-shirts',
  mug: 'Printed mug',
  postcards: 'Postcards',
  graffiti: 'Street intervention',
  streetSticker: 'Street sticker',
  world: 'The World',
  stickerSheet: 'Sticker sheet',
  candle: 'Digital artwork',
  templeHeart: 'Temple heart',
  templeLeft: 'Temple Angel',
  templeRight: 'Temple Devil',
};

/**
 * WinAnsi standard fonts cannot encode the arrows used by the web UI. They
 * are decoration, not content, so map them to a typographic guillemet.
 */
const PDF_CHAR_REPLACEMENTS: Record<string, string> = {
  '\u2192': '\u203a',
  '\u2197': '\u203a',
  '\u2190': '\u2039',
};

export function sanitizePdfText(value: string): string {
  return value.replace(/[\u2190-\u21ff]/g, (character) => PDF_CHAR_REPLACEMENTS[character] ?? '');
}

export function resolvePdfLink(href: string): string | null {
  if (href.startsWith('mailto:') || href.startsWith('http://') || href.startsWith('https://')) {
    return href;
  }
  if (href.startsWith('#')) {
    return null;
  }
  if (href.startsWith('/')) {
    return `${PORTFOLIO_SITE_ORIGIN}${href}`;
  }
  return null;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const source = sanitizePdfText(text);
  const lines: string[] = [];

  for (const rawLine of source.split('\n')) {
    const words = rawLine.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }

      if (line) {
        lines.push(line);
        line = '';
      }

      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        line = word;
        continue;
      }

      // A single unbroken word (email, URL) must still fit the box.
      let chunk = '';
      for (const character of word) {
        if (chunk && font.widthOfTextAtSize(chunk + character, size) > maxWidth) {
          lines.push(chunk);
          chunk = character;
        } else {
          chunk += character;
        }
      }
      line = chunk;
    }

    if (line) {
      lines.push(line);
    }
  }

  return lines;
}

function trackingWidth(text: string, font: PDFFont, size: number, tracking: number): number {
  if (!text) return 0;
  return font.widthOfTextAtSize(text, size) + Math.max(0, text.length - 1) * tracking;
}

class PortfolioPdfBuilder {
  private readonly doc: PDFDocument;
  private readonly fonts: Fonts;
  private readonly assets: Map<ImageKey, PDFImage>;
  private readonly destinations = new Map<string, SectionDestination>();
  private readonly coverLinks: Array<{
    page: PDFPage;
    x: number;
    y: number;
    width: number;
    height: number;
    target: string;
  }> = [];
  private page!: PDFPage;
  private y = CONTENT_TOP;
  private pageNumber = 0;
  private sectionLabel = 'Cover';

  constructor(doc: PDFDocument, fonts: Fonts, assets: Map<ImageKey, PDFImage>) {
    this.doc = doc;
    this.fonts = fonts;
    this.assets = assets;
  }

  get pageCount(): number {
    return this.pageNumber;
  }

  private addPage(options: { chrome?: boolean; section?: string } = {}): PDFPage {
    if (options.section) {
      this.sectionLabel = options.section;
    }

    const page = this.doc.addPage([A4.width, A4.height]);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: A4.width,
      height: A4.height,
      color: PAPER,
    });

    this.page = page;
    this.pageNumber += 1;
    this.y = CONTENT_TOP;

    if (options.chrome !== false) {
      this.drawChrome();
    }

    return page;
  }

  private drawChrome(): void {
    const headerY = A4.height - 28;
    this.page.drawText(sanitizePdfText('ANTON MERKUROV — SELECTED WORKS'), {
      x: CONTENT_LEFT,
      y: headerY,
      font: this.fonts.sansBold,
      size: 5.6,
      color: MUTED,
    });
    const section = sanitizePdfText(this.sectionLabel.toUpperCase());
    const sectionWidth = trackingWidth(section, this.fonts.sansBold, 5.6, 0.9);
    this.page.drawText(section, {
      x: CONTENT_RIGHT - sectionWidth,
      y: headerY,
      font: this.fonts.sansBold,
      size: 5.6,
      color: MUTED,
    });
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: A4.height - 35 },
      end: { x: CONTENT_RIGHT, y: A4.height - 35 },
      thickness: 0.5,
      color: RULE,
    });

    const footerY = 27;
    this.page.drawText(sanitizePdfText('EDITION 2026'), {
      x: CONTENT_LEFT,
      y: footerY,
      font: this.fonts.sans,
      size: 5.8,
      color: MUTED,
    });
    const pageLabel = String(this.pageNumber).padStart(2, '0');
    const pageWidth = this.fonts.sans.widthOfTextAtSize(pageLabel, 5.8);
    this.page.drawText(pageLabel, {
      x: CONTENT_RIGHT - pageWidth,
      y: footerY,
      font: this.fonts.sans,
      size: 5.8,
      color: MUTED,
    });
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: 38 },
      end: { x: CONTENT_RIGHT, y: 38 },
      thickness: 0.5,
      color: RULE,
    });
  }

  private startSection(key: string, chromeLabel: string): void {
    this.addPage({ section: chromeLabel });
    this.destinations.set(key, { page: this.page, y: this.y });
  }

  private ensureSpace(height: number): void {
    if (this.y - height < CONTENT_BOTTOM) {
      this.addPage();
    }
  }

  private drawTracking(
    text: string,
    x: number,
    y: number,
    font: PDFFont,
    size: number,
    color = INK,
    tracking = 0
  ): number {
    const value = sanitizePdfText(text);
    let cursor = x;
    for (const character of value) {
      this.page.drawText(character, { x: cursor, y, font, size, color });
      cursor += font.widthOfTextAtSize(character, size) + tracking;
    }
    return cursor - x - tracking;
  }

  private drawText(
    text: string,
    x: number,
    y: number,
    options: { font: PDFFont; size: number; color?: typeof INK; lineHeight?: number }
  ): number {
    const value = sanitizePdfText(text);
    this.page.drawText(value, {
      x,
      y,
      font: options.font,
      size: options.size,
      color: options.color ?? INK,
    });
    return options.lineHeight ?? options.size;
  }

  private drawSectionLabel(index: string, label: string): void {
    const top = this.y;
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: top },
      end: { x: CONTENT_RIGHT, y: top },
      thickness: 0.6,
      color: RULE_DARK,
    });
    this.page.drawText(sanitizePdfText(label.toUpperCase()), {
      x: CONTENT_LEFT,
      y: top - 13,
      font: this.fonts.sansBold,
      size: 6.2,
      color: MUTED,
    });
    const indexWidth = trackingWidth(index, this.fonts.sansBold, 6.2, 0.8);
    this.page.drawText(index, {
      x: CONTENT_RIGHT - indexWidth,
      y: top - 13,
      font: this.fonts.sansBold,
      size: 6.2,
      color: MUTED,
    });
    this.y = top - 28;
  }

  private drawDisplayTitle(
    text: string,
    options: {
      size: number;
      width?: number;
      color?: typeof INK;
      leading?: number;
      trailingGap?: number;
    }
  ): void {
    const width = options.width ?? CONTENT_WIDTH;
    const leading = options.leading ?? options.size * 0.96;
    const lines = wrapText(text, this.fonts.serifBold, options.size, width);
    this.ensureSpace(lines.length * leading + 4);
    for (const line of lines) {
      this.page.drawText(line, {
        x: CONTENT_LEFT,
        y: this.y - options.size * 0.82,
        font: this.fonts.serifBold,
        size: options.size,
        color: options.color ?? INK,
      });
      this.y -= leading;
    }
    this.y -= options.trailingGap ?? 3;
  }

  private drawBodyParagraphs(
    paragraphs: readonly string[],
    options: {
      x?: number;
      width?: number;
      size?: number;
      leading?: number;
      gap?: number;
      color?: typeof INK;
      font?: PDFFont;
      italic?: boolean;
    } = {}
  ): void {
    const x = options.x ?? CONTENT_LEFT;
    const width = options.width ?? CONTENT_WIDTH;
    const size = options.size ?? BODY_SIZE;
    const leading = options.leading ?? BODY_LEADING;
    const gap = options.gap ?? 8;
    const color = options.color ?? INK_SOFT;
    const font = options.font ?? (options.italic ? this.fonts.serifItalic : this.fonts.sans);

    for (const paragraph of paragraphs) {
      const lines = wrapText(paragraph, font, size, width);
      if (lines.length === 0) continue;

      // Keep at least two lines of a paragraph together at a page boundary.
      this.ensureSpace(Math.min(leading * 2, leading * lines.length));

      for (let index = 0; index < lines.length; index += 1) {
        const remaining = lines.length - index;
        if (this.y - leading < CONTENT_BOTTOM) {
          this.addPage();
        }
        // A single trailing line on a new page reads as a widow. If only the
        // final two lines would remain, move the pair together.
        if (remaining === 2 && this.y - leading * 2 < CONTENT_BOTTOM) {
          this.addPage();
        }

        this.page.drawText(lines[index], {
          x,
          y: this.y - size * 0.82,
          font,
          size,
          color,
        });
        this.y -= leading;
      }

      this.y -= gap;
    }
  }

  private imageBox(image: PortfolioImage, maxWidth: number, maxHeight: number): ImageBox {
    const ratio = image.width / image.height;
    let width = maxWidth;
    let height = width / ratio;

    if (height > maxHeight) {
      height = maxHeight;
      width = height * ratio;
    }

    return { width, height };
  }

  private captionLines(image: PortfolioImage, width: number): string[] {
    return wrapText(image.caption, this.fonts.sans, CAPTION_SIZE, width);
  }

  private drawCaptionLines(lines: string[], x: number, baseline: number): number {
    let y = baseline;
    for (const line of lines) {
      this.page.drawText(line, {
        x,
        y: y - CAPTION_SIZE * 0.82,
        font: this.fonts.sans,
        size: CAPTION_SIZE,
        color: MUTED,
      });
      y -= CAPTION_LEADING;
    }
    return lines.length * CAPTION_LEADING;
  }

  private drawImageContent(
    key: ImageKey,
    x: number,
    top: number,
    width: number,
    height: number
  ): void {
    const image = this.assets.get(key);
    const border = 0.5;

    this.page.drawRectangle({
      x,
      y: top - height,
      width,
      height,
      color: PAPER_DEEP,
    });

    if (image) {
      this.page.drawImage(image, {
        x,
        y: top - height,
        width,
        height,
      });
      // The frame sits on top of the bitmap; the image itself keeps its exact
      // source ratio and is never inset or cropped by the border.
      this.page.drawRectangle({
        x,
        y: top - height,
        width,
        height,
        borderColor: RULE,
        borderWidth: border,
      });
      return;
    }

    // A missing image must not break the edition or pretend the artwork is
    // present. Keep the image's reserved box and label the gap honestly.
    const lines = wrapText(
      `Image could not be loaded: ${IMAGE_KEY_LABEL[key]}.`,
      this.fonts.sans,
      6.2,
      Math.max(24, width - 16)
    );
    const lineHeight = 8;
    const startY = top - height / 2 + (lines.length * lineHeight) / 2;
    lines.forEach((line, index) => {
      const lineWidth = this.fonts.sans.widthOfTextAtSize(line, 6.2);
      this.page.drawText(line, {
        x: x + (width - lineWidth) / 2,
        y: startY - index * lineHeight,
        font: this.fonts.sans,
        size: 6.2,
        color: MUTED,
      });
    });
  }

  private drawImageBlock(
    key: ImageKey,
    options: {
      maxWidth: number;
      maxHeight: number;
      align?: 'left' | 'center' | 'right';
      gapAfter?: number;
      captionWidth?: number;
    }
  ): void {
    const image = PORTFOLIO_IMAGES[key];
    const box = this.imageBox(image, options.maxWidth, options.maxHeight);
    const caption = this.captionLines(image, options.captionWidth ?? Math.max(box.width, 90));
    const reserved = box.height + 4 + caption.length * CAPTION_LEADING;

    this.ensureSpace(reserved);

    const x =
      options.align === 'center'
        ? CONTENT_LEFT + (CONTENT_WIDTH - box.width) / 2
        : options.align === 'right'
          ? CONTENT_RIGHT - box.width
          : CONTENT_LEFT;

    const top = this.y;
    this.drawImageContent(key, x, top, box.width, box.height);
    this.y = top - box.height - 4;
    this.drawCaptionLines(caption, x, this.y);
    this.y -= caption.length * CAPTION_LEADING + (options.gapAfter ?? 8);
  }

  private drawImageRow(
    items: Array<{ key: ImageKey; maxWidth: number; maxHeight: number }>,
    options: { gap?: number; leadingGap?: number; align?: 'top' | 'bottom' } = {}
  ): void {
    const gap = options.gap ?? 14;
    const align = options.align ?? 'top';
    const boxes = items.map((item) => {
      const image = PORTFOLIO_IMAGES[item.key];
      const box = this.imageBox(image, item.maxWidth, item.maxHeight);
      const caption = this.captionLines(image, Math.max(box.width, 72));
      return { ...item, image, box, caption };
    });

    const totalWidth =
      boxes.reduce((sum, box) => sum + box.box.width, 0) + gap * (boxes.length - 1);
    const maxHeight = Math.max(...boxes.map((box) => box.box.height));
    const captionHeight = Math.max(...boxes.map((box) => box.caption.length * CAPTION_LEADING));
    this.ensureSpace(maxHeight + 4 + captionHeight);

    const top = this.y;
    const bottom = top - maxHeight;
    let cursor = CONTENT_LEFT + Math.max(0, (CONTENT_WIDTH - totalWidth) / 2);

    for (const item of boxes) {
      const imageTop = align === 'bottom' ? bottom + item.box.height : top;
      this.drawImageContent(item.key, cursor, imageTop, item.box.width, item.box.height);
      const captionTop = bottom - 4;
      this.drawCaptionLines(item.caption, cursor, captionTop);
      cursor += item.box.width + gap;
    }

    this.y = bottom - 4 - captionHeight - (options.leadingGap ?? 10);
  }

  private addUriLink(page: PDFPage, rect: [number, number, number, number], href: string): void {
    const url = resolvePdfLink(href);
    if (!url) return;

    const annotation = this.doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      A: {
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(url),
      },
    });
    page.node.addAnnot(this.doc.context.register(annotation));
  }

  private drawLinkLine(
    text: string,
    href: string,
    x: number,
    y: number,
    options: { font?: PDFFont; size?: number; color?: typeof INK; width?: number } = {}
  ): void {
    const font = options.font ?? this.fonts.sans;
    const size = options.size ?? 8.4;
    const color = options.color ?? INK;
    const value = sanitizePdfText(text);
    this.page.drawText(value, { x, y, font, size, color });
    const width = options.width ?? font.widthOfTextAtSize(value, size);
    this.addUriLink(this.page, [x - 1, y - 2.5, x + width + 1, y + size * 0.95], href);
  }

  private drawCover(): void {
    this.addPage({ chrome: false });
    this.sectionLabel = 'Cover';

    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: CONTENT_TOP },
      end: { x: CONTENT_RIGHT, y: CONTENT_TOP },
      thickness: 0.7,
      color: RULE_DARK,
    });
    this.page.drawText(sanitizePdfText('PORTFOLIO · SELECTED WORKS'), {
      x: CONTENT_LEFT,
      y: CONTENT_TOP - 14,
      font: this.fonts.sansBold,
      size: 6.4,
      color: MUTED,
    });
    const editionWidth = trackingWidth('EDITION 2026', this.fonts.sansBold, 6.4, 0.8);
    this.page.drawText(sanitizePdfText('EDITION 2026'), {
      x: CONTENT_RIGHT - editionWidth,
      y: CONTENT_TOP - 14,
      font: this.fonts.sansBold,
      size: 6.4,
      color: MUTED,
    });

    this.y = CONTENT_TOP - 62;
    this.drawDisplayTitle('Anton Merkurov', { size: 55, leading: 50 });
    this.y -= 8;
    this.drawTracking('SELECTED WORKS', CONTENT_LEFT, this.y - 8, this.fonts.sansBold, 8.4, INK, 2);
    this.y -= 34;

    const lede =
      'An independent artistic practice moving between painting, drawing, physical objects, public space and digital environments. At its centre is Heart & Angel, an evolving artistic universe begun in 2015.';
    const ledeLines = wrapText(lede, this.fonts.serif, 12, CONTENT_WIDTH - 80);
    for (const line of ledeLines) {
      this.page.drawText(line, {
        x: CONTENT_LEFT,
        y: this.y - 10,
        font: this.fonts.serif,
        size: 12,
        color: INK_SOFT,
      });
      this.y -= 17;
    }

    this.y -= 6;
    this.drawText('Made from the heart. Built with intention and craft.', CONTENT_LEFT, this.y, {
      font: this.fonts.serifItalic,
      size: 9,
      color: MUTED,
    });
    this.y -= 18;
    this.drawTracking(
      'PAINTING · DRAWING · OBJECTS · PUBLIC SPACE · DIGITAL · RITUAL',
      CONTENT_LEFT,
      this.y,
      this.fonts.sans,
      5.5,
      MUTED,
      0.6
    );
    this.y -= 22;

    const hero = PORTFOLIO_IMAGES.heroPainting;
    const heroBox = this.imageBox(hero, 320, 390);
    const heroLines = this.captionLines(hero, heroBox.width);
    const heroX = CONTENT_RIGHT - heroBox.width;
    const heroTop = this.y;
    this.drawImageContent('heroPainting', heroX, heroTop, heroBox.width, heroBox.height);
    this.drawCaptionLines(heroLines, heroX, heroTop - heroBox.height - 4);
    this.y = heroTop - heroBox.height - 4 - heroLines.length * CAPTION_LEADING - 14;

    if (this.y > CONTENT_BOTTOM + 18) {
      this.page.drawLine({
        start: { x: CONTENT_LEFT, y: this.y },
        end: { x: CONTENT_RIGHT, y: this.y },
        thickness: 0.5,
        color: RULE,
      });
      const nav = [
        { label: 'Home', target: 'home' },
        { label: 'Statement', target: 'statement' },
        { label: 'Heart & Angel', target: 'heart-and-angel' },
        { label: 'The Temple', target: 'temple' },
        { label: 'Biography', target: 'biography' },
        { label: 'Contact', target: 'contact' },
      ];
      let cursor = CONTENT_LEFT;
      this.y -= 16;
      for (const item of nav) {
        const label = sanitizePdfText(item.label);
        const width = this.fonts.sans.widthOfTextAtSize(label, 7);
        this.page.drawText(label, {
          x: cursor,
          y: this.y,
          font: this.fonts.sans,
          size: 7,
          color: INK_SOFT,
        });
        this.coverLinks.push({
          page: this.page,
          x: cursor,
          y: this.y - 2,
          width,
          height: 10,
          target: item.target,
        });
        cursor += width + 16;
      }
    }
  }

  private drawStatement(): void {
    this.startSection('statement', 'Artist statement');
    this.drawSectionLabel('01', 'Artist statement');

    const leadLines = wrapText(STATEMENT.lead, this.fonts.serifItalic, 27, CONTENT_WIDTH - 80);
    this.ensureSpace(leadLines.length * 31 + 12);
    for (const line of leadLines) {
      this.page.drawText(line, {
        x: CONTENT_LEFT,
        y: this.y - 22,
        font: this.fonts.serifItalic,
        size: 27,
        color: INK,
      });
      this.y -= 31;
    }
    this.y -= 12;

    this.drawBodyParagraphs(STATEMENT.paragraphs, {
      width: CONTENT_WIDTH - 70,
      size: 10,
      leading: 14.8,
      gap: 11,
    });

    this.y -= 8;
    this.ensureSpace(74);
    const quoteHeight = 68;
    const quoteTop = this.y;
    this.page.drawRectangle({
      x: CONTENT_LEFT,
      y: quoteTop - quoteHeight,
      width: CONTENT_WIDTH,
      height: quoteHeight,
      color: PAPER_DEEP,
    });
    this.page.drawRectangle({
      x: CONTENT_LEFT,
      y: quoteTop - quoteHeight,
      width: 2,
      height: quoteHeight,
      color: RUST,
    });
    const pull =
      'Image becomes object. Object enters public space. Public space becomes a digital environment. The digital environment becomes a sacred space. The sacred space opens toward a shared world.';
    const pullLines = wrapText(pull, this.fonts.serifItalic, 11.2, CONTENT_WIDTH - 34);
    let pullY = quoteTop - 16;
    for (const line of pullLines) {
      this.page.drawText(line, {
        x: CONTENT_LEFT + 16,
        y: pullY,
        font: this.fonts.serifItalic,
        size: 11.2,
        color: INK_SOFT,
      });
      pullY -= 14;
    }
    this.y = quoteTop - quoteHeight - 14;
  }

  private drawHeartAndAngel(): void {
    this.startSection('heart-and-angel', 'Heart & Angel');
    this.drawSectionLabel('02', 'The centre');

    this.drawDisplayTitle(HEART_AND_ANGEL.title, {
      size: 40,
      width: CONTENT_WIDTH - 110,
      trailingGap: 12,
    });
    const yearWidth = this.fonts.sans.widthOfTextAtSize(sanitizePdfText(HEART_AND_ANGEL.year), 8);
    this.page.drawText(sanitizePdfText(HEART_AND_ANGEL.year), {
      x: CONTENT_RIGHT - yearWidth,
      y: this.y - 9,
      font: this.fonts.sans,
      size: 8,
      color: MUTED,
    });
    this.drawText(HEART_AND_ANGEL.subtitle, CONTENT_LEFT, this.y - 9, {
      font: this.fonts.serifItalic,
      size: 12.5,
      color: MUTED,
    });
    this.y -= 26;

    this.drawBodyParagraphs([HEART_AND_ANGEL.lead], {
      width: CONTENT_WIDTH - 40,
      size: 12.4,
      leading: 17,
      font: this.fonts.serif,
      color: INK,
      gap: 8,
    });

    const mottoLines = wrapText(
      `“${HEART_AND_ANGEL.motto}”`,
      this.fonts.serifItalic,
      15,
      CONTENT_WIDTH - 40
    );
    this.ensureSpace(mottoLines.length * 19 + 18);
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: this.y + 4 },
      end: { x: CONTENT_RIGHT, y: this.y + 4 },
      thickness: 0.5,
      color: RULE_DARK,
    });
    this.y -= 10;
    for (const line of mottoLines) {
      this.page.drawText(line, {
        x: CONTENT_LEFT + 14,
        y: this.y - 12,
        font: this.fonts.serifItalic,
        size: 15,
        color: RUST,
      });
      this.y -= 19;
    }
    this.y -= 8;

    this.drawBodyParagraphs(HEART_AND_ANGEL.paragraphs, {
      size: 8.8,
      leading: 12.6,
      gap: 7,
    });

    // Medium sequence: a compact three-column index, not a page-consuming list.
    this.ensureSpace(48);
    const columnWidth = CONTENT_WIDTH / 3;
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: this.y + 2 },
      end: { x: CONTENT_RIGHT, y: this.y + 2 },
      thickness: 0.5,
      color: RULE,
    });
    MEDIUM_SEQUENCE.forEach((medium, index) => {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x = CONTENT_LEFT + column * columnWidth;
      const y = this.y - 14 - row * 16;
      this.page.drawText(String(index + 1).padStart(2, '0'), {
        x: x + 5,
        y,
        font: this.fonts.sans,
        size: 5.8,
        color: MUTED,
      });
      this.page.drawText(sanitizePdfText(medium), {
        x: x + 20,
        y,
        font: this.fonts.sansBold,
        size: 5.8,
        color: INK_SOFT,
      });
    });
    this.y -= 42;

    this.drawImageBlock('world', {
      maxWidth: CONTENT_WIDTH,
      maxHeight: 300,
      align: 'center',
    });
  }

  private drawMovementHeader(movement: (typeof MOVEMENTS)[number]): void {
    const chromeLabel = `${movement.medium} / ${movement.title}`;
    this.startSection(movement.id, chromeLabel);
    this.drawSectionLabel(movement.index, movement.medium);
    this.drawDisplayTitle(movement.title, { size: 27, width: CONTENT_WIDTH - 40, trailingGap: 10 });
    this.y -= 4;
    this.drawBodyParagraphs(movement.body, {
      size: BODY_SIZE,
      leading: BODY_LEADING,
      gap: 7,
    });
    this.y -= 2;
  }

  private drawImageMovement(): void {
    const movement = MOVEMENTS[0];
    this.drawMovementHeader(movement);
    this.drawImageRow(
      [
        { key: 'framedDrawing', maxWidth: 300, maxHeight: 400 },
        { key: 'studioDrawing', maxWidth: 170, maxHeight: 230 },
      ],
      { gap: 16 }
    );
  }

  private drawObjectMovement(): void {
    const movement = MOVEMENTS[1];
    this.drawMovementHeader(movement);

    const tshirts = this.imageBox(PORTFOLIO_IMAGES.tshirts, 420, 315);
    const tshirtCaption = this.captionLines(PORTFOLIO_IMAGES.tshirts, Math.max(tshirts.width, 120));
    this.ensureSpace(tshirts.height + 4 + tshirtCaption.length * CAPTION_LEADING + 6);
    const tshirtTop = this.y;
    const tshirtX = CONTENT_LEFT + (CONTENT_WIDTH - tshirts.width) / 2;
    this.drawImageContent('tshirts', tshirtX, tshirtTop, tshirts.width, tshirts.height);
    this.drawCaptionLines(tshirtCaption, tshirtX, tshirtTop - tshirts.height - 4);
    this.y = tshirtTop - tshirts.height - 4 - tshirtCaption.length * CAPTION_LEADING - 10;

    this.drawImageRow(
      [
        { key: 'mug', maxWidth: 150, maxHeight: 200 },
        { key: 'postcards', maxWidth: 150, maxHeight: 200 },
      ],
      { gap: 26 }
    );
  }

  private drawPublicMovement(): void {
    const movement = MOVEMENTS[2];
    this.startSection(movement.id, `${movement.medium} / ${movement.title}`);
    this.drawSectionLabel(movement.index, movement.medium);
    this.drawDisplayTitle(movement.title, { size: 27, width: CONTENT_WIDTH - 40, trailingGap: 10 });
    this.y -= 4;

    const textWidth = CONTENT_WIDTH - 150;
    const sticker = this.imageBox(PORTFOLIO_IMAGES.streetSticker, 122, 168);
    const stickerCaption = this.captionLines(PORTFOLIO_IMAGES.streetSticker, sticker.width);
    const bodyStart = this.y;
    this.drawBodyParagraphs(movement.body, {
      width: textWidth,
      size: BODY_SIZE,
      leading: BODY_LEADING,
      gap: 7,
    });
    const bodyEnd = this.y;

    const stickerTop = bodyStart + 2;
    const stickerX = CONTENT_RIGHT - sticker.width;
    this.drawImageContent('streetSticker', stickerX, stickerTop, sticker.width, sticker.height);
    this.drawCaptionLines(stickerCaption, stickerX, stickerTop - sticker.height - 4);
    this.y =
      Math.min(bodyEnd, stickerTop - sticker.height - 4 - stickerCaption.length * CAPTION_LEADING) -
      12;

    this.drawImageBlock('graffiti', {
      maxWidth: CONTENT_WIDTH,
      maxHeight: 365,
      align: 'left',
    });
  }

  private drawDigitalMovement(): void {
    const movement = MOVEMENTS[3];
    this.drawMovementHeader(movement);
    this.drawImageRow(
      [
        { key: 'stickerSheet', maxWidth: 340, maxHeight: 345 },
        { key: 'candle', maxWidth: 127, maxHeight: 170 },
      ],
      { gap: 20, align: 'bottom' }
    );
  }

  private drawTemple(): void {
    this.startSection('temple', 'The Temple');
    this.drawSectionLabel('03', 'Sacred space');
    this.drawDisplayTitle(TEMPLE.title, {
      size: 38,
      width: CONTENT_WIDTH - 90,
      trailingGap: 12,
    });
    this.drawText(TEMPLE.subtitle, CONTENT_LEFT, this.y - 9, {
      font: this.fonts.serifItalic,
      size: 12.5,
      color: MUTED,
    });
    this.y -= 26;

    this.drawImageRow(
      [
        { key: 'templeLeft', maxWidth: 140, maxHeight: 178 },
        { key: 'templeHeart', maxWidth: 178, maxHeight: 178 },
        { key: 'templeRight', maxWidth: 140, maxHeight: 178 },
      ],
      { gap: 12 }
    );

    this.drawBodyParagraphs(TEMPLE.paragraphs, {
      size: 8.9,
      leading: 12.8,
      gap: 7,
    });

    this.y -= 2;
    this.ensureSpace(24);
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: this.y },
      end: { x: CONTENT_RIGHT, y: this.y },
      thickness: 0.5,
      color: RULE_DARK,
    });
    this.y -= 12;

    for (const element of TEMPLE.elements) {
      const bodyLines = wrapText(element.body, this.fonts.sans, 8.4, CONTENT_WIDTH - 132);
      const rowHeight = Math.max(16, bodyLines.length * 11 + 5);
      this.ensureSpace(rowHeight);
      this.page.drawText(sanitizePdfText(element.title), {
        x: CONTENT_LEFT,
        y: this.y,
        font: this.fonts.sansBold,
        size: 8.2,
        color: INK,
      });
      let bodyY = this.y;
      for (const line of bodyLines) {
        this.page.drawText(line, {
          x: CONTENT_LEFT + 132,
          y: bodyY,
          font: this.fonts.sans,
          size: 8.4,
          color: MUTED,
        });
        bodyY -= 11;
      }
      this.y -= rowHeight;
      this.page.drawLine({
        start: { x: CONTENT_LEFT, y: this.y + 4 },
        end: { x: CONTENT_RIGHT, y: this.y + 4 },
        thickness: 0.3,
        color: RULE,
      });
    }

    this.y -= 8;
    this.ensureSpace(40);
    this.page.drawText(sanitizePdfText('RITUALS'), {
      x: CONTENT_LEFT,
      y: this.y,
      font: this.fonts.sansBold,
      size: 6,
      color: MUTED,
    });
    let ritualX = CONTENT_LEFT + 48;
    for (const ritual of TEMPLE.rituals) {
      this.drawLinkLine(ritual.title, ritual.href, ritualX, this.y, {
        font: this.fonts.sansBold,
        size: 8.2,
      });
      const width = this.fonts.sansBold.widthOfTextAtSize(sanitizePdfText(ritual.title), 8.2);
      ritualX += width + 16;
    }
    const enterText = 'Enter the Temple \u203a';
    const enterWidth = this.fonts.sansBold.widthOfTextAtSize(enterText, 8.2);
    this.drawLinkLine(enterText, '/temple', CONTENT_RIGHT - enterWidth, this.y, {
      font: this.fonts.sansBold,
      size: 8.2,
      color: RUST,
    });
    this.y -= 18;
  }

  private drawSharedWorld(): void {
    this.startSection('shared-world', 'A Shared World / Other Projects');
    this.drawSectionLabel('04', 'Next chapter');

    this.drawDisplayTitle(SHARED_WORLD.title, {
      size: 34,
      width: CONTENT_WIDTH - 60,
      trailingGap: 10,
    });
    const status = sanitizePdfText(SHARED_WORLD.status.toUpperCase());
    const statusWidth = trackingWidth(status, this.fonts.sansBold, 6, 0.8);
    this.page.drawText(status, {
      x: CONTENT_RIGHT - statusWidth,
      y: this.y - 8,
      font: this.fonts.sansBold,
      size: 6,
      color: RUST,
    });
    this.y -= 20;
    this.drawBodyParagraphs(SHARED_WORLD.paragraphs, {
      width: CONTENT_WIDTH - 30,
      size: 9.4,
      leading: 13.8,
      gap: 9,
    });

    this.y -= 8;
    this.ensureSpace(126);
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: this.y },
      end: { x: CONTENT_RIGHT, y: this.y },
      thickness: 0.6,
      color: RULE_DARK,
    });
    let wordY = this.y - 28;
    for (const word of SHARED_WORLD.words) {
      this.drawTracking(word, CONTENT_LEFT, wordY, this.fonts.serifBold, 21, INK, 1.4);
      wordY -= 31;
    }
    this.y = wordY - 4;

    this.drawOtherProjects(true);
  }

  private drawOtherProjects(continueOnSamePage = false): void {
    if (!continueOnSamePage) {
      this.startSection('other-projects', 'Other projects');
      this.drawSectionLabel('05', 'Selected other projects');
    } else {
      this.y -= 18;
      this.destinations.set('other-projects', { page: this.page, y: this.y });
      this.drawSectionLabel('05', 'Selected other projects');
    }

    this.drawDisplayTitle('Other rooms of the same practice', {
      size: 24,
      width: CONTENT_WIDTH - 70,
      trailingGap: 7,
    });
    this.y -= 4;

    for (const project of OTHER_PROJECTS) {
      const bodyLines = wrapText(project.body, this.fonts.sans, 9, CONTENT_WIDTH - 20);
      const rowHeight = 28 + bodyLines.length * 12.2 + 14;
      this.ensureSpace(rowHeight);
      const top = this.y;
      this.page.drawLine({
        start: { x: CONTENT_LEFT, y: top },
        end: { x: CONTENT_RIGHT, y: top },
        thickness: 0.5,
        color: RULE_DARK,
      });
      this.drawLinkLine(project.title, project.href, CONTENT_LEFT, top - 19, {
        font: this.fonts.serifBold,
        size: 13,
      });
      let bodyY = top - 37;
      for (const line of bodyLines) {
        this.page.drawText(line, {
          x: CONTENT_LEFT,
          y: bodyY,
          font: this.fonts.sans,
          size: 9,
          color: INK_SOFT,
        });
        bodyY -= 12.2;
      }
      this.y = bodyY - 13;
    }
  }

  private drawBiography(): void {
    this.startSection('biography', 'Biography');
    this.drawSectionLabel('06', 'Biography / selected facts');
    this.drawDisplayTitle('Anton Merkurov', { size: 30, width: CONTENT_WIDTH - 80 });
    this.y -= 6;

    this.drawBodyParagraphs([BIOGRAPHY.short], {
      size: 12,
      leading: 16.6,
      font: this.fonts.serif,
      color: INK,
      gap: 10,
    });
    this.drawBodyParagraphs(BIOGRAPHY.extended, {
      size: 9.2,
      leading: 13.4,
      gap: 8,
    });

    this.y -= 4;
    this.ensureSpace(24);
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: this.y },
      end: { x: CONTENT_RIGHT, y: this.y },
      thickness: 0.5,
      color: RULE_DARK,
    });
    this.y -= 10;

    for (const fact of BIOGRAPHY.facts) {
      const valueLines = wrapText(fact.value, this.fonts.sans, 8.8, CONTENT_WIDTH - 132);
      const rowHeight = Math.max(19, valueLines.length * 11.8 + 7);
      this.ensureSpace(rowHeight);
      this.page.drawText(sanitizePdfText(fact.label), {
        x: CONTENT_LEFT,
        y: this.y,
        font: this.fonts.sansBold,
        size: 6,
        color: MUTED,
      });
      let valueY = this.y;
      for (const line of valueLines) {
        this.page.drawText(line, {
          x: CONTENT_LEFT + 132,
          y: valueY,
          font: this.fonts.sans,
          size: 8.8,
          color: INK_SOFT,
        });
        valueY -= 11.8;
      }
      this.y -= rowHeight;
      this.page.drawLine({
        start: { x: CONTENT_LEFT, y: this.y + 4 },
        end: { x: CONTENT_RIGHT, y: this.y + 4 },
        thickness: 0.3,
        color: RULE,
      });
    }
  }

  private drawContact(): void {
    this.startSection('contact', 'Contact');
    this.drawSectionLabel('07', 'Contact / links');
    this.drawDisplayTitle('For residencies, exhibitions, institutions and commissions.', {
      size: 25,
      width: CONTENT_WIDTH - 30,
    });
    this.y -= 6;

    this.drawBodyParagraphs(
      [
        'Professional enquiries are welcome by email or through the private office. The public archive, project pages and social channels are listed alongside.',
      ],
      { width: CONTENT_WIDTH - 60, size: 9.6, leading: 14, gap: 8 }
    );

    this.y -= 6;
    this.ensureSpace(30);
    const emailWidth = this.fonts.serifBold.widthOfTextAtSize(sanitizePdfText(CONTACT.email), 16);
    this.drawLinkLine(CONTACT.email, CONTACT.emailHref, CONTENT_LEFT, this.y, {
      font: this.fonts.serifBold,
      size: 16,
      color: RUST,
      width: emailWidth,
    });
    this.y -= 34;

    this.ensureSpace(140);
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: this.y },
      end: { x: CONTENT_RIGHT, y: this.y },
      thickness: 0.5,
      color: RULE_DARK,
    });
    this.y -= 16;

    const columnWidth = CONTENT_WIDTH / 2;
    CONTACT.links.forEach((link, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = CONTENT_LEFT + column * columnWidth;
      const y = this.y - row * 19;
      const label =
        'external' in link && link.external ? `${link.label} \u203a` : `${link.label} \u203a`;
      this.drawLinkLine(label, link.href, x, y, {
        font: this.fonts.sans,
        size: 8.6,
        color: INK_SOFT,
      });
    });
    const rows = Math.ceil(CONTACT.links.length / 2);
    this.y -= rows * 19 + 14;

    this.drawImageBlock('world', {
      maxWidth: CONTENT_WIDTH,
      maxHeight: 315,
      align: 'center',
      gapAfter: 12,
    });

    const colophonY = CONTENT_BOTTOM + 22;
    this.page.drawLine({
      start: { x: CONTENT_LEFT, y: colophonY + 14 },
      end: { x: CONTENT_RIGHT, y: colophonY + 14 },
      thickness: 0.5,
      color: RULE,
    });
    const colophon =
      'Anton Merkurov — Selected Works · Edition 2026 · The web page is the source of the print edition.';
    const colophonLines = wrapText(colophon, this.fonts.sans, 6.4, CONTENT_WIDTH);
    let colophonLineY = colophonY;
    for (const line of colophonLines) {
      this.page.drawText(line, {
        x: CONTENT_LEFT,
        y: colophonLineY,
        font: this.fonts.sans,
        size: 6.4,
        color: MUTED,
      });
      colophonLineY -= 8.4;
    }
    this.y = colophonLineY;
  }

  private finalizeCoverLinks(): void {
    for (const link of this.coverLinks) {
      if (link.target === 'home') {
        this.addUriLink(
          link.page,
          [link.x, link.y, link.x + link.width, link.y + link.height],
          '/'
        );
        continue;
      }
      const destination = this.destinations.get(link.target);
      if (!destination) continue;
      const annotation = this.doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [link.x, link.y, link.x + link.width, link.y + link.height],
        Border: [0, 0, 0],
        Dest: [destination.page.ref, 'XYZ', CONTENT_LEFT, destination.y, 0],
      });
      link.page.node.addAnnot(this.doc.context.register(annotation));
    }
  }

  build(): void {
    this.drawCover();
    this.drawStatement();
    this.drawHeartAndAngel();
    this.drawImageMovement();
    this.drawObjectMovement();
    this.drawPublicMovement();
    this.drawDigitalMovement();
    this.drawTemple();
    this.drawSharedWorld();
    this.drawBiography();
    this.drawContact();
    this.finalizeCoverLinks();
  }
}

export async function fetchPortfolioImage(
  url: string,
  options: PortfolioPdfOptions = {},
  fetchImpl: typeof fetch = fetch
): Promise<{ data: ArrayBuffer; contentType?: string | null }> {
  if (options.fetchImage) {
    return options.fetchImage(url);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.imageTimeoutMs ?? IMAGE_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { accept: 'image/jpeg,image/png,image/*' },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`Image request failed with status ${response.status}`);
    }
    const contentType = response.headers.get('content-type');
    if (!contentType?.startsWith('image/')) {
      throw new Error(`Unexpected image content type: ${contentType ?? 'unknown'}`);
    }
    const data = await response.arrayBuffer();
    if (data.byteLength === 0) {
      throw new Error('Image response was empty');
    }
    if (data.byteLength > IMAGE_MAX_BYTES) {
      throw new Error('Image response was too large');
    }
    return { data, contentType };
  } finally {
    clearTimeout(timeout);
  }
}

async function prepareImage(
  data: ArrayBuffer
): Promise<{ data: Uint8Array; width: number; height: number }> {
  const source = Buffer.from(data);
  const image = sharp(source, { failOn: 'none' }).rotate();
  const metadata = await image.metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error('Could not read image dimensions');
  }

  const width = Math.min(metadata.width, IMAGE_MAX_WIDTH);
  const processed = await image
    .resize({ width, withoutEnlargement: true })
    .flatten({ background: '#faf8f5' })
    .jpeg({ quality: IMAGE_JPEG_QUALITY, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  return {
    data: processed.data,
    width: processed.info.width,
    height: processed.info.height,
  };
}

async function embedImages(
  doc: PDFDocument,
  options: PortfolioPdfOptions
): Promise<{ assets: Map<ImageKey, PDFImage>; report: PortfolioPdfImageReport }> {
  const keys = Object.keys(PORTFOLIO_IMAGES) as ImageKey[];
  const assets = new Map<ImageKey, PDFImage>();
  const loaded: ImageKey[] = [];
  const failed: ImageKey[] = [];

  const results = await Promise.all(
    keys.map(async (key) => {
      try {
        const image = PORTFOLIO_IMAGES[key];
        const response = await fetchPortfolioImage(image.src, options);
        const prepared = await prepareImage(response.data);
        return { key, prepared };
      } catch (error) {
        const image = PORTFOLIO_IMAGES[key];
        options.onImageError?.(
          key,
          error instanceof Error ? error : new Error(`Could not load ${image.src}`)
        );
        return { key, error };
      }
    })
  );

  for (const result of results) {
    if ('prepared' in result && result.prepared) {
      const embedded = await doc.embedJpg(result.prepared.data);
      assets.set(result.key, embedded);
      loaded.push(result.key);
    } else {
      failed.push(result.key);
    }
  }

  return { assets, report: { loaded, failed } };
}

export async function buildPortfolioPdf(
  options: PortfolioPdfOptions = {}
): Promise<PortfolioPdfResult> {
  const doc = await PDFDocument.create();
  doc.setTitle('Anton Merkurov — Selected Works');
  doc.setAuthor('Anton Merkurov');
  doc.setSubject('Portfolio · Selected works · Edition 2026');
  doc.setKeywords(['Anton Merkurov', 'Heart & Angel', 'portfolio', 'The Temple']);
  doc.setCreator('merkurov.love /portfolio');
  doc.setProducer('merkurov.love');
  doc.setCreationDate(new Date());
  doc.setModificationDate(new Date());

  const fonts: Fonts = {
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    serifBold: await doc.embedFont(StandardFonts.TimesRomanBold),
    serifItalic: await doc.embedFont(StandardFonts.TimesRomanItalic),
    sans: await doc.embedFont(StandardFonts.Helvetica),
    sansBold: await doc.embedFont(StandardFonts.HelveticaBold),
  };

  const { assets, report } = await embedImages(doc, options);
  const builder = new PortfolioPdfBuilder(doc, fonts, assets);
  builder.build();

  const bytes = await doc.save();
  return {
    bytes,
    filename: PORTFOLIO_PDF_FILENAME,
    mimeType: PORTFOLIO_PDF_MIME,
    pageCount: doc.getPageCount(),
    images: report,
  };
}

export { IMAGE_KEY_LABEL };
