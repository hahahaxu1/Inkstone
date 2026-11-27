import MarkdownIt from 'markdown-it';
import type { Token } from 'markdown-it';
import markPlugin from 'markdown-it-mark';
import subPlugin from 'markdown-it-sub';
import supPlugin from 'markdown-it-sup';
import { full as emojiPlugin } from 'markdown-it-emoji';
import { MarkdownParser, MarkdownSerializer, MarkdownSerializerState, defaultMarkdownParser, defaultMarkdownSerializer, type ParseSpec } from 'prosemirror-markdown';
import type { Node as PMNode } from 'prosemirror-model';
import { inkstoneSchema, nodeTypes } from './schema';

export interface SourceBlock {
  node: PMNode;
  source: string;
}

export interface ParsedMarkdown {
  doc: PMNode;
  blocks: SourceBlock[];
  bodyText: string;
}

export interface MarkdownParseOptions {
  latexMathDelimiters?: boolean;
}

function latexMathEnabled(state: any): boolean {
  return state.env?.inkstoneLatexMathDelimiters === true;
}

const diagramKinds = new Set(['mermaid', 'sequence', 'flow', 'flowchart', 'zenuml']);
const alertTypes = new Set(['note', 'tip', 'important', 'warning', 'caution']);


function normalizeReferenceLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toUpperCase();
}

