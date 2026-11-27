import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { translate, MessageKey } from '../lib/i18n';
import { extractHeadings, useActiveTab, useAppStore } from '../store/appStore';
import type { WorkspaceSearchResult } from '../lib/types';
import { Icon, IconName } from './Icon';
import { WorkspaceTree } from './WorkspaceTree';
import { SelectMenu } from './SelectMenu';
import { useContextMenu } from './ContextMenu';
import type { ContextMenuEntry } from './ContextMenu';
import { useTabContextMenu } from './useTabContextMenu';

export function Sidebar() {
  const settings = useAppStore((state) => state.settings);
  const tabs = useAppStore((state) => state.tabs);
  const activeTabId = useAppStore((state) => state.activeTabId);
  const sidebarView = useAppStore((state) => state.sidebarView);
  const sidebarVisible = useAppStore((state) => state.sidebarVisible);
  const recoveryDrafts = useAppStore((state) => state.recoveryDrafts);
  const workspace = useAppStore((state) => state.workspace);
  const workspaceLoading = useAppStore((state) => state.workspaceLoading);
  const workspaceError = useAppStore((state) => state.workspaceError);
  const expandedDirectories = useAppStore((state) => state.expandedDirectories);
  const workspaceSearch = useAppStore((state) => state.workspaceSearch);
  const setSidebarView = useAppStore((state) => state.setSidebarView);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const setPreferencesOpen = useAppStore((state) => state.setPreferencesOpen);
  const setRecoveryOpen = useAppStore((state) => state.setRecoveryOpen);
  const createTab = useAppStore((state) => state.createTab);
  const openDocument = useAppStore((state) => state.openDocument);
  const activateTab = useAppStore((state) => state.activateTab);
  const openWorkspace = useAppStore((state) => state.openWorkspace);
  const refreshWorkspace = useAppStore((state) => state.refreshWorkspace);
  const closeWorkspace = useAppStore((state) => state.closeWorkspace);
  const toggleWorkspaceDirectory = useAppStore((state) => state.toggleWorkspaceDirectory);
  const createWorkspaceEntry = useAppStore((state) => state.createWorkspaceEntry);
  const renameWorkspaceEntry = useAppStore((state) => state.renameWorkspaceEntry);
  const duplicateWorkspaceEntry = useAppStore((state) => state.duplicateWorkspaceEntry);
  const deleteWorkspaceEntry = useAppStore((state) => state.deleteWorkspaceEntry);
  const setQuickOpenVisible = useAppStore((state) => state.setQuickOpenVisible);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const searchWorkspace = useAppStore((state) => state.searchWorkspace);
  const clearWorkspaceSearch = useAppStore((state) => state.clearWorkspaceSearch);
  const notify = useAppStore((state) => state.notify);
  const { openContextMenu } = useContextMenu();
  const openTabContextMenu = useTabContextMenu();
  const activeTab = useActiveTab();
  const [searchDraft, setSearchDraft] = useState(workspaceSearch.query);
  const [outlineFilter, setOutlineFilter] = useState('');
  const [outlineLevel, setOutlineLevel] = useState(6);
  const [documentSort, setDocumentSort] = useState<'opened' | 'name' | 'path' | 'date'>('opened');
  const [documentGroup, setDocumentGroup] = useState<'flat' | 'folder'>('flat');
  const [activeHeading, setActiveHeading] = useState<string | null>(null);
  const [collapsedOutline, setCollapsedOutline] = useState<Set<number>>(() => new Set());
  const outlineFilterRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const listener = (event: Event) => setActiveHeading((event as CustomEvent<string | null>).detail);
    window.addEventListener('inkstone:active-heading', listener);
    return () => window.removeEventListener('inkstone:active-heading', listener);
  }, []);

  const t = (key: MessageKey, variables?: Record<string, string | number>) =>
    translate(settings.language, key, variables);

  const workspacePinned = Boolean(workspace && settings.pinnedFolders.includes(workspace.root));
  const toggleWorkspacePinned = () => {
    if (!workspace) return;
    void updateSettings({
      pinnedFolders: workspacePinned
        ? settings.pinnedFolders.filter((path) => path !== workspace.root)
        : [workspace.root, ...settings.pinnedFolders.filter((path) => path !== workspace.root)]
    });
  };

  const selectView = (view: typeof sidebarView) => {
    if (sidebarVisible && sidebarView === view) {
      toggleSidebar();
      return;
    }
    setSidebarView(view);
    if (!sidebarVisible) toggleSidebar();
  };

  const railItems: Array<{ view: typeof sidebarView; icon: IconName; labelKey: MessageKey }> = [
    { view: 'documents', icon: 'folder', labelKey: 'sidebar.documents' },
    { view: 'search', icon: 'search', labelKey: 'sidebar.search' },
    { view: 'outline', icon: 'outline', labelKey: 'sidebar.outline' },
    { view: 'recovery', icon: 'recovery', labelKey: 'sidebar.recovery' }
  ];

  const headings = activeTab ? extractHeadings(activeTab.text) : [];
  const visibleHeadings = useMemo(() => {
    const query = outlineFilter.trim().toLocaleLowerCase();
    const items: Array<{ heading: (typeof headings)[number]; index: number; hasChildren: boolean }> = [];
    let blockedLevel: number | null = null;
    for (let index = 0; index < headings.length; index += 1) {
      const heading = headings[index];
      if (blockedLevel !== null) {
        if (heading.level > blockedLevel) continue;
        blockedLevel = null;
      }
      const next = headings[index + 1];
      const hasChildren = Boolean(next && next.level > heading.level);
      if (collapsedOutline.has(index)) blockedLevel = heading.level;
      if (heading.level <= outlineLevel && (!query || heading.text.toLocaleLowerCase().includes(query))) {
        items.push({ heading, index, hasChildren });
      }
    }
    return items;
  }, [collapsedOutline, headings, outlineFilter, outlineLevel]);
  const sortedTabs = useMemo(() => {
    if (documentSort === 'opened') return tabs;
    return [...tabs].sort((left, right) => {
      if (documentSort === 'date') return (right.lastSavedMs ?? 0) - (left.lastSavedMs ?? 0);
      const leftValue = documentSort === 'name' ? left.title : (left.path ?? left.title);
      const rightValue = documentSort === 'name' ? right.title : (right.path ?? right.title);
      return leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [documentSort, tabs]);
  const documentGroups = useMemo(() => {
    if (documentGroup === 'flat') return [{ key: 'flat', label: null as string | null, tabs: sortedTabs }];
    const groups = new Map<string, typeof tabs>();
    for (const tab of sortedTabs) {
      const key = tab.path ? tab.path.replaceAll('\\', '/').split('/').slice(0, -1).join('/') : (settings.language === 'en-US' ? 'Drafts' : '本地草稿');
      groups.set(key, [...(groups.get(key) ?? []), tab]);
    }
    return Array.from(groups.entries()).map(([key, items]) => ({ key, label: key || '/', tabs: items }));
  }, [documentGroup, settings.language, sortedTabs, tabs]);

  const groupedResults = useMemo(() => {
    const groups = new Map<string, WorkspaceSearchResult[]>();
    for (const result of workspaceSearch.results) {
      groups.set(result.path, [...(groups.get(result.path) ?? []), result]);
    }
    return Array.from(groups.entries());
  }, [workspaceSearch.results]);

  const copyWorkspacePath = async (path: string) => {
    try {
      await navigator.clipboard.writeText(path);
      notify(t('context.pathCopied'));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    }
  };
  const openSearchResult = (result: WorkspaceSearchResult) => {
    void openDocument(result.path)
      .then(() => window.dispatchEvent(new CustomEvent('inkstone:reveal-search-result', { detail: result })))
      .catch((error) => notify(error instanceof Error ? error.message : String(error), 'error'));
  };

  const showWorkspaceSidebarMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const items: ContextMenuEntry[] = [
      { type: 'item', id: 'workspace-sidebar-new-document', label: t('sidebar.newDocument'), icon: 'plus', shortcut: 'Ctrl+N', onSelect: createTab },
      { type: 'item', id: 'workspace-sidebar-quick-open', label: t('command.quickOpen'), icon: 'search', shortcut: 'Ctrl+P', onSelect: () => setQuickOpenVisible(true) },
      { type: 'item', id: 'workspace-sidebar-open-folder', label: t('workspace.open'), icon: 'open', onSelect: () => void openWorkspace() }
    ];
    if (workspace) {
      items.push(
        { type: 'separator' },
        { type: 'item', id: 'workspace-sidebar-pin', label: t(workspacePinned ? 'workspace.unpin' : 'workspace.pin'), icon: 'pin', onSelect: toggleWorkspacePinned },
        { type: 'item', id: 'workspace-sidebar-refresh', label: t('workspace.refresh'), icon: 'refresh', onSelect: () => void refreshWorkspace() },
        { type: 'item', id: 'workspace-sidebar-close', label: t('workspace.close'), icon: 'close', danger: true, onSelect: closeWorkspace }
      );
    }
    openContextMenu(event, { ariaLabel: t('context.workspaceMenu'), items });
  };

  const focusOutlineFilter = () => {
    outlineFilterRef.current?.focus();
    outlineFilterRef.current?.select();
  };

  const showOutlineMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const collapsibleIndices = headings
      .map((heading, index) => ({ heading, index }))
      .filter(({ heading, index }) => headings.slice(index + 1).some((next) => next.level > heading.level))
      .map(({ index }) => index);
    openContextMenu(event, {
      ariaLabel: t('context.outlineMenu'),
      items: [
        { type: 'item', id: 'outline-find', label: t('context.outlineFind'), icon: 'search', onSelect: focusOutlineFilter },
        { type: 'separator' },
        { type: 'item', id: 'outline-expand-all', label: t('context.outlineExpandAll'), icon: 'chevronDown', onSelect: () => setCollapsedOutline(new Set()) },
        { type: 'item', id: 'outline-collapse-all', label: t('context.outlineCollapseAll'), icon: 'chevronRight', disabled: collapsibleIndices.length === 0, onSelect: () => setCollapsedOutline(new Set(collapsibleIndices)) }
      ]
    });
  };
  const runSearch = () => {
    if (!searchDraft.trim()) clearWorkspaceSearch();
    else void searchWorkspace(searchDraft);
  };

  return (
    <>
      <aside className="rail" aria-label="Sidebar">
        <div className="rail-group">
          {railItems.map((item) => (
            <button key={item.view} className={`rail-button ${sidebarVisible && sidebarView === item.view ? 'active' : ''}`} onClick={() => selectView(item.view)} aria-label={t(item.labelKey)} title={t(item.labelKey)}>
              <Icon name={item.icon} size={17} /><span>{t(item.labelKey).slice(0, 2)}</span>
            </button>
          ))}
        </div>
        <div className="rail-group rail-bottom">
          <button className="rail-button" onClick={() => setPreferencesOpen(true)} aria-label={t('command.preferences')}><Icon name="settings" size={17} /><span>{t('preferences.title').slice(0, 2)}</span></button>
        </div>
      </aside>
      {sidebarVisible ? <aside className="sidebar">
          {sidebarView === 'documents' ? (
            <section className={`sidebar-view active ${workspace ? 'has-workspace' : 'no-workspace'}`} onContextMenu={showWorkspaceSidebarMenu}>
              <header className="sidebar-head workspace-head">
                <div><span className="eyebrow">WORKSPACE</span><h2>{workspace?.name ?? t('sidebar.documents')}</h2></div>
                <div className="sidebar-actions">
                  <button className="icon-button" title={t('quickOpen.hint')} onClick={() => setQuickOpenVisible(true)}><Icon name="search" size={15} /></button>
                  <button className="icon-button" title={t('workspace.open')} onClick={() => void openWorkspace()}><Icon name="open" size={15} /></button>
                  {workspace ? <button className={`icon-button ${workspacePinned ? 'active' : ''}`} title={t(workspacePinned ? 'workspace.unpin' : 'workspace.pin')} onClick={toggleWorkspacePinned}><Icon name="pin" size={15} /></button> : null}
                  {workspace ? <button className="icon-button" title={t('workspace.refresh')} onClick={() => void refreshWorkspace()}><Icon name="refresh" size={15} /></button> : null}
                  {workspace ? <button className="icon-button" title={t('workspace.close')} onClick={closeWorkspace}><Icon name="close" size={15} /></button> : null}
                  <button className="icon-button" title={t('sidebar.newDocument')} onClick={createTab}><Icon name="plus" size={15} /></button>
                </div>
              </header>
              {workspaceLoading ? <div className="workspace-state"><span className="loading-line" />{t('workspace.loading')}</div> : null}
              {workspaceError ? <div className="workspace-state error">{workspaceError}</div> : null}
              {workspace ? (
                <div className="workspace-tree-scroll">
                  <WorkspaceTree
                    workspace={workspace}
                    tabs={tabs}
                    activeTabId={activeTabId}
                    expandedDirectories={expandedDirectories}
                    t={t}
                    onOpenFile={(path) => void openDocument(path)}
                    onToggleDirectory={toggleWorkspaceDirectory}
                    onCreate={(parent, name, isDirectory) => void createWorkspaceEntry(parent, name, isDirectory)}
                    onCopyPath={(path) => void copyWorkspacePath(path)}
                    onRefresh={() => void refreshWorkspace()}
                    onRename={(path, name) => void renameWorkspaceEntry(path, name)}
                    onDuplicate={(path) => void duplicateWorkspaceEntry(path)}
                    onDelete={(path) => void deleteWorkspaceEntry(path)}
                  />
                </div>
              ) : (
                <div className="workspace-empty">
                  <span className="workspace-empty-mark"><Icon name="folder" size={28} /></span>
                  <strong>{t('workspace.noWorkspace')}</strong>
                  <button className="primary-button" onClick={() => void openWorkspace()}><Icon name="open" size={14} />{t('workspace.open')}</button>
                </div>
              )}
              {!workspace ? <div className="open-documents">
                <div className="open-documents-head"><span>{t('sidebar.documents')}</span><SelectMenu className="sidebar-sort" ariaLabel={t('sidebar.order')} value={documentSort} options={[{ value: 'opened', label: t('sidebar.order') }, { value: 'name', label: t('sidebar.name') }, { value: 'path', label: t('sidebar.path') }, { value: 'date', label: t('sidebar.date') }]} onChange={(value) => setDocumentSort(value as typeof documentSort)} /><SelectMenu className="sidebar-sort" ariaLabel={t('sidebar.folder')} value={documentGroup} options={[{ value: 'flat', label: t('sidebar.flat') }, { value: 'folder', label: t('sidebar.folder') }]} onChange={(value) => setDocumentGroup(value as typeof documentGroup)} /><small>{tabs.length}</small></div>
                <div className="document-list compact">
                  {documentGroups.map((group) => (
                    <div className="document-group" key={group.key}>
                      {group.label ? <div className="document-group-label" title={group.label}>{group.label}</div> : null}
                      {group.tabs.map((tab) => (
                        <button key={tab.id} className={`document-row ${tab.id === activeTabId ? 'active' : ''}`} onClick={() => activateTab(tab.id)} onContextMenu={(event) => openTabContextMenu(event, tab)}>
                          <Icon name="file" size={14} />
                          <span className="document-row-copy"><strong>{tab.title}</strong><small>{tab.path ?? (settings.language === 'en-US' ? 'Inkstone draft' : '本地草稿')}</small></span>
                          {tab.dirty ? <span className="dirty-dot" /> : null}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </div> : null}
              <div className="sidebar-foot">
                <div className="storage-line"><span>{workspace ? t('workspace.files', { count: workspace.fileCount }) : t('sidebar.noDocuments')}</span><span>{tabs.length} {settings.language === 'en-US' ? 'tabs' : '标签'}</span></div>
              </div>
            </section>
          ) : null}
          {sidebarView === 'search' ? (
            <section className="sidebar-view active">
              <header className="sidebar-head search-head">
                <div><span className="eyebrow">SEARCH</span><h2>{t('workspace.search')}</h2></div>
                <button className="icon-button" onClick={() => selectView('documents')}><Icon name="close" size={14} /></button>
              </header>
              <div className="workspace-search-controls">
                <div className="workspace-search-input">
                  <Icon name="search" size={14} />
                  <input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') runSearch(); }} placeholder={t('workspace.searchPlaceholder')} />
                  {workspaceSearch.running ? <span className="search-spinner" /> : null}
                </div>
                <div className="workspace-search-options">
                  <button className={workspaceSearch.caseSensitive ? 'active' : ''} onClick={() => void searchWorkspace(searchDraft, { caseSensitive: !workspaceSearch.caseSensitive })} title={t('workspace.caseSensitive')}>Aa</button>
                  <button className={workspaceSearch.wholeWord ? 'active' : ''} onClick={() => void searchWorkspace(searchDraft, { wholeWord: !workspaceSearch.wholeWord })} title={t('workspace.wholeWord')}>ab</button>
                  <button className={workspaceSearch.regex ? 'active' : ''} onClick={() => void searchWorkspace(searchDraft, { regex: !workspaceSearch.regex })} title={t('workspace.regex')}>.*</button>
                  <span>{workspaceSearch.running ? t('workspace.searching') : t('workspace.results', { count: workspaceSearch.results.length })}</span>
                </div>
              </div>
              {workspaceSearch.error ? <div className="workspace-state error">{workspaceSearch.error}</div> : null}
              <div className="workspace-search-results">
                {!workspaceSearch.running && workspaceSearch.query && groupedResults.length === 0 ? <div className="sidebar-empty">{t('workspace.noResults')}</div> : null}
                {groupedResults.map(([path, results]) => (
                  <div className="search-file-group" key={path}>
                    <button className="search-file-head" onClick={() => void openDocument(path)}><Icon name="file" size={13} /><span>{results[0].relativePath}</span><small>{results.length}</small></button>
                    {results.slice(0, 30).map((result) => (
                      <button className="search-result-row" key={`${result.path}:${result.lineNumber}:${result.columnNumber}`} onClick={() => openSearchResult(result)}>
                        <span className="search-line-number">{result.lineNumber}</span><span>{result.preview}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          {sidebarView === 'outline' ? (
            <section className="sidebar-view active">
              <header className="sidebar-head">
                <div><span className="eyebrow">OUTLINE</span><h2>{t('sidebar.outline')}</h2></div>
                <button className="icon-button" onClick={toggleSidebar}><Icon name="close" size={14} /></button>
              </header>
              <div className="outline-controls">
                <input ref={outlineFilterRef} value={outlineFilter} onChange={(event) => setOutlineFilter(event.target.value)} placeholder={t('sidebar.filterOutline')} />
                <SelectMenu value={outlineLevel} options={[1, 2, 3, 4, 5, 6].map((level) => ({ value: level, label: 'H1-H' + level }))} onChange={setOutlineLevel} ariaLabel={t('sidebar.outlineLevel')} />
              </div>
              <div className="outline-list" onContextMenu={showOutlineMenu}>
                {visibleHeadings.length === 0 ? <div className="sidebar-empty">{t('sidebar.noOutline')}</div> : null}
                {visibleHeadings.map(({ heading, index, hasChildren }) => (
                  <div className={`outline-row-wrap level-${Math.min(4, heading.level)}`} key={`${heading.index}-${index}`}>
                    {hasChildren ? <button className="outline-fold" onClick={() => setCollapsedOutline((current) => {
                      const next = new Set(current);
                      if (next.has(index)) next.delete(index); else next.add(index);
                      return next;
                    })} aria-label={collapsedOutline.has(index) ? t('sidebar.expandOutline') : t('sidebar.collapseOutline')}>
                      <Icon name={collapsedOutline.has(index) ? 'chevronRight' : 'chevronDown'} size={11} />
                    </button> : <span className="outline-fold-space" />}
                    <button className={`outline-row level-${Math.min(4, heading.level)} ${activeHeading === heading.text ? 'active' : ''}`} onClick={() => window.dispatchEvent(new CustomEvent('inkstone:reveal-heading', { detail: heading.index }))}><span>{heading.text}</span></button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          {sidebarView === 'recovery' ? (
            <section className="sidebar-view active">
              <header className="sidebar-head">
                <div><span className="eyebrow">RECOVERY</span><h2>{t('sidebar.recovery')}</h2></div>
                <button className="icon-button" onClick={() => setRecoveryOpen(true)}><Icon name="more" size={15} /></button>
              </header>
              <div className="recovery-summary">
                <p>{recoveryDrafts.length === 0 ? t('sidebar.recoveryEmpty') : t('sidebar.recoveryCount', { count: recoveryDrafts.length })}</p>
                <button className="text-button" onClick={() => setRecoveryOpen(true)}>{t('command.recovery')}</button>
              </div>
              <div className="recovery-mini-list">
                {recoveryDrafts.slice(0, 4).map((draft) => (
                  <button key={draft.id} className="recovery-mini" onClick={() => void useAppStore.getState().restoreRecoveryDraft(draft.id)}>
                    <strong>{draft.title}</strong><span>{draft.preview}</span><small>{t('recovery.characters', { count: draft.characters.toLocaleString() })}</small>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </aside> : null}
    </>
  );
}



