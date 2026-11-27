import { useMemo, useState } from 'react';
import { translate, type MessageKey } from '../lib/i18n';
import { resolveImageStorageRule } from '../lib/imageRules';
import { api } from '../lib/tauri';
import { useActiveTab, useAppStore } from '../store/appStore';
import { Icon } from './Icon';

export function ImageManagerDialog() {
  const open = useAppStore((state) => state.imageManagerOpen);
  const setOpen = useAppStore((state) => state.setImageManagerOpen);
  const settings = useAppStore((state) => state.settings);
  const activeTab = useActiveTab();
  const updateActiveText = useAppStore((state) => state.updateActiveText);
  const notify = useAppStore((state) => state.notify);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const t = (key: MessageKey, variables?: Record<string, string | number>) => translate(settings.language, key, variables);
  const imageRule = activeTab ? resolveImageStorageRule(activeTab.text, settings) : null;
  const images = useMemo(() => {
    const text = activeTab?.text ?? '';
    const pattern = /!\[([^\]]*)\]\((?:<([^>]+)>|([^\s)]+))(?:\s+["'][^"']*["'])?\)/g;
    const found: Array<{ alt: string; source: string; local: boolean }> = [];
    for (const match of text.matchAll(pattern)) {
      const source = match[2] ?? match[3];
      if (!source) continue;
      found.push({
        alt: match[1] || source.split('/').at(-1) || source,
        source,
        local: !/^(?:https?:|data:|blob:|inkstone-asset:|http:\/\/inkstone-asset\.localhost)/i.test(source)
      });
    }
    return found;
  }, [activeTab?.text]);
  const localSources = useMemo(() => Array.from(new Set(images.filter((image) => image.local).map((image) => image.source))), [images]);

  if (!open) return null;

  const replaceSources = (replacements: Map<string, string>) => {
    if (!activeTab) return;
    let text = activeTab.text;
    for (const [source, replacement] of replacements) {
      text = text.replaceAll(`](${source})`, `](${replacement})`).replaceAll(`](<${source}>)`, `](<${replacement}>)`);
    }
    updateActiveText(text);
  };

  const copyToAssets = async (moveSource = false) => {
    if (!activeTab?.path || localSources.length === 0) return;
    if (moveSource && !window.confirm(t('imageManager.moveConfirm', { count: localSources.length }))) return;
    setBusy(true);
    setStatus(t('imageManager.working'));
    try {
      const results = await api.importImagePaths({
        documentPath: activeTab.path,
        workspaceRoot: useAppStore.getState().workspace?.root ?? null,
        storageMode: imageRule?.storageMode ?? settings.imageStorage,
        customFolder: imageRule?.customFolder ?? settings.imageCustomFolder,
        sources: localSources,
        moveSource
      });
      replaceSources(new Map(results.map((result) => [result.source, result.imported.markdownPath])));
      setStatus(t('imageManager.copied', { count: results.length }));
      if (moveSource) setStatus(t('imageManager.moved', { count: results.length }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const uploadAll = async () => {
    if (!activeTab?.path || localSources.length === 0) return;
    const adapter = settings.imageUploader;
    if (adapter === 'none') {
      notify(t('editor.uploaderDisabled'), 'error');
      return;
    }
    if (!window.confirm(t('imageManager.uploadConfirm', { count: localSources.length }))) return;
    setBusy(true);
    setStatus(t('imageManager.working'));
    try {
      const replacements = new Map<string, string>();
      for (const source of localSources) {
        const executable = adapter === 'picgo' ? settings.picgoPath : adapter === 'piclist' ? settings.piclistPath : null;
        const result = await api.uploadImage({
          source,
          documentPath: activeTab.path,
          workspaceRoot: useAppStore.getState().workspace?.root ?? null,
          adapter,
          executable,
          customCommand: settings.customUploadCommand
        });
        replacements.set(source, result.url);
      }
      replaceSources(replacements);
      setStatus(t('imageManager.uploaded', { count: replacements.size }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false); }}>
      <section className="preferences-dialog image-manager-dialog" role="dialog" aria-modal="true" aria-label={t('imageManager.title')}>
        <header className="dialog-head">
          <div><span className="eyebrow">IMAGES</span><h2>{t('imageManager.title')}</h2><p>{t('imageManager.subtitle', { count: images.length })}</p></div>
          <button className="icon-button" disabled={busy} onClick={() => setOpen(false)}><Icon name="close" size={16} /></button>
        </header>
        <div className="image-manager-list">
          {images.length === 0 ? <div className="sidebar-empty">{t('imageManager.empty')}</div> : null}
          {images.map((image, index) => (
            <div className="image-manager-row" key={`${image.source}-${index}`}>
              <Icon name="image" size={15} />
              <span><strong>{image.alt}</strong><small>{image.source}</small></span>
              <em>{image.local ? t('imageManager.local') : t('imageManager.remote')}</em>
            </div>
          ))}
        </div>
        {status ? <div className="export-result"><Icon name="check" size={14} /><span>{status}</span></div> : null}
        <footer className="dialog-actions export-actions">
          <button className="secondary-button" disabled={busy} onClick={() => setOpen(false)}>{t('editor.cancel')}</button>
          <button className="secondary-button" disabled={busy || !activeTab?.path || localSources.length === 0} onClick={() => void copyToAssets()}>{t('imageManager.copyAssets')}</button>
<button className="secondary-button" disabled={busy || !activeTab?.path || localSources.length === 0} onClick={() => void copyToAssets(true)}>{t('imageManager.moveAssets')}</button>
          <button className="primary-button" disabled={busy || !activeTab?.path || localSources.length === 0} onClick={() => void uploadAll()}>{t('imageManager.uploadAll')}</button>
        </footer>
      </section>
    </div>
  );
}