const cjkQuotedPunctuation = /[“”‘’「」『』《》〈〉【】（）()"']/;
const cjkStrongEmphasis = /(?<!\\)(?<!\*)\*\*(?!\*)(?=(?:[“”‘’「」『』《》〈〉【】（）()"']))([^\n]*?)(?<!\\)(?<!\*)\*\*(?!\*)/g;
const cjkEmphasis = /(?<!\\)(?<!\*)\*(?!\*)(?=(?:[“”‘’「」『』《》〈〉【】（）()"']))([^\n*]*?)(?<!\\)(?<!\*)\*(?!\*)/g;

function normalizeCjkQuotedEmphasisSegment(source: string): string {
  return source
    .replace(cjkStrongEmphasis, '<strong>$1</strong>')
    .replace(cjkEmphasis, '<em>$1</em>');
}

function normalizeCjkQuotedEmphasis(source: string): string {
  if (!source.includes('*') || !cjkQuotedPunctuation.test(source)) return source;

  let normalized = '';
  let cursor = 0;
  let searchFrom = 0;

  while (searchFrom < source.length) {
    const open = source.indexOf('`', searchFrom);
    if (open < 0) break;

    let openEnd = open;
    while (source[openEnd] === '`') openEnd += 1;
    const runLength = openEnd - open;
    let probe = openEnd;
    let closeEnd = -1;

    while (probe < source.length) {
      const candidate = source.indexOf('`', probe);
      if (candidate < 0) break;
      let candidateEnd = candidate;
      while (source[candidateEnd] === '`') candidateEnd += 1;
      if (candidateEnd - candidate === runLength) {
        closeEnd = candidateEnd;
        break;
      }
      probe = candidateEnd;
    }

    if (closeEnd < 0) {
      searchFrom = openEnd;
      continue;
    }

    normalized += normalizeCjkQuotedEmphasisSegment(source.slice(cursor, open));
    normalized += source.slice(open, closeEnd);
    cursor = closeEnd;
    searchFrom = closeEnd;
  }

  return normalized + normalizeCjkQuotedEmphasisSegment(source.slice(cursor));
}

function resolveFootnoteLinks(content: string, references: Record<string, { href?: string; title?: string }> | undefined): string {
  if (!references) return content;
  return content.replace(/\[([^\]]+)\]\[([^\]]+)\]/g, (full, text: string, label: string) => {
    const reference = references[normalizeReferenceLabel(label)];
    if (!reference?.href) return full;
    const title = reference.title ? ` "${reference.title.replaceAll('"', '\\"')}"` : '';
    return `[${text}](${reference.href}${title})`;
  });
}

function stripTaskMarker(token: Token, marker: RegExpMatchArray) {
  token.content = token.content.slice(marker[0].length);
  const firstText = token.children?.find((child) => child.type === 'text');
  if (firstText) firstText.content = firstText.content.replace(/^\[[ xX]\]\s+/, '');
}

function stripAlertMarker(token: Token, marker: RegExpMatchArray) {
  token.content = token.content.replace(marker[0], '').replace(/^\s+/, '');
  const children = token.children ?? [];
  const firstText = children.find((child) => child.type === 'text');
  if (firstText) firstText.content = firstText.content.replace(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i, '').replace(/^\s+/, '');
  while (children[0] && (children[0].type === 'softbreak' || children[0].content === '')) children.shift();
  const visibleText = children.find((child) => child.type === 'text');
  if (visibleText) visibleText.content = visibleText.content.replace(/^\s+/, '');
}

function installInkstoneRules(md: any) {
  md.use(markPlugin).use(subPlugin).use(supPlugin).use(emojiPlugin);
  md.core.ruler.disable('strip_references', true);

  md.block.ruler.before('html_block', 'inkstone_media_block', (state: any, startLine: number, endLine: number, silent: boolean) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const firstLine = state.src.slice(start, state.eMarks[startLine]).trim();
    const match = /^<(video|audio|iframe|figure|details|picture|svg)\b/i.exec(firstLine);
    if (!match) return false;
    if (silent) return true;
    const tag = match[1].toLowerCase();
    const lines = [firstLine];
    let nextLine = startLine + 1;
    const closesOnFirstLine = new RegExp(`</${tag}>`, 'i').test(firstLine);
    if (!closesOnFirstLine) {
      while (nextLine < endLine) {
        const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
        const line = state.src.slice(lineStart, state.eMarks[nextLine]);
        if (line.trim() === '') break;
        lines.push(line);
        nextLine += 1;
        if (new RegExp(`</${tag}>`, 'i').test(line)) break;
      }
    }
    const token = state.push('html_block', '', 0);
    token.content = lines.join('\n');
    token.map = [startLine, nextLine];
    token.level = state.blkIndent;
    state.line = nextLine;
    return true;
  });

  md.block.ruler.before('fence', 'inkstone_math_block', (state: any, startLine: number, endLine: number, silent: boolean) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const line = state.src.slice(start, state.eMarks[startLine]).trim();
    const dollarBlock = line.startsWith('$$');
    const bracketBlock = latexMathEnabled(state) && line.startsWith('\\[');
    const delimiter = dollarBlock ? '$$' : bracketBlock ? '\\]' : null;
    if (!delimiter) return false;
    if (silent) return true;

    const opening = delimiter === '$$' ? '$$' : '\\[';
    let content = line.slice(opening.length);
    let nextLine = startLine + 1;
    let closed = false;
    const sameLineEnd = content.lastIndexOf(delimiter);
    if (sameLineEnd >= 0) {
      content = content.slice(0, sameLineEnd);
      closed = true;
    } else {
      const lines = [content];
      while (nextLine < endLine) {
        const nextStart = state.bMarks[nextLine] + state.tShift[nextLine];
        const nextText = state.src.slice(nextStart, state.eMarks[nextLine]);
        const closeAt = nextText.lastIndexOf(delimiter);
        if (closeAt >= 0) {
          lines.push(nextText.slice(0, closeAt));
          closed = true;
          break;
        }
        lines.push(nextText);
        nextLine += 1;
      }
      content = lines.join('\n');
    }
    if (!closed) return false;

    const token = state.push('math_block', 'math', 0);
    token.content = content.trim();
    token.markup = delimiter;
    token.map = [startLine, Math.min(endLine, nextLine + 1)];
    state.line = Math.min(endLine, nextLine + 1);
    return true;
  });

  md.block.ruler.before('reference', 'inkstone_footnote_definition', (state: any, startLine: number, endLine: number, silent: boolean) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const line = state.src.slice(start, state.eMarks[startLine]);
    const match = /^\[\^([^\]]+)\]:\s*(.*)$/.exec(line);
    if (!match) return false;
    if (silent) return true;

    const lines = [match[2]];
    let nextLine = startLine + 1;
    while (nextLine < endLine) {
      const text = state.src.slice(state.bMarks[nextLine], state.eMarks[nextLine]);
      if (text.trim() === '') {
        lines.push('');
        nextLine += 1;
      } else if (/^\s{2,}/.test(text)) {
        lines.push(text.replace(/^\s{2,4}/, ''));
        nextLine += 1;
      } else {
        break;
      }
    }

    const token = state.push('footnote_definition', '', 0);
    token.content = lines.join('\n').trimEnd();
    token.meta = { label: match[1] };
    token.map = [startLine, nextLine];
    state.line = nextLine;
    return true;
  });

  md.inline.ruler.before('escape', 'inkstone_math_inline', (state: any, silent: boolean) => {
    const source = state.src;
    const pos = state.pos;
    const dollar = source[pos] === '$' && source[pos + 1] !== '$';
    const paren = latexMathEnabled(state) && source.startsWith('\\(', pos);
    if (!dollar && !paren) return false;
    const close = paren ? '\\)' : '$';
    const contentStart = pos + (paren ? 2 : 1);
    const end = source.indexOf(close, contentStart);
    if (end < 0 || source[end - 1] === '\\') return false;
    if (silent) return true;
    const token = state.push('math_inline', 'math', 0);
    token.content = source.slice(contentStart, end);
    state.pos = end + close.length;
    return true;
  });

  md.inline.ruler.before('link', 'inkstone_footnote_reference', (state: any, silent: boolean) => {
    if (!state.src.startsWith('[^', state.pos)) return false;
    const match = /^\[\^([^\]]+)\]/.exec(state.src.slice(state.pos));
    if (!match) return false;
    if (silent) return true;
    const token = state.push('footnote_reference', 'sup', 0);
    token.meta = { label: match[1] };
    state.pos += match[0].length;
    return true;
  });

  md.core.ruler.after('emoji', 'inkstone_emoji_text', (state: any) => {
    for (const token of state.tokens as Token[]) {
      if (token.type !== 'inline') continue;
      for (const child of token.children ?? []) {
        if (child.type === 'emoji') child.type = 'text';
      }
    }
  });

  md.core.ruler.after('inline', 'inkstone_tokens', (state: any) => {
    const tokens = state.tokens as Token[];
    const output: Token[] = [];

    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];

      if (
        token.type === 'paragraph_open' &&
        tokens[index + 1]?.type === 'inline' &&
        tokens[index + 2]?.type === 'paragraph_close' &&
        tokens[index + 1].content.trim().toLowerCase() === '[toc]'
      ) {
        const toc = new state.Token('toc_block', 'div', 0);
        toc.map = token.map;
        toc.level = token.level;
        output.push(toc);
        index += 2;
        continue;
      }

      if (token.type === 'inline') {
        const inlineHtmlMarks: Record<string, { token: string; nesting: 1 | -1 }> = {
          '<u>': { token: 'u_open', nesting: 1 },
          '</u>': { token: 'u_close', nesting: -1 },
          '<mark>': { token: 'mark_open', nesting: 1 },
          '</mark>': { token: 'mark_close', nesting: -1 },
          '<sub>': { token: 'sub_open', nesting: 1 },
          '</sub>': { token: 'sub_close', nesting: -1 },
          '<sup>': { token: 'sup_open', nesting: 1 },
          '</sup>': { token: 'sup_close', nesting: -1 },
          '<strong>': { token: 'strong_open', nesting: 1 },
          '</strong>': { token: 'strong_close', nesting: -1 },
          '<b>': { token: 'strong_open', nesting: 1 },
          '</b>': { token: 'strong_close', nesting: -1 },
          '<em>': { token: 'em_open', nesting: 1 },
          '</em>': { token: 'em_close', nesting: -1 },
          '<i>': { token: 'em_open', nesting: 1 },
          '</i>': { token: 'em_close', nesting: -1 },
          '<s>': { token: 's_open', nesting: 1 },
          '</s>': { token: 's_close', nesting: -1 },
          '<del>': { token: 's_open', nesting: 1 },
          '</del>': { token: 's_close', nesting: -1 }
        };
        for (const child of token.children ?? []) {
          if (child.type === 'emoji') child.type = 'text';
          if (child.type !== 'html_inline') continue;
          const conversion = inlineHtmlMarks[child.content.trim().toLowerCase()];
          if (conversion) {
            child.type = conversion.token;
            child.nesting = conversion.nesting;
          }
        }
        const listItem = tokens[index - 2];
        if (tokens[index - 1]?.type === 'paragraph_open' && listItem?.type === 'list_item_open') {
          const task = /^\[([ xX])\]\s+/.exec(token.content);
          if (task) {
            listItem.meta = { ...(listItem.meta ?? {}), checked: task[1].toLowerCase() === 'x' };
            stripTaskMarker(token, task);
          }
        }
      }

      if (token.type === 'footnote_definition') {
        token.content = resolveFootnoteLinks(
          token.content,
          state.env.references as Record<string, { href?: string; title?: string }> | undefined
        );
      }

      if (token.type === 'reference_definition') {
        const label = String((token.meta as { label?: string } | null)?.label ?? '');
        const reference = (state.env.references as Record<string, { href?: string; title?: string }> | undefined)?.[label];
        const lines = String(state.src).split(/\r?\n/);
        const sourceLine = token.map ? lines[token.map[0]] ?? '' : '';
        const rawLabel = /^\s{0,3}\[([^\]]+)\]:/.exec(sourceLine)?.[1] ?? label;
        if (reference) {
          token.meta = {
            label: rawLabel,
            href: reference.href ?? '',
            title: reference.title ?? ''
          };
        }
      }

      if (token.type === 'fence') {
        const info = token.info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
        if (info === 'math') {
          token.type = 'math_block';
          token.meta = { ...(token.meta ?? {}), math: true };
        } else if (diagramKinds.has(info)) {
          token.type = 'diagram_block';
          token.meta = { ...(token.meta ?? {}), kind: info === 'flowchart' ? 'flow' : info };
        }
      }

      output.push(token);
    }

    for (let index = 0; index < output.length; index += 1) {
      const token = output[index];
      if (token.type !== 'blockquote_open') continue;
      const inlineIndex = output.findIndex((candidate, candidateIndex) =>
        candidateIndex > index && candidate.type === 'inline'
      );
      if (inlineIndex < 0) continue;
      const inline = output[inlineIndex];
      const marker = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\r?\n)?\s*/i.exec(inline.content);
      if (!marker) continue;
      const alert = marker[1].toLowerCase();
      if (!alertTypes.has(alert)) continue;
      token.meta = { ...(token.meta ?? {}), alert };
      stripAlertMarker(inline, marker);
    }

    const wrapped: Token[] = [];
    for (let index = 0; index < output.length; index += 1) {
      const token = output[index];
      const previous = output[index - 1];
      if (token.type === 'inline' && (previous?.type === 'th_open' || previous?.type === 'td_open')) {
        const open = new state.Token('paragraph_open', 'p', 1);
        open.level = token.level;
        const close = new state.Token('paragraph_close', 'p', -1);
        close.level = token.level;
        wrapped.push(open, token, close);
      } else {
        wrapped.push(token);
      }
    }

    state.tokens = wrapped;
  });
}

