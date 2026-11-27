import { useEffect } from 'react';
import { translate, MessageKey } from '../lib/i18n';
import { useAppStore } from '../store/appStore';
import { Icon } from './Icon';

export function UnsavedDialog() {
  const pendingCloseTabId = useAppStore((state) => state.pendingCloseTabId);
  const tab = useAppStore((state) => state.tabs.find((item) => item.id === state.pendingCloseTabId));
  const settings = useAppStore((state) => state.settings);
  const resolve = useAppStore((state) => state.resolvePendingClose);
  const t = (key: MessageKey, variables?: Record<string, string | number>) => translate(settings.language, key, variables);

  useEffect(() => {
    if (!pendingCloseTabId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void resolve('cancel');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pendingCloseTabId, resolve]);

  if (!pendingCloseTabId || !tab) return null;

  return (
    <div className="modal-backdrop open" onPointerDown={(event) => { if (event.target === event.currentTarget) void resolve('cancel'); }}>
      <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="unsaved-title">
        <header><Icon name="save" size={18} /><h2 id="unsaved-title">{t('dialog.unsavedTitle')}</h2></header>
        <p>{t('dialog.unsavedBody', { title: tab.title })}</p>
        <footer>
          <button className="secondary-button" onClick={() => void resolve('cancel')}>{t('dialog.cancel')}</button>
          <button className="danger-button" onClick={() => void resolve('discard')}>{t('dialog.discard')}</button>
          <button className="primary-button" onClick={() => void resolve('save')}>{t('dialog.save')}</button>
        </footer>
      </section>
    </div>
  );
}

export function Toast() {
  const toast = useAppStore((state) => state.toast);
  if (!toast) return null;
  return <div className={`toast show ${toast.kind}`} role="status" aria-live="polite">{toast.message}</div>;
}
