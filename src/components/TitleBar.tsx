import { useEffect, useRef, useState } from 'react';
import { api, appWindow } from '../lib/tauri';
import { translate, MessageKey } from '../lib/i18n';
import { useActiveTab, useAppStore } from '../store/appStore';
import { Icon } from './Icon';
import { emitEditorCommand } from '../editor/actions';

interface MenuItem {
  labelKey?: MessageKey;
  label?: string;
  shortcut?: string;
  action?: () => void;
  disabled?: boolean;
  separator?: boolean;
  checked?: boolean;
}

interface MenuDefinition {
  id: string;
  labelKey: MessageKey;
  items: MenuItem[];
}

export function TitleBar() {
  const settings = useAppStore((state) => state.settings);
  const activeTab = useActiveTab();
  const createTab = useAppStore((state) => state.createTab);
  const openDocument = useAppStore((state) => state.openDocument);
  const importWithPandoc = useAppStore((state) => state.importWithPandoc);
  const openWorkspace = useAppStore((state) => state.openWorkspace);
  const setQuickOpenVisible = useAppStore((state) => state.setQuickOpenVisible);
  const reopenClosedTab = useAppStore((state) => state.reopenClosedTab);
  const saveActive = useAppStore((state) => state.saveActive);
  const saveAll = useAppStore((state) => state.saveAll);
  const setPreferencesOpen = useAppStore((state) => state.setPreferencesOpen);
  const setExportOpen = useAppStore((state) => state.setExportOpen);
  const setImageManagerOpen = useAppStore((state) => state.setImageManagerOpen);
  const setRecoveryOpen = useAppStore((state) => state.setRecoveryOpen);
  const requestWindowClose = useAppStore((state) => state.requestWindowClose);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const sidebarVisible = useAppStore((state) => state.sidebarVisible);
  const editorMode = useAppStore((state) => state.editorMode);
  const editorAccessMode = useAppStore((state) => state.editorAccessMode);
  const focusMode = useAppStore((state) => state.focusMode);
  const typewriterMode = useAppStore((state) => state.typewriterMode);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const t = (key: MessageKey) => translate(settings.language, key);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const run = (action?: () => void) => {
    setOpenMenu(null);
    action?.();
  };

  const recentMenuItems: MenuItem[] = [];
  if (settings.pinnedFolders.length > 0) {
    recentMenuItems.push(
      { separator: true },
      { labelKey: 'command.pinnedFolders', disabled: true },
      ...settings.pinnedFolders.slice(0, 5).map((path): MenuItem => ({
        label: compactPath(path),
        action: () => void openWorkspace(path)
      }))
    );
  }
  if (settings.recentFolders.length > 0) {
    recentMenuItems.push(
      { separator: true },
      { labelKey: 'command.recentFolders', disabled: true },
      ...settings.recentFolders.slice(0, 5).map((path): MenuItem => ({
        label: compactPath(path),
        action: () => void openWorkspace(path)
      }))
    );
  }
  if (settings.recentFiles.length > 0) {
    recentMenuItems.push(
      { separator: true },
      { labelKey: 'command.recentFiles', disabled: true },
      ...settings.recentFiles.slice(0, 6).map((path): MenuItem => ({
        label: compactPath(path),
        action: () => void openDocument(path)
      })),
      {
        labelKey: 'command.clearRecent',
        action: () => void updateSettings({ recentFiles: [], recentFolders: [] })
      }
    );
  }

  const menus: MenuDefinition[] = [
    {
      id: 'file',
      labelKey: 'menu.file',
      items: [
        { labelKey: 'command.new', shortcut: 'Ctrl+N', action: createTab },
        { labelKey: 'command.newWindow', shortcut: 'Ctrl+Shift+N', action: () => void api.newWindow() },
        { labelKey: 'command.open', shortcut: 'Ctrl+O', action: () => void openDocument() },
        { labelKey: 'command.importPandoc', action: () => void importWithPandoc() },
        { labelKey: 'command.openFolder', shortcut: 'Ctrl+Shift+O', action: () => void openWorkspace() },
        { labelKey: 'command.quickOpen', shortcut: 'Ctrl+P', action: () => setQuickOpenVisible(true) },
        { labelKey: 'command.reopenClosed', shortcut: 'Ctrl+Shift+T', action: () => void reopenClosedTab() },
        ...recentMenuItems,
        { labelKey: 'command.save', shortcut: 'Ctrl+S', action: () => void saveActive(false) },
        { labelKey: 'command.saveAs', shortcut: 'Ctrl+Shift+S', action: () => void saveActive(true) },
        { labelKey: 'command.saveAll', shortcut: 'Ctrl+Alt+S', action: () => void saveAll() },
        { separator: true },
        { labelKey: 'command.recovery', action: () => setRecoveryOpen(true) },
        { labelKey: 'command.export', shortcut: 'Ctrl+Shift+E', action: () => setExportOpen(true) },
        { labelKey: 'command.preferences', shortcut: 'Ctrl+,', action: () => setPreferencesOpen(true) },
        { separator: true },
        { labelKey: 'command.quit', action: requestWindowClose }
      ]
    },
    {
      id: 'edit',
      labelKey: 'menu.edit',
      items: [
        { labelKey: 'command.undo', shortcut: 'Ctrl+Z', action: () => emitEditorCommand('undo') },
        { labelKey: 'command.redo', shortcut: 'Ctrl+Y', action: () => emitEditorCommand('redo') },
        { separator: true },
        { labelKey: 'command.cut', shortcut: 'Ctrl+X', action: () => document.execCommand('cut') },
        { labelKey: 'command.copy', shortcut: 'Ctrl+C', action: () => document.execCommand('copy') },
        { labelKey: 'command.paste', shortcut: 'Ctrl+V', action: () => document.execCommand('paste') },
        { labelKey: 'command.selectAll', shortcut: 'Ctrl+A', action: () => document.execCommand('selectAll') }
      ]
    },
    {
      id: 'paragraph',
      labelKey: 'menu.paragraph',
      items: [
        { labelKey: 'editor.paragraph', action: () => emitEditorCommand('paragraph') },
        { labelKey: 'editor.heading1', action: () => emitEditorCommand('heading1') },
        { labelKey: 'editor.heading2', action: () => emitEditorCommand('heading2') },
        { labelKey: 'editor.heading3', action: () => emitEditorCommand('heading3') },
        { labelKey: 'editor.heading4', action: () => emitEditorCommand('heading4') },
        { labelKey: 'editor.heading5', action: () => emitEditorCommand('heading5') },
        { labelKey: 'editor.heading6', action: () => emitEditorCommand('heading6') },
        { separator: true },
        { labelKey: 'editor.quote', action: () => emitEditorCommand('quote') },
        { labelKey: 'editor.bulletList', action: () => emitEditorCommand('bulletList') },
        { labelKey: 'editor.orderedList', action: () => emitEditorCommand('orderedList') },
        { labelKey: 'editor.taskList', action: () => emitEditorCommand('taskList') },
        { labelKey: 'editor.codeBlock', action: () => emitEditorCommand('codeBlock') },
        { labelKey: 'editor.mathBlock', action: () => emitEditorCommand('mathBlock') },
        { labelKey: 'editor.table', action: () => emitEditorCommand('table') },
        { separator: true },
        { labelKey: 'editor.horizontalRule', action: () => emitEditorCommand('horizontalRule') },
        { labelKey: 'editor.footnote', action: () => emitEditorCommand('footnote') },
        { labelKey: 'editor.toc', action: () => emitEditorCommand('toc') },
      ]
    },
    {
      id: 'format',
      labelKey: 'menu.format',
      items: [
        { labelKey: 'editor.bold', shortcut: 'Ctrl+B', action: () => emitEditorCommand('bold') },
        { labelKey: 'editor.italic', shortcut: 'Ctrl+I', action: () => emitEditorCommand('italic') },
        { labelKey: 'editor.underline', shortcut: 'Ctrl+U', action: () => emitEditorCommand('underline') },
        { labelKey: 'editor.strike', shortcut: 'Ctrl+Shift+X', action: () => emitEditorCommand('strike') },
        { labelKey: 'editor.code', shortcut: 'Ctrl+E', action: () => emitEditorCommand('code') },
        { labelKey: 'editor.highlight', action: () => emitEditorCommand('highlight') },
        { labelKey: 'editor.subscript', action: () => emitEditorCommand('subscript') },
        { labelKey: 'editor.superscript', action: () => emitEditorCommand('superscript') },
        { labelKey: 'editor.clearFormatting', action: () => emitEditorCommand('clearFormatting') },
        { separator: true },
        { labelKey: 'editor.link', action: () => emitEditorCommand('link') },
        { labelKey: 'editor.image', action: () => emitEditorCommand('image') },
        { labelKey: 'imageManager.title', action: () => setImageManagerOpen(true) }
      ]
    },
    {
      id: 'view',
      labelKey: 'menu.view',
      items: [
        { labelKey: 'command.toggleSidebar', shortcut: 'Ctrl+Shift+L', action: toggleSidebar, checked: sidebarVisible },
        { labelKey: 'command.editMode', action: () => emitEditorCommand('editMode'), checked: editorAccessMode === 'edit' },
        { labelKey: 'command.readOnlyMode', action: () => emitEditorCommand('readOnlyMode'), checked: editorAccessMode === 'readonly' },
        { separator: true },
        { labelKey: 'command.focus', action: () => emitEditorCommand('focus'), checked: focusMode },
        { labelKey: 'command.typewriter', action: () => emitEditorCommand('typewriter'), checked: typewriterMode },
        { labelKey: 'command.livePreview', action: () => emitEditorCommand('liveMode'), checked: editorMode === 'live' },
        { labelKey: 'command.source', action: () => emitEditorCommand('sourceMode'), checked: editorMode === 'source' },
        { separator: true },
        {
          labelKey: 'command.toggleTheme',
          action: () =>
            void updateSettings({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })
        }
      ]
    },
    {
      id: 'help',
      labelKey: 'menu.help',
      items: [
        { label: 'Inkstone 0.1.1', disabled: true },
        { label: isTauriLike() ? `WebView2 · ${activeTab?.title ?? t('command.new')}` : 'Browser preview', disabled: true }
      ]
    }
  ];

  return (
    <header className="titlebar" ref={menuRef}>
      <div className="brand" aria-label="Inkstone">
        <span className="brand-mark" aria-hidden="true"><span /></span>
        <span className="brand-word">INKSTONE</span>
        <span className="brand-cn">砚</span>
      </div>

      <nav className="menubar" aria-label={t('app.name')}>
        {menus.map((menu) => (
          <div className="menu-root" key={menu.id}>
            <button
              className={`menu-button ${openMenu === menu.id ? 'open' : ''}`}
              onClick={() => setOpenMenu(openMenu === menu.id ? null : menu.id)}
              aria-haspopup="menu"
              aria-expanded={openMenu === menu.id}
            >
              {t(menu.labelKey)}
            </button>
            {openMenu === menu.id && (
              <div className="menu-popover" role="menu">
                {menu.items.map((item, index) =>
                  item.separator ? (
                    <span className="menu-divider" key={`divider-${index}`} />
                  ) : (
                    <button
                      key={`${menu.id}-${index}`}
                      role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                      aria-checked={item.checked === undefined ? undefined : item.checked}
                      className={item.checked ? 'is-checked' : ''}
                      disabled={item.disabled}
                      onClick={() => run(item.action)}
                    >
                      <span className="menu-check">{item.checked ? <Icon name="check" size={12} /> : null}</span>
                      <span className="menu-item-label">{item.labelKey ? t(item.labelKey) : item.label}</span>
                      {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div
        className="titlebar-spacer"
        data-tauri-drag-region
        onDoubleClick={() => void appWindow.toggleMaximize()}
        aria-hidden="true"
      />

      <div className="title-actions">
        <button
          className="theme-toggle-button"
          aria-label={t('command.toggleTheme')}
          title={t('command.toggleTheme')}
          onClick={() =>
            void updateSettings({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })
          }
        >
          <Icon name={document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'} size={17} />
        </button>
        <span className="title-separator" />
        <button className="window-button" aria-label="Minimize" onClick={() => void appWindow.minimize()}>
          <Icon name="minimize" size={17} />
        </button>
        <button className="window-button" aria-label="Maximize" onClick={() => void appWindow.toggleMaximize()}>
          <Icon name="maximize" size={16} />
        </button>
        <button className="window-button close" aria-label="Close" onClick={requestWindowClose}>
          <Icon name="close" size={17} />
        </button>
      </div>
    </header>
  );
}

function isTauriLike(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function compactPath(path: string): string {
  const parts = path.replaceAll('\\', '/').split('/').filter(Boolean);
  return parts.length <= 2 ? parts.join('/') : `${parts.at(-2)}/${parts.at(-1)}`;
}

