import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { Command } from 'prosemirror-state';
import { setBlockType } from 'prosemirror-commands';
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  setCellAttr
} from 'prosemirror-tables';
import {
  clearFormatting,
  insertCodeBlock,
  insertDiagramBlock,
  insertFootnote,
  insertToc,
  insertHorizontalRule,
  insertLink,
  insertMathBlock,
  insertTable,
  setHeading,
  toggleBlockquote,
  toggleBold,
  toggleBulletList,
  toggleHighlight,
  toggleInlineCode,
  toggleItalic,
  toggleOrderedList,
  toggleStrike,
  toggleSubscript,
  toggleSuperscript,
  toggleTaskList,
  toggleUnderline
} from '../editor/commands';
import { nodeTypes } from '../editor/schema';
import { sourceOffsetAtLineColumn } from '../editor/sourceNavigation';
import { createSpellchecker, shouldCreateSpellchecker } from '../editor/spellcheck';
import type { Spellchecker } from '../editor/spellcheck';
import { translate, MessageKey } from '../lib/i18n';
import { api } from '../lib/tauri';
import { countCharacters, useActiveTab, useAppStore } from '../store/appStore';
import type { EditorAccessMode, EditorMode } from '../lib/types';
import { resolveImageStorageRule } from '../lib/imageRules';
import { LivePreviewEditor } from '../editor/LivePreviewEditor';
import type { FindResult, LivePreviewHandle } from '../editor/LivePreviewEditor';
import type * as SourceEditorModule from '../editor/SourceModeEditor';
import type { SourceModeHandle, SourceSelectionInfo } from '../editor/SourceModeEditor';
import type { EditorSelectionSummary } from '../editor/selection';
import type { NodeViewLabels } from '../editor/nodeViews';
import { EDITOR_COMMAND_EVENT, INSERT_IMAGE_PATHS_EVENT } from '../editor/actions';
import type { EditorAction, EditorCommandId } from '../editor/actions';
import { EditorToolbar } from './EditorToolbar';
import { FindReplaceBar } from './FindReplaceBar';
import { Icon } from './Icon';
import { useContextMenu } from './ContextMenu';
import type { ContextMenuEntry } from './ContextMenu';

const emptyFindResult: FindResult = { current: 0, total: 0 };