function alignmentFromToken(token: Token): { alignment: string | null } {
  const style = String(token.attrGet('style') ?? '');
  const match = /text-align\s*:\s*(left|center|right)/i.exec(style);
  return { alignment: match ? match[1].toLowerCase() : null };
}

const parserTokens: Record<string, ParseSpec> = {
  blockquote: {
    block: 'blockquote',
    getAttrs: (token) => ({ alert: (token.meta as { alert?: string } | null)?.alert ?? null })
  },
  bullet_list: { block: 'bullet_list' },
  ordered_list: {
    block: 'ordered_list',
    getAttrs: (token) => ({ order: Number(token.attrGet('start') ?? 1) })
  },
  list_item: {
    block: 'list_item',
    getAttrs: (token) => ({ checked: (token.meta as { checked?: boolean } | null)?.checked ?? null })
  },
  heading: {
    block: 'heading',
    getAttrs: (token) => ({ level: Number(String(token.tag).slice(1)) })
  },
  paragraph: { block: 'paragraph' },
  code_block: { block: 'code_block', getAttrs: () => ({ language: '' }) },
  fence: {
    block: 'code_block',
    getAttrs: (token) => {
      const info = token.info.trim().split(/\s+/)[0] ?? '';
      return { language: info };
    }
  },
  math_block: {
    node: 'math_block',
    getAttrs: (token) => ({ text: token.content })
  },
  math_inline: {
    node: 'math_inline',
    getAttrs: (token) => ({ text: token.content })
  },
  diagram_block: {
    node: 'diagram_block',
    getAttrs: (token) => ({
      kind: (token.meta as { kind?: string } | null)?.kind ?? 'mermaid',
      text: token.content
    })
  },
  html_block: {
    node: 'html_block',
    getAttrs: (token) => ({ html: token.content })
  },
  html_inline: {
    node: 'html_inline',
    getAttrs: (token) => ({ html: token.content })
  },
  toc_block: { node: 'toc_block' },
  reference_definition: {
    node: 'link_reference',
    getAttrs: (token) => ({
      label: String((token.meta as { label?: string } | null)?.label ?? ''),
      href: String((token.meta as { href?: string } | null)?.href ?? ''),
      title: String((token.meta as { title?: string } | null)?.title ?? '')
    })
  },
  footnote_definition: {
    node: 'footnote_definition',
    getAttrs: (token) => ({
      label: (token.meta as { label?: string } | null)?.label ?? '',
      text: token.content
    })
  },
  footnote_reference: {
    node: 'footnote_reference',
    getAttrs: (token) => ({ label: (token.meta as { label?: string } | null)?.label ?? '' })
  },
  u: { mark: 'underline' },
  mark: { mark: 'highlight' },
  sub: { mark: 'subscript' },
  sup: { mark: 'superscript' },
  s: { mark: 'strike' },
  table: { block: 'table' },
  thead: { ignore: true },
  tbody: { ignore: true },
  tr: { block: 'table_row' },
  th: { block: 'table_header', getAttrs: alignmentFromToken },
  td: { block: 'table_cell', getAttrs: alignmentFromToken }
};

