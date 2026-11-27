import { useAppStore } from '../store/appStore';
import { Icon } from './Icon';
import { useTabContextMenu } from './useTabContextMenu';

export function TabBar() {
  const tabs = useAppStore((state) => state.tabs);
  const activeTabId = useAppStore((state) => state.activeTabId);
  const activateTab = useAppStore((state) => state.activateTab);
  const createTab = useAppStore((state) => state.createTab);
  const requestCloseTab = useAppStore((state) => state.requestCloseTab);
  const openTabContextMenu = useTabContextMenu();

  return (
    <div className="tabsbar">
      <div className="tabs" role="tablist" aria-label="Open documents">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={`tab ${tab.id === activeTabId ? 'active' : ''}`}
            role="tab"
            tabIndex={0}
            aria-selected={tab.id === activeTabId}
            title={tab.path ?? tab.title}
            onClick={() => activateTab(tab.id)}
            onContextMenu={(event) => openTabContextMenu(event, tab)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                activateTab(tab.id);
              }
            }}
            onAuxClick={(event) => {
              if (event.button === 1) requestCloseTab(tab.id);
            }}
          >
            <Icon name="file" size={14} className="tab-icon" />
            <span className="tab-title">{tab.title}</span>
            {tab.dirty ? <span className="dirty-dot" aria-label="Unsaved" /> : null}
            <button
              type="button"
              className="tab-close"
              aria-label="Close tab"
              onClick={(event) => {
                event.stopPropagation();
                requestCloseTab(tab.id);
              }}
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
      </div>
      <button className="tab-add" aria-label="New tab" onClick={createTab}>
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}
