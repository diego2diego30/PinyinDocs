import { describe, expect, it } from 'vitest';
import { sanitizeDocument, sanitizeTitle, SanitizeError, type DocNode } from './sanitize.js';

const text = (t: string, marks?: DocNode['marks']): DocNode => (marks ? { type: 'text', text: t, marks } : { type: 'text', text: t });
const doc = (...content: unknown[]) => ({ type: 'doc', content });
const para = (...content: unknown[]) => ({ type: 'paragraph', content });

describe('sanitizeDocument', () => {
  it('keeps everything the editor can produce', () => {
    const full = doc(
      { type: 'heading', attrs: { level: 2 }, content: [text('第一课')] },
      para(text('你好', [{ type: 'bold' }, { type: 'italic' }]), { type: 'hardBreak' }, text('谢谢', [{ type: 'underline' }, { type: 'strike' }, { type: 'code' }])),
      { type: 'blockquote', content: [para(text('引用'))] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [para(text('一'))] }] },
      { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [para(text('三'))] }] },
      { type: 'codeBlock', attrs: { language: 'js' }, content: [text('x')] },
      { type: 'horizontalRule' },
      { type: 'paragraph' },
    );
    expect(sanitizeDocument(full)).toEqual(full);
  });

  it('accepts the empty document a new script starts with', () => {
    expect(sanitizeDocument(doc({ type: 'paragraph' }))).toEqual(doc({ type: 'paragraph' }));
  });

  it('copies only known fields', () => {
    const dirty = doc({
      type: 'paragraph',
      attrs: { onclick: 'alert(1)', class: 'x' },
      extra: '<script>',
      content: [{ type: 'text', text: '你', marks: [{ type: 'bold', attrs: { style: 'x' } }], onerror: 'x' }],
    });
    expect(sanitizeDocument(dirty)).toEqual(doc(para(text('你', [{ type: 'bold' }]))));
  });

  describe('links', () => {
    const link = (href: unknown) => doc(para(text('点击', [{ type: 'link', attrs: { href } }] as DocNode['marks'])));

    it.each(['https://example.com/a?b=1', 'http://example.com', 'mailto:a@example.com'])('keeps %s and adds safe attributes', (href) => {
      const result = sanitizeDocument(link(href));
      expect(result.content![0].content![0].marks).toEqual([
        { type: 'link', attrs: { href, target: '_blank', rel: 'noopener noreferrer nofollow' } },
      ]);
    });

    it.each([
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<script>1</script>',
      'vbscript:x',
      'file:///etc/passwd',
      '/relative',
      '',
      5,
      undefined,
      'https://example.com/' + 'a'.repeat(2000),
    ])('drops the link %j but keeps the text', (href) => {
      const result = sanitizeDocument(link(href));
      expect(result.content![0].content).toEqual([text('点击')]);
    });
  });

  describe('attributes', () => {
    it.each([[0], [7], [2.5], ['2'], [undefined]])('uses level 1 for the invalid heading level %j', (level) => {
      const result = sanitizeDocument(doc({ type: 'heading', attrs: { level }, content: [text('x')] }));
      expect(result.content![0].attrs).toEqual({ level: 1 });
    });

    it.each([[0], [-1], [1.5], ['3']])('drops the invalid list start %j', (start) => {
      const result = sanitizeDocument(doc({ type: 'orderedList', attrs: { start }, content: [{ type: 'listItem', content: [para()] }] }));
      expect(result.content![0].attrs).toBeUndefined();
    });

    it('drops a code language that is not a plain name', () => {
      const result = sanitizeDocument(doc({ type: 'codeBlock', attrs: { language: '"><script>' }, content: [text('x')] }));
      expect(result.content![0].attrs).toBeUndefined();
    });
  });

  describe('refuses', () => {
    it.each([
      ['an unknown node', doc({ type: 'image', attrs: { src: 'x' } })],
      ['a script node', doc({ type: 'script', content: [text('x')] })],
      ['an unknown mark', doc(para(text('x', [{ type: 'highlight' }])))],
      ['a mark that is not an object', doc(para({ type: 'text', text: 'x', marks: ['bold'] }))],
      ['marks that are not a list', doc(para({ type: 'text', text: 'x', marks: { type: 'bold' } }))],
      ['content that is not a list', doc({ type: 'paragraph', content: 'x' })],
      ['empty text', doc(para({ type: 'text', text: '' }))],
      ['text that is not a string', doc(para({ type: 'text', text: 5 }))],
      ['a node without a type', doc({ content: [] })],
      ['a child that is not an object', doc(para('x'))],
      ['a root that is not a doc', { type: 'paragraph', content: [] }],
      ['a root without content', { type: 'doc' }],
      ['a root with empty content', doc()],
      ['null', null],
      ['a string', 'hello'],
      ['a list', [doc(para())]],
    ])('%s', (_name, input) => {
      expect(() => sanitizeDocument(input)).toThrow(SanitizeError);
    });

    it('content nested too deeply', () => {
      let node: unknown = para(text('x'));
      for (let i = 0; i < 40; i++) node = { type: 'blockquote', content: [node] };
      expect(() => sanitizeDocument(doc(node))).toThrow(/nested too deeply/);
    });

    it('too many nodes', () => {
      const many = Array.from({ length: 20_001 }, () => ({ type: 'paragraph' }));
      expect(() => sanitizeDocument(doc(...many))).toThrow(/too large/);
    });

    it('too much text', () => {
      const big = Array.from({ length: 3 }, () => para(text('字'.repeat(70_000))));
      expect(() => sanitizeDocument(doc(...big))).toThrow(/too large/);
    });
  });

  it('does not copy a polluted prototype into the result', () => {
    const input = JSON.parse('{"type":"doc","content":[{"type":"paragraph","__proto__":{"polluted":true},"attrs":{"__proto__":{"polluted":true}}}]}');
    const result = sanitizeDocument(input);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(result).toEqual(doc({ type: 'paragraph' }));
  });
});

describe('sanitizeTitle', () => {
  it.each([
    ['  第一课  ', '第一课'],
    ['line\nbreak\u0000here', 'line break here'],
    ['x'.repeat(300), 'x'.repeat(200)],
    ['', ''],
  ])('%j → %j', (input, expected) => {
    expect(sanitizeTitle(input)).toBe(expected);
  });
});
