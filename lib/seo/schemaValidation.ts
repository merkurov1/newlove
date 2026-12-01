export type SchemaIssue = {
  level: 'error' | 'warning';
  path: string;
  message: string;
};

type JsonNode = Record<string, unknown>;

const ARTICLE_TYPES = new Set(['Article', 'BlogPosting', 'NewsArticle']);

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function typeOf(node: JsonNode): string[] {
  const value = node['@type'];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  return [];
}

export function flattenJsonLd(value: unknown): JsonNode[] {
  if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
  if (!value || typeof value !== 'object') return [];

  const node = value as JsonNode;
  const graph = node['@graph'];
  if (Array.isArray(graph)) return graph.flatMap(flattenJsonLd);
  return [node];
}

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function validateBreadcrumb(
  node: JsonNode,
  pageUrl: string,
  path: string
): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const items = Array.isArray(node.itemListElement) ? node.itemListElement : [];

  if (items.length < 2) {
    issues.push({
      level: 'error',
      path,
      message: 'BreadcrumbList requires at least two ListItem entries',
    });
    return issues;
  }

  const context = node['@context'];
  if (context !== undefined && context !== 'https://schema.org') {
    issues.push({
      level: 'error',
      path,
      message: `BreadcrumbList @context must be https://schema.org, found ${String(context)}`,
    });
  }

  let canonicalOrigin = '';
  if (pageUrl) {
    try {
      canonicalOrigin = new URL(pageUrl).origin;
    } catch {
      canonicalOrigin = '';
    }
  }

  let previousPosition = 0;
  const seen = new Set<string>();

  items.forEach((raw, index) => {
    const item = raw && typeof raw === 'object' ? (raw as JsonNode) : {};
    const itemPath = `${path}.itemListElement[${index}]`;
    const position = item.position;
    const name = asString(item.name);
    const url = asString(item.item);

    if (typeOf(item)[0] !== 'ListItem') {
      issues.push({ level: 'error', path: itemPath, message: 'item must be @type ListItem' });
    }

    if (typeof position !== 'number' || !Number.isInteger(position) || position < 1) {
      issues.push({ level: 'error', path: itemPath, message: 'position must be a positive integer' });
    } else {
      if (position !== previousPosition + 1) {
        issues.push({
          level: 'error',
          path: itemPath,
          message: `position must be ${previousPosition + 1}, found ${position}`,
        });
      }
      previousPosition = position;
    }

    if (!name) {
      issues.push({ level: 'error', path: itemPath, message: 'name must be non-empty' });
    }

    if (!url || !isAbsoluteHttpUrl(url)) {
      issues.push({ level: 'error', path: itemPath, message: 'item must be an absolute http(s) URL' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      issues.push({ level: 'error', path: itemPath, message: `item is not a valid URL: ${url}` });
      return;
    }

    if (parsed.search || parsed.hash) {
      issues.push({
        level: 'error',
        path: itemPath,
        message: `item must not contain a query or fragment: ${url}`,
      });
    }

    if (canonicalOrigin && parsed.origin !== canonicalOrigin) {
      issues.push({
        level: 'error',
        path: itemPath,
        message: `item must use the canonical origin ${canonicalOrigin}: ${url}`,
      });
    }

    const normalized = url.replace(/\/$/, '');
    if (seen.has(normalized)) {
      issues.push({
        level: 'error',
        path: itemPath,
        message: `item duplicates an earlier breadcrumb URL: ${url}`,
      });
    }
    seen.add(normalized);
  });

  const lastUrl = asString((items[items.length - 1] as JsonNode | undefined)?.item);
  if (lastUrl && pageUrl && lastUrl.replace(/\/$/, '') !== pageUrl.replace(/\/$/, '')) {
    issues.push({
      level: 'error',
      path,
      message: `last breadcrumb item must be the canonical page URL (${pageUrl}), found ${lastUrl}`,
    });
  }

  return issues;
}

/**
 * Structural Schema.org checks for the types this site actually emits.
 *
 * This is intentionally not a general validator: it verifies required fields,
 * absolute URLs, BreadcrumbList ordering and canonical ownership so a block
 * cannot pass merely because JSON.parse succeeded.
 */
export function validateJsonLdNodes(
  nodes: JsonNode[],
  pageUrl: string
): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const ids = new Map<string, string>();
  const breadcrumbCount = nodes.filter((node) => typeOf(node).includes('BreadcrumbList')).length;

  if (breadcrumbCount > 1) {
    issues.push({
      level: 'error',
      path: '$',
      message: `expected at most one BreadcrumbList, found ${breadcrumbCount}`,
    });
  }

  nodes.forEach((node, index) => {
    const path = `$[${index}]`;
    const types = typeOf(node);

    if (types.length === 0) {
      issues.push({ level: 'error', path, message: 'missing or empty @type' });
      return;
    }

    const id = asString(node['@id']);
    if (id) {
      const previousType = ids.get(id);
      const currentType = types.join(',');
      if (previousType && previousType !== currentType) {
        issues.push({
          level: 'error',
          path,
          message: `@id ${id} is reused with conflicting types (${previousType} vs ${currentType})`,
        });
      }
      ids.set(id, currentType);
    }

    for (const value of [node.url, node['@id']].map(asString).filter(Boolean)) {
      if (isAbsoluteHttpUrl(value) === false && /^https?:\/\//i.test(value)) {
        issues.push({ level: 'error', path, message: `malformed absolute URL: ${value}` });
      }
    }

    if (types.includes('BreadcrumbList')) {
      issues.push(...validateBreadcrumb(node, pageUrl, path));
    }

    if (types.some((type) => ARTICLE_TYPES.has(type))) {
      if (!asString(node.headline)) {
        issues.push({ level: 'error', path, message: 'Article requires headline' });
      }
      if (!node.author) {
        issues.push({ level: 'error', path, message: 'Article requires author' });
      }
      if (!node.publisher) {
        issues.push({ level: 'error', path, message: 'Article requires publisher' });
      }
      if (!node.datePublished) {
        issues.push({ level: 'error', path, message: 'Article requires datePublished' });
      }
      const datePublished = asString(node.datePublished);
      if (datePublished && !Number.isFinite(Date.parse(datePublished))) {
        issues.push({
          level: 'error',
          path,
          message: `datePublished is not parseable: ${datePublished}`,
        });
      } else if (datePublished && !/(z|[+-]\d{2}:\d{2})$/i.test(datePublished)) {
        issues.push({
          level: 'warning',
          path,
          message: `datePublished has no timezone offset: ${datePublished}`,
        });
      }
      if (!node.mainEntityOfPage) {
        issues.push({ level: 'warning', path, message: 'Article has no mainEntityOfPage' });
      }
      if (!node.inLanguage) {
        issues.push({ level: 'warning', path, message: 'Article has no inLanguage' });
      }
      if (!node.image) {
        issues.push({ level: 'warning', path, message: 'Article has no image' });
      }
    }

    if (types.includes('CollectionPage')) {
      if (!asString(node.name)) {
        issues.push({ level: 'error', path, message: 'CollectionPage requires name' });
      }
      if (!asString(node.url)) {
        issues.push({ level: 'error', path, message: 'CollectionPage requires url' });
      }
    }

    if (types.includes('VisualArtwork')) {
      if (!asString(node.name)) {
        issues.push({ level: 'error', path, message: 'VisualArtwork requires name' });
      }
      if (!node.creator) {
        issues.push({ level: 'error', path, message: 'VisualArtwork requires creator' });
      }
    }

    if (types.includes('Person') && !asString(node.name)) {
      issues.push({ level: 'error', path, message: 'Person requires name' });
    }

    if (types.includes('Organization') && !asString(node.name)) {
      issues.push({ level: 'error', path, message: 'Organization requires name' });
    }

    if (types.includes('WebSite')) {
      if (!asString(node.name)) {
        issues.push({ level: 'error', path, message: 'WebSite requires name' });
      }
      if (!asString(node.url)) {
        issues.push({ level: 'error', path, message: 'WebSite requires url' });
      }
    }
  });

  return issues;
}

export function validateJsonLdBlocks(
  blocks: unknown[],
  pageUrl: string
): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const nodes: JsonNode[] = [];

  blocks.forEach((block, index) => {
    if (!block || typeof block !== 'object') {
      issues.push({ level: 'error', path: `$block[${index}]`, message: 'JSON-LD is not an object' });
      return;
    }

    const node = block as JsonNode;
    if (!node['@context'] && !node['@graph']) {
      issues.push({
        level: 'warning',
        path: `$block[${index}]`,
        message: 'missing @context',
      });
    }

    // BreadcrumbList has a single required vocabulary, so a missing or wrong
    // context is an error rather than a warning.
    if (typeOf(node).includes('BreadcrumbList') && node['@context'] !== 'https://schema.org') {
      issues.push({
        level: 'error',
        path: `$block[${index}]`,
        message: `BreadcrumbList @context must be https://schema.org, found ${String(node['@context'])}`,
      });
    }

    nodes.push(...flattenJsonLd(node));
  });

  issues.push(...validateJsonLdNodes(nodes, pageUrl));
  return issues;
}