export function EditorPane() {
  const settings = useAppStore((state) => state.settings);
  const activeTab = useActiveTab();
  const updateActiveText = useAppStore((state) => state.updateActiveText);
  const updateActiveViewState = useAppStore((state) => state.updateActiveViewState);
  const createTab = useAppStore((state) => state.createTab);
  const openDocument = useAppStore((state) => state.openDocument);
  const saveActive = useAppStore((state) => state.saveActive);
  const snapshotActive = useAppStore((state) => state.snapshotActive);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const notify = useAppStore((state) => state.notify);
  const editorMode = useAppStore((state) => state.editorMode);
  const setEditorMode = useAppStore((state) => state.setEditorMode);
  const editorAccessMode = useAppStore((state) => state.editorAccessMode);
  const setEditorAccessMode = useAppStore((state) => state.setEditorAccessMode);
  const focusMode = useAppStore((state) => state.focusMode);
  const typewriterMode = useAppStore((state) => state.typewriterMode);
  const toggleFocusMode = useAppStore((state) => state.toggleFocusMode);
  const toggleTypewriterMode = useAppStore((state) => state.toggleTypewriterMode);
  const liveRef = useRef<LivePreviewHandle>(null);
  const sourceRef = useRef<SourceModeHandle>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const restoringScrollRef = useRef(true);
  const scrollRestoreCancelledRef = useRef(false);
  const lastRestoredTabRef = useRef<string | null>(null);
  const modeScrollRef = useRef(new Map<string, Partial<Record<EditorMode, number>>>());
  const pendingSourceCursorRef = useRef<number | null>(null);
  const cursorRestoreTimerRef = useRef<number | null>(null);
  const liveEntryTextRef = useRef('');
  const sourceHistoryBaseRef = useRef<string | null>(null);
  const [selection, setSelection] = useState<EditorSelectionSummary | null>(null);
  const [sourceSelection, setSourceSelection] = useState<SourceSelectionInfo | null>(null);
  const [spellchecker, setSpellchecker] = useState<Spellchecker | null>(null);
  const { openContextMenu } = useContextMenu();
  const [findOpen, setFindOpen] = useState(false);
  const [replaceMode, setReplaceMode] = useState(false);
  const [sourceModule, setSourceModule] = useState<typeof SourceEditorModule | null>(null);
  const readOnlyMode = editorAccessMode === 'readonly';
  const effectiveReadOnly = Boolean(activeTab?.readOnly || readOnlyMode);
  const t = useCallback(
    (key: MessageKey, variables?: Record<string, string | number>) => translate(settings.language, key, variables),
    [settings.language]
  );

  const nodeLabels = useMemo<NodeViewLabels>(() => ({
    edit: t('editor.edit'),
    save: t('editor.save'),
    cancel: t('editor.cancel'),
    copy: t('editor.copy'),
    copied: t('editor.copied'),
    code: t('editor.codeBlock'),
    formula: t('editor.formula'),
    diagram: t('editor.diagram'),
    yaml: t('editor.yaml'),
    html: t('editor.html'),
    toc: t('editor.toc'),
    footnote: t('editor.footnote'),
    emptyDiagram: t('editor.emptyDiagram'),
    renderError: t('editor.renderError'),
    language: t('editor.language'),
    type: t('editor.type'),
    insert: t('editor.table'),
    upload: t('editor.uploadImage'),
    replaceImage: t('editor.replaceImage'),
    openImage: t('editor.openImage'),
    copyImagePath: t('editor.copyImagePath'),
    removeImage: t('editor.removeImage')
  }), [t]);

  const shouldLoadSpellchecker = Boolean(
    settings.spellCheck
    && activeTab?.text
    && shouldCreateSpellchecker(activeTab.text, settings.spellLanguage)
  );
  useEffect(() => {
    if (!shouldLoadSpellchecker) {
      setSpellchecker(null);
      return;
    }
    let cancelled = false;
    void createSpellchecker(settings.spellLanguage, settings.spellUserDictionaries)
      .then((checker) => { if (!cancelled) setSpellchecker(checker); })
      .catch((error) => console.warn('Unable to load Hunspell dictionary', error));
    return () => { cancelled = true; };
  }, [shouldLoadSpellchecker, settings.spellLanguage, settings.spellUserDictionaries]);
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !activeTab) return;
    if (lastRestoredTabRef.current !== activeTab.id) {
      lastRestoredTabRef.current = activeTab.id;
      scrollRestoreCancelledRef.current = false;
    }
    if (scrollRestoreCancelledRef.current) {
      restoringScrollRef.current = false;
      return;
    }

    restoringScrollRef.current = true;
    const remembered = modeScrollRef.current.get(activeTab.id)?.[editorMode];
    const target = Math.max(0, remembered ?? activeTab.viewState.scrollTop);
    let retry = 0;
    let settle = 0;

    const applyRestoredScroll = () => {
      if (scrollRestoreCancelledRef.current) return;
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      if (maxScroll <= 0) return;
      const next = Math.min(target, maxScroll);
      if (Math.abs(scroller.scrollTop - next) > 1) scroller.scrollTop = next;
    };

    const stopTimers = () => {
      window.clearInterval(retry);
      window.clearTimeout(settle);
    };
    const releaseRestoration = () => {
      scrollRestoreCancelledRef.current = true;
      restoringScrollRef.current = false;
      stopTimers();
    };

    let nestedFrame = 0;
    const frame = window.requestAnimationFrame(() => {
      nestedFrame = window.requestAnimationFrame(applyRestoredScroll);
    });
    retry = window.setInterval(applyRestoredScroll, 120);
    settle = window.setTimeout(() => {
      applyRestoredScroll();
      restoringScrollRef.current = false;
      window.clearInterval(retry);
    }, 2400);

    window.addEventListener('pointerdown', releaseRestoration, { capture: true, once: true });
    window.addEventListener('wheel', releaseRestoration, { capture: true, once: true, passive: true });
    window.addEventListener('touchstart', releaseRestoration, { capture: true, once: true, passive: true });
    window.addEventListener('keydown', releaseRestoration, { capture: true, once: true });
    return () => {
      window.cancelAnimationFrame(frame);
      if (nestedFrame) window.cancelAnimationFrame(nestedFrame);
      stopTimers();
      window.removeEventListener('pointerdown', releaseRestoration, true);
      window.removeEventListener('wheel', releaseRestoration, true);
      window.removeEventListener('touchstart', releaseRestoration, true);
      window.removeEventListener('keydown', releaseRestoration, true);
    };
  }, [activeTab?.id, activeTab?.viewState.scrollTop, editorMode]);

  useEffect(() => {
    liveEntryTextRef.current = activeTab?.text ?? '';
    sourceHistoryBaseRef.current = null;
  }, [activeTab?.id]);

  const characterCount = countCharacters(activeTab?.text ?? '');

  useEffect(() => {
    if (!settings.autoSave || !activeTab?.dirty) return;
    const timer = window.setTimeout(
      () => void saveActive(false),
      Math.max(10, settings.autoSaveIntervalSecs) * 1000
    );
    return () => window.clearTimeout(timer);
  }, [activeTab?.id, activeTab?.text, activeTab?.dirty, saveActive, settings.autoSave, settings.autoSaveIntervalSecs]);

  useEffect(() => {
    if (!activeTab?.dirty) return;
    const timer = window.setTimeout(
      () => void snapshotActive(false),
      Math.max(2, settings.recoveryIntervalSecs) * 1000
    );
    return () => window.clearTimeout(timer);
  }, [activeTab?.id, activeTab?.text, activeTab?.dirty, settings.recoveryIntervalSecs, snapshotActive]);

  useEffect(() => {
    if (editorMode !== 'source' || sourceModule) return;
    let active = true;
    void import('../editor/SourceModeEditor').then((module) => {
      if (active) setSourceModule(module);
    });
    return () => { active = false; };
  }, [editorMode, sourceModule]);

  useEffect(() => {
    if (editorMode !== 'source' || !sourceModule) return;
    const frame = window.requestAnimationFrame(() => sourceRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [editorMode, sourceModule]);

  useEffect(() => {
    setSelection(null);
    setSourceSelection(null);
    const frame = window.requestAnimationFrame(() => {
      if (editorMode === 'live') liveRef.current?.focus();
      else sourceRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab?.id, editorMode]);

  useEffect(() => () => {
    if (cursorRestoreTimerRef.current !== null) window.clearTimeout(cursorRestoreTimerRef.current);
  }, []);

  const switchMode = useCallback((mode: EditorMode) => {
    if (mode === editorMode) return;
    const state = useAppStore.getState();
    const activeId = state.activeTabId;
    const currentTab = state.tabs.find((tab) => tab.id === activeId);
    const currentText = currentTab?.text ?? '';
    if (activeId) {
      const positions = modeScrollRef.current.get(activeId) ?? {};
      positions[editorMode] = Math.max(0, scrollRef.current?.scrollTop ?? 0);
      modeScrollRef.current.set(activeId, positions);
    }
    if (editorMode === 'live' && mode === 'source') sourceHistoryBaseRef.current = liveEntryTextRef.current;
    if (editorMode === 'source' && mode === 'live') liveEntryTextRef.current = currentText;

    const sourceCursor = editorMode === 'live'
      ? liveRef.current?.getSourceOffset() ?? currentTab?.viewState.sourceCursor ?? null
      : sourceRef.current?.getCursorOffset() ?? currentTab?.viewState.sourceCursor ?? null;
    if (sourceCursor !== null) {
      const liveCursor = liveRef.current?.documentPositionForSourceOffset(sourceCursor) ?? currentTab?.viewState.liveCursor ?? null;
      pendingSourceCursorRef.current = sourceCursor;
      updateActiveViewState({
        sourceCursor,
        ...(liveCursor !== null ? { liveCursor } : {})
      });
    }

    setFindOpen(false);
    scrollRestoreCancelledRef.current = true;
    restoringScrollRef.current = false;
    setEditorMode(mode);

    const restoreCursor = (attempt = 0) => {
      const cursor = pendingSourceCursorRef.current;
      if (cursor === null) return;
      const handle = mode === 'live' ? liveRef.current : sourceRef.current;
      if (!handle) {
        if (attempt < 20) {
          cursorRestoreTimerRef.current = window.setTimeout(() => restoreCursor(attempt + 1), 50);
        }
        return;
      }
      pendingSourceCursorRef.current = null;
      handle.revealSourceOffset(cursor);
      window.requestAnimationFrame(() => handle.scrollToSelection());
    };
    window.requestAnimationFrame(() => restoreCursor());
  }, [editorMode, setEditorMode, updateActiveViewState]);

  const switchAccessMode = useCallback((mode: EditorAccessMode) => {
    if (mode === 'edit' && activeTab?.readOnly) {
      notify(t('editor.readOnly'), 'error');
      return;
    }
    setEditorAccessMode(mode);
    if (mode === 'readonly') setReplaceMode(false);
    window.requestAnimationFrame(() => {
      if (editorMode === 'live') liveRef.current?.focus();
      else sourceRef.current?.focus();
    });
  }, [activeTab?.readOnly, editorMode, notify, setEditorAccessMode, t]);

  const resolveImageSource = useCallback(async (source: string) => {
    const path = useAppStore.getState().tabs.find((tab) => tab.id === useAppStore.getState().activeTabId)?.path;
    if (!path) return source;
    return api.resolveImageAsset(source, path, useAppStore.getState().workspace?.root ?? null);
  }, []);

  const copyImageSource = useCallback(async (source: string) => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) throw new Error(t('editor.saveBeforeImage'));
    await api.copyImageToClipboard(source, tab.path, state.workspace?.root ?? null);
  }, [t]);
  const replaceImageSource = useCallback(async (_source: string) => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) throw new Error(t('editor.saveBeforeImage'));
    const rule = resolveImageStorageRule(tab.text, state.settings);
    const imported = await api.pickImageAssets(tab.path, state.workspace?.root ?? null, rule.storageMode, rule.customFolder);
    return imported[0]?.markdownPath ?? null;
  }, [t]);
  const openImageSource = useCallback(async (source: string, reveal: boolean) => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) throw new Error(t('editor.saveBeforeImage'));
    await api.openImageSource(source, tab.path, state.workspace?.root ?? null, reveal);
  }, [t]);

  const deleteImageFileSource = useCallback(async (source: string) => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) throw new Error(t('editor.saveBeforeImage'));
    await api.deleteImageFile(source, tab.path, state.workspace?.root ?? null);
  }, [t]);
  const uploadImageSource = useCallback(async (source: string) => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) throw new Error(t('editor.saveBeforeImage'));
    const adapter = state.settings.imageUploader;
    if (adapter === 'none') throw new Error(t('editor.uploaderDisabled'));
    if (adapter === 'custom') {
      const command = state.settings.customUploadCommand ?? '';
      if (!command.trim()) throw new Error(t('editor.uploaderDisabled'));
      if (!window.confirm(t('export.commandConfirm', { command }))) throw new Error(t('editor.uploadCancelled'));
    }
    const executable = adapter === 'picgo'
      ? state.settings.picgoPath
      : adapter === 'piclist'
        ? state.settings.piclistPath
        : null;
    const result = await api.uploadImage({
      source,
      documentPath: tab.path,
      workspaceRoot: state.workspace?.root ?? null,
      adapter,
      executable,
      customCommand: state.settings.customUploadCommand
    });
    return result.url;
  }, [t]);
  const importImageFiles = useCallback(async (files: File[], position: number) => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) {
      notify(t('editor.saveBeforeImage'), 'error');
      return;
    }
    const rule = resolveImageStorageRule(tab.text, state.settings);
    try {
      const bytes = await Promise.all(files.map(async (file) => ({
        name: file.name || `pasted-image.${file.type.split('/').at(-1) || 'png'}`,
        mimeType: file.type,
        data: Array.from(new Uint8Array(await file.arrayBuffer()))
      })));
      const imported = await api.importImageAssets({
        documentPath: tab.path,
        workspaceRoot: state.workspace?.root ?? null,
        storageMode: rule.storageMode,
        customFolder: rule.customFolder,
        files: bytes
      });
      liveRef.current?.insertImageSources(imported.map((image) => image.markdownPath), position);
      notify(t('editor.imagesInserted', { count: imported.length }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    }
  }, [notify, t]);
  const importImagePathAssets = useCallback(async (paths: string[]) => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) {
      notify(t('editor.saveBeforeImage'), 'error');
      return;
    }
    const rule = resolveImageStorageRule(tab.text, state.settings);
    try {
      const imported = await api.importImagePaths({
        documentPath: tab.path,
        workspaceRoot: state.workspace?.root ?? null,
        storageMode: rule.storageMode,
        customFolder: rule.customFolder,
        sources: paths
      });
      if (imported.length > 0) {
        liveRef.current?.insertImageSources(imported.map((image) => image.imported.markdownPath));
        notify(t('editor.imagesInserted', { count: imported.length }));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    }
  }, [notify, t]);
  const pickImages = useCallback(async () => {
    const state = useAppStore.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab?.path) {
      notify(t('editor.saveBeforeImage'), 'error');
      return;
    }
    const rule = resolveImageStorageRule(tab.text, state.settings);
    try {
      const imported = await api.pickImageAssets(tab.path, state.workspace?.root ?? null, rule.storageMode, rule.customFolder);
      if (imported.length > 0) {
        liveRef.current?.insertImageSources(imported.map((image) => image.markdownPath));
        notify(t('editor.imagesInserted', { count: imported.length }));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    }
  }, [notify, t]);
  const runLiveCommand = useCallback((command: Command) => {
    liveRef.current?.runCommand(command);
  }, []);

  const executeAction = useCallback((action: EditorAction) => {
    if (action === 'find') {
      setReplaceMode(false);
      setFindOpen(true);
      return;
    }
    if (action === 'replace') {
      if (effectiveReadOnly) {
        setReplaceMode(false);
        setFindOpen(true);
        notify(t('toast.readOnlyMode'), 'info');
        return;
      }
      setReplaceMode(true);
      setFindOpen(true);
      return;
    }
    if (effectiveReadOnly) {
      notify(t('toast.readOnlyMode'), 'info');
      return;
    }
    if (action === 'image') {
      void pickImages();
      return;
    }
    if (editorMode !== 'live') return;
    if (action === 'undo') {
      liveRef.current?.undo();
      return;
    }
    if (action === 'redo') {
      liveRef.current?.redo();
      return;
    }

    const commands: Partial<Record<EditorAction, Command>> = {
      bold: toggleBold,
      italic: toggleItalic,
      underline: toggleUnderline,
      strike: toggleStrike,
      code: toggleInlineCode,
      highlight: toggleHighlight,
      subscript: toggleSubscript,
      superscript: toggleSuperscript,
      clearFormatting,
      paragraph: setBlockType(nodeTypes.paragraph),
      heading1: setHeading(1),
      heading2: setHeading(2),
      heading3: setHeading(3),
      heading4: setHeading(4),
      heading5: setHeading(5),
      heading6: setHeading(6),
      quote: toggleBlockquote,
      bulletList: toggleBulletList,
      orderedList: toggleOrderedList,
      taskList: toggleTaskList,
      horizontalRule: insertHorizontalRule,
      codeBlock: insertCodeBlock,
      mathBlock: insertMathBlock,
      footnote: insertFootnote,
      toc: insertToc,
      diagramBlock: insertDiagramBlock('mermaid'),
      table: insertTable(3, 3),
      link: insertLink,
      tableRowBefore: addRowBefore,
      tableRowAfter: addRowAfter,
      tableColumnBefore: addColumnBefore,
      tableColumnAfter: addColumnAfter,
      tableDeleteRow: deleteRow,
      tableDeleteColumn: deleteColumn,
      tableDelete: deleteTable,
      tableAlignLeft: setCellAttr('alignment', 'left'),
      tableAlignCenter: setCellAttr('alignment', 'center'),
      tableAlignRight: setCellAttr('alignment', 'right')
    };
    const command = commands[action];
    if (command) runLiveCommand(command);
  }, [editorMode, effectiveReadOnly, notify, pickImages, runLiveCommand, t]);

  useEffect(() => {
    const onCommand = (event: Event) => {
      const command = (event as CustomEvent<EditorCommandId>).detail;
      if (command === 'focus') {
        toggleFocusMode();
        return;
      }
      if (command === 'typewriter') {
        toggleTypewriterMode();
        return;
      }
      if (command === 'toggleSource') {
        switchMode(editorMode === 'live' ? 'source' : 'live');
        return;
      }
      if (command === 'liveMode') {
        switchMode('live');
        return;
      }
      if (command === 'sourceMode') {
        switchMode('source');
        return;
      }
      if (command === 'editMode') {
        switchAccessMode('edit');
        return;
      }
      if (command === 'readOnlyMode') {
        switchAccessMode('readonly');
        return;
      }
      executeAction(command);
    };
    window.addEventListener(EDITOR_COMMAND_EVENT, onCommand);
    return () => window.removeEventListener(EDITOR_COMMAND_EVENT, onCommand);
  }, [editorMode, executeAction, switchAccessMode, switchMode, toggleFocusMode, toggleTypewriterMode]);

  useEffect(() => {
    const onInsertImagePaths = (event: Event) => {
      void importImagePathAssets((event as CustomEvent<string[]>).detail ?? []);
    };
    window.addEventListener(INSERT_IMAGE_PATHS_EVENT, onInsertImagePaths);
    return () => window.removeEventListener(INSERT_IMAGE_PATHS_EVENT, onInsertImagePaths);
  }, [importImagePathAssets]);

  useEffect(() => {
    const onReveal = (event: Event) => {
      const index = (event as CustomEvent<number>).detail;
      scrollRestoreCancelledRef.current = true;
      restoringScrollRef.current = false;
      if (editorMode === 'live') liveRef.current?.revealSourceOffset(index);
      else sourceRef.current?.revealSourceOffset(index);
    };
    window.addEventListener('inkstone:reveal-heading', onReveal);
    return () => window.removeEventListener('inkstone:reveal-heading', onReveal);
  }, [editorMode]);

  useEffect(() => {
    const onRevealSearch = (event: Event) => {
      const result = (event as CustomEvent<{ lineNumber: number; columnNumber: number; matchedText?: string }>).detail;
      scrollRestoreCancelledRef.current = true;
      restoringScrollRef.current = false;
      const state = useAppStore.getState();
      const source = state.tabs.find((tab) => tab.id === state.activeTabId)?.text ?? '';
      const offset = sourceOffsetAtLineColumn(source, result.lineNumber, result.columnNumber);
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        if (useAppStore.getState().editorMode === 'live') liveRef.current?.revealSourceOffset(offset, result.matchedText);
        else sourceRef.current?.revealSourceOffset(offset, result.matchedText);
      }));
    };
    window.addEventListener('inkstone:reveal-search-result', onRevealSearch);
    return () => window.removeEventListener('inkstone:reveal-search-result', onRevealSearch);
  }, []);

  useEffect(() => {
    if (!focusMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      toggleFocusMode();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, toggleFocusMode]);

  const findInActiveEditor = useCallback((query: string, caseSensitive: boolean, backwards: boolean, wholeWord: boolean, regex: boolean): FindResult => {
    if (editorMode === 'live') return liveRef.current?.find(query, caseSensitive, backwards, wholeWord, regex) ?? emptyFindResult;
    return sourceRef.current?.find(query, caseSensitive, backwards, wholeWord, regex) ?? emptyFindResult;
  }, [editorMode]);

  const replaceInActiveEditor = useCallback((query: string, replacement: string, caseSensitive: boolean, wholeWord: boolean, regex: boolean): FindResult => {
    if (effectiveReadOnly) {
      notify(t('toast.readOnlyMode'), 'info');
      return emptyFindResult;
    }
    if (editorMode === 'live') return liveRef.current?.replace(query, replacement, caseSensitive, wholeWord, regex) ?? emptyFindResult;
    return sourceRef.current?.replace(query, replacement, caseSensitive, wholeWord, regex) ?? emptyFindResult;
  }, [editorMode, effectiveReadOnly, notify, t]);

  const replaceAllInActiveEditor = useCallback((query: string, replacement: string, caseSensitive: boolean, wholeWord: boolean, regex: boolean): number => {
    if (effectiveReadOnly) {
      notify(t('toast.readOnlyMode'), 'info');
      return 0;
    }
    const count = editorMode === 'live'
      ? liveRef.current?.replaceAll(query, replacement, caseSensitive, wholeWord, regex) ?? 0
      : sourceRef.current?.replaceAll(query, replacement, caseSensitive, wholeWord, regex) ?? 0;
    if (count > 0) notify(t('editor.replaceCount', { count }));
    return count;
  }, [editorMode, effectiveReadOnly, notify, t]);

  const runEditCommand = (command: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'delete' | 'selectAll') => {
    if (editorMode === 'live') liveRef.current?.focus();
    else sourceRef.current?.focus();
    if (command === 'undo' && editorMode === 'live') {
      liveRef.current?.undo();
      return;
    }
    if (command === 'redo' && editorMode === 'live') {
      liveRef.current?.redo();
      return;
    }
    if (command === 'selectAll') {
      if (editorMode === 'live') liveRef.current?.selectAll();
      else sourceRef.current?.selectAll();
      return;
    }
    const applied = document.execCommand(command);
    if (!applied && command === 'paste') notify(t('context.pasteUnavailable'), 'error');
  };

  const openImageContextMenu = (event: ReactMouseEvent<HTMLElement>, imageNode: HTMLElement) => {
    const source = imageNode.dataset.imageSource ?? '';
    const canUpload = settings.imageUploader !== 'none';
    const copyPath = async () => {
      try {
        await navigator.clipboard.writeText(source);
        notify(t('editor.copied'));
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
      }
    };
    const replace = async () => {
      try {
        const replacement = await replaceImageSource(source);
        if (replacement) liveRef.current?.updateImageSource(source, replacement);
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
      }
    };
    const copyImage = async () => {
      try {
        await copyImageSource(source);
        notify(t('editor.copied'));
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
      }
    };
    const upload = async () => {
      try {
        const url = await uploadImageSource(source);
        if (url && !liveRef.current?.updateImageSource(source, url)) {
          notify(t('context.imageChanged'), 'error');
        }
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
      }
    };

    const items: ContextMenuEntry[] = [
      { type: 'item', id: 'image-open', label: t('editor.openImage'), icon: 'open', disabled: !source, onSelect: () => void openImageSource(source, false) },
      { type: 'item', id: 'image-replace', label: t('editor.replaceImage'), icon: 'image', disabled: !source || effectiveReadOnly, onSelect: replace },
      { type: 'item', id: 'image-copy', label: t('context.copyImage'), icon: 'save', disabled: !source, onSelect: copyImage },
      { type: 'item', id: 'image-copy-path', label: t('editor.copyImagePath'), icon: 'link', disabled: !source, onSelect: copyPath },
      { type: 'item', id: 'image-upload', label: t('editor.uploadImage'), icon: 'export', disabled: !source || effectiveReadOnly || !canUpload, onSelect: upload },
      ...(effectiveReadOnly ? [] : [
        { type: 'separator' as const },
        { type: 'item' as const, id: 'image-remove', label: t('context.removeImage'), icon: 'trash' as const, danger: true, onSelect: () => { liveRef.current?.removeImageSource(source); } }
      ])
    ];
    openContextMenu(event, { ariaLabel: t('context.imageMenu'), items });
  };

  const openLiveContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const imageNode = target.closest<HTMLElement>('.image-node');
    if (imageNode) {
      openImageContextMenu(event, imageNode);
      return;
    }

    const items: ContextMenuEntry[] = [];
    const spellTarget = target.closest<HTMLElement>('.spell-error');
    const word = spellTarget?.dataset.spellWord ?? '';
    const spellFrom = Number(spellTarget?.dataset.spellPos ?? -1);
    const spellLength = Number(spellTarget?.dataset.spellLen ?? 0);
    if (spellTarget && word && spellFrom >= 0 && spellLength > 0) {
      const suggestions = spellchecker?.suggest(word) ?? [];
      items.push({ type: 'label', label: t('context.spellSuggestions') });
      if (suggestions.length === 0) items.push({ type: 'label', label: t('context.noSuggestions') });
      for (const suggestion of suggestions) {
        items.push({
          type: 'item',
          id: `spell-${suggestion}`,
          label: suggestion,
          disabled: effectiveReadOnly,
          onSelect: () => liveRef.current?.replaceRange(spellFrom, spellLength, suggestion)
        });
      }
      items.push({
        type: 'item',
        id: 'spell-add-dictionary',
        label: t('context.addDictionary'),
        icon: 'check',
        disabled: !spellchecker,
        onSelect: () => {
          spellchecker?.add(word);
          liveRef.current?.refreshSpellcheck();
        }
      });
      items.push({ type: 'separator' });
    }

    const summary = liveRef.current?.getSummary() ?? selection;
    const hasSelection = Boolean(summary && !summary.empty);
    if (effectiveReadOnly) {
      items.push(
        { type: 'item', id: 'live-copy', label: t('command.copy'), icon: 'file', shortcut: 'Ctrl+C', disabled: !hasSelection, onSelect: () => runEditCommand('copy') },
        { type: 'item', id: 'live-select-all', label: t('command.selectAll'), icon: 'check', shortcut: 'Ctrl+A', onSelect: () => runEditCommand('selectAll') }
      );
    } else {
      const formatItems: ContextMenuEntry[] = [
        { type: 'item', id: 'live-bold', label: t('editor.bold'), icon: 'bold', shortcut: 'Ctrl+B', checked: Boolean(summary?.marks.strong), onSelect: () => executeAction('bold') },
        { type: 'item', id: 'live-italic', label: t('editor.italic'), icon: 'italic', shortcut: 'Ctrl+I', checked: Boolean(summary?.marks.em), onSelect: () => executeAction('italic') },
        { type: 'item', id: 'live-code', label: t('editor.code'), icon: 'code', shortcut: 'Ctrl+E', checked: Boolean(summary?.marks.code), onSelect: () => executeAction('code') },
        { type: 'item', id: 'live-link', label: t('editor.link'), icon: 'link', shortcut: 'Ctrl+K', checked: Boolean(summary?.linkHref), onSelect: () => executeAction('link') },
        { type: 'separator' },
        { type: 'item', id: 'live-quote', label: t('editor.quote'), icon: 'quote', shortcut: 'Ctrl+Shift+9', onSelect: () => executeAction('quote') },
        { type: 'item', id: 'live-bullet-list', label: t('editor.bulletList'), icon: 'bulletList', shortcut: 'Ctrl+Shift+8', onSelect: () => executeAction('bulletList') },
        { type: 'item', id: 'live-ordered-list', label: t('editor.orderedList'), icon: 'orderedList', shortcut: 'Ctrl+Shift+7', onSelect: () => executeAction('orderedList') },
        { type: 'item', id: 'live-task-list', label: t('editor.taskList'), icon: 'taskList', shortcut: 'Ctrl+Shift+T', onSelect: () => executeAction('taskList') },
        { type: 'separator' },
        { type: 'item', id: 'live-clear-formatting', label: t('editor.clearFormatting'), icon: 'undo', onSelect: () => executeAction('clearFormatting') }
      ];
      const insertItems: ContextMenuEntry[] = [
        { type: 'item', id: 'live-insert-image', label: t('editor.image'), icon: 'image', shortcut: 'Ctrl+Shift+I', onSelect: () => executeAction('image') },
        { type: 'item', id: 'live-insert-table', label: t('editor.table'), icon: 'table', shortcut: 'Ctrl+T', onSelect: () => executeAction('table') },
        { type: 'item', id: 'live-insert-code-block', label: t('editor.codeBlock'), icon: 'code', onSelect: () => executeAction('codeBlock') },
        { type: 'item', id: 'live-insert-math-block', label: t('editor.mathBlock'), icon: 'formula', shortcut: 'Ctrl+Shift+M', onSelect: () => executeAction('mathBlock') },
        { type: 'item', id: 'live-insert-rule', label: t('editor.horizontalRule'), icon: 'more', onSelect: () => executeAction('horizontalRule') },
        { type: 'item', id: 'live-insert-footnote', label: t('editor.footnote'), icon: 'link', onSelect: () => executeAction('footnote') },
        { type: 'item', id: 'live-insert-toc', label: t('editor.toc'), icon: 'outline', onSelect: () => executeAction('toc') }
      ];
      items.push(
        { type: 'item', id: 'live-cut', label: t('command.cut'), icon: 'edit', shortcut: 'Ctrl+X', disabled: !hasSelection, onSelect: () => runEditCommand('cut') },
        { type: 'item', id: 'live-copy', label: t('command.copy'), icon: 'file', shortcut: 'Ctrl+C', disabled: !hasSelection, onSelect: () => runEditCommand('copy') },
        { type: 'item', id: 'live-paste', label: t('command.paste'), icon: 'open', shortcut: 'Ctrl+V', onSelect: () => runEditCommand('paste') },
        { type: 'item', id: 'live-delete', label: t('context.delete'), icon: 'trash', shortcut: 'Delete', disabled: !hasSelection, onSelect: () => runEditCommand('delete') },
        { type: 'separator' },
        { type: 'item', id: 'live-select-all', label: t('command.selectAll'), icon: 'check', shortcut: 'Ctrl+A', onSelect: () => runEditCommand('selectAll') },
        { type: 'separator' },
        { type: 'item', id: 'live-format', label: t('menu.format'), icon: 'bold', children: formatItems },
        { type: 'item', id: 'live-insert', label: t('context.insert'), icon: 'plus', children: insertItems }
      );
    }

    openContextMenu(event, { ariaLabel: t('context.editorMenu'), items });
  };

  const openSourceContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const currentSelection = sourceRef.current?.getSelection();
    const hasSelection = currentSelection ? !currentSelection.empty : Boolean(sourceSelection && sourceSelection.selected > 0);
    const items: ContextMenuEntry[] = [
      { type: 'item', id: 'source-undo', label: t('command.undo'), icon: 'undo', shortcut: 'Ctrl+Z', disabled: effectiveReadOnly, onSelect: () => runEditCommand('undo') },
      { type: 'item', id: 'source-redo', label: t('command.redo'), icon: 'redo', shortcut: 'Ctrl+Y', disabled: effectiveReadOnly, onSelect: () => runEditCommand('redo') },
      { type: 'separator' },
      { type: 'item', id: 'source-cut', label: t('command.cut'), icon: 'edit', shortcut: 'Ctrl+X', disabled: effectiveReadOnly || !hasSelection, onSelect: () => runEditCommand('cut') },
      { type: 'item', id: 'source-copy', label: t('command.copy'), icon: 'file', shortcut: 'Ctrl+C', disabled: !hasSelection, onSelect: () => runEditCommand('copy') },
      { type: 'item', id: 'source-paste', label: t('command.paste'), icon: 'open', shortcut: 'Ctrl+V', disabled: effectiveReadOnly, onSelect: () => runEditCommand('paste') },
      { type: 'item', id: 'source-delete', label: t('context.delete'), icon: 'trash', shortcut: 'Delete', disabled: effectiveReadOnly || !hasSelection, onSelect: () => runEditCommand('delete') },
      { type: 'separator' },
      { type: 'item', id: 'source-select-all', label: t('command.selectAll'), icon: 'check', shortcut: 'Ctrl+A', onSelect: () => runEditCommand('selectAll') }
    ];

    openContextMenu(event, { ariaLabel: t('context.sourceMenu'), items });
  };
  const breadcrumbs = useMemo(() => {
    if (!activeTab) return [];
    if (!activeTab.path) return [activeTab.title];
    return activeTab.path.replaceAll('\\', '/').split('/').filter(Boolean).slice(-4);
  }, [activeTab]);

  if (!activeTab) {
    return (
      <main className="editor-shell editor-empty-shell">
        <div className="editor-empty">
          <span className="brand-mark empty-brand" aria-hidden="true"><span /></span>
          <span className="eyebrow">INKSTONE</span>
          <h1>{t('editor.placeholder')}</h1>
          <div className="empty-actions">
            <button className="primary-button" onClick={createTab}><Icon name="plus" size={15} />{t('sidebar.newDocument')}</button>
            <button className="secondary-button" onClick={() => void openDocument()}><Icon name="open" size={15} />{t('sidebar.openDocument')}</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={`editor-shell ${focusMode ? 'has-focus-mode' : ''}`}>
      <div className="editor-topline">
        <div className="breadcrumbs">
          {breadcrumbs.map((part, index) => (
            <span key={`${part}-${index}`} className={index === breadcrumbs.length - 1 ? 'current' : ''}>
              {index > 0 ? <Icon name="chevronRight" size={11} /> : null}
              {part}
            </span>
          ))}
        </div>
        <div className="editor-actions">
          <span className={`editor-view-chip ${effectiveReadOnly ? 'is-readonly' : ''}`}>
            <Icon name={effectiveReadOnly ? 'lock' : 'edit'} size={14} />
            <span>
              {effectiveReadOnly
                ? activeTab.readOnly ? t('editor.readOnly') : t('status.readonly')
                : t('status.edit')}
              {' · '}
              {editorMode === 'live' ? t('status.preview') : t('status.source')}
            </span>
          </span>
          <button className="quiet-button" onClick={toggleSidebar} aria-label={t('command.toggleSidebar')} title={t('command.toggleSidebar')}>
            <Icon name="panel" size={15} /><span className="action-label">{t('command.toggleSidebar')}</span>
          </button>
          <button className="quiet-button" onClick={() => void saveActive(false)} disabled={activeTab.readOnly} aria-label={t('command.save')} title={t('command.save')}>
            <Icon name="save" size={15} /><span className="action-label">{t('command.save')}</span>
          </button>
        </div>
      </div>

      <EditorToolbar
        mode={editorMode}
        accessMode={effectiveReadOnly ? 'readonly' : 'edit'}
        fileReadOnly={activeTab.readOnly}
        summary={selection}
        sourceSelection={sourceSelection}
        focusMode={focusMode}
        typewriterMode={typewriterMode}
        t={t}
        onAction={executeAction}
        onModeChange={switchMode}
        onAccessModeChange={switchAccessMode}
        onToggleFocus={toggleFocusMode}
        onToggleTypewriter={toggleTypewriterMode}
      />

      {activeTab.decodeWarning ? <div className="editor-warning">{t('editor.decodeWarning')}</div> : null}
      {activeTab.readOnly ? <div className="editor-warning">{t('editor.readOnly')}</div> : null}

      <div className={`editor-stage ${focusMode ? 'is-focus-mode' : ''}`}>
<div
          className="editor-scroll"
          tabIndex={-1}
          ref={scrollRef}
          onScroll={(event) => {
            if (restoringScrollRef.current) return;
            const scrollTop = event.currentTarget.scrollTop;
            const positions = modeScrollRef.current.get(activeTab.id) ?? {};
            positions[editorMode] = scrollTop;
            modeScrollRef.current.set(activeTab.id, positions);
            if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
            scrollTimerRef.current = window.setTimeout(() => {
              if (useAppStore.getState().activeTabId === activeTab.id) {
                updateActiveViewState({ scrollTop });
              }
            }, 120);
          }}
        >
          <div className={`editor-mode-panel ${editorMode === 'live' ? 'is-active' : ''}`} aria-hidden={editorMode !== 'live'} onContextMenu={openLiveContextMenu}>
            <LivePreviewEditor
              ref={liveRef}
              key={`${activeTab.id}-${settings.autoPairBrackets}-${settings.smartPunctuation}-${settings.latexMathDelimiters}`}
              tabId={activeTab.id}
              text={activeTab.text}
              readOnly={effectiveReadOnly}
              placeholder={t('editor.placeholder')}
              ariaLabel={activeTab.title}
              focusMode={focusMode}
              typewriterMode={typewriterMode}
              spellCheck={settings.spellCheck}
              autoPairBrackets={settings.autoPairBrackets}
              smartPunctuation={settings.smartPunctuation}
              copyMode={settings.copyMode}
              latexMathDelimiters={settings.latexMathDelimiters}
              spellchecker={spellchecker}
              active={editorMode === 'live'}
              initialCursor={activeTab.viewState.liveCursor}
              labels={nodeLabels}
              notify={notify}
              resolveImageSource={resolveImageSource}
              uploadImageSource={uploadImageSource}
              copyImageSource={copyImageSource}
              replaceImageSource={replaceImageSource}
              openImageSource={openImageSource}
              deleteImageFile={deleteImageFileSource}
              onImageFiles={(files, position) => void importImageFiles(files, position)}
              onChange={updateActiveText}
              onSelectionChange={(summary) => {
                setSelection(summary);
                const sourceCursor = liveRef.current?.getSourceOffset() ?? activeTab.viewState.sourceCursor;
                updateActiveViewState({
                  liveCursor: summary.from,
                  ...(sourceCursor !== null ? { sourceCursor } : {})
                });
                window.dispatchEvent(new CustomEvent('inkstone:active-heading', { detail: summary.headingLevel ? summary.blockText : null }));
              }}
              onEscape={() => focusMode && toggleFocusMode()}
            />
          </div>
          {sourceModule ? (
            <div className={`editor-mode-panel ${editorMode === 'source' ? 'is-active' : ''}`} aria-hidden={editorMode !== 'source'} onContextMenu={openSourceContextMenu}>
              <sourceModule.SourceModeEditor
                ref={sourceRef}
                tabId={activeTab.id}
                text={activeTab.text}
                readOnly={effectiveReadOnly}
                spellCheck={settings.spellCheck}
                tabSize={settings.tabSize}
                historyBaseText={sourceHistoryBaseRef.current}
                active={editorMode === 'source'}
                initialCursor={activeTab.viewState.sourceCursor}
                ariaLabel={activeTab.title}
                onChange={updateActiveText}
                onSelectionChange={(info) => {
                  setSourceSelection(info);
                  const liveCursor = liveRef.current?.documentPositionForSourceOffset(info.position) ?? activeTab.viewState.liveCursor;
                  updateActiveViewState({
                    sourceCursor: info.position,
                    ...(liveCursor !== null ? { liveCursor } : {})
                  });
                }}
              />
            </div>
          ) : editorMode === 'source' ? (
            <div className="source-mode-loading">{t('editor.loading')}</div>
          ) : null}
        </div>
        <div className="editor-document-meta" aria-hidden="true">
          <span>{characterCount.toLocaleString()} {settings.language === 'en-US' ? 'characters' : '字符'}</span>
          <span>{activeTab.encoding.toUpperCase()} · {activeTab.lineEnding.toUpperCase()}</span>
        </div>
        <FindReplaceBar
          open={findOpen}
          replaceMode={replaceMode}
          t={t}
          onFind={findInActiveEditor}
          onReplace={replaceInActiveEditor}
          onReplaceAll={replaceAllInActiveEditor}
          onClose={() => setFindOpen(false)}
        />
      </div>
    </main>
  );
}






















