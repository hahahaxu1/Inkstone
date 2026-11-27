import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { MessageKey } from '../lib/i18n';
import type { DocumentTab, WorkspaceEntry, WorkspaceSnapshot } from '../lib/types';
import { Icon } from './Icon';
import { useContextMenu } from './ContextMenu';

interface WorkspaceTreeProps {
  workspace: WorkspaceSnapshot;
  tabs: DocumentTab[];
  activeTabId: string | null;
  expandedDirectories: string[];
  t: (key: MessageKey, variables?: Record<string, string | number>) => string;
  onOpenFile: (path: string) => void;
  onCopyPath: (path: string) => void;
  onRefresh: () => void;
  onToggleDirectory: (relativePath: string) => void;
  onCreate: (parentRelative: string, name: string, isDirectory: boolean) => void;
  onRename: (path: string, nextName: string) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string) => void;
}

interface TreeNode {
  entry: WorkspaceEntry;
  children: TreeNode[];
}

interface NamePrompt {
  kind: 'create-file' | 'create-folder' | 'rename';
  title: string;
  value: string;
  parentRelative?: string;
  entry?: WorkspaceEntry;
}

function buildTree(entries: WorkspaceEntry[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  for (const entry of entries) nodes.set(entry.relativePath, { entry, children: [] });
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(node.entry.parentRelativePath);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortNodes = (items: TreeNode[]) => {
    items.sort((left, right) => {
      if (left.entry.isDirectory !== right.entry.isDirectory) return left.entry.isDirectory ? -1 : 1;
      return left.entry.name.localeCompare(right.entry.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    for (const item of items) sortNodes(item.children);
  };
  sortNodes(roots);
  return roots;
}

export function WorkspaceTree({
  workspace,
  tabs,
  activeTabId,
  expandedDirectories,
  t,
  onOpenFile,
  onCopyPath,
  onRefresh,
  onToggleDirectory,
  onCreate,
  onRename,
  onDuplicate,
  onDelete
}: WorkspaceTreeProps) {
  const tree = useMemo(() => buildTree(workspace.entries), [workspace.entries]);
  const openPaths = useMemo(() => new Set(tabs.map((tab) => tab.path).filter(Boolean)), [tabs]);
  const dirtyPaths = useMemo(
    () => new Set(tabs.filter((tab) => tab.dirty && tab.path).map((tab) => tab.path as string)),
    [tabs]
  );
  const activePath = tabs.find((tab) => tab.id === activeTabId)?.path ?? null;
  const [namePrompt, setNamePrompt] = useState<NamePrompt | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { openContextMenu } = useContextMenu();

  useEffect(() => {
    if (!namePrompt) return;
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [namePrompt]);

  const openCreatePrompt = (parentRelative: string, isDirectory: boolean) => {
    setNamePrompt({
      kind: isDirectory ? 'create-folder' : 'create-file',
      title: t(isDirectory ? 'workspace.newFolder' : 'workspace.newFile'),
      value: isDirectory ? 'New Folder' : 'Untitled.md',
      parentRelative
    });
  };

  const openRenamePrompt = (entry: WorkspaceEntry) => {
    setNamePrompt({
      kind: 'rename',
      title: t('workspace.rename'),
      value: entry.name,
      entry
    });
  };

  const submitNamePrompt = () => {
    if (!namePrompt) return;
    const value = namePrompt.value.trim();
    if (!value) return;
    if (namePrompt.kind === 'rename' && namePrompt.entry) {
      if (value !== namePrompt.entry.name) onRename(namePrompt.entry.path, value);
    } else if (namePrompt.parentRelative !== undefined) {
      onCreate(namePrompt.parentRelative, value, namePrompt.kind === 'create-folder');
    }
    setNamePrompt(null);
  };

  const deleteEntry = (entry: WorkspaceEntry) => {
    if (window.confirm(t('workspace.deleteConfirm'))) onDelete(entry.path);
  };
  const showEntryContextMenu = (event: ReactMouseEvent<HTMLElement>, entry: WorkspaceEntry) => {
    const items = entry.isDirectory
      ? [
          { type: 'item' as const, id: 'tree-new-file', label: t('workspace.newFile'), icon: 'plus' as const, onSelect: () => openCreatePrompt(entry.relativePath, false) },
          { type: 'item' as const, id: 'tree-new-folder', label: t('workspace.newFolder'), icon: 'folder' as const, onSelect: () => openCreatePrompt(entry.relativePath, true) },
          { type: 'separator' as const },
          { type: 'item' as const, id: 'tree-copy-folder-path', label: t('context.copyPath'), icon: 'link' as const, onSelect: () => onCopyPath(entry.path) },
          { type: 'separator' as const },
          { type: 'item' as const, id: 'tree-rename-folder', label: t('workspace.rename'), icon: 'edit' as const, onSelect: () => openRenamePrompt(entry) },
          { type: 'item' as const, id: 'tree-duplicate-folder', label: t('workspace.duplicate'), icon: 'save' as const, onSelect: () => onDuplicate(entry.path) },
          { type: 'item' as const, id: 'tree-delete-folder', label: t('workspace.delete'), icon: 'trash' as const, danger: true, onSelect: () => deleteEntry(entry) }
        ]
      : [
          { type: 'item' as const, id: 'tree-open-file', label: t('command.open'), icon: 'open' as const, onSelect: () => onOpenFile(entry.path) },
          { type: 'item' as const, id: 'tree-copy-file-path', label: t('context.copyPath'), icon: 'link' as const, onSelect: () => onCopyPath(entry.path) },
          { type: 'separator' as const },
          { type: 'item' as const, id: 'tree-rename-file', label: t('workspace.rename'), icon: 'edit' as const, onSelect: () => openRenamePrompt(entry) },
          { type: 'item' as const, id: 'tree-duplicate-file', label: t('workspace.duplicate'), icon: 'save' as const, onSelect: () => onDuplicate(entry.path) },
          { type: 'item' as const, id: 'tree-delete-file', label: t('workspace.delete'), icon: 'trash' as const, danger: true, onSelect: () => deleteEntry(entry) }
        ];
    openContextMenu(event, { ariaLabel: t('context.fileMenu'), items });
  };

  const showTreeContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.tree-row')) return;
    openContextMenu(event, {
      ariaLabel: t('context.workspaceMenu'),
      items: [
        { type: 'item', id: 'tree-root-new-file', label: t('workspace.newFile'), icon: 'plus', onSelect: () => openCreatePrompt('', false) },
        { type: 'item', id: 'tree-root-new-folder', label: t('workspace.newFolder'), icon: 'folder', onSelect: () => openCreatePrompt('', true) },
        { type: 'separator' },
        { type: 'item', id: 'tree-refresh', label: t('workspace.refresh'), icon: 'refresh', onSelect: onRefresh }
      ]
    });
  };

  const renderNodes = (items: TreeNode[], depth: number) => items.map((item) => {
    const entry = item.entry;
    const expanded = expandedDirectories.includes(entry.relativePath);
    const isActive = entry.path === activePath;
    const isOpen = openPaths.has(entry.path);
    const isDirty = dirtyPaths.has(entry.path);
    return (
      <div className="tree-branch" key={entry.relativePath}>
        <div className={'tree-row ' + (isActive ? 'active' : '')} style={{ paddingLeft: 7 + depth * 15 }} onContextMenu={(event) => showEntryContextMenu(event, entry)}>
          {entry.isDirectory ? (
            <button
              type="button"
              className="tree-main"
              onClick={() => onToggleDirectory(entry.relativePath)}
              aria-expanded={expanded}
              title={entry.relativePath}
            >
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} />
              <Icon name="folder" size={14} />
              <span>{entry.name}</span>
            </button>
          ) : (
            <button
              type="button"
              className="tree-main"
              onClick={() => onOpenFile(entry.path)}
              title={entry.relativePath}
            >
              <span className="tree-chevron-space" />
              <Icon name={entry.isMarkdown ? 'file' : 'code'} size={14} />
              <span>{entry.name}</span>
              {isDirty ? <span className="tree-dirty" /> : isOpen ? <span className="tree-open-dot" /> : null}
            </button>
          )}
          <div className="tree-actions">
            {entry.isDirectory ? (
              <>
                <button type="button" title={t('workspace.newFile')} onClick={() => openCreatePrompt(entry.relativePath, false)}><Icon name="plus" size={12} /></button>
                <button type="button" title={t('workspace.newFolder')} onClick={() => openCreatePrompt(entry.relativePath, true)}><Icon name="folder" size={12} /></button>
              </>
            ) : null}
            <button type="button" title={t('workspace.rename')} onClick={() => openRenamePrompt(entry)}><Icon name="edit" size={12} /></button>
            <button type="button" title={t('workspace.duplicate')} onClick={() => onDuplicate(entry.path)}><Icon name="save" size={12} /></button>
            <button type="button" title={t('workspace.delete')} onClick={() => deleteEntry(entry)}><Icon name="trash" size={12} /></button>
          </div>
        </div>
        {entry.isDirectory && expanded && item.children.length > 0 ? renderNodes(item.children, depth + 1) : null}
      </div>
    );
  });

  return (
    <>
      <div className="workspace-tree" role="tree" aria-label={workspace.name} onContextMenu={showTreeContextMenu}>
        {tree.length === 0 ? (
          <button className="workspace-empty-action" type="button" onClick={() => openCreatePrompt('', false)}>
            <Icon name="plus" size={14} />{t('workspace.newFile')}
          </button>
        ) : renderNodes(tree, 0)}
      </div>
      {namePrompt ? (
        <div
          className="modal-backdrop open"
          role="presentation"
          onPointerDown={(event) => { if (event.target === event.currentTarget) setNamePrompt(null); }}
        >
          <form
            className="workspace-name-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="workspace-name-title"
            onSubmit={(event) => { event.preventDefault(); submitNamePrompt(); }}
          >
            <header>
              <Icon name={namePrompt.kind === 'rename' ? 'edit' : 'plus'} size={17} />
              <h2 id="workspace-name-title">{namePrompt.title}</h2>
            </header>
            <label htmlFor="workspace-name-input">{t('workspace.entryName')}</label>
            <input
              id="workspace-name-input"
              ref={inputRef}
              value={namePrompt.value}
              onChange={(event) => setNamePrompt({ ...namePrompt, value: event.target.value })}
              onKeyDown={(event) => { if (event.key === 'Escape') setNamePrompt(null); }}
              autoComplete="off"
              spellCheck={false}
            />
            <footer>
              <button type="button" className="secondary-button" onClick={() => setNamePrompt(null)}>{t('dialog.cancel')}</button>
              <button type="submit" className="primary-button" disabled={!namePrompt.value.trim()}>{t('dialog.confirm')}</button>
            </footer>
          </form>
        </div>
      ) : null}
    </>
  );
}
