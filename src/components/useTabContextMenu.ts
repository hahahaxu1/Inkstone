import { useCallback } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { translate } from '../lib/i18n';
import type { DocumentTab } from '../lib/types';
import { useAppStore } from '../store/appStore';
import { useContextMenu } from './ContextMenu';

export function useTabContextMenu() {
  const { openContextMenu } = useContextMenu();
  const tabs = useAppStore((state) => state.tabs);
  const saveTab = useAppStore((state) => state.saveTab);
  const requestCloseTab = useAppStore((state) => state.requestCloseTab);
  const requestCloseTabs = useAppStore((state) => state.requestCloseTabs);
  const notify = useAppStore((state) => state.notify);
  const language = useAppStore((state) => state.settings.language);

  return useCallback((event: ReactMouseEvent<HTMLElement>, tab: DocumentTab) => {
    const t = (key: Parameters<typeof translate>[1], variables?: Record<string, string | number>) =>
      translate(language, key, variables);
    const index = tabs.findIndex((candidate) => candidate.id === tab.id);
    const otherIds = tabs.filter((candidate) => candidate.id !== tab.id).map((candidate) => candidate.id);
    const rightIds = index >= 0 ? tabs.slice(index + 1).map((candidate) => candidate.id) : [];
    const copyPath = async () => {
      if (!tab.path) return;
      try {
        await navigator.clipboard.writeText(tab.path);
        notify(t('context.pathCopied'));
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
      }
    };

    openContextMenu(event, {
      ariaLabel: t('context.tabMenu'),
      items: [
        { type: 'item', id: 'tab-save', label: t('command.save'), icon: 'save', shortcut: 'Ctrl+S', disabled: tab.readOnly, onSelect: () => void saveTab(tab.id) },
        { type: 'item', id: 'tab-save-as', label: t('command.saveAs'), icon: 'save', shortcut: 'Ctrl+Shift+S', disabled: tab.readOnly, onSelect: () => void saveTab(tab.id, true) },
        { type: 'separator' },
        { type: 'item', id: 'tab-copy-path', label: t('context.copyPath'), icon: 'link', disabled: !tab.path, onSelect: copyPath },
        { type: 'separator' },
        { type: 'item', id: 'tab-close', label: t('command.closeTab'), icon: 'close', shortcut: 'Ctrl+W', onSelect: () => requestCloseTab(tab.id) },
        { type: 'item', id: 'tab-close-others', label: t('context.closeOthers'), icon: 'close', disabled: otherIds.length === 0, onSelect: () => requestCloseTabs(otherIds) },
        { type: 'item', id: 'tab-close-right', label: t('context.closeRight'), icon: 'close', disabled: rightIds.length === 0, onSelect: () => requestCloseTabs(rightIds) }
      ]
    });
  }, [language, notify, openContextMenu, requestCloseTab, requestCloseTabs, saveTab, tabs]);
}