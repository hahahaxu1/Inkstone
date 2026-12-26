import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { Fragment } from 'prosemirror-model';
import type { Node as PMNode } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import type { Command, Transaction } from 'prosemirror-state';
import { TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import type { NodeViewConstructor } from 'prosemirror-view';
import { redo, undo } from 'prosemirror-history';
import { parseMarkdown, serializeMarkdownWithBlocks } from './markdown';
import type { SourceBlock } from './markdown';
import { createNodeViews } from './nodeViews';
import type { NodeViewLabels, NodeViewServices } from './nodeViews';
import { findDocumentMatches } from './search';
import { sourceNavigationTarget, sourceOffsetAtDocumentPosition } from './sourceNavigation';
import { scrollProseMirrorPositionToRatio } from './scrollPosition';
import type { TextMatch } from './search';
import { getSelectionSummary } from './selection';
import type { EditorSelectionSummary } from './selection';
import { appendParagraphAfterTrailingBlock } from './commands';
import { createEditorPlugins } from './setup';
import { nodeTypes } from './schema';
import type { Spellchecker } from './spellcheck';

export interface FindResult {
  current: number;
  total: number;
}

export interface LivePreviewHandle {
  focus: () => void;
  runCommand: (command: Command) => boolean;
  undo: () => boolean;
  redo: () => boolean;
  find: (query: string, caseSensitive: boolean, backwards?: boolean, wholeWord?: boolean, regex?: boolean) => FindResult;
  replace: (query: string, replacement: string, caseSensitive: boolean, wholeWord?: boolean, regex?: boolean) => FindResult;
  replaceAll: (query: string, replacement: string, caseSensitive: boolean, wholeWord?: boolean, regex?: boolean) => number;
  selectAll: () => void;
  replaceRange: (from: number, length: number, replacement: string) => void;
  refreshSpellcheck: () => void;
  updateImageSource: (source: string, nextSource: string) => boolean;
  removeImageSource: (source: string) => boolean;
  revealSourceOffset: (offset: number, hint?: string) => void;
  scrollToSelection: () => void;
  getSummary: () => EditorSelectionSummary | null;
  getSourceOffset: () => number;
  documentPositionForSourceOffset: (offset: number) => number | null;
  getPlainText: () => string;
  clearFind: () => void;
  insertImageSources: (sources: string[], position?: number) => void;
}

interface LivePreviewEditorProps {
  tabId: string;
  text: string;
  readOnly: boolean;
  placeholder: string;
  ariaLabel: string;
  focusMode: boolean;
  typewriterMode: boolean;
  spellCheck: boolean;
  autoPairBrackets?: boolean;
  smartPunctuation?: boolean;
  copyMode?: 'rich' | 'markdown' | 'plain';
  latexMathDelimiters?: boolean;
  spellchecker: Spellchecker | null;
  active: boolean;
  initialCursor?: number | null;
  labels: NodeViewLabels;
  notify: (message: string, kind?: 'info' | 'error') => void;
  resolveImageSource: (source: string) => Promise<string>;
  uploadImageSource: (source: string) => Promise<string>;
  copyImageSource: (source: string) => Promise<void>;
  replaceImageSource?: (source: string) => Promise<string | null>;
  openImageSource?: (source: string, reveal: boolean) => Promise<void>;
  deleteImageFile?: (source: string) => Promise<void>;
  onImageFiles: (files: File[], position: number) => void;
  onChange: (text: string) => void;
  onSelectionChange?: (summary: EditorSelectionSummary) => void;
  onEscape?: () => void;
}

export const LivePreviewEditor = forwardRef<LivePreviewHandle, LivePreviewEditorProps>(function LivePreviewEditor(
  props,
  ref
) {
  const mountRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const textRef = useRef(props.text);
  const lastEmittedRef = useRef(props.text);
  const sourceBlocksRef = useRef<SourceBlock[]>([]);
  const externalSyncRef = useRef(false);
  const focusModeRef = useRef(props.focusMode);
  const typewriterModeRef = useRef(props.typewriterMode);
  const onChangeRef = useRef(props.onChange);
  const onSelectionChangeRef = useRef(props.onSelectionChange);
  const onEscapeRef = useRef(props.onEscape);
  const notifyRef = useRef(props.notify);
  const labelsRef = useRef(props.labels);
  const readOnlyRef = useRef(props.readOnly);
  const spellCheckRef = useRef(props.spellCheck);
  const copyModeRef = useRef<'rich' | 'markdown' | 'plain'>(props.copyMode ?? 'rich');
  const matchesRef = useRef<TextMatch[]>([]);
  const onImageFilesRef = useRef(props.onImageFiles);
  const resolveImageSourceRef = useRef(props.resolveImageSource);
  const uploadImageSourceRef = useRef(props.uploadImageSource);
  const copyImageSourceRef = useRef(props.copyImageSource);
  const replaceImageSourceRef = useRef(props.replaceImageSource ?? (async () => null));
  const openImageSourceRef = useRef(props.openImageSource ?? (async () => undefined));
  const deleteImageFileRef = useRef(props.deleteImageFile ?? (async () => undefined));
  const spellcheckerRef = useRef(props.spellchecker);
  const initialCursorRestoredRef = useRef(false);

  textRef.current = props.text;
  focusModeRef.current = props.focusMode;
  typewriterModeRef.current = props.typewriterMode;
  onChangeRef.current = props.onChange;
  onSelectionChangeRef.current = props.onSelectionChange;
  onEscapeRef.current = props.onEscape;
  notifyRef.current = props.notify;
  labelsRef.current = props.labels;
  readOnlyRef.current = props.readOnly;
  spellCheckRef.current = props.spellCheck;
  copyModeRef.current = props.copyMode ?? 'rich';
  onImageFilesRef.current = props.onImageFiles;
  resolveImageSourceRef.current = props.resolveImageSource;
  uploadImageSourceRef.current = props.uploadImageSource;
  copyImageSourceRef.current = props.copyImageSource;
  replaceImageSourceRef.current = props.replaceImageSource ?? (async () => null);
  openImageSourceRef.current = props.openImageSource ?? (async () => undefined);
  deleteImageFileRef.current = props.deleteImageFile ?? (async () => undefined);
  spellcheckerRef.current = props.spellchecker;

  const servicesRef = useRef<NodeViewServices>({
    labels: props.labels,
    notify: props.notify,
    resolveImageSource: (source) => resolveImageSourceRef.current(source),
    uploadImage: (source) => uploadImageSourceRef.current(source),
    copyImage: (source) => copyImageSourceRef.current(source),
    replaceImage: (source) => replaceImageSourceRef.current(source),
    openImage: (source, reveal) => openImageSourceRef.current(source, reveal),
    deleteImageFile: (source) => deleteImageFileRef.current(source),
    centerCodeBlock: (position) => {
      const view = viewRef.current;
      if (!view || !typewriterModeRef.current) return;
      scrollProseMirrorPositionToRatio(view, position + 1, 0.46);
    }
  });
  servicesRef.current.labels = props.labels;
  servicesRef.current.notify = (message, kind) => notifyRef.current(message, kind);
  servicesRef.current.resolveImageSource = (source) => resolveImageSourceRef.current(source);
  servicesRef.current.uploadImage = (source) => uploadImageSourceRef.current(source);
  servicesRef.current.copyImage = (source) => copyImageSourceRef.current(source);
  servicesRef.current.replaceImage = (source) => replaceImageSourceRef.current(source);
  servicesRef.current.openImage = (source, reveal) => openImageSourceRef.current(source, reveal);
  servicesRef.current.deleteImageFile = (source) => deleteImageFileRef.current(source);

  const emitSelection = (state: EditorState) => {
    onSelectionChangeRef.current?.(getSelectionSummary(state));
  };

  const emitDocument = (view: EditorView) => {
    if (externalSyncRef.current) return;
    try {
      const result = serializeMarkdownWithBlocks(view.state.doc, sourceBlocksRef.current);
      sourceBlocksRef.current = result.blocks;
      lastEmittedRef.current = result.text;
      textRef.current = result.text;
      matchesRef.current = [];
      onChangeRef.current(result.text);
      view.dom.dispatchEvent(new CustomEvent('inkstone:document-updated'));
    } catch (error) {
      console.error('Unable to serialize Inkstone document', error);
      notifyRef.current('Unable to serialize document', 'error');
    }
  };

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dom.setAttribute('spellcheck', String(props.spellCheck));
    view.dispatch(view.state.tr.setMeta('inkstone-spellcheck-refresh', true));
  }, [props.spellCheck, props.spellchecker]);
  useLayoutEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const parsed = parseMarkdown(textRef.current, { latexMathDelimiters: props.latexMathDelimiters });
    textRef.current = props.text;
    lastEmittedRef.current = props.text;
    sourceBlocksRef.current = parsed.blocks;
    matchesRef.current = [];
    const nodeViews = createNodeViews(servicesRef.current) as unknown as Record<string, NodeViewConstructor>;
    const initialCursor = Math.max(0, Math.min(props.initialCursor ?? 0, parsed.doc.content.size));
    const state = EditorState.create({
      doc: parsed.doc,
      selection: TextSelection.near(parsed.doc.resolve(initialCursor)),
      plugins: createEditorPlugins({
        placeholder: props.placeholder,
        focusMode: () => focusModeRef.current,
        typewriterMode: () => typewriterModeRef.current,
        spellCheck: spellCheckRef.current,
        copyMode: () => copyModeRef.current,
        autoPairBrackets: props.autoPairBrackets ?? true,
        smartPunctuation: props.smartPunctuation ?? true,
        latexMathDelimiters: props.latexMathDelimiters ?? true,
        spellchecker: () => spellcheckerRef.current,
        spellcheckEnabled: () => spellCheckRef.current,
        onEscape: () => onEscapeRef.current?.(),
        onImageFiles: (files, position) => onImageFilesRef.current(files, position)
      })
    });
    const view = new EditorView(mount, {
      state,
      nodeViews,
      attributes: {
        class: 'inkstone-prosemirror',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': props.ariaLabel,
        'aria-readonly': String(readOnlyRef.current)
      },
      editable: () => !readOnlyRef.current,
      dispatchTransaction(transaction: Transaction) {
        const current = viewRef.current;
        if (!current || (transaction.docChanged && readOnlyRef.current && !externalSyncRef.current)) return;
        const nextState = current.state.apply(transaction);
        current.updateState(nextState);
        if (transaction.docChanged) emitDocument(current);
        if (transaction.docChanged || transaction.selectionSet) emitSelection(nextState);
      }
    });
    view.setProps({ editable: () => !readOnlyRef.current });
    view.dom.setAttribute('spellcheck', String(spellCheckRef.current));
    viewRef.current = view;
    emitSelection(state);
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [props.tabId]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !props.active || props.initialCursor == null || initialCursorRestoredRef.current) return;
    initialCursorRestoredRef.current = true;
    const position = Math.max(0, Math.min(props.initialCursor, view.state.doc.content.size));
    if (view.state.selection.from === position) return;
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(position))).scrollIntoView());
  }, [props.active, props.initialCursor]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !props.active) return;
    if (props.text === lastEmittedRef.current) return;
    const parsed = parseMarkdown(props.text, { latexMathDelimiters: props.latexMathDelimiters });
    sourceBlocksRef.current = parsed.blocks;
    lastEmittedRef.current = props.text;
    textRef.current = props.text;
    const selection = Math.max(0, Math.min(view.state.selection.head, parsed.doc.content.size));
    externalSyncRef.current = true;
    try {
      const transaction = view.state.tr.replaceWith(0, view.state.doc.content.size, parsed.doc.content);
      transaction
        .setSelection(TextSelection.near(transaction.doc.resolve(selection)))
        .setMeta('addToHistory', true)
        .scrollIntoView();
      view.dispatch(transaction);
      emitSelection(view.state);
    } finally {
      externalSyncRef.current = false;
    }
  }, [props.text, props.active]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch(view.state.tr.setMeta('addToHistory', false));
  }, [props.focusMode, props.typewriterMode]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.setProps({ editable: () => !props.readOnly });
    view.dom.setAttribute('spellcheck', String(props.spellCheck));
    view.dom.setAttribute('aria-readonly', String(props.readOnly));
    view.dom.dispatchEvent(new CustomEvent('inkstone:readonly-changed'));
  }, [props.readOnly, props.spellCheck]);

  useImperativeHandle(ref, () => {
    const find = (query: string, caseSensitive: boolean, backwards = false, wholeWord = false, regex = false): FindResult => {
      const view = viewRef.current;
      if (!view || !query) return { current: 0, total: 0 };
      const matches = findDocumentMatches(view.state, query, caseSensitive, wholeWord, regex);
      if (matches.length === 0) return { current: 0, total: 0 };
      const reference = backwards ? view.state.selection.from : view.state.selection.to;
      let index = -1;
      if (backwards) {
        for (let i = matches.length - 1; i >= 0; i -= 1) {
          if (matches[i].to <= reference) {
            index = i;
            break;
          }
        }
      } else {
        index = matches.findIndex((match) => match.from >= reference);
      }
      if (index < 0) index = backwards ? matches.length - 1 : 0;
      const target = matches[index];
      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, target.from, target.to)).scrollIntoView()
      );
      view.focus();
      matchesRef.current = matches;
      return { current: index + 1, total: matches.length };
    };

    const replace = (query: string, replacementText: string, caseSensitive: boolean, wholeWord = false, regex = false): FindResult => {
      const view = viewRef.current;
      if (!view || !query) return { current: 0, total: 0 };
      const selected = view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, '\n', '\n');
      const equal = caseSensitive ? selected === query : selected.toLocaleLowerCase() === query.toLocaleLowerCase();
      if (!equal) {
        const result = find(query, caseSensitive, false, wholeWord, regex);
        if (result.total === 0) return result;
      }
      const currentView = viewRef.current;
      if (!currentView) return { current: 0, total: 0 };
      currentView.dispatch(
        currentView.state.tr.insertText(
          replacementText,
          currentView.state.selection.from,
          currentView.state.selection.to
        )
      );
      return find(query, caseSensitive, false, wholeWord, regex);
    };

    return {
      focus() {
        viewRef.current?.focus();
      },
      runCommand(command) {
        const view = viewRef.current;
        if (!view) return false;
        const applied = command(view.state, view.dispatch, view);
        if (applied) view.focus();
        return applied;
      },
      undo() {
        const view = viewRef.current;
        if (!view) return false;
        const applied = undo(view.state, view.dispatch);
        if (applied) view.focus();
        return applied;
      },
      redo() {
        const view = viewRef.current;
        if (!view) return false;
        const applied = redo(view.state, view.dispatch);
        if (applied) view.focus();
        return applied;
      },
      find,
      replace,
      replaceAll(query, replacementText, caseSensitive, wholeWord = false, regex = false) {
        const view = viewRef.current;
        if (!view || !query) return 0;
        const matches = findDocumentMatches(view.state, query, caseSensitive, wholeWord, regex);
        if (matches.length === 0) return 0;
        let transaction = view.state.tr;
        for (const match of [...matches].reverse()) {
          transaction = transaction.insertText(replacementText, match.from, match.to);
        }
        view.dispatch(transaction);
        return matches.length;
      },
      selectAll() {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch(
          view.state.tr.setSelection(TextSelection.create(view.state.doc, 0, view.state.doc.content.size))
        );
        view.focus();
      },
      replaceRange(from, length, replacement) {
        const view = viewRef.current;
        if (!view) return;
        const start = Math.max(0, Math.min(from, view.state.doc.content.size));
        const end = Math.max(start, Math.min(start + Math.max(0, length), view.state.doc.content.size));
        view.dispatch(view.state.tr.insertText(replacement, start, end));
        view.focus();
      },
      refreshSpellcheck() {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch(view.state.tr.setMeta('inkstone-spellcheck-refresh', true));
      },
      updateImageSource(source, nextSource) {
        const view = viewRef.current;
        if (!view) return false;
        let targetPosition = -1;
        let targetNode: PMNode | null = null;
        view.state.doc.descendants((node, position) => {
          if (node.type === nodeTypes.image && String(node.attrs.src ?? '') === source) {
            targetPosition = position;
            targetNode = node;
            return false;
          }
          return true;
        });
        if (!targetNode || targetPosition < 0) return false;
        view.dispatch(view.state.tr.setNodeMarkup(targetPosition, undefined, { ...(targetNode as PMNode).attrs, src: nextSource }));
        view.focus();
        return true;
      },
      removeImageSource(source) {
        const view = viewRef.current;
        if (!view) return false;
        let targetPosition = -1;
        let targetSize = 0;
        view.state.doc.descendants((node, position) => {
          if (node.type === nodeTypes.image && String(node.attrs.src ?? '') === source) {
            targetPosition = position;
            targetSize = node.nodeSize;
            return false;
          }
          return true;
        });
        if (targetPosition < 0) return false;
        view.dispatch(view.state.tr.delete(targetPosition, targetPosition + targetSize));
        view.focus();
        return true;
      },
      revealSourceOffset(offset, hint = '') {
        const view = viewRef.current;
        if (!view) return;
        const target = sourceNavigationTarget(
          view.state.doc,
          textRef.current,
          sourceBlocksRef.current,
          offset,
          hint
        );
        if (!target) return;
        const selection = target.from === target.to
          ? TextSelection.near(view.state.doc.resolve(target.from))
          : TextSelection.create(view.state.doc, target.from, target.to);
        view.dispatch(view.state.tr.setSelection(selection));
        view.focus();
        scrollProseMirrorPositionToRatio(view, target.from, 0.3);
      },
      scrollToSelection() {
        const view = viewRef.current;
        if (!view) return;
        const position = view.state.selection.head;
        scrollProseMirrorPositionToRatio(view, position, 0.3);
      },
      getSummary() {
        return viewRef.current ? getSelectionSummary(viewRef.current.state) : null;
      },
      getSourceOffset() {
        const view = viewRef.current;
        return view
          ? sourceOffsetAtDocumentPosition(view.state.doc, textRef.current, sourceBlocksRef.current, view.state.selection.head)
          : 0;
      },
      documentPositionForSourceOffset(offset) {
        const view = viewRef.current;
        if (!view) return null;
        const target = sourceNavigationTarget(
          view.state.doc,
          textRef.current,
          sourceBlocksRef.current,
          offset
        );
        return target?.from ?? null;
      },
      getPlainText() {
        const view = viewRef.current;
        return view ? view.state.doc.textBetween(0, view.state.doc.content.size, '\n', '\n') : '';
      },
      clearFind() {
        matchesRef.current = [];
      },
      insertImageSources(sources, position) {
        const view = viewRef.current;
        if (!view || sources.length === 0) return;
        const images = sources.map((source) => nodeTypes.image.create({ src: source, alt: '', title: null, width: null }));
        const targetPosition = Math.max(0, Math.min(position ?? view.state.selection.from, view.state.doc.content.size));
        const resolved = view.state.doc.resolve(targetPosition);
        let transaction = view.state.tr;
        if (resolved.parent.inlineContent) {
          transaction = transaction.insert(targetPosition, Fragment.fromArray(images));
        } else {
          const paragraph = nodeTypes.paragraph.create(null, images);
          transaction = transaction.insert(targetPosition, paragraph);
        }
        view.dispatch(transaction.scrollIntoView());
        view.focus();
      }
    };
  }, []);

  return (
    <div
      className={`live-preview-host ${props.readOnly ? 'is-readonly' : ''}`}
      ref={mountRef}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        const view = viewRef.current;
        if (!view) return;
        event.preventDefault();
        if (readOnlyRef.current) {
          view.focus();
          return;
        }
        const doc = view.state.doc;
        const editorRect = view.dom.getBoundingClientRect();
        const startPosition = Math.min(1, doc.content.size);
        const isEmpty = doc.textContent.trim().length === 0;
        let position = startPosition;
        if (!isEmpty && event.clientY >= editorRect.bottom) {
          const trailing = appendParagraphAfterTrailingBlock(view.state);
          if (trailing) {
            view.dispatch(trailing.scrollIntoView());
            view.focus();
            return;
          }
          position = doc.content.size;
        } else if (!isEmpty && event.clientY > editorRect.top) {
          position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? doc.content.size;
        }
        const bounded = Math.max(0, Math.min(position, doc.content.size));
        view.dispatch(view.state.tr.setSelection(TextSelection.near(doc.resolve(bounded))));
        view.focus();
      }}
    />
  );
});

















