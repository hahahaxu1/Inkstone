import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../lib/types';
import { api } from '../lib/tauri';
import {
  countCharacters,
  countWords,
  extractHeadings,
  makeUntitledTab,
  readingMinutes,
  resolveTheme,
  untitledTitle,
  useAppStore
} from './appStore';

describe('composition helpers', () => {
  it('counts unicode characters instead of UTF-16 code units', () => {
    expect(countCharacters('quiet 漢字')).toBe(8);
  });

  it('counts Latin and CJK word groups', () => {
    expect(countWords('quiet writing 中文 编辑')).toBe(4);
    expect(countWords('')).toBe(0);
  });

  it('calculates a minimum reading minute', () => {
    expect(readingMinutes('short note')).toBe(1);
    expect(readingMinutes('')).toBe(0);
  });

  it('extracts heading levels and source offsets', () => {
    const headings = extractHeadings('# One\n\ntext\n\n### Three');
    expect(headings).toHaveLength(2);
    expect(headings[1]).toMatchObject({ level: 3, text: 'Three' });
    expect(headings[1].index).toBeGreaterThan(headings[0].index);
  });

  it('resolves explicit and system themes', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('system', true)).toBe('dark');
  });

  it('keeps unsaved tabs named Untitled without numeric suffixes', () => {
    expect(untitledTitle()).toBe('Untitled');
    expect(makeUntitledTab({ ...DEFAULT_SETTINGS, language: 'en-US' }).title).toBe('Untitled');
    expect(makeUntitledTab(DEFAULT_SETTINGS).title).toBe('未命名');
  });
});


describe('editor modes', () => {
  it('keeps edit access and view mode independent', () => {
    const store = useAppStore.getState();
    store.setEditorMode('live');
    store.setEditorAccessMode('edit');
    store.setEditorMode('source');
    store.setEditorAccessMode('readonly');
    expect(useAppStore.getState().editorMode).toBe('source');
    expect(useAppStore.getState().editorAccessMode).toBe('readonly');
    store.setEditorAccessMode('edit');
    expect(useAppStore.getState().editorMode).toBe('source');
    expect(useAppStore.getState().editorAccessMode).toBe('edit');
  });
});

describe('close guards', () => {
  it('marks a dirty tab for close confirmation', () => {
    const tab = { ...makeUntitledTab(DEFAULT_SETTINGS), dirty: true, text: 'draft' };
    useAppStore.setState({
      tabs: [tab],
      activeTabId: tab.id,
      pendingCloseTabId: null,
      pendingCloseMode: null,
      windowCloseRequested: false
    });
    useAppStore.getState().requestCloseTab(tab.id);
    expect(useAppStore.getState().pendingCloseTabId).toBe(tab.id);
    expect(useAppStore.getState().pendingCloseMode).toBe('tab');
  });

  it('closes a requested tab batch with one dirty-tab confirmation per tab', async () => {
    const first = { ...makeUntitledTab(DEFAULT_SETTINGS), dirty: true, text: 'first', recoveryId: null };
    const second = { ...makeUntitledTab(DEFAULT_SETTINGS), dirty: true, text: 'second', recoveryId: null };
    useAppStore.setState({
      tabs: [first, second],
      activeTabId: first.id,
      pendingCloseTabId: null,
      pendingCloseMode: null,
      pendingCloseQueue: [],
      windowCloseRequested: false
    });
    useAppStore.getState().requestCloseTabs([first.id, second.id]);
    expect(useAppStore.getState().pendingCloseMode).toBe('batch');
    expect(useAppStore.getState().pendingCloseQueue).toEqual([first.id, second.id]);
    await useAppStore.getState().resolvePendingClose('discard');
    expect(useAppStore.getState().pendingCloseTabId).toBe(second.id);
    expect(useAppStore.getState().tabs.map((tab) => tab.id)).toEqual([second.id]);
    await useAppStore.getState().resolvePendingClose('discard');
    expect(useAppStore.getState().tabs).toHaveLength(0);
    expect(useAppStore.getState().pendingCloseMode).toBeNull();
  });
  it('closes the window after the last dirty tab is discarded', async () => {
    const tab = { ...makeUntitledTab(DEFAULT_SETTINGS), dirty: true, text: 'draft', recoveryId: null };
    useAppStore.setState({
      tabs: [tab],
      activeTabId: tab.id,
      pendingCloseTabId: null,
      pendingCloseMode: null,
      windowCloseRequested: false
    });
    useAppStore.getState().requestWindowClose();
    expect(useAppStore.getState().pendingCloseMode).toBe('window');
    await useAppStore.getState().resolvePendingClose('discard');
    expect(useAppStore.getState().tabs).toHaveLength(0);
    expect(useAppStore.getState().windowCloseRequested).toBe(true);
  });
});




describe('workspace loading', () => {
  it('clears the loading state when the folder picker is cancelled', async () => {
    const openWorkspace = vi.spyOn(api, 'openWorkspace').mockResolvedValueOnce(null);
    try {
      useAppStore.setState({ workspaceLoading: false, workspaceError: null });
      await useAppStore.getState().openWorkspace();
      expect(useAppStore.getState().workspaceLoading).toBe(false);
      expect(useAppStore.getState().workspaceError).toBeNull();
    } finally {
      openWorkspace.mockRestore();
    }
  });
});
