import type { Node as PMNode } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';

export interface TextMatch {
  from: number;
  to: number;
  text: string;
}

export function collectDocumentText(doc: PMNode): { text: string; positions: number[] } {
  let text = '';
  const positions: number[] = [];
  doc.descendants((node, position) => {
    if (!node.isTextblock) return true;
    const start = position + 1;
    const end = start + node.content.size;
    doc.nodesBetween(start, end, (child, childPosition) => {
      if (child.isText) {
        text += child.text ?? '';
        for (let offset = 0; offset < (child.text?.length ?? 0); offset += 1) positions.push(childPosition + offset);
      } else if (child.type.name === 'hard_break') {
        text += '\n';
        positions.push(childPosition);
      }
      return true;
    });
    text += '\n';
    positions.push(end);
    return false;
  });
  return { text, positions };
}

function matchRanges(source: string, query: string, caseSensitive: boolean, wholeWord: boolean, regex: boolean): Array<{ index: number; length: number }> {
  if (!query) return [];
  const ranges: Array<{ index: number; length: number }> = [];
  if (regex) {
    let pattern: RegExp;
    try { pattern = new RegExp(query, caseSensitive ? 'gu' : 'giu'); } catch { return []; }
    for (const match of source.matchAll(pattern)) {
      if (!match[0].length || match.index === undefined) continue;
      ranges.push({ index: match.index, length: match[0].length });
    }
  } else {
    const haystack = caseSensitive ? source : source.toLocaleLowerCase();
    const needle = caseSensitive ? query : query.toLocaleLowerCase();
    let cursor = 0;
    while (cursor <= haystack.length - needle.length) {
      const index = haystack.indexOf(needle, cursor);
      if (index < 0) break;
      ranges.push({ index, length: query.length });
      cursor = index + Math.max(1, needle.length);
    }
  }
  if (!wholeWord) return ranges;
  return ranges.filter(({ index, length }) => {
    const before = source[index - 1] ?? '';
    const after = source[index + length] ?? '';
    return !/[\p{L}\p{N}_]/u.test(before) && !/[\p{L}\p{N}_]/u.test(after);
  });
}

export function findDocumentMatches(
  state: EditorState,
  query: string,
  caseSensitive: boolean,
  wholeWord = false,
  regex = false
): TextMatch[] {
  const haystack = collectDocumentText(state.doc);
  return matchRanges(haystack.text, query, caseSensitive, wholeWord, regex)
    .map(({ index, length }) => {
      const from = haystack.positions[index];
      const to = haystack.positions[index + length - 1];
      if (from === undefined || to === undefined) return null;
      return { from, to: to + 1, text: haystack.text.slice(index, index + length) };
    })
    .filter((match): match is TextMatch => Boolean(match));
}
export function findPlainTextMatches(
  text: string,
  query: string,
  caseSensitive: boolean,
  wholeWord = false,
  regex = false
): TextMatch[] {
  return matchRanges(text, query, caseSensitive, wholeWord, regex).map(({ index, length }) => ({
    from: index,
    to: index + length,
    text: text.slice(index, index + length)
  }));
}
