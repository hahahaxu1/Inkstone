export type ThemeMode = 'system' | 'light' | 'dark';
export type TextEncoding =
  | 'utf8'
  | 'utf16Le'
  | 'utf16Be'
  | 'gb18030'
  | 'big5'
  | 'shiftJis'
  | 'windows1252'
  | 'ibm866';
export type LineEnding = 'lf' | 'crlf';
export type SidebarView = 'documents' | 'search' | 'outline' | 'recovery';
export type EditorMode = 'live' | 'source';
export type EditorAccessMode = 'edit' | 'readonly';

export interface ExportPreset {
  id: string;
  name: string;
  format: string;
  rawTarget: string | null;
  extraArgs: string[];
  referenceDoc: string | null;
  pdfEngine: string | null;
  outputPath: string | null;
  includeStyles: boolean;
  customProgram?: string | null;
  customArgs?: string[];
}
export interface PdfLayout {
  paperSize: string;
  pageWidthMm: number;
  pageHeightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  printBackground: boolean;
  headerFooter: boolean;
  headerTitle: string;
  footerText: string;
}
export interface AppSettings {
  schemaVersion: number;
  theme: ThemeMode;
  customThemeId: string | null;
  language: 'zh-CN' | 'en-US' | string;
  autoSave: boolean;
  autoSaveIntervalSecs: number;
  copyMode: 'rich' | 'markdown' | 'plain';
  recoveryIntervalSecs: number;
  restoreLastSession: boolean;
  defaultExtension: string;
  fontSize: number;
  editorWidth: number;
  showSidebar: boolean;
  confirmExternalChanges: boolean;
  ensureFinalNewline: boolean;
  autoPairBrackets: boolean;
  smartPunctuation: boolean;
  latexMathDelimiters: boolean;
  tabSize: number;
  showCharacterCount: boolean;
  showWordCount: boolean;
  showReadingTime: boolean;
  spellCheck: boolean;
  spellLanguage: string;
  spellUserDictionaries: string[];
  imageUploader: 'none' | 'picgo' | 'piclist' | 'custom';
  picgoPath: string | null;
  piclistPath: string | null;
  customUploadCommand: string | null;
  imageStorage: 'assets' | 'sameFolder' | 'custom';
  imageCustomFolder: string | null;
  rememberRecentFiles: boolean;
  recentFiles: string[];
  recentFolders: string[];
  pinnedFolders: string[];
  lastWorkspace: string | null;
  pandocPath: string | null;
  defaultExportFolder: string | null;
  imageExportWidth: number;
  imageExportQuality: number;
  exportPresets: ExportPreset[];
  pdfLayout: PdfLayout;
  customShortcuts: Record<string, string>;
}

export interface ShellIntegrationStatus {
  fileAssociation: boolean;
  explorerNew: boolean;
  shellCommand: boolean;
  executable: string;
  commandDirectory: string;
}
export interface SpellDictionaryInfo {
  id: string;
  name: string;
  affPath: string;
  dicPath: string;
  personal: boolean;
}

export interface SpellDictionaryContent {
  aff: string;
  dic: string;
}
export interface ThemeManifest {
  id: string;
  name: string;
  author: string;
  version: string;
  dark: boolean;
  description: string;
  css: string;
}

export interface CustomTheme {
  manifest: ThemeManifest;
  directory: string;
}
export interface AppPaths {
  configDir: string;
  dataDir: string;
  recoveryDir: string;
  themesDir: string;
  dictionariesDir: string;
}

export interface DocumentSnapshot {
  path: string;
  name: string;
  text: string;
  encoding: TextEncoding;
  bom: boolean;
  lineEnding: LineEnding;
  revision: string;
  sizeBytes: number;
  modifiedMs: number;
  readOnly: boolean;
  hadDecodeErrors: boolean;
}

export interface SaveDocumentRequest {
  path: string | null;
  title: string;
  text: string;
  encoding: TextEncoding;
  bom: boolean;
  lineEnding: LineEnding;
  expectedRevision: string | null;
  saveAs: boolean;
}

export interface SaveDocumentResult {
  path: string;
  name: string;
  revision: string;
  sizeBytes: number;
  modifiedMs: number;
  encoding: TextEncoding;
  bom: boolean;
  lineEnding: LineEnding;
}

export interface RecoveryDraftSummary {
  id: string;
  title: string;
  sourcePath: string | null;
  preview: string;
  createdMs: number;
  updatedMs: number;
  characters: number;
}

export interface RecoveryDraft {
  id: string;
  title: string;
  sourcePath: string | null;
  text: string;
  encoding: TextEncoding;
  bom: boolean;
  lineEnding: LineEnding;
  createdMs: number;
  updatedMs: number;
}

export interface WorkspaceEntry {
  path: string;
  name: string;
  relativePath: string;
  parentRelativePath: string;
  isDirectory: boolean;
  isMarkdown: boolean;
  sizeBytes: number;
  modifiedMs: number;
}

export interface WorkspaceSnapshot {
  root: string;
  name: string;
  entries: WorkspaceEntry[];
  fileCount: number;
  directoryCount: number;
  truncated: boolean;
}

export interface WorkspaceSearchRequest {
  root: string;
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  maxResults: number;
}

export interface WorkspaceSearchResult {
  path: string;
  name: string;
  relativePath: string;
  lineNumber: number;
  columnNumber: number;
  preview: string;
  matchedText: string;
}

