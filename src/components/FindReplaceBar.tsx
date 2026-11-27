import { useEffect, useRef, useState } from 'react';
import type { MessageKey } from '../lib/i18n';
import type { FindResult } from '../editor/LivePreviewEditor';
import { Icon } from './Icon';

interface FindReplaceBarProps {
  open: boolean;
  replaceMode: boolean;
  t: (key: MessageKey, variables?: Record<string, string | number>) => string;
  onFind: (query: string, caseSensitive: boolean, backwards: boolean, wholeWord: boolean, regex: boolean) => FindResult;
  onReplace: (query: string, replacement: string, caseSensitive: boolean, wholeWord: boolean, regex: boolean) => FindResult;
  onReplaceAll: (query: string, replacement: string, caseSensitive: boolean, wholeWord: boolean, regex: boolean) => number;
  onClose: () => void;
}

export function FindReplaceBar({ open, replaceMode, t, onFind, onReplace, onReplaceAll, onClose }: FindReplaceBarProps) {
  const queryRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [result, setResult] = useState<FindResult>({ current: 0, total: 0 });
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!open) return;
    window.requestAnimationFrame(() => {
      queryRef.current?.focus();
      queryRef.current?.select();
    });
  }, [open, replaceMode]);

  if (!open) return null;

  const find = (backwards: boolean) => {
    if (!query) return;
    const next = onFind(query, caseSensitive, backwards, wholeWord, regex);
    setResult(next);
    setMessage(next.total === 0 ? t('editor.noMatches') : '');
  };

  return (
    <div className={`find-replace-bar ${replaceMode ? 'with-replace' : ''}`} role="search">
      <div className="find-row">
        <Icon name="searchReplace" size={16} />
        <input
          ref={queryRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setMessage('');
            setResult({ current: 0, total: 0 });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              find(event.shiftKey);
            } else if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            }
          }}
          placeholder={t('editor.findPlaceholder')}
          aria-label={t('command.find')}
        />
        <span className="find-count">
          {message || (result.total > 0 ? t('editor.matches', { current: result.current, total: result.total }) : '')}
        </span>
        <button type="button" className="find-tool" onClick={() => find(true)} title={t('editor.findPrevious')} aria-label={t('editor.findPrevious')}>
          <Icon name="chevronDown" size={15} className="rotate-180" />
        </button>
        <button type="button" className="find-tool" onClick={() => find(false)} title={t('editor.findNext')} aria-label={t('editor.findNext')}>
          <Icon name="chevronDown" size={15} />
        </button>
        <button
          type="button"
          className={`find-case ${caseSensitive ? 'is-active' : ''}`}
          aria-pressed={caseSensitive}
          title={t('editor.matchCase')}
          onClick={() => setCaseSensitive((value) => !value)}
        >
          Aa
        </button>
        <button type="button" className={`find-case ${wholeWord ? 'is-active' : ''}`} aria-pressed={wholeWord} title={t('workspace.wholeWord')} onClick={() => setWholeWord((value) => !value)}>ab</button>
        <button type="button" className={`find-case ${regex ? 'is-active' : ''}`} aria-pressed={regex} title={t('workspace.regex')} onClick={() => setRegex((value) => !value)}>.*</button>
        <button type="button" className="find-tool close" onClick={onClose} title={t('dialog.close')} aria-label={t('dialog.close')}>
          <Icon name="close" size={15} />
        </button>
      </div>
      {replaceMode ? (
        <div className="replace-row">
          <span className="replace-indent" />
          <input
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                const next = onReplace(query, replacement, caseSensitive, wholeWord, regex);
                setResult(next);
                setMessage(next.total === 0 ? t('editor.noMatches') : '');
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
            placeholder={t('editor.replacePlaceholder')}
            aria-label={t('command.replace')}
          />
          <button type="button" className="find-text-action" onClick={() => {
            const next = onReplace(query, replacement, caseSensitive, wholeWord, regex);
            setResult(next);
            setMessage(next.total === 0 ? t('editor.noMatches') : '');
          }}>{t('editor.replaceOne')}</button>
          <button type="button" className="find-text-action" onClick={() => {
            const count = onReplaceAll(query, replacement, caseSensitive, wholeWord, regex);
            setResult({ current: 0, total: 0 });
            setMessage(t('editor.replaceCount', { count }));
          }}>{t('editor.replaceAll')}</button>
        </div>
      ) : null}
    </div>
  );
}

