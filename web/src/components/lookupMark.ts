import { Extension } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey<boolean>('lookupMark');

/**
 * Marks the text of the last lookup when the browser no longer shows it as selected,
 * for example while the card is open. The mark goes away with the next selection or change.
 */
export const LookupMark = Extension.create({
  name: 'lookupMark',
  addProseMirrorPlugins() {
    return [
      new Plugin<boolean>({
        key,
        state: {
          init: () => false,
          apply: (tr, marked) => tr.getMeta(key) ?? (marked && !tr.selectionSet && !tr.docChanged),
        },
        props: {
          decorations(state) {
            const { from, to, empty } = state.selection;
            if (!key.getState(state) || empty) return null;
            return DecorationSet.create(state.doc, [Decoration.inline(from, to, { class: 'lookup-mark' })]);
          },
        },
        view(view) {
          const update = () => {
            const node = document.getSelection()?.anchorNode;
            const mark = !view.hasFocus() && !(node && view.dom.contains(node)) && !view.state.selection.empty;
            if (mark !== key.getState(view.state)) view.dispatch(view.state.tr.setMeta(key, mark));
          };
          document.addEventListener('selectionchange', update);
          return { destroy: () => document.removeEventListener('selectionchange', update) };
        },
      }),
    ];
  },
});
