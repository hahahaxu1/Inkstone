import type { AppSettings } from './types';

export interface ImageStorageRule {
  storageMode: 'assets' | 'sameFolder' | 'custom';
  customFolder: string | null;
}

function frontMatterValue(markdown: string, keys: string[]): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  if (!match) return null;
  for (const rawLine of match[1].split(/\r?\n/)) {
    const parsed = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(rawLine);
    if (!parsed || !keys.includes(parsed[1])) continue;
    return parsed[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return null;
}

export function resolveImageStorageRule(markdown: string, settings: AppSettings): ImageStorageRule {
  const configured = frontMatterValue(markdown, [
    'typora-copy-images-to',
    'inkstone-image-folder',
    'image-folder'
  ]);
  if (configured !== null) {
    if (!configured || configured === '.') return { storageMode: 'sameFolder', customFolder: null };
    if (configured === './assets' || configured === 'assets' || configured === './assets/') {
      return { storageMode: 'assets', customFolder: null };
    }
    return { storageMode: 'custom', customFolder: configured.replaceAll('\\', '/') };
  }
  return { storageMode: settings.imageStorage, customFolder: settings.imageCustomFolder };
}