import { EditorContent, useEditor, type Editor as TipTapEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef } from 'react';
import { LookupMark } from './lookupMark';

export interface EditorSelection {
  /** Text of the paragraphs that the highlight touches, with a line break between them. */
  paragraph: string;
  /** UTF-16 offsets of the highlight inside `paragraph`. */
  start: number;
  end: number;
}

interface Props {
  initial: JSONContent;
  /** A read-only editor still lets people highlight text to look it up. */
  editable?: boolean;
  onChange: (content: JSONContent) => void;
  onSelection: (selection: EditorSelection | null) => void;
}

/** Reads any highlight: a drag, the keyboard, or "select all". */
function readSelection(editor: TipTapEditor): EditorSelection | null {
  const { doc, selection } = editor.state;
  const { from, to, empty } = selection;
  if (empty) return null;
  const lines: string[] = [];
  let length = 0;
  let start = 0;
  let end = 0;
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;
    // Line breaks count as one character, the same as in the editor positions.
    const text = node.textBetween(0, node.content.size, undefined, '\n');
    const first = pos + 1;
    if (!lines.length) start = Math.max(0, from - first);
    end = length + Math.min(node.content.size, Math.max(0, to - first));
    lines.push(text);
    length += text.length + 1;
    return false;
  });
  return lines.length ? { paragraph: lines.join('\n'), start, end } : null;
}

/** True if the point is on a character, or a few pixels from it. */
function isOnText(root: Node, x: number, y: number): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    for (const r of range.getClientRects()) {
      // A line is higher than its characters, so the top and the bottom get more space.
      if (x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 10 && y <= r.bottom + 10) return true;
    }
  }
  return false;
}

/** The cursor position nearest to a point on white space. Below the script, this is its end. */
function positionNear(editor: TipTapEditor, x: number, y: number): number {
  const { view, state } = editor;
  const box = view.dom.getBoundingClientRect();
  const textBottom = view.dom.lastElementChild?.getBoundingClientRect().bottom ?? box.top;
  const end = state.doc.content.size;
  if (y > textBottom) return end;
  const left = Math.min(Math.max(x, box.left + 1), box.right - 1);
  const top = Math.max(y, box.top + 1);
  return view.posAtCoords({ left, top })?.pos ?? end;
}

export function Editor({ initial, editable = true, onChange, onSelection }: Props) {
  const callbacks = useRef({ onChange, onSelection });
  callbacks.current = { onChange, onSelection };

  const editor = useEditor({
    extensions: [StarterKit, LookupMark],
    content: initial,
    editable,
    editorProps: {
      attributes: {
        class: editable ? 'editor-surface' : 'editor-surface readonly',
        lang: 'zh-Hans',
        spellcheck: 'false',
        'aria-label': editable ? 'Script editor' : 'Shared script, read only',
      },
    },
    onUpdate: ({ editor }) => callbacks.current.onChange(editor.getJSON()),
    onSelectionUpdate: ({ editor }) => callbacks.current.onSelection(readSelection(editor)),
  });

  // "Select all" must find the script also when the cursor is not in it, and in a read-only script.
  useEffect(() => {
    if (!editor) return;
    const onKey = (e: KeyboardEvent) => {
      // The editor handles its own keys first.
      if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== 'a') return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, dialog')) return;
      e.preventDefault();
      editor.commands.selectAll();
      if (editor.isEditable) editor.commands.focus();
      else window.getSelection()?.selectAllChildren(editor.view.dom);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editor]);

  // iOS moves the page to a field that gets the focus. So a tap on the paper gives the focus first, without
  // that movement. On text, the browser then puts the cursor at the tap as usual. On white space, the browser
  // must not do its own tap action, because that moves the page. The app puts the cursor there.
  useEffect(() => {
    if (!editor) return;
    let start: { x: number; y: number; t: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      const paper = editor.view.dom.closest('.page');
      start = e.touches.length === 1 && paper?.contains(e.target as Node) ? { x, y, t: e.timeStamp } : null;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start || !editor.isEditable) return;
      const { clientX: x, clientY: y } = e.changedTouches[0];
      const moved = Math.hypot(x - start.x, y - start.y) > 10;
      const held = e.timeStamp - start.t >= 500;
      start = null;
      // A swipe or a long press is not a tap. The title field keeps its own taps.
      if (moved || held || (e.target as Element).closest('input, textarea, button, a, select')) return;
      const dom = editor.view.dom;
      if (isOnText(dom, x, y)) {
        if (!editor.view.hasFocus()) dom.focus({ preventScroll: true });
        return;
      }
      // While the title has the keyboard, a tap on white space closes it as usual.
      if (document.activeElement?.matches('input, textarea')) return;
      if (e.cancelable) e.preventDefault();
      editor.commands.setTextSelection(positionNear(editor, x, y));
      editor.view.focus(); // Does not move the page.
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: false });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
    };
  }, [editor]);

  return <EditorContent editor={editor} />;
}