const markdownIt = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: false,
  typographer: false
});
markdownIt.enable(['table', 'strikethrough']);
installInkstoneRules(markdownIt);

export const markdownParser = new MarkdownParser(inkstoneSchema, markdownIt, {
  ...defaultMarkdownParser.tokens,
  ...parserTokens
});

function splitFrontMatter(text: string): { frontMatter: string | null; body: string; source: string | null } {
  const normalized = text.replace(/\r\n/g, '\n');
  const match = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(normalized);
  if (!match) return { frontMatter: null, body: normalized, source: null };
  return {
    frontMatter: match[1],
    body: normalized.slice(match[0].length),
    source: match[0].trimEnd()
  };
}

function lineOffsets(text: string): number[] {
  const offsets = [0];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') offsets.push(index + 1);
  }
  return offsets;
}

function collectSourceBlocks(body: string, doc: PMNode, env: Record<string, unknown>): SourceBlock[] {
  const tokens = markdownIt.parse(body, { ...env });
  const offsets = lineOffsets(body);
  const sources: string[] = [];
  const seenRanges = new Set<string>();

  for (const token of tokens) {
    if (!token.map || token.level !== 0 || token.nesting === -1) continue;
    if (token.type === 'inline' || token.type.endsWith('_close')) continue;
    const rangeKey = token.map.join(':');
    if (seenRanges.has(rangeKey)) continue;
    seenRanges.add(rangeKey);
    const start = offsets[token.map[0]] ?? 0;
    const end = offsets[token.map[1]] ?? body.length;
    const source = body.slice(start, end).trimEnd();
    if (source) sources.push(source);
  }

  if (sources.length !== doc.childCount) return [];
  return Array.from({ length: doc.childCount }, (_, index) => ({
    node: doc.child(index),
    source: sources[index]
  }));
}

