import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen } from '@tauri-apps/api/event';
import {
  AppPaths,
  AppSettings,
  CustomTheme,
  CustomExportRequest,
  DEFAULT_SETTINGS,
  DocumentSnapshot,
  DocumentStatus,
  ExportHtmlRequest,
  ExportResult,
  ImageExportRequest,
  PandocExportRequest,
  PandocImportRequest,
  PandocImportResult,
  PandocInfo,
  PdfExportRequest,
  ImageImportRequest,
  ImagePathImportRequest,
  ImagePathImportResult,
  ImportedImage,
  ImageUploadRequest,
  ImageUploaderTestRequest,
  ImageUploadResult,
  RecoveryDraft,
  RecoveryDraftSummary,
  SaveDocumentRequest,
  SaveDocumentResult,
  SessionSnapshot,
  SpellDictionaryContent,
  SpellDictionaryInfo,
  ShellIntegrationStatus,
  WorkspaceSearchBatch,
  WorkspaceSearchRequest,
  WorkspaceSnapshot
} from './types';

const browserSettingsKey = 'inkstone.browser.settings';
const browserRecoveryKey = 'inkstone.browser.recovery';
const browserSessionKey = 'inkstone.browser.session';

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function browserSettings(): AppSettings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(browserSettingsKey) || '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function browserRecovery(): RecoveryDraftSummary[] {
  try {
    return JSON.parse(localStorage.getItem(browserRecoveryKey) || '[]') as RecoveryDraftSummary[];
  } catch {
    return [];
  }
}

function createBrowserSnapshot(file: File, text: string): DocumentSnapshot {
  return {
    path: `browser://${file.name}`,
    name: file.name,
    text,
    encoding: 'utf8',
    bom: false,
    lineEnding: 'lf',
    revision: `sha256:browser-${Date.now()}`,
    sizeBytes: file.size,
    modifiedMs: file.lastModified,
    readOnly: false,
    hadDecodeErrors: false
  };
}

async function pickBrowserFile(): Promise<DocumentSnapshot | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.markdown,.mdown,.mkd,.txt,.text,text/markdown,text/plain';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        resolve(createBrowserSnapshot(file, await file.text()));
      } catch (error) {
        reject(error);
      }
    });
    input.click();
  });
}

