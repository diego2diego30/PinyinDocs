/** A rich-text document in the shape the editor saves: ProseMirror JSON. */
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

/** The content is not something the editor can produce. The message is safe to show. */
export class SanitizeError extends Error {}

const LIMITS = { depth: 32, nodes: 20_000, textLength: 200_000, titleLength: 200 };

// Exactly the nodes and marks the editor can produce. Anything else is refused.
const CONTAINERS = new Set(['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'listItem', 'codeBlock']);
const LEAVES = new Set(['hardBreak', 'horizontalRule']);
const PLAIN_MARKS = new Set(['bold', 'italic', 'strike', 'underline', 'code']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isInteger = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

interface Context {
  nodes: number;
  textLength: number;
}

function safeLink(href: unknown): string | null {
  if (typeof href !== 'string' || href.length > 2000) return null;
  try {
    const url = new URL(href);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? href : null;
  } catch {
    return null;
  }
}

function sanitizeMarks(marks: unknown): DocNode['marks'] {
  if (marks === undefined) return undefined;
  if (!Array.isArray(marks)) throw new SanitizeError('Invalid formatting in the document.');
  const clean: NonNullable<DocNode['marks']> = [];
  for (const mark of marks) {
    if (!isObject(mark) || typeof mark.type !== 'string') throw new SanitizeError('Invalid formatting in the document.');
    if (PLAIN_MARKS.has(mark.type)) {
      clean.push({ type: mark.type });
    } else if (mark.type === 'link') {
      // A link with an unsafe address is dropped, so the text stays and the link goes.
      const href = safeLink(isObject(mark.attrs) ? mark.attrs.href : undefined);
      if (href) clean.push({ type: 'link', attrs: { href, target: '_blank', rel: 'noopener noreferrer nofollow' } });
    } else {
      throw new SanitizeError(`The document uses formatting that cannot be shared (${String(mark.type).slice(0, 30)}).`);
    }
  }
  return clean.length ? clean : undefined;
}

function sanitizeAttrs(type: string, attrs: unknown): DocNode['attrs'] {
  const source = isObject(attrs) ? attrs : {};
  switch (type) {
    case 'heading':
      return { level: isInteger(source.level, 1, 6) ? source.level : 1 };
    case 'orderedList':
      return isInteger(source.start, 1, 1_000_000) ? { start: source.start } : undefined;
    case 'codeBlock':
      return typeof source.language === 'string' && /^[\w#+.-]{1,30}$/.test(source.language)
        ? { language: source.language }
        : undefined;
    default:
      return undefined;
  }
}

function sanitizeNode(node: unknown, depth: number, ctx: Context): DocNode {
  if (depth > LIMITS.depth) throw new SanitizeError('The document is nested too deeply.');
  if (++ctx.nodes > LIMITS.nodes) throw new SanitizeError('The document is too large to share.');
  if (!isObject(node) || typeof node.type !== 'string') throw new SanitizeError('Invalid content in the document.');

  if (node.type === 'text') {
    if (typeof node.text !== 'string' || node.text === '') throw new SanitizeError('Invalid text in the document.');
    ctx.textLength += node.text.length;
    if (ctx.textLength > LIMITS.textLength) throw new SanitizeError('The document is too large to share.');
    const marks = sanitizeMarks(node.marks);
    return marks ? { type: 'text', text: node.text, marks } : { type: 'text', text: node.text };
  }

  if (LEAVES.has(node.type)) return { type: node.type };

  if (CONTAINERS.has(node.type)) {
    const result: DocNode = { type: node.type };
    const attrs = sanitizeAttrs(node.type, node.attrs);
    if (attrs) result.attrs = attrs;
    if (node.content !== undefined) {
      if (!Array.isArray(node.content)) throw new SanitizeError('Invalid content in the document.');
      if (node.content.length) result.content = node.content.map((child) => sanitizeNode(child, depth + 1, ctx));
    }
    return result;
  }

  throw new SanitizeError(`The document uses content that cannot be shared (${node.type.slice(0, 30)}).`);
}

/** Copies only what the editor can produce. Throws SanitizeError for anything else. */
export function sanitizeDocument(doc: unknown): DocNode {
  if (!isObject(doc) || doc.type !== 'doc' || !Array.isArray(doc.content) || doc.content.length === 0) {
    throw new SanitizeError('The document is not in the expected format.');
  }
  const ctx: Context = { nodes: 0, textLength: 0 };
  return { type: 'doc', content: doc.content.map((child) => sanitizeNode(child, 1, ctx)) };
}

export function sanitizeTitle(title: string): string {
  return title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, LIMITS.titleLength);
}
