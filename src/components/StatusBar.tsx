import { translate, MessageKey } from '../lib/i18n';
import { countCharacters, countWords, readingMinutes, useActiveTab, useAppStore } from '../store/appStore';
import { Icon } from './Icon';
import { SelectMenu } from './SelectMenu';
import type { LineEnding, TextEncoding } from '../lib/types';

export function StatusBar() {
  const settings = useAppStore((state) => state.settings);
  const saving = useAppStore((state) => state.saving);
  const activeTab = useActiveTab();
  const editorMode = useAppStore((state) => state.editorMode);
  const editorAccessMode = useAppStore((state) => state.editorAccessMode);
  const setPreferencesOpen = useAppStore((state) => state.setPreferencesOpen);
  const updateActiveDocumentFormat = useAppStore((state) => state.updateActiveDocumentFormat);
  const t = (key: MessageKey, variables?: Record<string, string | number>) => translate(settings.language, key, variables);
  const characters = countCharacters(activeTab?.text ?? '');
  const words = countWords(activeTab?.text ?? '');
  const minutes = readingMinutes(activeTab?.text ?? '');

  return (
    <footer className="statusbar">
      <div className="status-left">
        <span className={`status-item ${activeTab?.dirty ? '' : 'saved'}`}>
          <span className={activeTab?.dirty ? 'dirty-indicator' : 'save-indicator'} />
          {saving ? t('status.saving') : activeTab?.dirty ? t('status.unsaved') : t('status.saved')}
        </span>
        <span className="status-separator" />
        <SelectMenu className="status-select" ariaLabel={t('status.encoding')} value={activeTab?.encoding ?? 'utf8'} options={[{value:'utf8',label:'UTF-8'},{value:'utf16Le',label:'UTF-16 LE'},{value:'utf16Be',label:'UTF-16 BE'},{value:'gb18030',label:'GB18030'},{value:'big5',label:'Big5'},{value:'shiftJis',label:'Shift-JIS'},{value:'windows1252',label:'Windows-1252'},{value:'ibm866',label:'IBM-866'}]} onChange={(value) => updateActiveDocumentFormat({ encoding: value as TextEncoding })} />
        <SelectMenu className="status-select" ariaLabel={t('status.lineEnding')} value={activeTab?.lineEnding ?? 'lf'} options={[{value:'lf',label:'LF'},{value:'crlf',label:'CRLF'}]} onChange={(value) => updateActiveDocumentFormat({ lineEnding: value as LineEnding })} />
        <button type="button" className={`status-item status-bom ${activeTab?.bom ? 'is-on' : ''}`} aria-label={t('status.bom')} title={t('status.bom')} onClick={() => activeTab && updateActiveDocumentFormat({ bom: !activeTab.bom })}>BOM</button>
        <span className="status-item">
          <Icon name={activeTab?.readOnly || editorAccessMode === 'readonly' ? 'lock' : 'edit'} size={12} />
          {activeTab?.readOnly || editorAccessMode === 'readonly' ? t('status.readonly') : t('status.edit')}
        </span>
        <span className="status-item">
          <Icon name={editorMode === 'live' ? 'preview' : 'source'} size={12} />
          {editorMode === 'live' ? t('status.preview') : t('status.source')}
        </span>
      </div>
      <div className="status-center"><span>{settings.language === 'en-US' ? 'Local first' : '本地优先'}</span><span className="focus-line" /><span>{settings.language === 'en-US' ? 'Private' : '仅存本机'}</span></div>
      <div className="status-right">
        {settings.showCharacterCount ? <span className="status-item">{t('status.chars', { count: characters.toLocaleString() })}</span> : null}
        {settings.showWordCount ? <span className="status-item">{t('status.words', { count: words.toLocaleString() })}</span> : null}
        {settings.showReadingTime ? <span className="status-item">{t('status.minutes', { count: minutes })}</span> : null}
        <button className="status-item" onClick={() => setPreferencesOpen(true)} aria-label={t('command.preferences')}><Icon name="settings" size={12} /></button>
      </div>
    </footer>
  );
}



