import { useEffect, useMemo, useRef, useState } from 'react';
import type { MessageKey } from '../lib/i18n';
import type { WorkspaceEntry, WorkspaceSnapshot } from '../lib/types';
import { Icon } from './Icon';

interface QuickOpenProps {
  visible: boolean;
  workspace: WorkspaceSnapshot | null;
  recentFiles: string[];
  t: (key: MessageKey, variables?: Record<string, string | number>) => string;
  onClose: () => void;
  onOpen: (path: string) => void;
}

interface QuickCandidate {
  path: string;
  name: string;
  relativePath: string;
  score: number;
}

function fuzzyScore(needle: string, haystack: string): number {
  if (!needle) return 0;
  const target = haystack.toLocaleLowerCase();
  const query = needle.toLocaleLowerCase();
  const direct = target.indexOf(query);
  if (direct >= 0) return 1000 - direct * 2 - target.length * 0.05;
  let position = 0;
  let gaps = 0;
  for (const character of query) {
    const found = target.indexOf(character, position);
    if (found < 0) return -1;
    gaps += found - position;
    position = found + 1;
  }
  return 500 - gaps - target.length * 0.05;
}

function fileEntryScore(entry: WorkspaceEntry, query: string): number {
  const nameScore = fuzzyScore(query, entry.name);
  const pathScore = fuzzyScore(query, entry.relativePath);
  return Math.max(nameScore + 120, pathScore) + (entry.isMarkdown ? 40 : 0);
}

export function QuickOpen({ visible, workspace, recentFiles, t, onClose, onOpen }: QuickOpenProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setSelectedIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [visible]);

  const candidates = useMemo<QuickCandidate[]>(() => {
    if (workspace) {
      return workspace.entries
        .filter((entry) => !entry.isDirectory)
        .map((entry) => ({
          path: entry.path,
          name: entry.name,
          relativePath: entry.relativePath,
          score: fileEntryScore(entry, query)
        }))
        .filter((entry) => entry.score >= 0)
        .sort((left, right) => right.score - left.score || left.relativePath.localeCompare(right.relativePath, undefined, { numeric: true }))
        .slice(0, 80);
    }
    return recentFiles.map((path) => ({
      path,
      name: path.replaceAll('\\', '/').split('/').at(-1) ?? path,
      relativePath: path,
      score: fuzzyScore(query, path)
    })).filter((entry) => entry.score >= 0).slice(0, 40);
  }, [query, recentFiles, workspace]);

  useEffect(() => {
    if (selectedIndex >= candidates.length) setSelectedIndex(Math.max(0, candidates.length - 1));
  }, [candidates.length, selectedIndex]);

  if (!visible) return null;

  const openSelected = (index = selectedIndex) => {
    const candidate = candidates[index];
    if (!candidate) return;
    onOpen(candidate.path);
    onClose();
  };

  return (
    <div className="quick-open-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="quick-open-dialog" role="dialog" aria-modal="true" aria-label={t('quickOpen.title')}>
        <div className="quick-open-search">
          <Icon name="search" size={17} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                setSelectedIndex((value) => Math.min(candidates.length - 1, value + 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setSelectedIndex((value) => Math.max(0, value - 1));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                openSelected();
              }
            }}
            placeholder={t('quickOpen.placeholder')}
            aria-label={t('quickOpen.title')}
          />
          <kbd>{t('quickOpen.hint')}</kbd>
        </div>
        <div className="quick-open-results" role="listbox">
          {candidates.length === 0 ? <div className="quick-open-empty">{t('quickOpen.noFiles')}</div> : null}
          {candidates.map((candidate, index) => (
            <button
              type="button"
              role="option"
              aria-selected={index === selectedIndex}
              className={`quick-open-row ${index === selectedIndex ? 'active' : ''}`}
              key={candidate.path}
              onMouseEnter={() => setSelectedIndex(index)}
              onClick={() => openSelected(index)}
            >
              <Icon name="file" size={14} />
              <span><strong>{candidate.name}</strong><small>{candidate.relativePath}</small></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
