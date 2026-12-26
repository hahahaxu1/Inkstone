import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { history } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { DOMSerializer, Slice } from 'prosemirror-model';
import type { Node as PMNode } from 'prosemirror-model';
import { NodeSelection, Plugin, TextSelection } from 'prosemirror-state';
import type { EditorState, Transaction } from 'prosemirror-state';
import { columnResizing, goToNextCell, tableEditing } from 'prosemirror-tables';
import { Decoration, DecorationSet } from 'prosemirror-view';
import type { EditorView } from 'prosemirror-view';
import { baseKeymapPlugin, inkstoneInputRules, inkstoneKeymap } from './commands';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { nodeTypes } from './schema';
import { createSpellcheckerPlugin } from './spellcheck';
import type { Spellchecker } from './spellcheck';

export interface EditorSetupOptions {
  placeholder: string;
  focusMode: boolean | (() => boolean);
  typewriterMode: boolean | (() => boolean);
  spellCheck: boolean;
  autoPairBrackets?: boolean;
  smartPunctuation?: boolean;
  latexMathDelimiters?: boolean;
  copyMode?: () => 'rich' | 'markdown' | 'plain';
  spellchecker?: () => Spellchecker | null;
  spellcheckEnabled?: () => boolean;
  onImageFiles?: (files: File[], position: number) => void;
  onEscape?: () => void;
}

function topLevelBlockRange(state: EditorState): { from: number; to: number } | null {
  const selection = state.selection;
  if (selection instanceof NodeSelection) {
    return { from: selection.from, to: selection.to };
  }
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth - 1).type === state.schema.nodes.doc) {
      return { from: $from.before(depth), to: $from.after(depth) };
    }
  }
  return null;
}

function placeholderPlugin(text: string): Plugin {
  return new Plugin({
    props: {
      decorations(state) {
        const first = state.doc.firstChild;
        if (!first || state.doc.textContent.trim().length > 0) return null;
        const isEmptyParagraph = first.type === state.schema.nodes.paragraph && first.content.size === 0;
        if (!isEmptyParagraph) return null;
        return DecorationSet.create(state.doc, [
          Decoration.node(0, Math.min(first.nodeSize, state.doc.content.size), {
            class: 'pm-placeholder-block',
            'data-placeholder': text
          })
        ]);
      }
    }
  });
}

function focusPlugin(enabled: () => boolean): Plugin {
  return new Plugin({
    props: {
      decorations(state) {
        if (!enabled()) return null;
        const range = topLevelBlockRange(state);
        if (!range) return null;
        return DecorationSet.create(state.doc, [
          Decoration.node(range.from, range.to, { class: 'pm-focus-block' })
        ]);
      }
    }
  });
}

function autoPairPlugin(enabled: () => boolean): Plugin {
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
  const closers = new Set(Object.values(pairs));
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        if (!enabled() || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return false;
        const key = event.key;
        const pair = pairs[key];
        const { from, to, empty } = view.state.selection;
        if (!empty) return false;
        const next = view.state.doc.textBetween(from, Math.min(from + 1, view.state.doc.content.size), '\0', '\0');
        if ((pair || closers.has(key)) && next === key) {
          event.preventDefault();
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from + 1)));
          return true;
        }
        if (!pair) return false;
        if ((key === '"' || key === "'") && from > 0) {
          const previous = view.state.doc.textBetween(from - 1, from, '\0', '\0');
          if (/[\p{L}\p{N}]/u.test(previous)) return false;
        }
        event.preventDefault();
        const transaction = view.state.tr.insertText(key + pair, from, to);
        transaction.setSelection(TextSelection.create(transaction.doc, from + 1));
        view.dispatch(transaction);
        return true;
      }
    }
  });
}
function typewriterPlugin(enabled: () => boolean): Plugin {
  return new Plugin({
    view(view) {
      let frame = 0;
      const centerSelection = () => {
        if (!view.hasFocus() || !view.state.selection.empty) return;
        const head = view.state.selection.head;
        const scroller = view.dom.closest('.editor-scroll') as HTMLElement | null;
        if (!scroller) return;
        const coordinates = view.coordsAtPos(head);
        const scrollerRect = scroller.getBoundingClientRect();
        const targetY = scrollerRect.top + scrollerRect.height * 0.46;
        const delta = coordinates.top - targetY;
        if (Math.abs(delta) > 2) scroller.scrollTop += delta;
      };
      return {
        update(nextView, previousState) {
          if (!enabled()) return;
          if (
            nextView.state.selection.eq(previousState.selection) &&
            nextView.state.doc.eq(previousState.doc)
          ) return;
          window.cancelAnimationFrame(frame);
          frame = window.requestAnimationFrame(centerSelection);
        },
        destroy() {
          window.cancelAnimationFrame(frame);
        }
      };
    }
  });
}

function escapeRtf(text: string): string {
  return text
    .replaceAll('\\', '\\\\')
    .replaceAll('{', '\\{')
    .replaceAll('}', '\\}')
    .replace(/\r?\n/g, '\\par ');
}

