import { useEffect, useState } from 'react';
import { translate, MessageKey } from '../lib/i18n';
import { useAppStore } from '../store/appStore';
import { api } from '../lib/tauri';
import type { AppSettings, CustomTheme, ShellIntegrationStatus, SpellDictionaryInfo } from '../lib/types';
import { DEFAULT_SHORTCUTS, chordFromEvent, shortcutBindings } from '../lib/shortcuts';
import { Icon } from './Icon';
import { SelectMenu } from './SelectMenu';

type PreferencesTab = 'files' | 'editor' | 'images' | 'export' | 'shortcuts' | 'appearance' | 'general' | 'advanced' | 'integration';

export function PreferencesDialog() {
  const open = useAppStore((state) => state.preferencesOpen);
  const settings = useAppStore((state) => state.settings);
  const paths = useAppStore((state) => state.paths);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const resetSettings = useAppStore((state) => state.resetSettings);
  const setOpen = useAppStore((state) => state.setPreferencesOpen);
  const notify = useAppStore((state) => state.notify);
  const [tab, setTab] = useState<PreferencesTab>('files');
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>([]);
  const [shellIntegration, setShellIntegration] = useState<ShellIntegrationStatus | null>(null);
  const [advancedJson, setAdvancedJson] = useState('');
  const [advancedError, setAdvancedError] = useState<string | null>(null);
  const [uploaderTestState, setUploaderTestState] = useState<string | null>(null);
  const [spellDictionaries, setSpellDictionaries] = useState<SpellDictionaryInfo[]>([]);
  const t = (key: MessageKey) => translate(settings.language, key);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    void api.listCustomThemes().then(setCustomThemes).catch(() => setCustomThemes([]));
    void api.listSpellDictionaries().then(setSpellDictionaries).catch(() => setSpellDictionaries([]));
    void api.getShellIntegrationStatus().then(setShellIntegration).catch(() => setShellIntegration(null));
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open || tab !== 'advanced') return;
    setAdvancedJson(JSON.stringify(settings, null, 2));
    setAdvancedError(null);
  }, [open, settings, tab]);
  if (!open) return null;

  const labels: Array<{ id: PreferencesTab; key: MessageKey }> = [
    { id: 'files', key: 'preferences.files' },
    { id: 'editor', key: 'preferences.editor' },
    { id: 'images', key: 'preferences.images' },
    { id: 'export', key: 'preferences.export' },
    { id: 'shortcuts', key: 'preferences.shortcuts' },
    { id: 'appearance', key: 'preferences.appearance' },
    { id: 'general', key: 'preferences.general' },
    { id: 'advanced', key: 'preferences.advanced' },
    { id: 'integration', key: 'preferences.integration' }
  ];

  return (
    <div className="modal-backdrop open" onPointerDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="preferences-modal" role="dialog" aria-modal="true" aria-labelledby="preferences-title">
        <aside className="preferences-nav">
          <div className="pref-brand"><span className="brand-mark small" aria-hidden="true"><span /></span><span>{t('preferences.title')}</span></div>
          {labels.map((item) => (
            <button key={item.id} className={`pref-nav-item ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}>{t(item.key)}</button>
          ))}
          <div className="pref-nav-spacer" />
          <button className="pref-nav-item muted" onClick={() => setOpen(false)}>{t('preferences.close')}</button>
        </aside>
        <div className="preferences-content">
          <header className="pref-head">
            <div><span className="eyebrow">PREFERENCES</span><h2 id="preferences-title">{t(labels.find((item) => item.id === tab)?.key ?? 'preferences.files')}</h2></div>
            <button className="icon-button" onClick={() => setOpen(false)} aria-label={t('preferences.close')}><Icon name="close" size={16} /></button>
          </header>
          <div className="pref-scroll">
            {tab === 'files' ? (
              <>
                <section className="pref-group">
                  <h3>{t('preferences.files')}</h3>
                  <div className="pref-row"><div><strong>{t('preferences.restoreSession')}</strong><p>{t('preferences.restoreSessionHint')}</p></div><Toggle checked={settings.restoreLastSession} onChange={(value) => void updateSettings({ restoreLastSession: value })} /></div>
                  <div className="pref-row"><div><strong>{t('preferences.rememberRecent')}</strong><p>{t('preferences.rememberRecentHint')}</p></div><Toggle checked={settings.rememberRecentFiles} onChange={(value) => void updateSettings({ rememberRecentFiles: value })} /></div>
                  <div className="pref-row"><div><strong>{t('preferences.finalNewline')}</strong><p>{t('preferences.finalNewlineHint')}</p></div><Toggle checked={settings.ensureFinalNewline} onChange={(value) => void updateSettings({ ensureFinalNewline: value })} /></div>
                  <div className="pref-row"><div><strong>{t('preferences.autoSave')}</strong><p>{t('preferences.autoSaveHint')}</p></div><Toggle checked={settings.autoSave} onChange={(value) => void updateSettings({ autoSave: value })} /></div>
                  <div className="pref-row"><div><strong>{t('preferences.autoSaveInterval')}</strong><p>10–3600 seconds</p></div><input className="number-input" type="number" min={10} max={3600} value={settings.autoSaveIntervalSecs} onChange={(event) => void updateSettings({ autoSaveIntervalSecs: clamp(Number(event.target.value), 10, 3600) })} /></div>
                  <div className="pref-row"><div><strong>{t('preferences.recoveryInterval')}</strong><p>{t('preferences.recoveryIntervalHint')}</p></div><input className="number-input" type="number" min={2} max={120} value={settings.recoveryIntervalSecs} onChange={(event) => void updateSettings({ recoveryIntervalSecs: clamp(Number(event.target.value), 2, 120) })} /></div>
                  <div className="pref-row"><div><strong>{t('preferences.defaultExtension')}</strong><p>{t('preferences.defaultExtensionHint')}</p></div><SelectMenu ariaLabel={t('preferences.defaultExtension')} value={settings.defaultExtension} options={[{value:'md',label:'Markdown (.md)'},{value:'markdown',label:'Markdown (.markdown)'},{value:'txt',label:'Text (.txt)'}]} onChange={(value) => void updateSettings({ defaultExtension: value })} /></div>
                </section>
                <section className="pref-group">
                  <h3>{t('preferences.localStorage')}</h3>
                  <div className="path-box"><span>{paths?.configDir ?? 'Loading'}</span><small>{paths?.recoveryDir ?? ''}</small></div>
                </section>
              </>
            ) : null}

            {tab === 'editor' ? (
              <section className="pref-group">
                <h3>{t('preferences.editor')}</h3>
                <div className="pref-row"><div><strong>{t('preferences.fontSize')}</strong><p>16–24 px</p></div><input className="number-input" type="number" min={16} max={24} value={settings.fontSize} onChange={(event) => void updateSettings({ fontSize: clamp(Number(event.target.value), 16, 24) })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.editorWidth')}</strong><p>640–960 px</p></div><input className="number-input" type="number" min={640} max={960} step={20} value={settings.editorWidth} onChange={(event) => void updateSettings({ editorWidth: clamp(Number(event.target.value), 640, 960) })} /></div>
                  <div className="pref-row"><div><strong>{t('preferences.copyMode')}</strong><p>{t('preferences.copyModeHint')}</p></div><SelectMenu ariaLabel={t('preferences.copyMode')} value={settings.copyMode} options={[{value:'rich',label:t('preferences.copyMode.rich')},{value:'markdown',label:t('preferences.copyMode.markdown')},{value:'plain',label:t('preferences.copyMode.plain')}]} onChange={(value) => void updateSettings({ copyMode: value as AppSettings['copyMode'] })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.autoPair')}</strong><p>{t('preferences.autoPairHint')}</p></div><Toggle checked={settings.autoPairBrackets} onChange={(value) => void updateSettings({ autoPairBrackets: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.smartPunctuation')}</strong><p>{t('preferences.smartPunctuationHint')}</p></div><Toggle checked={settings.smartPunctuation} onChange={(value) => void updateSettings({ smartPunctuation: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.latexMath')}</strong><p>{t('preferences.latexMathHint')}</p></div><Toggle checked={settings.latexMathDelimiters} onChange={(value) => void updateSettings({ latexMathDelimiters: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.tabSize')}</strong><p>2 / 4 / 8</p></div><SelectMenu ariaLabel={t('preferences.tabSize')} value={settings.tabSize} options={[{value:2,label:'2'},{value:4,label:'4'},{value:8,label:'8'}]} onChange={(value) => void updateSettings({ tabSize: Number(value) })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.showCharacters')}</strong><p>{t('preferences.statusDisplay')}</p></div><Toggle checked={settings.showCharacterCount} onChange={(value) => void updateSettings({ showCharacterCount: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.showWords')}</strong><p>{t('preferences.statusDisplay')}</p></div><Toggle checked={settings.showWordCount} onChange={(value) => void updateSettings({ showWordCount: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.showReadingTime')}</strong><p>{t('preferences.statusDisplay')}</p></div><Toggle checked={settings.showReadingTime} onChange={(value) => void updateSettings({ showReadingTime: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.spellCheck')}</strong><p>{t('preferences.spellHint')}</p></div><Toggle checked={settings.spellCheck} onChange={(value) => void updateSettings({ spellCheck: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.spellLanguage')}</strong><p>Hunspell</p></div><SelectMenu ariaLabel={t('preferences.spellLanguage')} value={settings.spellLanguage} options={[{value:'en',label:'English'},...spellDictionaries.map((dictionary) => ({value:dictionary.id,label:dictionary.name}))]} onChange={(value) => void updateSettings({ spellLanguage: value })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.userDictionaries')}</strong><p>{spellDictionaries.length ? t('preferences.userDictionariesHint') : t('preferences.noUserDictionaries')}</p></div><button className="secondary-button" onClick={() => void api.openDictionariesFolder()}>{t('preferences.openDictionaries')}</button></div>
                {spellDictionaries.length ? <div className="dictionary-list">{spellDictionaries.map((dictionary) => <label key={dictionary.id}><input type="checkbox" checked={settings.spellUserDictionaries.includes(dictionary.id)} onChange={(event) => void updateSettings({ spellUserDictionaries: event.target.checked ? [...settings.spellUserDictionaries, dictionary.id] : settings.spellUserDictionaries.filter((id) => id !== dictionary.id) })} /><span>{dictionary.name}</span></label>)}</div> : null}
              </section>
            ) : null}

            {tab === 'images' ? (
              <section className="pref-group">
                <h3>{t('preferences.images')}</h3>
                <div className="pref-row">
                  <div><strong>{t('preferences.imageStorage')}</strong><p>{t('preferences.imageStorageHint')}</p></div>
                  <SelectMenu ariaLabel={t('preferences.imageStorage')} value={settings.imageStorage} options={[{value:'assets',label:t('preferences.imageAssets')},{value:'sameFolder',label:t('preferences.imageSameFolder')},{value:'custom',label:t('preferences.imageCustomFolder')}]} onChange={(value) => void updateSettings({ imageStorage: value as typeof settings.imageStorage })} />
                </div>
                {settings.imageStorage === 'custom' ? <div className="pref-row"><div><strong>{t('preferences.imageCustomFolder')}</strong><p>{t('preferences.imageCustomFolderHint')}</p></div><input className="path-input" value={settings.imageCustomFolder ?? ''} onChange={(event) => void updateSettings({ imageCustomFolder: event.target.value || null })} placeholder="assets/images" /></div> : null}
                <div className="pref-row">
                  <div><strong>{t('preferences.imageUploader')}</strong><p>{t('preferences.imageUploaderHint')}</p></div>
                  <SelectMenu ariaLabel={t('preferences.imageUploader')} value={settings.imageUploader} options={[{value:'none',label:t('preferences.uploaderNone')},{value:'picgo',label:'PicGo'},{value:'piclist',label:'PicList'},{value:'custom',label:t('preferences.uploaderCustom')}]} onChange={(value) => void updateSettings({ imageUploader: value as typeof settings.imageUploader })} />
                </div>
                {settings.imageUploader === 'picgo' ? <div className="pref-row"><div><strong>{t('preferences.executablePath')}</strong><p>picgo.exe</p></div><input className="path-input" value={settings.picgoPath ?? ''} onChange={(event) => void updateSettings({ picgoPath: event.target.value || null })} placeholder="picgo" /></div> : null}
                {settings.imageUploader === 'piclist' ? <div className="pref-row"><div><strong>{t('preferences.executablePath')}</strong><p>piclist.exe</p></div><input className="path-input" value={settings.piclistPath ?? ''} onChange={(event) => void updateSettings({ piclistPath: event.target.value || null })} placeholder="piclist" /></div> : null}
                {settings.imageUploader === 'custom' ? <div className="pref-row"><div><strong>{t('preferences.customUploader')}</strong><p>{t('preferences.customUploaderHint')}</p></div><input className="path-input" value={settings.customUploadCommand ?? ''} onChange={(event) => void updateSettings({ customUploadCommand: event.target.value || null })} placeholder="upload.exe ${file}" /></div> : null}
                {settings.imageUploader !== 'none' ? (
                  <div className="pref-row"><div><strong>{t('preferences.testUploader')}</strong><p>{uploaderTestState ?? t('preferences.testUploaderHint')}</p></div><button className="secondary-button" onClick={() => {
                    const executable = settings.imageUploader === 'picgo' ? settings.picgoPath : settings.imageUploader === 'piclist' ? settings.piclistPath : null;
                    setUploaderTestState(t('preferences.testingUploader'));
                    void api.testImageUploader({ adapter: settings.imageUploader as 'picgo' | 'piclist' | 'custom', executable, customCommand: settings.customUploadCommand })
                      .then((result) => { setUploaderTestState(result.url || t('preferences.testUploaderSucceeded')); notify(t('preferences.testUploaderSucceeded')); })
                      .catch((error) => { const message = error instanceof Error ? error.message : String(error); setUploaderTestState(message); notify(message, 'error'); });
                  }}>{t('preferences.testUploader')}</button></div>
                ) : null}
              </section>
            ) : null}
            {tab === 'export' ? (
              <section className="pref-group">
                <h3>{t('preferences.export')}</h3>
                <div className="pref-row"><div><strong>{t('preferences.pandocPath')}</strong><p>{t('preferences.pandocPathHint')}</p></div><input className="path-input" value={settings.pandocPath ?? ''} onChange={(event) => void updateSettings({ pandocPath: event.target.value || null })} placeholder="pandoc" /></div>
                <div className="pref-row"><div><strong>{t('preferences.defaultExportFolder')}</strong><p>{t('preferences.defaultExportFolderHint')}</p></div><input className="path-input" value={settings.defaultExportFolder ?? ''} onChange={(event) => void updateSettings({ defaultExportFolder: event.target.value || null })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.imageExportWidth')}</strong><p>320–2400 px</p></div><input className="number-input" type="number" min={320} max={2400} step={20} value={settings.imageExportWidth} onChange={(event) => void updateSettings({ imageExportWidth: clamp(Number(event.target.value), 320, 2400) })} /></div>
                <div className="pref-row"><div><strong>{t('preferences.imageExportQuality')}</strong><p>0.50–1.00</p></div><input className="number-input" type="number" min={0.5} max={1} step={0.01} value={settings.imageExportQuality} onChange={(event) => void updateSettings({ imageExportQuality: clamp(Number(event.target.value), 0.5, 1) })} /></div>
              </section>
            ) : null}

            {tab === 'shortcuts' ? (
              <section className="pref-group">
                <h3>{t('preferences.shortcuts')}</h3>
                <p className="pref-description">{t('preferences.shortcutsHint')}</p>
                <div className="shortcut-list">
                  {DEFAULT_SHORTCUTS.map((shortcut) => {
                    const bindings = shortcutBindings(settings.customShortcuts);
                    const chord = bindings[shortcut.id] ?? shortcut.chord;
                    const duplicate = Object.entries(bindings).filter(([, value]) => value === chord).length > 1;
                    return <div className={`shortcut-row ${duplicate ? 'has-conflict' : ''}`} key={shortcut.id}>
                      <span>{t(shortcut.id as MessageKey)}</span>
                      <input readOnly value={chord} onKeyDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (event.key === 'Backspace' || event.key === 'Delete') {
                          const next = { ...settings.customShortcuts };
                          delete next[shortcut.id];
                          void updateSettings({ customShortcuts: next });
                          return;
                        }
                        const nextChord = chordFromEvent(event.nativeEvent);
                        if (!nextChord || !(event.ctrlKey || event.metaKey || event.altKey)) return;
                        void updateSettings({ customShortcuts: { ...settings.customShortcuts, [shortcut.id]: nextChord } });
                      }} />
                      <button className="text-button" onClick={() => {
                        const next = { ...settings.customShortcuts };
                        delete next[shortcut.id];
                        void updateSettings({ customShortcuts: next });
                      }}>{t('preferences.resetShortcut')}</button>
                    </div>;
                  })}
                </div>
              </section>
            ) : null}
            {tab === 'appearance' ? (
              <section className="pref-group">
                <h3>{t('preferences.theme')}</h3>
                <div className="theme-choice-grid">
                  {(['system', 'light', 'dark'] as const).map((theme) => (
                    <button key={theme} className={`theme-choice ${settings.theme === theme ? 'active' : ''}`} onClick={() => void updateSettings({ theme })}>
                      <span className={`theme-swatch ${theme}`} />
                      <span>{t(`preferences.theme.${theme}` as MessageKey)}</span>
                    </button>
                  ))}
                </div>
                <div className="pref-row"><div><strong>{t('preferences.language')}</strong><p>简体中文 / English</p></div><SelectMenu ariaLabel={t('preferences.language')} value={settings.language} options={[{value:'zh-CN',label:'简体中文'},{value:'en-US',label:'English'}]} onChange={(value) => void updateSettings({ language: value })} /></div>
                <div className="pref-row">
                  <div><strong>{t('preferences.customTheme')}</strong><p>{customThemes.length ? t('preferences.customThemeHint') : t('preferences.noCustomTheme')}</p></div>
                  <SelectMenu ariaLabel={t('preferences.customTheme')} value={settings.customThemeId ?? ''} options={[{value:'',label:t('preferences.builtinTheme')},...customThemes.map((theme) => ({value:theme.manifest.id,label:theme.manifest.name}))]} onChange={(value) => void updateSettings({ customThemeId: value || null })} />
                </div>
                <div className="pref-row"><div><strong>{t('preferences.themeFolder')}</strong><p>{paths?.themesDir ?? ''}</p></div><button className="secondary-button" onClick={() => void api.openThemesFolder()}>{t('preferences.openThemeFolder')}</button></div>
              </section>
            ) : null}

            {tab === 'advanced' ? (
              <section className="pref-group">
                <h3>{t('preferences.advanced')}</h3>
                <p className="pref-description">{t('preferences.advancedHint')}</p>
                <textarea className="advanced-settings-json" spellCheck={false} value={advancedJson} onChange={(event) => setAdvancedJson(event.target.value)} />
                {advancedError ? <div className="workspace-state error">{advancedError}</div> : null}
                <div className="inline-actions">
                  <button className="secondary-button" onClick={() => void resetSettings().then(() => setAdvancedJson(JSON.stringify(useAppStore.getState().settings, null, 2)))}>{t('preferences.reset')}</button>
                  <button className="primary-button" onClick={() => {
                    try {
                      const parsed = JSON.parse(advancedJson) as Partial<AppSettings>;
                      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(t('preferences.invalidSettings'));
                      setAdvancedError(null);
                      void updateSettings(parsed);
                    } catch (error) {
                      setAdvancedError(error instanceof Error ? error.message : String(error));
                    }
                  }}>{t('preferences.apply')}</button>
                </div>
              </section>
            ) : null}
            {tab === 'integration' ? (
              <section className="pref-group">
                <h3>{t('preferences.integration')}</h3>
                <div className="pref-row"><div><strong>{t('preferences.fileAssociation')}</strong><p>{shellIntegration?.fileAssociation ? t('preferences.enabled') : t('preferences.disabled')}</p></div><span className={`status-pill ${shellIntegration?.fileAssociation ? 'is-on' : ''}`}>{shellIntegration?.fileAssociation ? t('preferences.enabled') : t('preferences.disabled')}</span></div>
                <div className="pref-row"><div><strong>{t('preferences.explorerNew')}</strong><p>{shellIntegration?.explorerNew ? t('preferences.enabled') : t('preferences.disabled')}</p></div><span className={`status-pill ${shellIntegration?.explorerNew ? 'is-on' : ''}`}>{shellIntegration?.explorerNew ? t('preferences.enabled') : t('preferences.disabled')}</span></div>
                <div className="pref-row"><div><strong>{t('preferences.shellCommand')}</strong><p>{shellIntegration?.commandDirectory ?? ''}</p></div><span className={`status-pill ${shellIntegration?.shellCommand ? 'is-on' : ''}`}>{shellIntegration?.shellCommand ? t('preferences.enabled') : t('preferences.disabled')}</span></div>
                <div className="pref-row"><div><strong>Inkstone.exe</strong><p>{shellIntegration?.executable ?? ''}</p></div><div className="inline-actions"><button className="secondary-button" onClick={() => void api.uninstallShellIntegration().then(setShellIntegration)}>{t('preferences.removeIntegration')}</button><button className="primary-button" onClick={() => void api.installShellIntegration().then(setShellIntegration)}>{t('preferences.installIntegration')}</button></div></div>
              </section>
            ) : null}
            {tab === 'general' ? (
              <section className="pref-group">
                <h3>{t('preferences.general')}</h3>
                <div className="pref-row"><div><strong>Inkstone</strong><p>{t('preferences.version')}</p></div><button className="secondary-button" onClick={() => void resetSettings()}>{t('preferences.reset')}</button></div>
              </section>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <button className={`switch ${checked ? 'on' : ''}`} aria-pressed={checked} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}







