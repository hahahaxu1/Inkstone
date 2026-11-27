import { useEffect } from 'react';
import { translate, MessageKey } from '../lib/i18n';
import { useAppStore } from '../store/appStore';
import { Icon } from './Icon';

export function RecoveryDialog() {
  const open = useAppStore((state) => state.recoveryOpen);
  const settings = useAppStore((state) => state.settings);
  const drafts = useAppStore((state) => state.recoveryDrafts);
  const loading = useAppStore((state) => state.recoveryLoading);
  const setOpen = useAppStore((state) => state.setRecoveryOpen);
  const load = useAppStore((state) => state.loadRecoveryDrafts);
  const restore = useAppStore((state) => state.restoreRecoveryDraft);
  const discard = useAppStore((state) => state.discardRecoveryDraft);
  const t = (key: MessageKey, variables?: Record<string, string | number>) => translate(settings.language, key, variables);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div className="modal-backdrop open" onPointerDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="recovery-modal" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
        <header className="recovery-head">
          <div><span className="eyebrow">RECOVERY</span><h2 id="recovery-title">{t('recovery.title')}</h2><p>{t('recovery.subtitle')}</p></div>
          <button className="icon-button" onClick={() => setOpen(false)} aria-label={t('dialog.close')}><Icon name="close" size={16} /></button>
        </header>
        <div className="recovery-list">
          {loading ? <div className="recovery-empty">{t('editor.loading')}</div> : null}
          {!loading && drafts.length === 0 ? <div className="recovery-empty"><Icon name="recovery" size={26} /><p>{t('sidebar.recoveryEmpty')}</p></div> : null}
          {!loading && drafts.map((draft) => (
            <article className="recovery-card" key={draft.id}>
              <div className="recovery-card-main">
                <div className="recovery-card-title"><Icon name="file" size={14} /><strong>{draft.title}</strong><span>{formatDate(draft.updatedMs, settings.language)}</span></div>
                <p>{draft.preview}</p>
                <small>{t('recovery.characters', { count: draft.characters.toLocaleString() })} · {draft.sourcePath ?? 'Untitled draft'}</small>
              </div>
              <div className="recovery-actions">
                <button className="secondary-button" onClick={() => void discard(draft.id)}>{t('recovery.discard')}</button>
                <button className="primary-button" onClick={() => void restore(draft.id)}>{t('recovery.restore')}</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function formatDate(ms: number, language: string): string {
  try {
    return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ms);
  } catch {
    return new Date(ms).toLocaleString();
  }
}