function selectionMarkdown(state: EditorState): string {
  const slice = state.selection.content();
  const children = Array.from({ length: slice.content.childCount }, (_, index) => slice.content.child(index));
  if (children.length === 0) return '';
  const document = children.every((node) => node.isBlock)
    ? nodeTypes.doc.create(null, children)
    : nodeTypes.doc.create(null, nodeTypes.paragraph.create(null, slice.content));
  return serializeMarkdown(document).trim();
}

function copySelection(view: EditorView, event: ClipboardEvent, cut: boolean, mode: 'rich' | 'markdown' | 'plain'): boolean {
  if (view.state.selection.empty || !event.clipboardData) return false;
  const selection = view.state.selection;
  const plainText = view.state.doc.textBetween(selection.from, selection.to, '\n', '\n');
  const htmlHost = document.createElement('div');
  htmlHost.appendChild(DOMSerializer.fromSchema(view.state.schema).serializeFragment(selection.content().content));
  const markdown = selectionMarkdown(view.state);
  if (mode === 'rich') {
    event.clipboardData.setData('text/plain', plainText);
    event.clipboardData.setData('text/html', htmlHost.innerHTML);
    event.clipboardData.setData('text/markdown', markdown);
    event.clipboardData.setData(
      'text/rtf',
      `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Segoe UI;}}\\fs22 ${escapeRtf(plainText)}}`
    );
  } else if (mode === 'markdown') {
    event.clipboardData.setData('text/plain', markdown);
    event.clipboardData.setData('text/markdown', markdown);
  } else {
    event.clipboardData.setData('text/plain', plainText);
  }
  if (cut) view.dispatch(view.state.tr.deleteSelection().scrollIntoView());
  event.preventDefault();
  return true;
}

function clipboardPlugin(mode: () => 'rich' | 'markdown' | 'plain'): Plugin {
  return new Plugin({
    props: {
      handleDOMEvents: {
        copy(view, event) {
          return copySelection(view, event as ClipboardEvent, false, mode());
        },
        cut(view, event) {
          return copySelection(view, event as ClipboardEvent, true, mode());
        }
      }
    }
  });
}
function markdownPasteSlice(text: string, latexMathDelimiters: boolean): Slice | null {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (!normalized.trim()) return null;
  try {
    const parsed = parseMarkdown(normalized, { latexMathDelimiters });
    if (parsed.doc.content.size === 0) return null;
    return Slice.maxOpen(parsed.doc.content);
  } catch {
    return null;
  }
}

function inputInteractionPlugin(options: EditorSetupOptions): Plugin {
  const imageFiles = (event: ClipboardEvent | DragEvent) => {
    const data = 'clipboardData' in event ? event.clipboardData : event.dataTransfer;
    const files = Array.from(data?.files ?? []).filter((file) => file.type.startsWith('image/'));
    return files;
  };

  return new Plugin({
    props: {
      attributes: {
        spellcheck: String(options.spellCheck),
        autocorrect: 'on',
        autocomplete: 'off',
        'data-gramm': 'false'
      },
      clipboardTextParser(text, _context, plain) {
        // ProseMirror treats a falsy parser result as "use the default plain-text paste".
        if (plain) return null as unknown as Slice;
        return markdownPasteSlice(text, options.latexMathDelimiters ?? true) as Slice;
      },
      handlePaste(view, event) {
        const files = imageFiles(event);
        if (files.length === 0 || !options.onImageFiles) return false;
        event.preventDefault();
        options.onImageFiles(files, view.state.selection.from);
        return true;
      },
      handleDrop(view, event) {
        const files = imageFiles(event);
        if (files.length === 0 || !options.onImageFiles) return false;
        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.from;
        options.onImageFiles(files, position);
        return true;
      },
      handleKeyDown(_view, event) {
        if (event.key === 'Escape' && options.onEscape) {
          options.onEscape();
          return true;
        }
        return false;
      }
    }
  });
}

export function createEditorPlugins(options: EditorSetupOptions): Plugin[] {
  const plugins: Plugin[] = [
    history(),
    columnResizing({ cellMinWidth: 88, defaultCellMinWidth: 120, handleWidth: 6 }),
    tableEditing(),
    clipboardPlugin(options.copyMode ?? (() => 'rich')),
    createSpellcheckerPlugin(() => options.spellcheckEnabled?.() ?? options.spellCheck, () => options.spellchecker?.() ?? null),
    inputInteractionPlugin(options),
    placeholderPlugin(options.placeholder),
    autoPairPlugin(() => options.autoPairBrackets ?? true),
    inkstoneInputRules(options.smartPunctuation ?? true),
    keymap({ Tab: goToNextCell(1), 'Shift-Tab': goToNextCell(-1) }),
    inkstoneKeymap(),
    baseKeymapPlugin,
    dropCursor({ color: 'var(--accent)', width: 2 }),
    gapCursor()
  ];
  plugins.push(focusPlugin(() => typeof options.focusMode === "function" ? options.focusMode() : options.focusMode));
  plugins.push(typewriterPlugin(() => typeof options.typewriterMode === "function" ? options.typewriterMode() : options.typewriterMode));
  return plugins;
}

export function replaceDocument(view: EditorView, doc: PMNode, addToHistory = false): void {
  const transaction = view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content);
  if (!addToHistory) transaction.setMeta('addToHistory', false);
  view.dispatch(transaction);
}

export function dispatchTransaction(view: EditorView, transaction: Transaction): void {
  view.dispatch(transaction);
}










