import type { Node as PMNode } from 'prosemirror-model';
import type { SourceBlock } from './markdown';

export interface SourceBlockSpan {
  index: number;
  start: number;
  end: number;
}

export interface SourceNavigationTarget {
  blockIndex: number;
  from: number;
  to: number;
}

function codePointIndexToUtf16Index(text: string, codePointIndex: number): number {
  let utf16Index = 0;
  let currentCodePoint = 0;
  for (const character of text) {
    if (currentCodePoint >= codePointIndex) break;
    utf16Index += character.length;
    currentCodePoint += 1;
  }
  return utf16Index;
}

export function sourceOffsetAtLineColumn(source: string, lineNumber: number, columnNumber: number): number {
  const normalized = source.replace(/\r\n/g, '\n');
  const targetLine = Math.max(0, lineNumber - 1);
  let lineStart = 0;
  for (let index = 0; index < targetLine; index += 1) {
    const next = normalized.indexOf('\n', lineStart);
    if (next < 0) return normalized.length;
    lineStart = next + 1;
  }
  const lineEnd = normalized.indexOf('\n', lineStart);
  const line = normalized.slice(lineStart, lineEnd < 0 ? normalized.length : lineEnd);
  return lineStart + codePointIndexToUtf16Index(line, Math.max(0, columnNumber - 1));
}

export function sourceBlockSpans(source: string, blocks: SourceBlock[]): SourceBlockSpan[] {
  if (blocks.length === 0) return [];
  const spans: SourceBlockSpan[] = [];
  let searchFrom = 0;
  for (let index = 0; index < blocks.length; index += 1) {
    const blockSource = blocks[index].source;
    let start = source.indexOf(blockSource, searchFrom);
    if (start < 0) start = source.indexOf(blockSource);
    if (start < 0) start = Math.min(searchFrom, source.length);
    const end = Math.min(source.length, start + blockSource.length);
    spans.push({ index, start, end });
    searchFrom = Math.max(searchFrom, end);
  }
  return spans;
}

export function locateSourceBlock(source: string, blocks: SourceBlock[], offset: number): SourceBlockSpan | null {
  const spans = sourceBlockSpans(source, blocks);
  if (spans.length === 0) return null;
  for (const span of spans) {
    if (offset >= span.start && offset <= span.end) return span;
  }
  if (offset < spans[0].start) return spans[0];
  return spans[spans.length - 1];
}

