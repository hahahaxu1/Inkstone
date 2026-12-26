import { describe, expect, it } from 'vitest';
import type { Node as PMNode } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import type { Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { appendParagraphAfterTrailingBlock, baseKeymapPlugin, inkstoneInputRules, inkstoneKeymap, leaveNode } from './commands';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { emptyDocument, inkstoneSchema, nodeTypes } from './schema';

function fakeView(state: { current: EditorState }): EditorView {
  return {
    get state() {
      return state.current;
    },
    composing: false,
    dispatch(transaction: Transaction) {
      state.current = state.current.apply(transaction);
    }
  } as unknown as EditorView;
}

function typeText(text: string, smartPunctuation = true): EditorState {
  const plugin = inkstoneInputRules(smartPunctuation);
  const state = { current: EditorState.create({ schema: inkstoneSchema, doc: emptyDocument() }) };
  const view = fakeView(state);
  for (const character of text) {
    const { from, to } = state.current.selection;
    const handled = plugin.props.handleTextInput?.call(plugin, view, from, to, character, () => state.current.tr) ?? false;
    if (!handled) state.current = state.current.apply(state.current.tr.insertText(character, from, to));
  }
  return state.current;
}

function pressKey(state: EditorState, key: string): EditorState {
  const current = { current: state };
  const view = fakeView(current);
  const event = new KeyboardEvent('keydown', { key, keyCode: key === 'Enter' ? 13 : 0, bubbles: true });
  for (const plugin of [inkstoneKeymap(), baseKeymapPlugin]) {
    if (plugin.props.handleKeyDown?.call(plugin, view, event)) return current.current;
  }
  return current.current;
}

function stateFromMarkdown(markdown: string): EditorState {
  const doc = parseMarkdown(markdown).doc;
  return EditorState.create({
    schema: inkstoneSchema,
    doc,
    selection: TextSelection.near(doc.resolve(doc.content.size), -1)
  });
}

function collectNodes(state: EditorState, typeName: string) {
  const found: Array<{ node: PMNode; text: string; marks: string[] }> = [];
  state.doc.descendants((node) => {
    if (node.type.name === typeName) {
      found.push({
        node,
        text: node.textContent,
        marks: node.marks.map((mark) => mark.type.name)
      });
    }
    return true;
  });
  return found;
}

describe('Markdown input rules', () => {
  it('creates headings, quotes and both list types', () => {
    expect(typeText('## ').doc.child(0).type.name).toBe('heading');
    expect(typeText('## ').doc.child(0).attrs.level).toBe(2);
    expect(typeText('> ').doc.child(0).type.name).toBe('blockquote');
    expect(typeText('- ').doc.child(0).type.name).toBe('bullet_list');
    expect(typeText('3. ').doc.child(0).type.name).toBe('ordered_list');
    expect(typeText('3. ').doc.child(0).attrs.order).toBe(3);
  });

  it.each(['---', '***', '___'])('creates a horizontal rule from %s even with smart punctuation', (syntax) => {
    const doc = typeText(syntax).doc;
    expect(doc.child(0).type.name).toBe('horizontal_rule');
  });

  it('creates task list state from Markdown marker syntax', () => {
    const unchecked = typeText('- [ ] ').doc;
    expect(unchecked.child(0).type.name).toBe('bullet_list');
    expect(unchecked.child(0).child(0).attrs.checked).toBe(false);

    const checked = typeText('- [x] ').doc;
    expect(checked.child(0).child(0).attrs.checked).toBe(true);
  });

  it('creates a fenced code block when Enter follows the fence', () => {
    const state = pressKey(typeText('```typescript'), 'Enter');
    expect(state.doc.child(0).type.name).toBe('code_block');
    expect(state.doc.child(0).attrs.language).toBe('typescript');
  });

  it('creates block math from dollar syntax', () => {
    expect(typeText('$$').doc.child(0).type.name).toBe('math_block');
  });

  it('creates all supported inline marks and atoms', () => {
    const strong = typeText('**bold**');
    expect(collectNodes(strong, 'text')[0]?.marks).toContain('strong');

    const emphasis = typeText('*italic*');
    expect(collectNodes(emphasis, 'text')[0]?.marks).toContain('em');

    const strike = typeText('~~gone~~');
    expect(collectNodes(strike, 'text')[0]?.marks).toContain('strike');

    const highlight = typeText('==marked==');
    expect(collectNodes(highlight, 'text')[0]?.marks).toContain('highlight');

    const code = typeText('`inline`');
    expect(collectNodes(code, 'text')[0]?.marks).toContain('code');

    const underline = typeText('<u>under</u>');
    expect(collectNodes(underline, 'text')[0]?.marks).toContain('underline');

    const subscript = typeText('H~2~');
    expect(collectNodes(subscript, 'text').find((item) => item.text === '2')?.marks).toContain('subscript');

    const superscript = typeText('X^2^');
    expect(collectNodes(superscript, 'text').find((item) => item.text === '2')?.marks).toContain('superscript');

    expect(collectNodes(typeText('$x+y$'), 'math_inline')).toHaveLength(1);
  });

  it('keeps smart punctuation while protecting horizontal-rule syntax', () => {
    expect(typeText('hello--world').doc.textContent).toBe('hello—world');
    expect(typeText('wait...').doc.textContent).toBe('wait…');
  });
});

describe('list keyboard behavior', () => {
  it('continues an unordered list item', () => {
    const state = pressKey(stateFromMarkdown('- first'), 'Enter');
    const list = state.doc.child(0);
    expect(list.type.name).toBe('bullet_list');
    expect(list.childCount).toBe(2);
    expect(list.child(1).textContent).toBe('');
    expect(serializeMarkdown(state.doc)).toContain('* first');
    expect(serializeMarkdown(state.doc)).toContain('* first\n*');
  });

  it('continues an ordered list item', () => {
    const state = pressKey(stateFromMarkdown('1. first'), 'Enter');
    const list = state.doc.child(0);
    expect(list.type.name).toBe('ordered_list');
    expect(list.childCount).toBe(2);
    expect(list.child(1).textContent).toBe('');
  });

  it('continues the same indentation for a nested list item', () => {
    const state = pressKey(stateFromMarkdown('- first\n  - nested'), 'Enter');
    const outerItem = state.doc.child(0).child(0);
    const nested = outerItem.lastChild;
    expect(nested?.type.name).toBe('bullet_list');
    expect(nested?.childCount).toBe(2);
  });

  it('continues a task list with a fresh unchecked item', () => {
    const state = pressKey(stateFromMarkdown('- [x] complete'), 'Enter');
    const list = state.doc.child(0);
    expect(list.child(0).attrs.checked).toBe(true);
    expect(list.child(1).attrs.checked).toBe(false);
  });

  it('exits an empty trailing list item without deleting previous items', () => {
    const list = nodeTypes.bullet_list.create(null, [
      nodeTypes.list_item.create(null, nodeTypes.paragraph.create(null, inkstoneSchema.text('first'))),
      nodeTypes.list_item.create(null, nodeTypes.paragraph.create())
    ]);
    const doc = nodeTypes.doc.create(null, [list]);
    const state = EditorState.create({
      schema: inkstoneSchema,
      doc,
      selection: TextSelection.near(doc.resolve(doc.content.size), -1)
    });
    const next = pressKey(state, 'Enter');
    expect(next.doc.child(0).type.name).toBe('bullet_list');
    expect(next.doc.child(0).childCount).toBe(1);
    expect(next.doc.child(1).type.name).toBe('paragraph');
  });
});

describe('block boundary navigation', () => {
  it('creates and selects a paragraph below a trailing code block', () => {
    const initial = stateFromMarkdown('```js\nconst a = 1;\n```');
    const block = initial.doc.child(0);
    const current = { current: initial };
    const view = fakeView(current);
    const moved = leaveNode(0, block.nodeSize, 'after')(current.current, view.dispatch, view);
    expect(moved).toBe(true);
    expect(current.current.doc.childCount).toBe(2);
    expect(current.current.doc.child(1).type.name).toBe('paragraph');
    expect(current.current.selection.$from.parent.type.name).toBe('paragraph');
    expect(current.current.selection.from).toBe(current.current.doc.content.size - 1);
  });

  it('moves into an existing paragraph below a code block without adding blocks', () => {
    const initial = stateFromMarkdown('```js\nconst a = 1;\n```\n\nBelow');
    const block = initial.doc.child(0);
    const current = { current: initial };
    const view = fakeView(current);
    const moved = leaveNode(0, block.nodeSize, 'after')(current.current, view.dispatch, view);
    expect(moved).toBe(true);
    expect(current.current.doc.childCount).toBe(2);
    expect(current.current.selection.$from.parent.textContent).toBe('Below');
    expect(current.current.selection.$from.parentOffset).toBe(0);
  });

  it('moves above a code block to the previous paragraph', () => {
    const initial = stateFromMarkdown('Above\n\n```js\nconst a = 1;\n```');
    const block = initial.doc.child(1);
    const position = initial.doc.child(0).nodeSize;
    const current = { current: initial };
    const view = fakeView(current);
    const moved = leaveNode(position, block.nodeSize, 'before')(current.current, view.dispatch, view);
    expect(moved).toBe(true);
    expect(current.current.selection.$from.parent.textContent).toBe('Above');
    expect(current.current.selection.$from.parentOffset).toBe('Above'.length);
  });

  it('appends a paragraph transaction only when the document ends with an opaque block', () => {
    const code = stateFromMarkdown('```js\nconst a = 1;\n```');
    const codeTransaction = appendParagraphAfterTrailingBlock(code);
    expect(codeTransaction).not.toBeNull();
    const codeNext = code.apply(codeTransaction!);
    expect(codeNext.doc.childCount).toBe(2);
    expect(codeNext.doc.child(1).type.name).toBe('paragraph');
    expect(codeNext.selection.$from.parent.type.name).toBe('paragraph');

    const math = stateFromMarkdown('$$\nx = 1\n$$');
    const mathTransaction = appendParagraphAfterTrailingBlock(math);
    expect(mathTransaction).not.toBeNull();
    expect(math.apply(mathTransaction!).doc.lastChild?.type.name).toBe('paragraph');

    const paragraph = stateFromMarkdown('Already a paragraph');
    expect(appendParagraphAfterTrailingBlock(paragraph)).toBeNull();
  });
});
