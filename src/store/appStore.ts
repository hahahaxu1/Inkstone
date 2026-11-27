import { create } from 'zustand';
import { translate } from '../lib/i18n';
import { api } from '../lib/tauri';
import {
  AppError,
  AppPaths,
  AppSettings,
  DEFAULT_SETTINGS,
  DocumentSnapshot,
  DocumentTab,
  RecoveryDraft,
  EditorAccessMode,
  EditorMode,
  EditorViewState,
  RecoveryDraftSummary,
  SessionSnapshot,
  SidebarView,
  ThemeMode,
  WorkspaceSearchBatch,
  WorkspaceSearchResult,
  WorkspaceSnapshot
} from '../lib/types';

export interface ToastMessage {
  message: string;
  kind: 'info' | 'error';
  id: number;
}

export interface WorkspaceSearchState {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  running: boolean;
  searchId: string | null;
  results: WorkspaceSearchResult[];
  error: string | null;
}

interface AppStore {
  initialized: boolean;
  initializing: boolean;
  settings: AppSettings;
  paths: AppPaths | null;
  tabs: DocumentTab[];
  activeTabId: string | null;
  sidebarView: SidebarView;
  sidebarVisible: boolean;
  editorMode: EditorMode;
  editorAccessMode: EditorAccessMode;
  focusMode: boolean;
  typewriterMode: boolean;
  preferencesOpen: boolean;
  exportOpen: boolean;
  imageManagerOpen: boolean;
  recoveryOpen: boolean;
  recoveryDrafts: RecoveryDraftSummary[];
  recoveryLoading: boolean;
  saving: boolean;
  pendingCloseTabId: string | null;
  pendingCloseMode: 'tab' | 'window' | 'batch' | null;
  pendingCloseQueue: string[];
  windowCloseRequested: boolean;
  toast: ToastMessage | null;
  workspace: WorkspaceSnapshot | null;
  workspaceLoading: boolean;
  workspaceError: string | null;
  expandedDirectories: string[];
  recentlyClosed: DocumentTab[];
  quickOpenVisible: boolean;
  workspaceSearch: WorkspaceSearchState;
  externalConflicts: Record<string, DocumentSnapshot>;
  initialize: () => Promise<void>;
  openWorkspace: (path?: string | null) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  closeWorkspace: () => void;
  toggleWorkspaceDirectory: (relativePath: string) => void;
  expandWorkspaceDirectory: (relativePath: string, expanded: boolean) => void;
  createWorkspaceEntry: (parentRelative: string, name: string, isDirectory: boolean) => Promise<void>;
  renameWorkspaceEntry: (path: string, newName: string) => Promise<void>;
  duplicateWorkspaceEntry: (path: string) => Promise<void>;
  deleteWorkspaceEntry: (path: string) => Promise<void>;
  setQuickOpenVisible: (visible: boolean) => void;
  reopenClosedTab: () => Promise<void>;
  searchWorkspace: (query: string, options?: Partial<Pick<WorkspaceSearchState, 'caseSensitive' | 'wholeWord' | 'regex'>>) => Promise<void>;
  clearWorkspaceSearch: () => void;
  applyWorkspaceSearchBatch: (batch: WorkspaceSearchBatch) => void;
  persistSession: () => Promise<void>;
  checkExternalChanges: () => Promise<void>;
  reloadExternalChange: (tabId: string) => Promise<void>;
  dismissExternalChange: (tabId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  resetSettings: () => Promise<void>;
  createTab: () => void;
  openDocument: (path?: string | null) => Promise<void>;
  importWithPandoc: (path?: string | null) => Promise<void>;
  activateTab: (id: string) => void;
  updateActiveText: (text: string) => void;
  updateActiveViewState: (patch: Partial<EditorViewState>) => void;
  updateActiveDocumentFormat: (patch: Partial<Pick<DocumentTab, 'encoding' | 'bom' | 'lineEnding'>>) => void;
  requestCloseTab: (id: string) => void;
  requestCloseTabs: (ids: string[]) => void;
  requestWindowClose: () => void;
  resolvePendingClose: (action: 'save' | 'discard' | 'cancel') => Promise<void>;
  saveActive: (saveAs?: boolean) => Promise<boolean>;
  saveTab: (id: string, saveAs?: boolean) => Promise<boolean>;
  saveAll: () => Promise<boolean>;
  snapshotActive: (announce?: boolean) => Promise<void>;
  loadRecoveryDrafts: () => Promise<void>;
  restoreRecoveryDraft: (id: string) => Promise<void>;
  discardRecoveryDraft: (id: string) => Promise<void>;
  setSidebarView: (view: SidebarView) => void;
  toggleSidebar: () => void;
  setEditorMode: (mode: EditorMode) => void;
  setEditorAccessMode: (mode: EditorAccessMode) => void;
  toggleFocusMode: () => void;
  toggleTypewriterMode: () => void;
  setPreferencesOpen: (open: boolean) => void;
  setExportOpen: (open: boolean) => void;
  setImageManagerOpen: (open: boolean) => void;
  setRecoveryOpen: (open: boolean) => void;
  notify: (message: string, kind?: 'info' | 'error') => void;
  clearToast: () => void;
}

let toastSequence = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let searchUnlisten: (() => void) | null = null;
let workspaceChangeUnlisten: (() => void) | null = null;
let workspaceRefreshTimer: ReturnType<typeof setTimeout> | null = null;

const emptyWorkspaceSearch: WorkspaceSearchState = {
  query: '',
  caseSensitive: false,
  wholeWord: false,
  regex: false,
  running: false,
  searchId: null,
  results: [],
  error: null
};

function uniqueRecent(values: string[], next: string, limit = 20): string[] {
  return [next, ...values.filter((value) => value !== next)].slice(0, limit);
}

function fileNameFromPath(path: string): string {
  return path.replaceAll('\\', '/').split('/').filter(Boolean).at(-1) ?? path;
}

function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `inkstone-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function untitledTitle(): string {
  return 'Untitled';
}

export function makeUntitledTab(settings: AppSettings): DocumentTab {
  const id = createId();
  return {
    id,
    documentKey: `untitled:${id}`,
    path: null,
    title: settings.language === 'en-US' ? untitledTitle() : '未命名',
    text: '',
    savedText: '',
    encoding: 'utf8',
    bom: false,
    lineEnding: 'lf',
    revision: null,
    readOnly: false,
    dirty: false,
    recoveryId: null,
    lastSavedMs: null,
    decodeWarning: false,
    viewState: { liveCursor: null, sourceCursor: null, scrollTop: 0 }
  };
}

export function snapshotToTab(snapshot: DocumentSnapshot): DocumentTab {
  return {
    id: createId(),
    documentKey: snapshot.path,
    path: snapshot.path,
    title: snapshot.name,
    text: snapshot.text,
    savedText: snapshot.text,
    encoding: snapshot.encoding,
    bom: snapshot.bom,
    lineEnding: snapshot.lineEnding,
    revision: snapshot.revision,
    readOnly: snapshot.readOnly,
    dirty: false,
    recoveryId: null,
    lastSavedMs: snapshot.modifiedMs,
    decodeWarning: snapshot.hadDecodeErrors,
    viewState: { liveCursor: null, sourceCursor: null, scrollTop: 0 }
  };
}

function recoveryToTab(draft: RecoveryDraft): DocumentTab {
  const id = createId();
  return {
    id,
    documentKey: draft.sourcePath ?? `recovery:${draft.id}`,
    path: draft.sourcePath,
    title: draft.title,
    text: draft.text,
    savedText: '',
    encoding: draft.encoding,
    bom: draft.bom,
    lineEnding: draft.lineEnding,
    revision: null,
    readOnly: false,
    dirty: draft.text.length > 0,
    recoveryId: draft.id,
    lastSavedMs: null,
    decodeWarning: false,
    viewState: { liveCursor: null, sourceCursor: null, scrollTop: 0 }
  };
}

export function countCharacters(text: string): number {
  return Array.from(text).length;
}

export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return matches?.length ?? 0;
}

export function readingMinutes(text: string): number {
  const words = countWords(text);
  return words === 0 ? 0 : Math.max(1, Math.ceil(words / 240));
}

export interface HeadingItem {
  level: number;
  text: string;
  index: number;
}

export function extractHeadings(text: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  for (const match of text.matchAll(/^(#{1,6})\s+(.+?)\s*#*\s*$/gm)) {
    headings.push({ level: match[1].length, text: match[2].trim(), index: match.index ?? 0 });
  }
  return headings;
}

export function resolveTheme(mode: ThemeMode, prefersDark = false): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return prefersDark ? 'dark' : 'light';
}

export function applyTheme(settings: AppSettings): void {
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  document.documentElement.dataset.theme = resolveTheme(settings.theme, prefersDark);
  document.documentElement.style.setProperty('--document-font-size', `${settings.fontSize}px`);
  document.documentElement.style.setProperty('--paper-width', `${settings.editorWidth}px`);
  document.documentElement.style.setProperty('--editor-tab-size', String(settings.tabSize));
}

function messageFromError(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const candidate = error as Partial<AppError> & { message?: string };
    return candidate.message || candidate.code || 'Unknown error';
  }
  return String(error);
}

function replaceTab(tabs: DocumentTab[], id: string, update: Partial<DocumentTab>): DocumentTab[] {
  return tabs.map((tab) => (tab.id === id ? { ...tab, ...update } : tab));
}

export const useAppStore = create<AppStore>((set, get) => {
  const closeTabNow = (id: string) => {
    set((state) => {
      const index = state.tabs.findIndex((tab) => tab.id === id);
      const closed = state.tabs[index];
      const tabs = state.tabs.filter((tab) => tab.id !== id);
      let activeTabId = state.activeTabId;
      if (activeTabId === id) {
        activeTabId = tabs[Math.min(index, tabs.length - 1)]?.id ?? null;
      }
      const recentlyClosed = closed?.path
        ? [closed, ...state.recentlyClosed.filter((tab) => tab.path !== closed.path)].slice(0, 20)
        : state.recentlyClosed;
      return { tabs, activeTabId, recentlyClosed };
    });
  };

  return {
    initialized: false,
    initializing: false,
    settings: { ...DEFAULT_SETTINGS },
    paths: null,
    tabs: [],
    activeTabId: null,
    sidebarView: 'documents',
    sidebarVisible: true,
    editorMode: 'live',
    editorAccessMode: 'edit',
    focusMode: false,
    typewriterMode: false,
    preferencesOpen: false,
    exportOpen: false,
    imageManagerOpen: false,
    recoveryOpen: false,
    recoveryDrafts: [],
    recoveryLoading: false,
    saving: false,
    pendingCloseTabId: null,
    pendingCloseMode: null,
    pendingCloseQueue: [],
    windowCloseRequested: false,
    toast: null,
    workspace: null,
    workspaceLoading: false,
    workspaceError: null,
    expandedDirectories: [],
    recentlyClosed: [],
    quickOpenVisible: false,
    workspaceSearch: { ...emptyWorkspaceSearch },
    externalConflicts: {},

    notify: (message, kind = 'info') => {
      toastSequence += 1;
      if (toastTimer) clearTimeout(toastTimer);
      set({ toast: { message, kind, id: toastSequence } });
      toastTimer = setTimeout(() => get().clearToast(), 2600);
    },

    clearToast: () => set({ toast: null }),

    initialize: async () => {
      if (get().initializing || get().initialized) return;
      set({ initializing: true });
      try {
        const [settings, paths, session, drafts, initialPath] = await Promise.all([
          api.getSettings(),
          api.getAppPaths(),
          api.getSession().catch(() => null),
          api.getRecoveryDrafts().catch(() => []),
          api.takeInitialPath().catch(() => null)
        ]);
        applyTheme(settings);
        set({ settings, paths, sidebarVisible: settings.showSidebar, recoveryDrafts: drafts });

        searchUnlisten?.();
        void api.onWorkspaceSearchBatch((batch) => get().applyWorkspaceSearchBatch(batch)).then((dispose) => {
          searchUnlisten = dispose;
        });

        workspaceChangeUnlisten?.();
        void api.onWorkspaceChanged((event) => {
          if (get().workspace?.root !== event.root) return;
          if (workspaceRefreshTimer) clearTimeout(workspaceRefreshTimer);
          workspaceRefreshTimer = setTimeout(() => {
            if (get().workspace?.root === event.root) void get().refreshWorkspace();
          }, 280);
        }).then((dispose) => {
          workspaceChangeUnlisten = dispose;
        });

        if (settings.restoreLastSession && session && api.isMainWindow()) {
          set({
            editorMode: session.editorMode === 'source' ? 'source' : 'live',
            editorAccessMode: session.editorAccessMode === 'readonly' ? 'readonly' : 'edit',
            sidebarVisible: session.sidebarVisible
          });
          if (session.workspaceRoot) {
            try {
              await get().openWorkspace(session.workspaceRoot);
            } catch (error) {
              console.warn('Unable to restore workspace', error);
            }
          }
          for (const path of session.openPaths) await get().openDocument(path);
          if (session.documents?.length) {
            const states = new Map(session.documents.map((document) => [document.path, document]));
            set((state) => ({
              tabs: state.tabs.map((tab) => {
                const saved = tab.path ? states.get(tab.path) : null;
                return saved
                  ? {
                      ...tab,
                      viewState: {
                        liveCursor: saved.liveCursor,
                        sourceCursor: saved.sourceCursor,
                        scrollTop: saved.scrollTop
                      }
                    }
                  : tab;
              })
            }));
          }
          const active = get().tabs.find((tab) => tab.path === session.activePath);
          if (active) set({ activeTabId: active.id });
        }
        if (initialPath) await get().openDocument(initialPath);
        if (get().tabs.length === 0) get().createTab();
      } catch (error) {
        set({ settings: { ...DEFAULT_SETTINGS } });
        applyTheme(DEFAULT_SETTINGS);
        if (get().tabs.length === 0) get().createTab();
        get().notify(messageFromError(error), 'error');
      } finally {
        set({ initialized: true, initializing: false });
      }
    },

    updateSettings: async (patch) => {
      const previous = get().settings;
      const next = { ...previous, ...patch };
      set({ settings: next, sidebarVisible: next.showSidebar });
      applyTheme(next);
      try {
        const persisted = await api.updateSettings(next);
        set({ settings: persisted, sidebarVisible: persisted.showSidebar });
        applyTheme(persisted);
      } catch (error) {
        set({ settings: previous, sidebarVisible: previous.showSidebar });
        applyTheme(previous);
        get().notify(messageFromError(error), 'error');
      }
    },

    resetSettings: async () => {
      try {
        const settings = await api.resetSettings();
        set({ settings, sidebarVisible: settings.showSidebar });
        applyTheme(settings);
        get().notify(translate(settings.language, 'toast.settingsReset'));
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    createTab: () => {
      const tab = makeUntitledTab(get().settings);
      set((state) => ({
        tabs: [...state.tabs, tab],
        activeTabId: tab.id,
        sidebarView: 'documents'
      }));
    },

    importWithPandoc: async (path = null) => {
      try {
        const imported = await api.importWithPandoc({ path });
        const tab = makeUntitledTab(get().settings);
        tab.title = imported.title;
        tab.text = imported.markdown.endsWith('\n') ? imported.markdown : `${imported.markdown}\n`;
        tab.savedText = '';
        tab.dirty = true;
        set((state) => ({ tabs: [...state.tabs, tab], activeTabId: tab.id, sidebarView: 'documents' }));
        get().notify(translate(get().settings.language, 'toast.pandocImported', { title: imported.title }));
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },
    openDocument: async (path) => {
      try {
        const snapshot = await api.openDocument(path);
        if (!snapshot) return;
        const existing = get().tabs.find((tab) => tab.path === snapshot.path);
        if (existing) {
          set({ activeTabId: existing.id, sidebarView: 'documents' });
          return;
        }
        const tab = snapshotToTab(snapshot);
        set((state) => ({
          tabs: [...state.tabs, tab],
          activeTabId: tab.id,
          sidebarView: 'documents',
          externalConflicts: Object.fromEntries(
            Object.entries(state.externalConflicts).filter(([tabId]) => tabId !== tab.id)
          )
        }));
        if (get().settings.rememberRecentFiles) {
          void get().updateSettings({
            recentFiles: uniqueRecent(get().settings.recentFiles, snapshot.path)
          });
        }
        if (snapshot.hadDecodeErrors) {
          get().notify(translate(get().settings.language, 'editor.decodeWarning'), 'error');
        }
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    activateTab: (id) => set({ activeTabId: id, sidebarView: 'documents' }),

    updateActiveViewState: (patch) => {
      const activeTabId = get().activeTabId;
      if (!activeTabId) return;
      set((state) => ({
        tabs: state.tabs.map((tab) =>
          tab.id === activeTabId
            ? { ...tab, viewState: { ...tab.viewState, ...patch } }
            : tab
        )
      }));
    },
    updateActiveDocumentFormat: (patch) => {
      const activeTabId = get().activeTabId;
      if (!activeTabId) return;
      set((state) => ({
        tabs: state.tabs.map((tab) => tab.id === activeTabId ? { ...tab, ...patch } : tab)
      }));
    },
    updateActiveText: (text) => {
      const activeTabId = get().activeTabId;
      if (!activeTabId) return;
      set((state) => ({
        tabs: state.tabs.map((tab) =>
          tab.id === activeTabId
            ? { ...tab, text, dirty: text !== tab.savedText }
            : tab
        )
      }));
    },

    requestCloseTab: (id) => {
      const tab = get().tabs.find((item) => item.id === id);
      if (!tab) return;
      if (tab.dirty) {
        set({ pendingCloseTabId: id, pendingCloseMode: 'tab', pendingCloseQueue: [], activeTabId: id });
        return;
      }
      closeTabNow(id);
    },

    requestCloseTabs: (ids) => {
      const requested = Array.from(new Set(ids));
      const openIds = new Set(get().tabs.map((tab) => tab.id));
      const targets = requested.filter((id) => openIds.has(id));
      if (targets.length === 0) return;
      const dirtyTargets = targets.filter((id) => get().tabs.find((tab) => tab.id === id)?.dirty);
      if (dirtyTargets.length === 0) {
        for (const id of targets) closeTabNow(id);
        set({ pendingCloseTabId: null, pendingCloseMode: null, pendingCloseQueue: [] });
        return;
      }
      set({
        pendingCloseTabId: dirtyTargets[0],
        pendingCloseMode: 'batch',
        pendingCloseQueue: targets,
        activeTabId: dirtyTargets[0]
      });
    },

    requestWindowClose: () => {
      const dirty = get().tabs.find((tab) => tab.dirty);
      if (!dirty) {
        set({ windowCloseRequested: true });
        return;
      }
      set({ pendingCloseTabId: dirty.id, pendingCloseMode: 'window', pendingCloseQueue: [], activeTabId: dirty.id });
    },
    resolvePendingClose: async (action) => {
      const id = get().pendingCloseTabId;
      const mode = get().pendingCloseMode;
      if (!id) return;
      if (action === 'cancel') {
        set({ pendingCloseTabId: null, pendingCloseMode: null, pendingCloseQueue: [] });
        return;
      }
      if (action === 'save') {
        set({ activeTabId: id });
        const saved = await get().saveActive(false);
        if (!saved) return;
      }
      const tab = get().tabs.find((item) => item.id === id);
      if (action === 'discard' && tab?.recoveryId) {
        try {
          await api.discardRecovery(tab.recoveryId);
        } catch (error) {
          console.warn('Unable to discard recovery snapshot', error);
        }
      }
      closeTabNow(id);
      if (mode === 'window') {
        const nextDirty = get().tabs.find((tab) => tab.dirty);
        if (nextDirty) {
          set({ pendingCloseTabId: nextDirty.id, pendingCloseMode: 'window', pendingCloseQueue: [], activeTabId: nextDirty.id });
        } else {
          set({ pendingCloseTabId: null, pendingCloseMode: null, pendingCloseQueue: [], windowCloseRequested: true });
        }
      } else if (mode === 'batch') {
        const remaining = get().pendingCloseQueue.filter((tabId) => tabId !== id && get().tabs.some((tab) => tab.id === tabId));
        const nextDirty = remaining.find((tabId) => get().tabs.find((tab) => tab.id === tabId)?.dirty);
        if (nextDirty) {
          set({ pendingCloseTabId: nextDirty, pendingCloseMode: 'batch', pendingCloseQueue: remaining, activeTabId: nextDirty });
        } else {
          for (const tabId of remaining) closeTabNow(tabId);
          set({ pendingCloseTabId: null, pendingCloseMode: null, pendingCloseQueue: [] });
        }
      } else {
        set({ pendingCloseTabId: null, pendingCloseMode: null, pendingCloseQueue: [] });
      }
    },

    saveTab: async (id, saveAs = false) => {
      const tab = get().tabs.find((item) => item.id === id);
      if (!tab || tab.readOnly) return false;
      const ensureNewline = get().settings.ensureFinalNewline && tab.text.length > 0 && !tab.text.endsWith('\n');
      const textAtSave = ensureNewline ? `${tab.text}\n` : tab.text;
      set({ saving: true });
      try {
        const result = await api.saveDocument({
          path: saveAs ? null : tab.path,
          title: tab.title,
          text: textAtSave,
          encoding: tab.encoding,
          bom: tab.bom,
          lineEnding: tab.lineEnding,
          expectedRevision: saveAs ? null : tab.revision,
          saveAs
        });
        const oldRecoveryId = tab.recoveryId;
        set((state) => ({
          recoveryDrafts: oldRecoveryId
            ? state.recoveryDrafts.filter((draft) => draft.id !== oldRecoveryId)
            : state.recoveryDrafts,
          tabs: state.tabs.map((item) =>
            item.id === tab.id
              ? {
                  ...item,
                  path: result.path,
                  documentKey: result.path,
                  title: result.name,
                  text: textAtSave,
                  savedText: textAtSave,
                  dirty: false,
                  revision: result.revision,
                  encoding: result.encoding,
                  bom: result.bom,
                  lineEnding: result.lineEnding,
                  recoveryId: null,
                  lastSavedMs: result.modifiedMs
                }
              : item
          )
        }));
        if (oldRecoveryId) {
          try {
            await api.discardRecovery(oldRecoveryId);
          } catch (error) {
            console.warn('Unable to discard old recovery snapshot', error);
          }
        }
        get().notify(translate(get().settings.language, 'toast.saved'));
        return true;
      } catch (error) {
        const code = (error as Partial<AppError>)?.code;
        if (code !== 'save_cancelled') get().notify(messageFromError(error), 'error');
        return false;
      } finally {
        set({ saving: false });
      }
    },

    saveActive: async (saveAs = false) => {
      const id = get().activeTabId;
      return id ? get().saveTab(id, saveAs) : false;
    },

    saveAll: async () => {
      const dirtyTabs = get().tabs.filter((tab) => tab.dirty && !tab.readOnly);
      let success = true;
      for (const tab of dirtyTabs) {
        const saved = await get().saveTab(tab.id, !tab.path);
        if (!saved) success = false;
      }
      return success;
    },

    snapshotActive: async (announce = false) => {
      const tab = get().tabs.find((item) => item.id === get().activeTabId);
      if (!tab || !tab.dirty) return;
      try {
        const summary = await api.saveRecoverySnapshot({
          documentKey: tab.documentKey,
          title: tab.title,
          sourcePath: tab.path,
          text: tab.text,
          encoding: tab.encoding,
          bom: tab.bom,
          lineEnding: tab.lineEnding
        });
        set((state) => ({
          tabs: replaceTab(state.tabs, tab.id, { recoveryId: summary.id }),
          recoveryDrafts: [summary, ...state.recoveryDrafts.filter((draft) => draft.id !== summary.id)]
        }));
        if (announce) get().notify(translate(get().settings.language, 'toast.recoverySaved'));
      } catch (error) {
        if (announce) get().notify(messageFromError(error), 'error');
      }
    },

    loadRecoveryDrafts: async () => {
      set({ recoveryLoading: true });
      try {
        const drafts = await api.getRecoveryDrafts();
        set({ recoveryDrafts: drafts });
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      } finally {
        set({ recoveryLoading: false });
      }
    },

    restoreRecoveryDraft: async (id) => {
      try {
        const draft = await api.getRecoveryDraft(id);
        const tab = recoveryToTab(draft);
        set((state) => ({ tabs: [...state.tabs, tab], activeTabId: tab.id, recoveryOpen: false }));
        get().notify(translate(get().settings.language, 'toast.recoveryRestored'));
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    discardRecoveryDraft: async (id) => {
      try {
        await api.discardRecovery(id);
        set((state) => ({
          recoveryDrafts: state.recoveryDrafts.filter((draft) => draft.id !== id),
          tabs: state.tabs.map((tab) =>
            tab.recoveryId === id ? { ...tab, recoveryId: null } : tab
          )
        }));
        get().notify(translate(get().settings.language, 'toast.recoveryDiscarded'));
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    openWorkspace: async (path = null) => {
      set({ workspaceLoading: true, workspaceError: null });
      try {
        const workspace = await api.openWorkspace(path);
        if (!workspace) {
          set({ workspaceLoading: false, workspaceError: null });
          return;
        }
        set({ workspace, workspaceLoading: false, workspaceError: null, sidebarView: 'documents', sidebarVisible: true, expandedDirectories: [] });
          await get().updateSettings({
          ...(get().settings.rememberRecentFiles
            ? { recentFolders: uniqueRecent(get().settings.recentFolders, workspace.root) }
            : {}),
          lastWorkspace: workspace.root,
          showSidebar: true
        });
        try {
          await api.watchWorkspace(workspace.root);
        } catch (error) {
          console.warn('Unable to watch Inkstone workspace', error);
        }
        get().notify(translate(get().settings.language, 'toast.workspaceOpened', { name: workspace.name }));
      } catch (error) {
        const message = messageFromError(error);
        set({ workspaceLoading: false, workspaceError: message });
        get().notify(message, 'error');
      }
    },

    refreshWorkspace: async () => {
      const workspace = get().workspace;
      if (!workspace) return;
      set({ workspaceLoading: true, workspaceError: null });
      try {
        const refreshed = await api.refreshWorkspace(workspace.root);
        set({ workspace: refreshed, workspaceLoading: false });
      } catch (error) {
        const message = messageFromError(error);
        set({ workspaceLoading: false, workspaceError: message });
        get().notify(message, 'error');
      }
    },

    closeWorkspace: () => {
      void api.unwatchWorkspace().catch(() => undefined);
      set({
        workspace: null,
        workspaceError: null,
        workspaceLoading: false,
        expandedDirectories: [],
        workspaceSearch: { ...emptyWorkspaceSearch },
        sidebarView: 'documents'
      });
      void get().updateSettings({ lastWorkspace: null });
    },

    toggleWorkspaceDirectory: (relativePath) => set((state) => ({
      expandedDirectories: state.expandedDirectories.includes(relativePath)
        ? state.expandedDirectories.filter((path) => path !== relativePath)
        : [...state.expandedDirectories, relativePath]
    })),

    expandWorkspaceDirectory: (relativePath, expanded) => set((state) => ({
      expandedDirectories: expanded
        ? Array.from(new Set([...state.expandedDirectories, relativePath]))
        : state.expandedDirectories.filter((path) => path !== relativePath)
    })),

    createWorkspaceEntry: async (parentRelative, name, isDirectory) => {
      const workspace = get().workspace;
      if (!workspace) return;
      try {
        const updated = await api.createWorkspaceEntry(workspace.root, parentRelative, name, isDirectory);
        set((state) => ({
          workspace: updated,
          expandedDirectories: parentRelative && !state.expandedDirectories.includes(parentRelative)
            ? [...state.expandedDirectories, parentRelative]
            : state.expandedDirectories
        }));
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    renameWorkspaceEntry: async (path, newName) => {
      const workspace = get().workspace;
      if (!workspace) return;
      const previousName = fileNameFromPath(path);
      const nextPath = path.slice(0, path.length - previousName.length) + newName;
      try {
        const updated = await api.renameWorkspaceEntry(workspace.root, path, newName);
        set((state) => ({
          workspace: updated,
          tabs: state.tabs.map((tab) => tab.path === path ? { ...tab, path: nextPath, documentKey: nextPath, title: newName } : tab)
        }));
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    duplicateWorkspaceEntry: async (path) => {
      const workspace = get().workspace;
      if (!workspace) return;
      try {
        const updated = await api.duplicateWorkspaceEntry(workspace.root, path);
        set({ workspace: updated });
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    deleteWorkspaceEntry: async (path) => {
      const workspace = get().workspace;
      if (!workspace) return;
      try {
        const updated = await api.deleteWorkspaceEntry(workspace.root, path);
        set((state) => {
          const removedIds = new Set(
            state.tabs
              .filter((tab) => tab.path === path || tab.path?.startsWith(`${path}\\`) || tab.path?.startsWith(`${path}/`))
              .map((tab) => tab.id)
          );
          const tabs = state.tabs.filter((tab) => !removedIds.has(tab.id));
          const activeTabId = state.activeTabId && removedIds.has(state.activeTabId) ? tabs.at(-1)?.id ?? null : state.activeTabId;
          return { workspace: updated, tabs, activeTabId };
        });
      } catch (error) {
        get().notify(messageFromError(error), 'error');
      }
    },

    setQuickOpenVisible: (quickOpenVisible) => set({ quickOpenVisible }),

    reopenClosedTab: async () => {
      const closed = get().recentlyClosed[0];
      if (!closed?.path) return;
      set((state) => ({ recentlyClosed: state.recentlyClosed.slice(1) }));
      await get().openDocument(closed.path);
    },

    searchWorkspace: async (query, options = {}) => {
      const workspace = get().workspace;
      if (!workspace) return;
      const search = {
        ...get().workspaceSearch,
        ...options,
        query,
        results: [],
        error: null,
        running: Boolean(query.trim()),
        searchId: null
      };
      set({ workspaceSearch: search, sidebarView: 'search', sidebarVisible: true });
      if (!query.trim()) return;
      try {
        const searchId = await api.startWorkspaceSearch({
          root: workspace.root,
          query,
          caseSensitive: search.caseSensitive,
          wholeWord: search.wholeWord,
          regex: search.regex,
          maxResults: 1000
        });
        set((state) => ({ workspaceSearch: { ...state.workspaceSearch, searchId, running: true } }));
      } catch (error) {
        set((state) => ({ workspaceSearch: { ...state.workspaceSearch, running: false, error: messageFromError(error) } }));
      }
    },

    clearWorkspaceSearch: () => set({ workspaceSearch: { ...emptyWorkspaceSearch } }),

    applyWorkspaceSearchBatch: (batch) => set((state) => {
      if (state.workspaceSearch.searchId && state.workspaceSearch.searchId !== batch.searchId) return state;
      const existing = new Set(state.workspaceSearch.results.map((result) => `${result.path}:${result.lineNumber}:${result.columnNumber}`));
      const results = batch.results.filter((result) => !existing.has(`${result.path}:${result.lineNumber}:${result.columnNumber}`));
      return {
        workspaceSearch: {
          ...state.workspaceSearch,
          searchId: batch.searchId,
          results: [...state.workspaceSearch.results, ...results],
          running: !batch.done,
          error: batch.error?.message ?? null
        }
      };
    }),

    persistSession: async () => {
      if (!get().initialized || !api.isMainWindow()) return;
      const active = get().tabs.find((tab) => tab.id === get().activeTabId);
      const session: SessionSnapshot = {
        openPaths: Array.from(new Set(get().tabs.map((tab) => tab.path).filter((path): path is string => Boolean(path)))),
        activePath: active?.path ?? null,
        workspaceRoot: get().workspace?.root ?? null,
        editorMode: get().editorMode,
        editorAccessMode: get().editorAccessMode,
        sidebarVisible: get().sidebarVisible,
        documents: get().tabs
          .filter((tab) => Boolean(tab.path))
          .map((tab) => ({
            path: tab.path as string,
            liveCursor: tab.viewState.liveCursor,
            sourceCursor: tab.viewState.sourceCursor,
            scrollTop: tab.viewState.scrollTop
          }))
      };
      try {
        await api.updateSession(session);
      } catch (error) {
        console.warn('Unable to persist Inkstone session', error);
      }
    },

    checkExternalChanges: async () => {
      const tabs = get().tabs.filter((tab) => Boolean(tab.path));
      for (const tab of tabs) {
        if (!tab.path || !tab.revision) continue;
        try {
          const status = await api.getDocumentStatus(tab.path);
          if (status.revision === tab.revision) continue;
          if (tab.dirty && get().externalConflicts[tab.id]) continue;
          const snapshot = await api.openDocument(tab.path);
          if (!snapshot) continue;
          if (tab.dirty) {
            set((state) => ({ externalConflicts: { ...state.externalConflicts, [tab.id]: snapshot } }));
          } else {
            set((state) => ({
              tabs: replaceTab(state.tabs, tab.id, {
                text: snapshot.text,
                savedText: snapshot.text,
                dirty: false,
                revision: snapshot.revision,
                encoding: snapshot.encoding,
                bom: snapshot.bom,
                lineEnding: snapshot.lineEnding,
                readOnly: snapshot.readOnly,
                lastSavedMs: snapshot.modifiedMs,
                decodeWarning: snapshot.hadDecodeErrors,
    viewState: { liveCursor: null, sourceCursor: null, scrollTop: 0 }
              })
            }));
            get().notify(translate(get().settings.language, 'toast.externalReloaded'));
          }
        } catch {
          // A transient lock or deletion should not interrupt typing.
        }
      }
    },

    reloadExternalChange: async (tabId) => {
      const conflict = get().externalConflicts[tabId];
      if (!conflict) return;
      set((state) => {
        const conflicts = { ...state.externalConflicts };
        delete conflicts[tabId];
        return {
          externalConflicts: conflicts,
          tabs: replaceTab(state.tabs, tabId, {
            text: conflict.text,
            savedText: conflict.text,
            dirty: false,
            revision: conflict.revision,
            encoding: conflict.encoding,
            bom: conflict.bom,
            lineEnding: conflict.lineEnding,
            readOnly: conflict.readOnly,
            lastSavedMs: conflict.modifiedMs,
            decodeWarning: conflict.hadDecodeErrors
          })
        };
      });
      get().notify(translate(get().settings.language, 'toast.externalReloaded'));
    },

    dismissExternalChange: (tabId) => set((state) => {
      const conflict = state.externalConflicts[tabId];
      const conflicts = { ...state.externalConflicts };
      delete conflicts[tabId];
      return {
        externalConflicts: conflicts,
        tabs: conflict
          ? replaceTab(state.tabs, tabId, {
              savedText: conflict.text,
              revision: conflict.revision,
              dirty: true,
              lastSavedMs: conflict.modifiedMs
            })
          : state.tabs
      };
    }),

    setSidebarView: (view) => set({ sidebarView: view }),
    toggleSidebar: () => {
      const visible = !get().sidebarVisible;
      set({ sidebarVisible: visible });
      void get().updateSettings({ showSidebar: visible });
    },
    setEditorMode: (editorMode) => set({ editorMode }),
    setEditorAccessMode: (editorAccessMode) => set({ editorAccessMode }),
    toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
    toggleTypewriterMode: () => set((state) => ({ typewriterMode: !state.typewriterMode })),
    setPreferencesOpen: (open) => set({ preferencesOpen: open, recoveryOpen: false }),
    setExportOpen: (open) => set({ exportOpen: open }),
    setImageManagerOpen: (open) => set({ imageManagerOpen: open }),
    setRecoveryOpen: (open) => set({ recoveryOpen: open, preferencesOpen: false })
  };
});

export const useActiveTab = (): DocumentTab | undefined => {
  const activeTabId = useAppStore((state) => state.activeTabId);
  return useAppStore((state) => state.tabs.find((tab) => tab.id === activeTabId));
};































