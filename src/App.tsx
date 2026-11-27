import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { applyTheme, useAppStore } from './store/appStore';
import { api, appWindow, isTauri } from './lib/tauri';
import { translate } from './lib/i18n';
import { TitleBar } from './components/TitleBar';
import { TabBar } from './components/TabBar';
import { Sidebar } from './components/Sidebar';
import { EditorPane } from './components/EditorPane';
import { StatusBar } from './components/StatusBar';
import { PreferencesDialog } from './components/PreferencesDialog';
import { RecoveryDialog } from './components/RecoveryDialog';
import { Toast, UnsavedDialog } from './components/Dialogs';
import { emitEditorCommand, emitInsertImagePaths } from './editor/actions';
import type { EditorAction } from './editor/actions';
import { commandForEvent, shouldHandleGlobalShortcut, shortcutBindings } from './lib/shortcuts';
import { QuickOpen } from './components/QuickOpen';
import { ExternalChangeDialog } from './components/ExternalChangeDialog';
import { ExportDialog } from './components/ExportDialog';
import { ImageManagerDialog } from './components/ImageManagerDialog';

export default function App() {
  const initialize = useAppStore((state) => state.initialize);
  const settings = useAppStore((state) => state.settings);
  const activeTabId = useAppStore((state) => state.activeTabId);
  const focusMode = useAppStore((state) => state.focusMode);
  const initialized = useAppStore((state) => state.initialized);
  const tabs = useAppStore((state) => state.tabs);
  const editorMode = useAppStore((state) => state.editorMode);
  const editorAccessMode = useAppStore((state) => state.editorAccessMode);
  const sidebarVisible = useAppStore((state) => state.sidebarVisible);
  const workspace = useAppStore((state) => state.workspace);
  const workspaceRoot = workspace?.root ?? null;
  const recentFiles = useAppStore((state) => state.settings.recentFiles);
  const quickOpenVisible = useAppStore((state) => state.quickOpenVisible);
  const persistSession = useAppStore((state) => state.persistSession);
  const checkExternalChanges = useAppStore((state) => state.checkExternalChanges);
  const openWorkspace = useAppStore((state) => state.openWorkspace);
  const importWithPandoc = useAppStore((state) => state.importWithPandoc);
  const setQuickOpenVisible = useAppStore((state) => state.setQuickOpenVisible);
  const reopenClosedTab = useAppStore((state) => state.reopenClosedTab);
  const setSidebarView = useAppStore((state) => state.setSidebarView);
  const sessionSignature = tabs.map((tab) => `${tab.id}:${tab.path ?? ''}`).join('|');
const viewStateSignature = tabs.map((tab) => `${tab.id}:${tab.viewState.liveCursor ?? ''}:${tab.viewState.sourceCursor ?? ''}:${tab.viewState.scrollTop}`).join('|');
  const windowCloseRequested = useAppStore((state) => state.windowCloseRequested);
  const createTab = useAppStore((state) => state.createTab);
  const openDocument = useAppStore((state) => state.openDocument);
  const saveActive = useAppStore((state) => state.saveActive);
  const saveAll = useAppStore((state) => state.saveAll);
  const setPreferencesOpen = useAppStore((state) => state.setPreferencesOpen);
  const setExportOpen = useAppStore((state) => state.setExportOpen);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const requestCloseTab = useAppStore((state) => state.requestCloseTab);
  const requestWindowClose = useAppStore((state) => state.requestWindowClose);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    document.documentElement.lang = settings.language;
    applyTheme(settings);
    if (settings.theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => applyTheme(settings);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [settings]);

  useEffect(() => {
    const bindings = shortcutBindings(settings.customShortcuts);
    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldHandleGlobalShortcut(event.target)) return;
      const command = commandForEvent(event, bindings);
      if (!command) return;
      event.preventDefault();
      event.stopPropagation();
      switch (command) {
        case 'command.new': createTab(); break;
        case 'command.newWindow': void api.newWindow(); break;
        case 'command.open': void openDocument(); break;
        case 'command.openFolder': void openWorkspace(); break;
        case 'command.quickOpen': setQuickOpenVisible(true); break;
        case 'command.reopenClosed': void reopenClosedTab(); break;
        case 'command.save': void saveActive(false); break;
        case 'command.saveAs': void saveActive(true); break;
        case 'command.saveAll': void saveAll(); break;
        case 'command.export': setExportOpen(true); break;
        case 'command.searchFolder': setSidebarView('search'); if (!sidebarVisible) toggleSidebar(); break;
        case 'command.find': emitEditorCommand('find'); break;
        case 'command.replace': emitEditorCommand('replace'); break;
        case 'command.preferences': setPreferencesOpen(true); break;
        case 'command.toggleSidebar': toggleSidebar(); break;
        case 'command.closeWindow': requestWindowClose(); break;
        case 'command.closeTab': if (activeTabId) requestCloseTab(activeTabId); break;
        case 'view.focus': emitEditorCommand('focus'); break;
        case 'view.typewriter': emitEditorCommand('typewriter'); break;
        case 'view.sourceMode': emitEditorCommand('sourceMode'); break;
        case 'view.liveMode': emitEditorCommand('liveMode'); break;
        default:
          if (command.startsWith('editor.')) emitEditorCommand(command.slice(7) as EditorAction);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeTabId, createTab, openDocument, openWorkspace, reopenClosedTab, requestCloseTab, requestWindowClose, saveActive, saveAll, setExportOpen, setPreferencesOpen, setQuickOpenVisible, setSidebarView, settings.customShortcuts, sidebarVisible, toggleSidebar]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<string[]>('inkstone://single-instance', (event) => {
      const candidate = [...event.payload].reverse().find((value) => /\.(md|markdown|mdown|mkd|txt)$/i.test(value));
      if (candidate) void openDocument(candidate);
    }).then((dispose) => {
      if (disposed) dispose();
      else unlisten = dispose;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [openDocument]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow().onCloseRequested((event) => {
      const dirtyTabs = useAppStore.getState().tabs.filter((tab) => tab.dirty);
      if (dirtyTabs.length === 0) return;
      event.preventDefault();
      requestWindowClose();
    }).then((dispose) => {
      if (disposed) dispose();
      else unlisten = dispose;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [requestWindowClose]);

  useEffect(() => {
    if (!windowCloseRequested) return;
    void appWindow.destroy().catch((error) => {
      console.error('Unable to destroy Inkstone window', error);
      void appWindow.close();
    });
  }, [windowCloseRequested]);

  useEffect(() => {
    if (!settings.customThemeId) {
      document.getElementById('inkstone-custom-theme')?.remove();
      return;
    }
    let cancelled = false;
    void api.getThemeCss(settings.customThemeId).then((css) => {
      if (cancelled) return;
      let style = document.getElementById('inkstone-custom-theme') as HTMLStyleElement | null;
      if (!style) {
        style = document.createElement('style');
        style.id = 'inkstone-custom-theme';
        document.head.appendChild(style);
      }
      style.textContent = css;
    }).catch((error) => console.warn('Unable to load Inkstone theme', error));
    return () => { cancelled = true; };
  }, [settings.customThemeId]);

  useEffect(() => {
    if (!initialized) return;
    const params = new URLSearchParams(window.location.search);
    const initialPath = params.get('open');
    if (!initialPath) return;
    params.delete('open');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    void openDocument(initialPath);
  }, [initialized, openDocument]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow().onDragDropEvent(async (event) => {
      if (event.payload.type !== 'drop') return;
      for (const path of event.payload.paths) {
        try {
          const kind = await api.getPathKind(path);
          if (kind === 'directory') {
            await openWorkspace(path);
          } else if (/\.(?:md|markdown|mdown|mkd|txt)$/i.test(path)) {
            await openDocument(path);
          } else if (/\.(?:png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(path)) {
            emitInsertImagePaths([path]);
          } else {
            await importWithPandoc(path);
          }
        } catch (error) {
          useAppStore.getState().notify(error instanceof Error ? error.message : String(error), 'error');
        }
      }
    }).then((dispose) => {
      if (disposed) dispose();
      else unlisten = dispose;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [importWithPandoc, openDocument, openWorkspace]);

  useEffect(() => {
    if (isTauri()) return;
    const guard = (event: BeforeUnloadEvent) => {
      if (useAppStore.getState().tabs.some((tab) => tab.dirty)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, []);

  useEffect(() => {
    if (!initialized) return;
    const timer = window.setTimeout(() => void persistSession(), 600);
    return () => window.clearTimeout(timer);
  }, [activeTabId, editorAccessMode, editorMode, initialized, persistSession, sessionSignature, viewStateSignature, sidebarVisible, workspaceRoot]);

  useEffect(() => {
    if (!initialized || !isTauri()) return;
    let running = false;
    const check = () => {
      if (running || document.visibilityState !== 'visible') return;
      running = true;
      void checkExternalChanges().finally(() => { running = false; });
    };
    const first = window.setTimeout(check, 1500);
    const interval = window.setInterval(check, 5000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [checkExternalChanges, initialized]);
  return (
    <div className={`app-window ${focusMode ? 'is-focus-mode' : ''}`}>
      <TitleBar />
      <TabBar />
      <div className="workspace">
        <Sidebar />
        <EditorPane />
      </div>
      <StatusBar />
      <PreferencesDialog />
      <RecoveryDialog />
      <UnsavedDialog />
      <QuickOpen
        visible={quickOpenVisible}
        workspace={workspace}
        recentFiles={recentFiles}
        t={(key, variables) => translate(useAppStore.getState().settings.language, key, variables)}
        onClose={() => setQuickOpenVisible(false)}
        onOpen={(path) => void openDocument(path)}
      />
      <ExportDialog />
      <ImageManagerDialog />
      <ExternalChangeDialog />
      <Toast />
    </div>
  );
}













