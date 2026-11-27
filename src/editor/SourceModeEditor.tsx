import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { Compartment, EditorState as CodeMirrorState } from '@codemirror/state';
import { EditorView as CodeMirrorView, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { findPlainTextMatches } from './search';
import type { FindResult } from './LivePreviewEditor';
import { scrollCodeMirrorPositionToRatio } from './scrollPosition';

export interface SourceSelectionInfo {
  line: number;
  column: number;
  selected: number;
  position: number;
}

export interface SourceModeHandle {
  focus: () => void;
  find: (query: string, caseSensitive: boolean, backwards?: boolean, wholeWord?: boolean, regex?: boolean) => FindResult;
  replace: (query: string, replacement: string, caseSensitive: boolean, wholeWord?: boolean, regex?: boolean) => FindResult;
  replaceAll: (query: string, replacement: string, caseSensitive: boolean, wholeWord?: boolean, regex?: boolean) => number;
  selectAll: () => void;
  revealSourceOffset: (offset: number, hint?: string) => void;
  scrollToSelection: () => void;
  getCursorOffset: () => number;
  getSelection: () => { from: number; to: number; empty: boolean };
  getText: () => string;
}

interface SourceModeEditorProps {
  tabId: string;
  text: string;
  readOnly: boolean;
  spellCheck: boolean;
  tabSize: number;
  active: boolean;
  initialCursor?: number | null;
  historyBaseText?: string | null;
  ariaLabel: string;
  onChange: (text: string) => void;
  onSelectionChange?: (selection: SourceSelectionInfo) => void;
}

export const SourceModeEditor = forwardRef<SourceModeHandle, SourceModeEditorProps>(function SourceModeEditor(props, ref) {
  const mountRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<CodeMirrorView | null>(null);
  const lastEmittedRef = useRef(props.text);
  const textRef = useRef(props.text);
  const externalSyncRef = useRef(false);
  const onChangeRef = useRef(props.onChange);
  const onSelectionChangeRef = useRef(props.onSelectionChange);
  const readOnlyCompartment = useRef(new Compartment());
  const attributesCompartment = useRef(new Compartment());
  const indentCompartment = useRef(new Compartment());
  const readOnlyRef = useRef(props.readOnly);
  const spellCheckRef = useRef(props.spellCheck);
  const createStateRef = useRef<(doc: string, selectionPosition?: number) => CodeMirrorState>(() => CodeMirrorState.create({ doc: '' }));
  const initialCursorRestoredRef = useRef(false);

  textRef.current = props.text;
  readOnlyRef.current = props.readOnly;
  spellCheckRef.current = props.spellCheck;
  onChangeRef.current = props.onChange;
  onSelectionChangeRef.current = props.onSelectionChange;

  const selectionInfo = (view: CodeMirrorView): SourceSelectionInfo => {
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    return {
      line: line.number,
      column: head - line.from + 1,
      selected: view.state.selection.main.to - view.state.selection.main.from,
      position: head
    };
  };

  useLayoutEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    lastEmittedRef.current = props.text;
    textRef.current = props.text;
    createStateRef.current = (doc, selectionPosition = 0) => CodeMirrorState.create({
      doc,
      selection: { anchor: Math.max(0, Math.min(selectionPosition, doc.length)) },
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        rectangularSelection(),
        highlightActiveLine(),
        indentOnInput(),
        bracketMatching(),
        syntaxHighlighting(defaultHighlightStyle),
        indentCompartment.current.of([
          indentUnit.of(' '.repeat(Math.max(1, props.tabSize))),
          CodeMirrorState.tabSize.of(Math.max(1, props.tabSize))
        ]),
        readOnlyCompartment.current.of(CodeMirrorState.readOnly.of(readOnlyRef.current)),
        attributesCompartment.current.of(CodeMirrorView.contentAttributes.of({ spellcheck: String(spellCheckRef.current) })),
        markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: true }),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        CodeMirrorView.lineWrapping,
        CodeMirrorView.updateListener.of((update) => {
          if (update.docChanged && !externalSyncRef.current) {
            const text = update.state.doc.toString();
            lastEmittedRef.current = text;
            textRef.current = text;
            onChangeRef.current(text);
          }
          if (update.docChanged || update.selectionSet) {
            onSelectionChangeRef.current?.(selectionInfo(update.view));
          }
        })
      ]
    });
    const historyBase = typeof props.historyBaseText === 'string' ? props.historyBaseText : props.text;
    const view = new CodeMirrorView({ state: createStateRef.current(historyBase, props.initialCursor ?? 0), parent: mount });
    if (historyBase !== props.text) {
      externalSyncRef.current = true;
      try {
        view.dispatch({
          changes: { from: 0, to: historyBase.length, insert: props.text },
          selection: { anchor: Math.min(props.initialCursor ?? 0, props.text.length) },
          scrollIntoView: true
        });
      } finally {
        externalSyncRef.current = false;
      }
    }
    viewRef.current = view;
    onSelectionChangeRef.current?.(selectionInfo(view));
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [props.tabId]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !props.active || props.initialCursor == null || initialCursorRestoredRef.current) return;
    initialCursorRestoredRef.current = true;
    const position = Math.max(0, Math.min(props.initialCursor, view.state.doc.length));
    if (view.state.selection.main.head === position) return;
    view.dispatch({ selection: { anchor: position }, scrollIntoView: true });
  }, [props.active, props.initialCursor]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !props.active || props.text === lastEmittedRef.current) return;
    externalSyncRef.current = true;
    try {
      const current = view.state.doc.toString();
      if (current !== props.text) {
        const position = Math.min(view.state.selection.main.head, props.text.length);
        view.dispatch({
          changes: { from: 0, to: current.length, insert: props.text },
          selection: { anchor: position },
          scrollIntoView: true
        });
      }
      lastEmittedRef.current = props.text;
      textRef.current = props.text;
      onSelectionChangeRef.current?.(selectionInfo(view));
    } finally {
      externalSyncRef.current = false;
    }
  }, [props.text, props.active]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        readOnlyCompartment.current.reconfigure(CodeMirrorState.readOnly.of(props.readOnly)),
        attributesCompartment.current.reconfigure(
          CodeMirrorView.contentAttributes.of({ spellcheck: String(props.spellCheck) })
        )
      ]
    });
  }, [props.readOnly, props.spellCheck]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const size = Math.max(1, props.tabSize);
    view.dispatch({
      effects: indentCompartment.current.reconfigure([
        indentUnit.of(' '.repeat(size)),
        CodeMirrorState.tabSize.of(size)
      ])
    });
  }, [props.tabSize]);

  useImperativeHandle(ref, () => {
    const find = (query: string, caseSensitive: boolean, backwards = false, wholeWord = false, regex = false): FindResult => {
      const view = viewRef.current;
      if (!view || !query) return { current: 0, total: 0 };
      const text = view.state.doc.toString();
      const matches = findPlainTextMatches(text, query, caseSensitive, wholeWord, regex);
      if (matches.length === 0) return { current: 0, total: 0 };
      const reference = backwards ? view.state.selection.main.from : view.state.selection.main.to;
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
      view.dispatch({
        selection: { anchor: target.from, head: target.to },
        effects: CodeMirrorView.scrollIntoView(target.from, { y: 'center' })
      });
      view.focus();
      return { current: index + 1, total: matches.length };
    };

    const replace = (query: string, replacement: string, caseSensitive: boolean, wholeWord = false, regex = false): FindResult => {
      const view = viewRef.current;
      if (!view || !query) return { current: 0, total: 0 };
      const selection = view.state.selection.main;
      const selected = view.state.sliceDoc(selection.from, selection.to);
      const equal = caseSensitive ? selected === query : selected.toLocaleLowerCase() === query.toLocaleLowerCase();
      if (!equal) {
        const result = find(query, caseSensitive, false, wholeWord, regex);
        if (result.total === 0) return result;
      }
      const currentView = viewRef.current;
      if (!currentView) return { current: 0, total: 0 };
      const currentSelection = currentView.state.selection.main;
      currentView.dispatch({ changes: { from: currentSelection.from, to: currentSelection.to, insert: replacement } });
      return find(query, caseSensitive, false, wholeWord, regex);
    };

    return {
      focus() {
        viewRef.current?.focus();
      },
      find,
      replace,
      replaceAll(query, replacement, caseSensitive, wholeWord = false, regex = false) {
        const view = viewRef.current;
        if (!view || !query) return 0;
        const matches = findPlainTextMatches(view.state.doc.toString(), query, caseSensitive, wholeWord, regex);
        if (matches.length === 0) return 0;
        view.dispatch({
          changes: matches.map((match) => ({ from: match.from, to: match.to, insert: replacement }))
        });
        return matches.length;
      },
      selectAll() {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
        view.focus();
      },
      revealSourceOffset(offset, _hint = '') {
        const view = viewRef.current;
        if (!view) return;
        const target = Math.max(0, Math.min(offset, view.state.doc.length));
        view.dispatch({ selection: { anchor: target } });
        view.focus();
        scrollCodeMirrorPositionToRatio(view, target, 0.3);
      },
      scrollToSelection() {
        const view = viewRef.current;
        if (!view) return;
        const head = view.state.selection.main.head;
        scrollCodeMirrorPositionToRatio(view, head, 0.3);
      },
      getCursorOffset() {
        return viewRef.current?.state.selection.main.head ?? 0;
      },
      getSelection() {
        const selection = viewRef.current?.state.selection.main;
        return selection
          ? { from: selection.from, to: selection.to, empty: selection.empty }
          : { from: 0, to: 0, empty: true };
      },
      getText() {
        return viewRef.current?.state.doc.toString() ?? textRef.current;
      }
    };
  }, []);

  return <div className="source-mode-host" ref={mountRef} />;
});





