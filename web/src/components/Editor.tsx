import { EditorContent, useEditor, type Editor as TipTapEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useRef } from 'react';

export interface EditorSelection {
  /** Text of the paragraph that holds the start of the highlight. */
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

function readSelection(editor: TipTapEditor): EditorSelection | null {
  const { $from, $to, empty } = editor.state.selection;
  const parent = $from.parent;
  if (empty || !parent.isTextblock) return null;
  const end = $to.parent === parent ? $to.parentOffset : parent.content.size;
  // Line breaks count as one character, the same as in the editor positions.
  const paragraph = parent.textBetween(0, parent.content.size, undefined, '\n');
  return { paragraph, start: $from.parentOffset, end };
}

export function Editor({ initial, editable = true, onChange, onSelection }: Props) {
  const callbacks = useRef({ onChange, onSelection });
  callbacks.current = { onChange, onSelection };

  const editor = useEditor({
    extensions: [StarterKit],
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

  return <EditorContent editor={editor} />;
}
