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

  // iOS moves the page to a field that gets the focus. A tap gives the focus first, without that movement.
  // The browser then puts the cursor at the tap as usual.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    let start: { x: number; y: number; t: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      start = e.touches.length === 1 ? { x, y, t: e.timeStamp } : null;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start || !editor.isEditable || editor.view.hasFocus()) return;
      const { clientX, clientY } = e.changedTouches[0];
      const moved = Math.hypot(clientX - start.x, clientY - start.y) > 10;
      if (!moved && e.timeStamp - start.t < 400) dom.focus({ preventScroll: true });
    };
    dom.addEventListener('touchstart', onStart, { passive: true });
    dom.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      dom.removeEventListener('touchstart', onStart);
      dom.removeEventListener('touchend', onEnd);
    };
  }, [editor]);

  return <EditorContent editor={editor} />;
}