export const api = {
  isMainWindow(): boolean {
    return !isTauri() || getCurrentWindow().label === 'main';
  },

  async newWindow(): Promise<void> {
    if (!isTauri()) {
      window.open(window.location.href, '_blank', 'noopener');
      return;
    }
    return invoke<void>('new_window');
  },
  async getShellIntegrationStatus(): Promise<ShellIntegrationStatus> {
    if (!isTauri()) return { fileAssociation: false, explorerNew: false, shellCommand: false, executable: '', commandDirectory: '' };
    return invoke<ShellIntegrationStatus>('get_shell_integration_status');
  },

  async installShellIntegration(): Promise<ShellIntegrationStatus> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Windows integration is available in the desktop app.' };
    return invoke<ShellIntegrationStatus>('install_shell_integration');
  },

  async uninstallShellIntegration(): Promise<ShellIntegrationStatus> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Windows integration is available in the desktop app.' };
    return invoke<ShellIntegrationStatus>('uninstall_shell_integration');
  },
  async listSpellDictionaries(): Promise<SpellDictionaryInfo[]> {
    if (!isTauri()) return [];
    return invoke<SpellDictionaryInfo[]>('list_spell_dictionaries');
  },

  async readSpellDictionary(id: string): Promise<SpellDictionaryContent> {
    return invoke<SpellDictionaryContent>('read_spell_dictionary', { id });
  },

  async addSpellWord(language: string, word: string): Promise<void> {
    if (!isTauri()) return;
    return invoke<void>('add_spell_word', { language, word });
  },

  async openDictionariesFolder(): Promise<void> {
    if (!isTauri()) return;
    return invoke<void>('open_dictionaries_folder');
  },
  async listCustomThemes(): Promise<CustomTheme[]> {
    if (!isTauri()) return [];
    return invoke<CustomTheme[]>('list_custom_themes');
  },

  async getThemeCss(id: string): Promise<string> {
    if (!isTauri()) return '';
    return invoke<string>('get_theme_css', { id });
  },

  async openThemesFolder(): Promise<void> {
    if (!isTauri()) return;
    return invoke<void>('open_themes_folder');
  },
  async getAppPaths(): Promise<AppPaths> {
    if (!isTauri()) {
      return {
        configDir: 'browser://config',
        dataDir: 'browser://data',
        recoveryDir: 'browser://recovery',
        themesDir: 'browser://themes',
        dictionariesDir: 'browser://dictionaries'
      };
    }
    return invoke<AppPaths>('get_app_paths');
  },

  async getSettings(): Promise<AppSettings> {
    if (!isTauri()) return browserSettings();
    return invoke<AppSettings>('get_settings');
  },

  async updateSettings(settings: AppSettings): Promise<AppSettings> {
    if (!isTauri()) {
      localStorage.setItem(browserSettingsKey, JSON.stringify(settings));
      return settings;
    }
    return invoke<AppSettings>('update_settings', { settings });
  },

  async resetSettings(): Promise<AppSettings> {
    if (!isTauri()) {
      localStorage.setItem(browserSettingsKey, JSON.stringify(DEFAULT_SETTINGS));
      return { ...DEFAULT_SETTINGS };
    }
    return invoke<AppSettings>('reset_settings');
  },

  async openDocument(path?: string | null): Promise<DocumentSnapshot | null> {
    if (!isTauri()) return pickBrowserFile();
    return invoke<DocumentSnapshot | null>('open_document', { path: path ?? null });
  },

  async saveDocument(request: SaveDocumentRequest): Promise<SaveDocumentResult> {
    if (!isTauri()) {
      const blob = new Blob([request.text], { type: 'text/markdown;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${request.title || 'Untitled'}.${request.saveAs ? 'md' : 'md'}`;
      link.click();
      URL.revokeObjectURL(link.href);
      return {
        path: `browser://${link.download}`,
        name: link.download,
        revision: `sha256:browser-${Date.now()}`,
        sizeBytes: blob.size,
        modifiedMs: Date.now(),
        encoding: request.encoding,
        bom: request.bom,
        lineEnding: request.lineEnding
      };
    }
    return invoke<SaveDocumentResult>('save_document', { request });
  },

  async saveRecoverySnapshot(draft: {
    documentKey: string;
    title: string;
    sourcePath: string | null;
    text: string;
    encoding: SaveDocumentRequest['encoding'];
    bom: boolean;
    lineEnding: SaveDocumentRequest['lineEnding'];
  }): Promise<RecoveryDraftSummary> {
    if (!isTauri()) {
      const now = Date.now();
      const id = `browser-${draft.documentKey}`;
      const summary: RecoveryDraftSummary = {
        id,
        title: draft.title,
        sourcePath: draft.sourcePath,
        preview: draft.text.trim().slice(0, 120) || 'Empty recovery draft',
        createdMs: now,
        updatedMs: now,
        characters: draft.text.length
      };
      const drafts = browserRecovery().filter((item) => item.id !== id);
      localStorage.setItem(browserRecoveryKey, JSON.stringify([summary, ...drafts]));
      return summary;
    }
    return invoke<RecoveryDraftSummary>('save_recovery_snapshot', { request: draft });
  },

  async getRecoveryDrafts(): Promise<RecoveryDraftSummary[]> {
    if (!isTauri()) return browserRecovery();
    return invoke<RecoveryDraftSummary[]>('get_recovery_drafts');
  },

  async getRecoveryDraft(id: string): Promise<RecoveryDraft> {
    if (!isTauri()) {
      const summary = browserRecovery().find((item) => item.id === id);
      if (!summary) throw new Error('Recovery draft not found');
      return {
        ...summary,
        text: summary.preview,
        encoding: 'utf8',
        bom: false,
        lineEnding: 'lf'
      };
    }
    return invoke<RecoveryDraft>('get_recovery_draft', { id });
  },

  async openWorkspace(path?: string | null): Promise<WorkspaceSnapshot | null> {
    if (!isTauri()) {
      throw { code: 'desktop_only', message: 'Folder workspaces are available in the desktop app.' };
    }
    return invoke<WorkspaceSnapshot | null>('open_workspace', { path: path ?? null });
  },

  async refreshWorkspace(root: string): Promise<WorkspaceSnapshot> {
    return invoke<WorkspaceSnapshot>('refresh_workspace', { root });
  },

  async createWorkspaceEntry(root: string, parentRelative: string, name: string, isDirectory: boolean): Promise<WorkspaceSnapshot> {
    return invoke<WorkspaceSnapshot>('create_workspace_entry', { root, parentRelative, name, isDirectory });
  },

  async renameWorkspaceEntry(root: string, path: string, newName: string): Promise<WorkspaceSnapshot> {
    return invoke<WorkspaceSnapshot>('rename_workspace_entry', { root, path, newName });
  },

  async duplicateWorkspaceEntry(root: string, path: string): Promise<WorkspaceSnapshot> {
    return invoke<WorkspaceSnapshot>('duplicate_workspace_entry', { root, path });
  },

  async deleteWorkspaceEntry(root: string, path: string): Promise<WorkspaceSnapshot> {
    return invoke<WorkspaceSnapshot>('delete_workspace_entry', { root, path });
  },

  async startWorkspaceSearch(request: WorkspaceSearchRequest): Promise<string> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Workspace search is available in the desktop app.' };
    return invoke<string>('start_workspace_search', { request });
  },

  async watchWorkspace(root: string): Promise<void> {
    if (!isTauri()) return;
    return invoke<void>('watch_workspace', { root });
  },

  async unwatchWorkspace(): Promise<void> {
    if (!isTauri()) return;
    return invoke<void>('unwatch_workspace');
  },

  async onWorkspaceChanged(handler: (event: { root: string; kind: string; paths: string[] }) => void): Promise<() => void> {
    if (!isTauri()) return () => undefined;
    return listen<{ root: string; kind: string; paths: string[] }>('inkstone://workspace-changed', (event) => handler(event.payload));
  },
  async onWorkspaceSearchBatch(handler: (batch: WorkspaceSearchBatch) => void): Promise<() => void> {
    if (!isTauri()) return () => undefined;
    return listen<WorkspaceSearchBatch>('inkstone://search-batch', (event) => handler(event.payload));
  },

  async exportHtml(request: ExportHtmlRequest): Promise<ExportResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'HTML export is available in the desktop app.' };
    return invoke<ExportResult>('export_html', { request });
  },

  async exportPdf(request: PdfExportRequest): Promise<ExportResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'PDF export is available in the desktop app.' };
    return invoke<ExportResult>('export_pdf', { request });
  },
  async exportImageData(request: ImageExportRequest): Promise<ExportResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image export is available in the desktop app.' };
    return invoke<ExportResult>('export_image_data', { request });
  },
  async getPandocInfo(pandocPath?: string | null): Promise<PandocInfo> {
    if (!isTauri()) return { available: false, path: '', version: '', error: 'Pandoc is available in the desktop app.' };
    return invoke<PandocInfo>('get_pandoc_info', { pandocPath: pandocPath ?? null });
  },

  async exportWithPandoc(request: PandocExportRequest): Promise<ExportResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Pandoc export is available in the desktop app.' };
    return invoke<ExportResult>('export_with_pandoc', { request });
  },
  async runCustomExport(request: CustomExportRequest): Promise<ExportResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Custom export is available in the desktop app.' };
    return invoke<ExportResult>('run_custom_export', { request });
  },

  async importWithPandoc(request: PandocImportRequest): Promise<PandocImportResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Pandoc import is available in the desktop app.' };
    return invoke<PandocImportResult>('import_with_pandoc', { request });
  },
  async resolveImageAsset(path: string, documentPath: string, workspaceRoot?: string | null): Promise<string> {
    if (!isTauri()) return path;
    return invoke<string>('resolve_image_asset', { path, documentPath, workspaceRoot: workspaceRoot ?? null });
  },

  async copyImageToClipboard(source: string, documentPath: string, workspaceRoot?: string | null): Promise<void> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image clipboard is available in the desktop app.' };
    return invoke<void>('copy_image_to_clipboard', { source, documentPath, workspaceRoot: workspaceRoot ?? null });
  },
  async openImageSource(source: string, documentPath: string, workspaceRoot?: string | null, reveal = false): Promise<void> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Opening image locations is available in the desktop app.' };
    return invoke<void>('open_image_source', { source, documentPath, workspaceRoot: workspaceRoot ?? null, reveal });
  },
  async deleteImageFile(source: string, documentPath: string, workspaceRoot?: string | null): Promise<void> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image file deletion is available in the desktop app.' };
    return invoke<void>('delete_image_file', { source, documentPath, workspaceRoot: workspaceRoot ?? null });
  },
  async uploadImage(request: ImageUploadRequest): Promise<ImageUploadResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image upload is available in the desktop app.' };
    return invoke<ImageUploadResult>('upload_image', { request });
  },
  async testImageUploader(request: ImageUploaderTestRequest): Promise<ImageUploadResult> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image uploader tests are available in the desktop app.' };
    return invoke<ImageUploadResult>('test_image_uploader', { request });
  },
  async importImagePaths(request: ImagePathImportRequest): Promise<ImagePathImportResult[]> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image import is available in the desktop app.' };
    return invoke<ImagePathImportResult[]>('import_image_paths', { request });
  },
  async pickImageAssets(documentPath: string, workspaceRoot?: string | null, storageMode?: string | null, customFolder?: string | null): Promise<ImportedImage[]> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image insertion is available in the desktop app.' };
    return invoke<ImportedImage[]>('pick_image_assets', { documentPath, workspaceRoot: workspaceRoot ?? null, storageMode: storageMode ?? null, customFolder: customFolder ?? null });
  },
  async importImageAssets(request: ImageImportRequest): Promise<ImportedImage[]> {
    if (!isTauri()) throw { code: 'desktop_only', message: 'Image insertion is available in the desktop app.' };
    return invoke<ImportedImage[]>('import_image_assets', { request });
  },
  async getDocumentStatus(path: string): Promise<DocumentStatus> {
    return invoke<DocumentStatus>('get_document_status', { path });
  },

  async getPathKind(path: string): Promise<'directory' | 'file'> {
    return invoke<'directory' | 'file'>('get_path_kind', { path });
  },
  async takeInitialPath(): Promise<string | null> {
    if (!isTauri()) return null;
    return invoke<string | null>('take_initial_path');
  },
  async getSession(): Promise<SessionSnapshot | null> {
    if (!isTauri()) {
      try {
        return JSON.parse(localStorage.getItem(browserSessionKey) || 'null') as SessionSnapshot | null;
      } catch {
        return null;
      }
    }
    return invoke<SessionSnapshot | null>('get_session');
  },

  async updateSession(session: SessionSnapshot): Promise<void> {
    if (!isTauri()) {
      localStorage.setItem(browserSessionKey, JSON.stringify(session));
      return;
    }
    return invoke<void>('update_session', { session });
  },

  async discardRecovery(id: string): Promise<void> {
    if (!isTauri()) {
      localStorage.setItem(
        browserRecoveryKey,
        JSON.stringify(browserRecovery().filter((item) => item.id !== id))
      );
      return;
    }
    return invoke<void>('discard_recovery', { id });
  }
};

export const appWindow = {
  minimize: () => (isTauri() ? getCurrentWindow().minimize() : Promise.resolve()),
  toggleMaximize: () => (isTauri() ? getCurrentWindow().toggleMaximize() : Promise.resolve()),
  close: () => (isTauri() ? getCurrentWindow().close() : Promise.resolve()),
  destroy: () => (isTauri() ? getCurrentWindow().destroy() : Promise.resolve()),
  isMaximized: () => (isTauri() ? getCurrentWindow().isMaximized() : Promise.resolve(false))
};


