function stripMarkdownLine(line: string): string {
  let visible = line.trim();
  visible = visible.replace(/^(?:>\s*)+/, '');
  visible = visible.replace(/^#{1,6}\s+/, '');
  visible = visible.replace(/^(?:[-+*]|\d+[.)])\s+/, '');
  visible = visible.replace(/^\[[ xX]\]\s+/, '');
  visible = visible.replace(/^\|/, '').replace(/\|$/, '').replace(/\s*\|\s*/g, ' ');
  visible = visible.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  visible = visible.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  visible = visible.replace(/!\[([^\]]*)\]\[[^\]]*\]/g, '$1');
  visible = visible.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1');
  visible = visible.replace(/(`{1,3})(.*?)\1/g, '$2');
  visible = visible.replace(/(\*\*|__|~~|==)(.*?)\1/g, '$2');
  visible = visible.replace(/(^|\s)[*_](\S.*?\S|\S)[*_](?=\s|$)/g, '$1$2');
  return visible.trim();
}

function sourceLineAtOffset(blockSource: string, relativeOffset: number): { line: string; lineMatchOffset: number } {
  const safeOffset = Math.max(0, Math.min(relativeOffset, blockSource.length));
  const lineStart = blockSource.lastIndexOf('\n', Math.max(0, safeOffset - 1)) + 1;
  const lineEnd = blockSource.indexOf('\n', safeOffset);
  return {
    line: blockSource.slice(lineStart, lineEnd < 0 ? blockSource.length : lineEnd),
    lineMatchOffset: safeOffset - lineStart
  };
}

function occurrenceIndexes(text: string, needle: string): number[] {
  if (!needle) return [];
  const indexes: number[] = [];
  let from = 0;
  while (from <= text.length - needle.length) {
    const index = text.indexOf(needle, from);
    if (index < 0) break;
    indexes.push(index);
    from = index + Math.max(1, needle.length);
  }
  return indexes;
}

function contextScore(flatText: string, occurrence: number, sourceLine: string, hint: string): number {
  const windowStart = Math.max(0, occurrence - 120);
  const windowEnd = Math.min(flatText.length, occurrence + hint.length + 120);
  const window = flatText.slice(windowStart, windowEnd);
  const hintAt = sourceLine.indexOf(hint);
  const before = hintAt >= 0 ? sourceLine.slice(Math.max(0, hintAt - 32), hintAt).trim() : '';
  const after = hintAt >= 0 ? sourceLine.slice(hintAt + hint.length, hintAt + hint.length + 32).trim() : '';
  let score = 0;
  if (before && window.includes(before.slice(-12))) score += 24;
  if (after && window.includes(after.slice(0, 12))) score += 24;
  for (const token of sourceLine.split(/\s+/).filter((value) => value.length >= 2)) {
    if (window.includes(token)) score += Math.min(12, token.length);
  }
  return score;
}


function findTextIndex(block: SourceBlock, blockStart: number, sourceOffset: number, hint: string): { index: number; length: number } {
  const flatText = block.node.textContent;
  if (!flatText) return { index: 0, length: 0 };
  const relativeOffset = Math.max(0, sourceOffset - blockStart);
  const sourceLine = sourceLineAtOffset(block.source, relativeOffset);
  const visibleLine = stripMarkdownLine(sourceLine.line);
  const normalizedHint = hint.trim();
  const lineHintIndex = normalizedHint ? visibleLine.indexOf(normalizedHint) : -1;
  const baseLineIndex = visibleLine ? flatText.indexOf(visibleLine) : -1;

  if (normalizedHint && lineHintIndex >= 0 && baseLineIndex >= 0) {
    return { index: baseLineIndex + lineHintIndex, length: normalizedHint.length };
  }

  if (normalizedHint) {
    const indexes = occurrenceIndexes(flatText, normalizedHint);
    if (indexes.length > 0) {
      let best = indexes[0];
      let bestScore = -1;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const index of indexes) {
        const score = contextScore(flatText, index, visibleLine || sourceLine.line, normalizedHint);
        const distance = Math.abs(index - relativeOffset);
        if (score > bestScore || (score === bestScore && distance < bestDistance)) {
          best = index;
          bestScore = score;
          bestDistance = distance;
        }
      }
      return { index: best, length: normalizedHint.length };
    }
  }

  if (visibleLine) {
    const lineIndex = flatText.indexOf(visibleLine);
    if (lineIndex >= 0) {
      return {
        index: lineIndex + Math.max(0, Math.min(visibleLine.length - 1, sourceLine.lineMatchOffset)),
        length: 0
      };
    }
  }

  return { index: Math.max(0, Math.min(flatText.length, relativeOffset)), length: 0 };
}

function resolveTextIndex(block: SourceBlock, blockDocumentPosition: number, textIndex: number): number | null {
  let cursor = 0;
  let result: number | null = null;
  block.node.descendants((node, position) => {
    if (result !== null) return false;
    if (!node.isText) return true;
    const text = node.text ?? '';
    if (textIndex <= cursor + text.length) {
      result = blockDocumentPosition + 1 + position + Math.max(0, textIndex - cursor);
      return false;
    }
    cursor += text.length;
    return true;
  });
  return result;
}

export function sourceNavigationTarget(
  documentNode: PMNode,
  source: string,
  blocks: SourceBlock[],
  offset: number,
  hint = ''
): SourceNavigationTarget | null {
  const span = locateSourceBlock(source, blocks, offset);
  if (!span) return null;
  let blockDocumentPosition = 0;
  for (let index = 0; index < span.index; index += 1) {
    blockDocumentPosition += documentNode.child(index).nodeSize;
  }
  const block = blocks[span.index];
  const textTarget = findTextIndex(block, span.start, offset, hint);
  const from = resolveTextIndex(block, blockDocumentPosition, textTarget.index);
  if (from === null) {
    return { blockIndex: span.index, from: blockDocumentPosition + 1, to: blockDocumentPosition + 1 };
  }
  const to = textTarget.length > 0
    ? resolveTextIndex(block, blockDocumentPosition, textTarget.index + textTarget.length) ?? from
    : from;
  return { blockIndex: span.index, from, to: Math.max(from, to) };
}

const escapedPunctuation = /^[\\\x60*{}\[\]()#+.\-_!>~|]$/;

function visibleLineMapping(line: string): { visible: string; indexes: number[] } {
  const prefix = /^(\s*(?:>\s*)*(?:(?:#{1,6}\s+)|(?:(?:[-+*]|\d+[.)])\s+))?(?:\[[ xX]\]\s+)?)/.exec(line)?.[0] ?? '';
  let index = prefix.length;
  let visible = '';
  const indexes: number[] = [];
  while (index < line.length) {
    const character = line[index];
    const next = line[index + 1];
    if (character === '\\' && next && escapedPunctuation.test(next)) {
      visible += next;
      indexes.push(index + 1);
      index += 2;
      continue;
    }
    if (character === '!' && next === '[') {
      index += 2;
      continue;
    }
    if (character === '\x60') {
      let run = 1;
      while (line[index + run] === '\x60') run += 1;
      index += run;
      continue;
    }
    if (character === ']' && next === '(') {
      index += 2;
      let depth = 1;
      while (index < line.length && depth > 0) {
        if (line[index] === '(') depth += 1;
        else if (line[index] === ')') depth -= 1;
        index += 1;
      }
      continue;
    }
    if (character === ']' && next === '[') {
      index += 2;
      while (index < line.length && line[index] !== ']') index += 1;
      if (line[index] === ']') index += 1;
      continue;
    }
    if (character === '[' || character === ']') {
      index += 1;
      continue;
    }
    if (character === '<') {
      const html = /^<\/?[A-Za-z][^>]*>/.exec(line.slice(index));
      if (html) {
        index += html[0].length;
        continue;
      }
    }
    if (character === '*' || character === '_' || character === '~' || character === '=') {
      index += 1;
      continue;
    }
    visible += character;
    indexes.push(index);
    index += 1;
  }
  return { visible, indexes };
}

export function sourceOffsetAtDocumentPosition(
  documentNode: PMNode,
  source: string,
  blocks: SourceBlock[],
  position: number
): number {
  const spans = sourceBlockSpans(source, blocks);
  if (spans.length === 0) return 0;

  let blockStart = 0;
  let blockIndex = spans.length - 1;
  for (let index = 0; index < documentNode.childCount; index += 1) {
    const size = documentNode.child(index).nodeSize;
    if (position <= blockStart + size) {
      blockIndex = index;
      break;
    }
    blockStart += size;
  }
  const safeIndex = Math.max(0, Math.min(blockIndex, blocks.length - 1, spans.length - 1));
  const block = blocks[safeIndex];
  const span = spans[safeIndex];
  const relativePosition = Math.max(0, Math.min(position - blockStart - 1, block.node.content.size));
  const before = block.node.textBetween(0, relativePosition, '\n', '\n');
  const lineIndex = (before.match(/\n/g) ?? []).length;
  const visiblePrefix = before.slice(before.lastIndexOf('\n') + 1);
  const lines = block.source.split('\n');
  const safeLine = Math.max(0, Math.min(lineIndex, lines.length - 1));
  const sourceLine = lines[safeLine] ?? '';
  const lineStart = lines.slice(0, safeLine).reduce((total, line) => total + line.length + 1, 0);
  const mapping = visibleLineMapping(sourceLine);

  let column = sourceLine.length;
  if (mapping.visible.length === 0) {
    column = 0;
  } else {
    const visibleIndex = mapping.visible.indexOf(visiblePrefix);
    if (visibleIndex >= 0) {
      if (visiblePrefix.length === 0) {
        column = mapping.indexes[0] ?? 0;
      } else {
        const endIndex = Math.min(mapping.indexes.length - 1, visibleIndex + visiblePrefix.length - 1);
        column = (mapping.indexes[endIndex] ?? 0) + 1;
      }
    } else {
      const stripped = stripMarkdownLine(sourceLine);
      const fallback = stripped.indexOf(visiblePrefix);
      column = fallback >= 0
        ? sourceLine.indexOf(stripped) + fallback + visiblePrefix.length
        : Math.min(sourceLine.length, visiblePrefix.length);
    }
  }

  return Math.max(span.start, Math.min(span.end, span.start + lineStart + column));
}