export function parseMarkdown(text: string, options: MarkdownParseOptions = {}): ParsedMarkdown {
  const split = splitFrontMatter(text);
  const env: Record<string, unknown> = {
    inkstoneLatexMathDelimiters: options.latexMathDelimiters !== false
  };
  const parsedBody = markdownParser.parse(normalizeCjkQuotedEmphasis(split.body), env);
  const blocks: SourceBlock[] = [];

  let doc = parsedBody;
  if (split.frontMatter !== null) {
    const frontMatterNode = nodeTypes.front_matter.create({ text: split.frontMatter });
    doc = nodeTypes.doc.create(null, [frontMatterNode, ...Array.from({ length: parsedBody.childCount }, (_, index) => parsedBody.child(index))]);
    if (split.source) blocks.push({ node: frontMatterNode, source: split.source });
  }

  const bodyBlocks = collectSourceBlocks(split.body, parsedBody, env);
  blocks.push(...bodyBlocks);
  return { doc, blocks, bodyText: split.body };
}

export function renderMarkdownDocument(text: string): string {
  return markdownIt.render(normalizeCjkQuotedEmphasis(text), {});
}
export function renderMarkdownInline(text: string): string {
  return markdownIt.renderInline(normalizeCjkQuotedEmphasis(text), {});
}

