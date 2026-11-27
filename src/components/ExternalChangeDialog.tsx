import { translate } from '../lib/i18n';
import { useActiveTab, useAppStore } from '../store/appStore';
import { Icon } from './Icon';

export function ExternalChangeDialog() {
  const activeTab = useActiveTab();
  const settings = useAppStore((state) => state.settings);
  const conflict = useAppStore((state) => (state.activeTabId ? state.externalConflicts[state.activeTabId] : undefined));
  const reload = useAppStore((state) => state.reloadExternalChange);
  const keep = useAppStore((state) => state.dismissExternalChange);
  const t = (key: Parameters<typeof translate>[1]) => translate(settings.language, key);

  if (!activeTab || !conflict) return null;

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="confirm-dialog external-change-dialog" role="dialog" aria-modal="true" aria-labelledby="external-change-title">
        <span className="dialog-icon warning"><Icon name="refresh" size={21} /></span>
        <h2 id="external-change-title">{t('external.title')}</h2>
        <p>{t('external.body')}</p>
        <div className="dialog-actions">
          <button className="secondary-button" onClick={() => keep(activeTab.id)}>{t('external.keep')}</button>
          <button className="primary-button" onClick={() => void reload(activeTab.id)}>{t('external.reload')}</button>
        </div>
      </section>
    </div>
  );
}