export interface WorkspaceSearchBatch {
  searchId: string;
  results: WorkspaceSearchResult[];
  done: boolean;
  error: AppError | null;
}

export interface CustomExportRequest {
  sourcePath?: string | null;
  markdown: string;
  title: string;
  program: string;
  args: string[];
  outputPath: string;
}

export interface PdfExportRequest {
  layout: PdfLayout;
  title: string;
  html: string;
  outputPath?: string | null;
}
export interface ExportHtmlRequest {
  title: string;
  bodyHtml: string;
  standalone: boolean;
  includeStyles: boolean;
  outputPath?: string | null;
}

export interface ExportResult {
  path: string;
  format: string;
}

export interface ImageExportRequest {
  title: string;
  dataUrl: string;
  format: 'png' | 'jpeg';
}
export interface PandocInfo {
  available: boolean;
  path: string;
  version: string;
  error: string | null;
}

export interface PandocExportRequest {
  sourcePath?: string | null;
  markdown: string;
  title: string;
  target: string;
  rawTarget?: string | null;
  outputPath?: string | null;
  pandocPath?: string | null;
  extraArgs: string[];
  referenceDoc?: string | null;
  pdfEngine?: string | null;
}

export interface PandocImportRequest {
  path?: string | null;
  pandocPath?: string | null;
}

export interface PandocImportResult {
  path: string;
  markdown: string;
  title: string;
}
export interface ImageImportFile {
  name: string;
  mimeType: string;
  data: number[];
}

export interface ImagePathImportRequest {
  documentPath: string;
  storageMode?: 'assets' | 'sameFolder' | 'custom';
  customFolder?: string | null;
  workspaceRoot?: string | null;
  sources: string[];
  moveSource?: boolean;
}

export interface ImagePathImportResult {
  source: string;
  imported: ImportedImage;
}
export interface ImageImportRequest {
  documentPath: string;
  storageMode?: 'assets' | 'sameFolder' | 'custom';
  customFolder?: string | null;
  workspaceRoot?: string | null;
  files: ImageImportFile[];
}

export interface ImageUploaderTestRequest {
  adapter: 'picgo' | 'piclist' | 'custom';
  executable?: string | null;
  customCommand?: string | null;
}

export interface ImageUploadRequest {
  source: string;
  documentPath: string;
  storageMode?: 'assets' | 'sameFolder' | 'custom';
  customFolder?: string | null;
  workspaceRoot?: string | null;
  adapter: string;
  executable?: string | null;
  customCommand?: string | null;
}

export interface ImageUploadResult {
  url: string;
  output: string;
}
export interface ImportedImage {
  assetPath: string;
  markdownPath: string;
  tokenUrl: string;
}
export interface DocumentStatus {
  path: string;
  revision: string;
  sizeBytes: number;
  modifiedMs: number;
  readOnly: boolean;
}

export interface EditorViewState {
  liveCursor: number | null;
  sourceCursor: number | null;
  scrollTop: number;
}

export interface SessionDocumentState {
  path: string;
  liveCursor: number | null;
  sourceCursor: number | null;
  scrollTop: number;
}
export interface SessionSnapshot {
  openPaths: string[];
  activePath: string | null;
  workspaceRoot: string | null;
  editorMode: EditorMode;
  editorAccessMode: EditorAccessMode;
  sidebarVisible: boolean;
  documents: SessionDocumentState[];
}

export interface DocumentTab {
  id: string;
  documentKey: string;
  path: string | null;
  title: string;
  text: string;
  savedText: string;
  encoding: TextEncoding;
  bom: boolean;
  lineEnding: LineEnding;
  revision: string | null;
  readOnly: boolean;
  dirty: boolean;
  recoveryId: string | null;
  lastSavedMs: number | null;
  decodeWarning: boolean;
  viewState: EditorViewState;
}

export interface AppError {
  code: string;
  message: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  schemaVersion: 1,
  theme: 'system',
  customThemeId: null,
  language: 'zh-CN',
  autoSave: false,
  autoSaveIntervalSecs: 300,
  copyMode: 'rich',
  recoveryIntervalSecs: 5,
  restoreLastSession: true,
  defaultExtension: 'md',
  fontSize: 17,
  editorWidth: 760,
  showSidebar: true,
  confirmExternalChanges: true,
  ensureFinalNewline: false,
  autoPairBrackets: true,
  smartPunctuation: true,
  latexMathDelimiters: true,
  tabSize: 2,
  showCharacterCount: true,
  showWordCount: true,
  showReadingTime: true,
  spellCheck: true,
  spellLanguage: 'en',
  spellUserDictionaries: [],
  imageUploader: 'none',
  picgoPath: null,
  piclistPath: null,
  customUploadCommand: null,
  imageStorage: 'assets',
  imageCustomFolder: null,
  rememberRecentFiles: true,
  recentFiles: [],
  recentFolders: [],
  pinnedFolders: [],
  lastWorkspace: null,
  pandocPath: null,
  defaultExportFolder: null,
  imageExportWidth: 900,
  imageExportQuality: 0.94,
  exportPresets: [],
  pdfLayout: {
    paperSize: 'a4',
    pageWidthMm: 210,
    pageHeightMm: 297,
    marginTopMm: 20,
    marginBottomMm: 20,
    marginLeftMm: 18,
    marginRightMm: 18,
    printBackground: true,
    headerFooter: false,
    headerTitle: '',
    footerText: ''
  },
  customShortcuts: {}
};






























