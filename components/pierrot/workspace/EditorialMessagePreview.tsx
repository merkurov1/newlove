'use client';

import type { EditorialBlock } from '@/lib/telegram/ecosystem/editorial/presentation';
import {
  buildEditorialReviewBlocks,
  renderInlineTelegramHtml,
  safeTelegramHref,
} from '@/lib/telegram/ecosystem/editorial/presentation';
import type { EditorialDraft } from '@/lib/telegram/ecosystem/editorial/types';
import { statusLabel, type EditorialLang } from '@/lib/telegram/ecosystem/editorial/uiCopy';

function Inline({ text }: { text: string }) {
  return <span dangerouslySetInnerHTML={{ __html: renderInlineTelegramHtml(text) }} />;
}

function MaterialBlock({ block }: { block: Extract<EditorialBlock, { kind: 'material' }> }) {
  const href = block.link ? safeTelegramHref(block.link.url) : null;
  const title = (
    <strong>
      <Inline text={block.title} />
    </strong>
  );

  return (
    <div className="pw-editorial-preview-item">
      <p className="pw-editorial-preview-item-title">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer noopener">
            {title}
          </a>
        ) : (
          title
        )}
        {block.meta && (
          <span className="pw-editorial-preview-item-meta">
            {' '}
            · <Inline text={block.meta} />
          </span>
        )}
      </p>
      {block.text && (
        <p className="pw-editorial-preview-item-text">
          <Inline text={block.text} />
        </p>
      )}
    </div>
  );
}

function PreviewBlock({ block }: { block: EditorialBlock }) {
  if (block.kind === 'heading') {
    const Tag = block.level === 1 ? 'h2' : 'h3';

    return (
      <Tag className={`pw-editorial-preview-heading is-level-${block.level}`}>
        <Inline text={block.text} />
      </Tag>
    );
  }

  if (block.kind === 'paragraph') {
    return (
      <p className="pw-editorial-preview-paragraph">
        <Inline text={block.text} />
      </p>
    );
  }

  if (block.kind === 'bullets') {
    return (
      <ul className="pw-editorial-preview-list">
        {block.items.map((item, index) => (
          <li key={`${index}:${item}`}>
            <Inline text={item} />
          </li>
        ))}
      </ul>
    );
  }

  if (block.kind === 'quote') {
    return (
      <blockquote className="pw-editorial-preview-quote">
        <Inline text={block.text} />
      </blockquote>
    );
  }

  if (block.kind === 'divider') {
    return <hr className="pw-editorial-preview-divider" />;
  }

  if (block.kind === 'meta') {
    return (
      <p className="pw-editorial-preview-meta">
        <Inline text={block.text} />
      </p>
    );
  }

  if (block.kind === 'signature') {
    return (
      <p className="pw-editorial-preview-signature">
        <Inline text={block.text} />
      </p>
    );
  }

  return <MaterialBlock block={block} />;
}

export default function EditorialMessagePreview({
  draft,
  lang,
}: {
  draft: EditorialDraft;
  lang: EditorialLang;
}) {
  const blocks = buildEditorialReviewBlocks(draft);
  const chromeLabel = lang === 'ru' ? 'Telegram · личная проверка' : 'Telegram · private review';

  return (
    <div className="pw-editorial-preview" data-testid={`editorial-preview-${draft.id}`}>
      <div className="pw-editorial-preview-chrome">
        <span>{chromeLabel}</span>
        <span>{statusLabel(draft.status, lang)}</span>
      </div>
      <div className="pw-editorial-preview-message">
        {blocks.map((block, index) => (
          <PreviewBlock key={`${block.kind}:${index}`} block={block} />
        ))}
      </div>
    </div>
  );
}
