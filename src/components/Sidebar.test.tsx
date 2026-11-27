import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Sidebar } from './Sidebar';
import { WorkspaceTree } from './WorkspaceTree';
import { ContextMenuProvider } from './ContextMenu';
import { translate } from '../lib/i18n';
import { DEFAULT_SETTINGS } from '../lib/types';
import type { WorkspaceEntry, WorkspaceSnapshot } from '../lib/types';
import { makeUntitledTab, useAppStore } from '../store/appStore';

afterEach(cleanup);

const t = (key: Parameters<typeof translate>[1], variables?: Record<string, string | number>) =>
  translate('en-US', key, variables);

const workspaceEntry: WorkspaceEntry = {
  path: 'C:\\Notes\\alpha.md',
  name: 'alpha.md',
  relativePath: 'alpha.md',
  parentRelativePath: '',
  isDirectory: false,
  isMarkdown: true,
  sizeBytes: 12,
  modifiedMs: 1
};

const workspace: WorkspaceSnapshot = {
  root: 'C:\\Notes',
  name: 'Notes',
  entries: [workspaceEntry],
  fileCount: 1,
  directoryCount: 0,
  truncated: false
};

describe('workspace sidebar', () => {
  it('shows one file list when a workspace is active', () => {
    const tab = makeUntitledTab(DEFAULT_SETTINGS);
    const current = useAppStore.getState();
    useAppStore.setState({
      settings: DEFAULT_SETTINGS,
      tabs: [tab],
      activeTabId: tab.id,
      sidebarVisible: true,
      sidebarView: 'documents',
      workspace,
      workspaceLoading: false,
      workspaceError: null,
      expandedDirectories: [],
      recoveryDrafts: [],
      workspaceSearch: current.workspaceSearch
    });
    const { container } = render(<ContextMenuProvider><Sidebar /></ContextMenuProvider>);
    expect(container.querySelector('.workspace-tree')).not.toBeNull();
    expect(container.querySelector('.open-documents')).toBeNull();
  });

  it('shows file actions when a workspace file is right-clicked', () => {
    const { container } = render(
      <ContextMenuProvider>
        <WorkspaceTree
          workspace={workspace}
          tabs={[]}
          activeTabId={null}
          expandedDirectories={[]}
          t={t}
          onOpenFile={() => undefined}
          onCopyPath={() => undefined}
          onRefresh={() => undefined}
          onToggleDirectory={() => undefined}
          onCreate={() => undefined}
          onRename={() => undefined}
          onDuplicate={() => undefined}
          onDelete={() => undefined}
        />
      </ContextMenuProvider>
    );
    fireEvent.contextMenu(container.querySelector('.tree-row')!, { clientX: 24, clientY: 32 });
    const menu = screen.getByRole('menu', { name: 'File menu' });
    expect(menu.textContent).toContain('Open');
    expect(menu.textContent).toContain('Copy Full Path');
    expect(menu.textContent).toContain('Rename');
    expect(menu.textContent).not.toContain('New File');
  });

  it('shows workspace actions when the tree background is right-clicked', () => {
    const { container } = render(
      <ContextMenuProvider>
        <WorkspaceTree
          workspace={workspace}
          tabs={[]}
          activeTabId={null}
          expandedDirectories={[]}
          t={t}
          onOpenFile={() => undefined}
          onCopyPath={() => undefined}
          onRefresh={() => undefined}
          onToggleDirectory={() => undefined}
          onCreate={() => undefined}
          onRename={() => undefined}
          onDuplicate={() => undefined}
          onDelete={() => undefined}
        />
      </ContextMenuProvider>
    );
    fireEvent.contextMenu(container.querySelector('.workspace-tree')!, { clientX: 24, clientY: 32 });
    const menu = screen.getByRole('menu', { name: 'Workspace menu' });
    expect(menu.textContent).toContain('New File');
    expect(menu.textContent).toContain('New Folder');
    expect(menu.textContent).toContain('Refresh file tree');
    expect(menu.textContent).not.toContain('Rename');
  });
  it('uses the in-app dialog for renaming workspace entries', () => {
    const onRename = vi.fn();
    const { container } = render(
      <ContextMenuProvider>
        <WorkspaceTree
          workspace={workspace}
          tabs={[]}
          activeTabId={null}
          expandedDirectories={[]}
          t={t}
          onOpenFile={() => undefined}
          onCopyPath={() => undefined}
          onRefresh={() => undefined}
          onToggleDirectory={() => undefined}
          onCreate={() => undefined}
          onRename={onRename}
          onDuplicate={() => undefined}
          onDelete={() => undefined}
        />
      </ContextMenuProvider>
    );
    const renameButton = container.querySelector('button[title="Rename"]');
    expect(renameButton).not.toBeNull();
    fireEvent.click(renameButton!);
    expect(container.querySelector('.workspace-name-dialog')).not.toBeNull();
    const input = container.querySelector('#workspace-name-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'renamed.md' } });
    fireEvent.submit(container.querySelector('.workspace-name-dialog')!);
    expect(onRename).toHaveBeenCalledWith(workspaceEntry.path, 'renamed.md');
  });
});