export function markdownToPlainText(text: string): string {
  return parseMarkdown(text).doc.textBetween(0, parseMarkdown(text).doc.content.size, '\n', '\n');
}


const alertLabels: Record<string, string> = {
  note: 'NOTE',
  tip: 'TIP',
  important: 'IMPORTANT',
  warning: 'WARNING',
  caution: 'CAUTION'
};

function serializeSingleNode(node: PMNode): string {
  const document = nodeTypes.doc.create(null, [node]);
  return markdownSerializer.serialize(document, { tightLists: true }).trimEnd();
}

function serializeTableCell(cell: PMNode): string {
  const blocks = Array.from({ length: cell.childCount }, (_, index) => cell.child(index));
  const document = nodeTypes.doc.create(null, blocks);
  return markdownSerializer.serialize(document, { tightLists: true }).trim();
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n+/g, '<br>');
}

type SerializerNode = (state: MarkdownSerializerState, node: PMNode, parent: PMNode, index: number) => void;

const serializerNodes: Record<string, SerializerNode> = {
  ...defaultMarkdownSerializer.nodes,
  blockquote(state, node) {
    const alert = node.attrs.alert as string | null;
    if (alert && alertLabels[alert]) {
      state.write(`> [!${alertLabels[alert]}]`);
      state.ensureNewLine();
      state.wrapBlock('> ', null, node, () => state.renderContent(node));
      return;
    }
    state.wrapBlock('> ', null, node, () => state.renderContent(node));
  },
  code_block(state, node) {
    const language = (node.attrs.language as string | null) ?? '';
    const code = node.textContent;
    const longestFence = code.match(/`{3,}/g)?.sort().at(-1);
    const fence = longestFence ? `${longestFence}\`` : '```';
    state.write(`${fence}${language}\n`);
    state.text(code, false);
    state.write('\n');
    state.write(fence);
    state.closeBlock(node);
  },
  list_item(state, node) {
    const checked = node.attrs.checked as boolean | null;
    if (checked === null) {
      state.renderContent(node);
      return;
    }

    node.forEach((child, _offset, index) => {
      if (index === 0 && child.isTextblock) {
        state.write(`[${checked ? 'x' : ' '}] `);
        state.renderInline(child);
        state.closeBlock(child);
      } else {
        state.render(child, node, index);
      }
    });
  },
  table(state, node) {
    const rows: Array<Array<{ text: string; alignment: string | null }>> = [];
    node.forEach((row) => {
      const cells: Array<{ text: string; alignment: string | null }> = [];
      row.forEach((cell) => {
        cells.push({
          text: escapeTableCell(serializeTableCell(cell)),
          alignment: (cell.attrs.alignment as string | null) ?? null
        });
      });
      rows.push(cells);
    });

    if (rows.length === 0) return;
    const columnCount = Math.max(...rows.map((row) => row.length));
    const padded = rows.map((row) => Array.from({ length: columnCount }, (_, index) => row[index]?.text ?? ''));
    state.write(`| ${padded[0].join(' | ')} |`);
    state.ensureNewLine();
    const alignRow = Array.from({ length: columnCount }, (_, index) => {
      const alignment = rows[0][index]?.alignment;
      if (alignment === 'center') return ':---:';
      if (alignment === 'right') return '---:';
      if (alignment === 'left') return ':---';
      return '---';
    });
    state.write(`| ${alignRow.join(' | ')} |`);
    for (let rowIndex = 1; rowIndex < padded.length; rowIndex += 1) {
      state.ensureNewLine();
      state.write(`| ${padded[rowIndex].join(' | ')} |`);
    }
    state.closeBlock(node);
  },
  math_block(state, node) {
    state.write('$$');
    state.ensureNewLine();
    state.write(node.attrs.text as string);
    state.ensureNewLine();
    state.write('$$');
    state.closeBlock(node);
  },
  math_inline(state, node) {
    state.write(`$${node.attrs.text as string}$`);
  },
  diagram_block(state, node) {
    const kind = node.attrs.kind as string;
    const text = node.attrs.text as string;
    state.write(`\`\`\`${kind}`);
    state.ensureNewLine();
    state.text(text, false);
    state.ensureNewLine();
    state.write('```');
    state.closeBlock(node);
  },
  front_matter(state, node) {
    state.write('---');
    state.ensureNewLine();
    state.write(node.attrs.text as string);
    state.ensureNewLine();
    state.write('---');
    state.closeBlock(node);
  },
  html_block(state, node) {
    state.write(node.attrs.html as string);
    state.closeBlock(node);
  },
  html_inline(state, node) {
    state.write(node.attrs.html as string);
  },
  toc_block(state, node) {
    state.write('[TOC]');
    state.closeBlock(node);
  },
  link_reference(state, node) {
    state.write(`[${node.attrs.label}]: ${node.attrs.href}${node.attrs.title ? ` "${node.attrs.title}"` : ''}`);
    state.closeBlock(node);
  },
  footnote_definition(state, node) {
    const lines = String(node.attrs.text).split('\n');
    state.write(`[^${node.attrs.label}]: ${lines[0] ?? ''}`);
    for (const line of lines.slice(1)) {
      state.ensureNewLine();
      state.write(`  ${line}`);
    }
    state.closeBlock(node);
  },
  footnote_reference(state, node) {
    state.write(`[^${node.attrs.label}]`);
  }
};

const serializerMarks = {
  ...defaultMarkdownSerializer.marks,
  strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
  underline: { open: '<u>', close: '</u>', mixable: true },
  highlight: { open: '==', close: '==', mixable: true, expelEnclosingWhitespace: true },
  subscript: { open: '~', close: '~' },
  superscript: { open: '^', close: '^' }
};

const markdownSerializer = new MarkdownSerializer(serializerNodes, serializerMarks, {
  escapeExtraCharacters: /[<>&]/g
});

export function serializeMarkdown(doc: PMNode): string {
  return `${markdownSerializer.serialize(doc, { tightLists: true }).trimEnd()}\n`;
}

function lcsMatches(current: PMNode[], previous: SourceBlock[]): Array<number | null> {
  const matches = Array<number | null>(current.length).fill(null);
  if (current.length * previous.length > 250_000) {
    const limit = Math.min(current.length, previous.length);
    for (let index = 0; index < limit; index += 1) {
      if (current[index].eq(previous[index].node)) matches[index] = index;
    }
    return matches;
  }

  const table = Array.from({ length: current.length + 1 }, () => new Uint16Array(previous.length + 1));
  for (let i = current.length - 1; i >= 0; i -= 1) {
    for (let j = previous.length - 1; j >= 0; j -= 1) {
      table[i][j] = current[i].eq(previous[j].node)
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  let i = 0;
  let j = 0;
  while (i < current.length && j < previous.length) {
    if (current[i].eq(previous[j].node)) {
      matches[i] = j;
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return matches;
}

export interface MinimalMarkdownResult {
  text: string;
  blocks: SourceBlock[];
}

export function serializeMarkdownWithBlocks(doc: PMNode, previous: SourceBlock[]): MinimalMarkdownResult {
  if (previous.length === 0) {
    const text = serializeMarkdown(doc);
    return { text, blocks: parseMarkdown(text).blocks };
  }

  const current = Array.from({ length: doc.childCount }, (_, index) => doc.child(index));
  const matches = lcsMatches(current, previous);
  const blocks = current.map<SourceBlock>((node, index) => {
    const previousIndex = matches[index];
    const source = previousIndex !== null && node.eq(previous[previousIndex].node)
      ? previous[previousIndex].source.trimEnd()
      : serializeSingleNode(node);
    return { node, source };
  });
  const text = `${blocks.map((block) => block.source).filter(Boolean).join('\n\n')}\n`;
  return { text, blocks };
}

export function serializeMarkdownMinimal(doc: PMNode, previous: SourceBlock[]): string {
  return serializeMarkdownWithBlocks(doc, previous).text;
}
















