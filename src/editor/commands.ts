import { baseKeymap, chainCommands, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { ellipsis, InputRule, inputRules, smartQuotes, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import type { MarkType, Node as PMNode, NodeType } from 'prosemirror-model';
import { AllSelection, NodeSelection, Selection, TextSelection } from 'prosemirror-state';
import type { Command, EditorState, Transaction } from 'prosemirror-state';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { addColumnAfter, addColumnBefore, addRowAfter, addRowBefore, deleteColumn, deleteRow, deleteTable } from 'prosemirror-tables';
import { markTypes, nodeTypes } from './schema';

function findParent(state: EditorState, type: NodeType, includeSelf = false): { node: PMNode; pos: number } | null {
  const { $from } = state.selection;
  for (let depth = $from.depth - (includeSelf ? 0 : 1); depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type === type) return { node, pos: depth === 0 ? 0 : $from.before(depth) };
  }
  return null;
}

export function markActive(state: EditorState, type: MarkType): boolean {
  const { from, $from, to, empty } = state.selection;
  if (empty) return Boolean(type.isInSet(state.storedMarks ?? $from.marks()));
  return state.doc.rangeHasMark(from, to, type);
}

export const toggleBold: Command = toggleMark(markTypes.strong);
export const toggleItalic: Command = toggleMark(markTypes.em);
export const toggleUnderline: Command = toggleMark(markTypes.underline);
export const toggleStrike: Command = toggleMark(markTypes.strike);
export const toggleInlineCode: Command = toggleMark(markTypes.code);
export const toggleHighlight: Command = toggleMark(markTypes.highlight);
export const toggleSubscript: Command = toggleMark(markTypes.subscript);
export const toggleSuperscript: Command = toggleMark(markTypes.superscript);

export function setHeading(level: number): Command {
  return (state, dispatch) => {
    const current = findParent(state, nodeTypes.heading, true);
    if (current?.node.attrs.level === level) return setBlockType(nodeTypes.paragraph)(state, dispatch);
    return setBlockType(nodeTypes.heading, { level })(state, dispatch);
  };
}

export const toggleBlockquote: Command = (state, dispatch) => {
  if (findParent(state, nodeTypes.blockquote, true)) return lift(state, dispatch);
  return wrapIn(nodeTypes.blockquote)(state, dispatch);
};

export function toggleList(type: NodeType): Command {
  return (state, dispatch) => {
    const list = findParent(state, type, true);
    if (list) return liftListItem(nodeTypes.list_item)(state, dispatch);
    return wrapInList(type)(state, dispatch);
  };
}

export const toggleBulletList = toggleList(nodeTypes.bullet_list);
export const toggleOrderedList = toggleList(nodeTypes.ordered_list);

export const toggleTaskList: Command = (state, dispatch) => {
  const currentItem = findParent(state, nodeTypes.list_item, true);
  if (currentItem) {
    if (dispatch) {
      const checked = currentItem.node.attrs.checked as boolean | null;
      const transaction = state.tr.setNodeMarkup(currentItem.pos, undefined, {
        ...currentItem.node.attrs,
        checked: checked === null ? false : checked ? false : true
      });
      dispatch(transaction);
    }
    return true;
  }

  if (!dispatch) return wrapInList(nodeTypes.bullet_list)(state);
  let transaction = state.tr;
  const applied = wrapInList(nodeTypes.bullet_list)(state, (next) => {
    transaction = next;
  });
  if (!applied) return false;
  const intermediate = state.apply(transaction);
  const item = findParent(intermediate, nodeTypes.list_item, true);
  if (item) {
    transaction.setNodeMarkup(item.pos, undefined, { ...item.node.attrs, checked: false });
  }
  dispatch(transaction);
  return true;
};

export const splitListItemOnEnter: Command = (state, dispatch) => {
  const item = findParent(state, nodeTypes.list_item, true);
  const checked = item?.node.attrs.checked as boolean | null | undefined;
  const itemAttrs = checked !== null && checked !== undefined ? { checked: false } : undefined;
  return splitListItem(nodeTypes.list_item, itemAttrs)(state, dispatch);
};

export const convertFencedCodeBlockOnEnter: Command = (state, dispatch) => {
  if (!state.selection.empty) return false;
  const { $from } = state.selection;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) return false;
  if ($from.parentOffset !== $from.parent.content.size) return false;
  const match = /^ {0,3}(?:```|~~~)([a-zA-Z0-9+#._-]*)$/.exec($from.parent.textContent);
  if (!match) return false;
  if (!dispatch) return true;

  const from = $from.before();
  const to = $from.after();
  const block = nodeTypes.code_block.create({ language: match[1] });
  const transaction = state.tr.replaceWith(from, to, block);
  transaction.setSelection(TextSelection.near(transaction.doc.resolve(from + 1)));
  dispatch(transaction.scrollIntoView());
  return true;
};

export const insertHorizontalRule: Command = (state, dispatch) => {
  if (!dispatch) return true;
  dispatch(state.tr.replaceSelectionWith(nodeTypes.horizontal_rule.create()).scrollIntoView());
  return true;
};

export const insertCodeBlock: Command = (state, dispatch) => {
  if (!dispatch) return true;
  const block = nodeTypes.code_block.create({ language: '' });
  dispatch(state.tr.replaceSelectionWith(block).scrollIntoView());
  return true;
};

export const insertMathBlock: Command = (state, dispatch) => {
  if (!dispatch) return true;
  const block = nodeTypes.math_block.create({ text: '' });
  dispatch(state.tr.replaceSelectionWith(block).scrollIntoView());
  return true;
};

export function insertDiagramBlock(kind = 'mermaid'): Command {
  return (state, dispatch) => {
    if (!dispatch) return true;
    const block = nodeTypes.diagram_block.create({ kind, text: kind === 'mermaid' ? 'flowchart LR\n  A --> B' : '' });
    dispatch(state.tr.replaceSelectionWith(block).scrollIntoView());
    return true;
  };
}

export function insertTable(rows = 3, columns = 3): Command {
  return (state, dispatch) => {
    if (!dispatch) return true;
    const paragraph = nodeTypes.paragraph;
    const cell = (header: boolean) => {
      const type = header ? nodeTypes.table_header : nodeTypes.table_cell;
      return type.create(null, paragraph.create(null, header ? state.schema.text('Header') : undefined));
    };
    const row = (header: boolean) => nodeTypes.table_row.create(null, Array.from({ length: columns }, () => cell(header)));
    const table = nodeTypes.table.create(null, [row(true), ...Array.from({ length: Math.max(0, rows - 1) }, () => row(false))]);
    dispatch(state.tr.replaceSelectionWith(table).scrollIntoView());
    return true;
  };
}

export const clearFormatting: Command = (state, dispatch) => {
  if (!dispatch) return true;
  const { from, to, empty } = state.selection;
  let transaction = state.tr;
  for (const mark of Object.values(state.schema.marks)) {
    transaction = transaction.removeMark(from, to, mark);
  }
  if (empty) transaction = transaction.setStoredMarks([]);
  dispatch(transaction);
  return true;
};

export const insertToc: Command = (state, dispatch) => {
  if (!dispatch) return true;
  dispatch(state.tr.replaceSelectionWith(nodeTypes.toc_block.create()).scrollIntoView());
  return true;
};

export const insertFootnote: Command = (state, dispatch) => {
  if (!dispatch) return true;
  const suggested = String(state.doc.childCount + 1);
  const rawLabel = window.prompt('脚注编号', suggested) ?? '';
  const label = rawLabel.trim().replace(/\s+/g, '-');
  if (!label || /[\[\]^]/.test(label)) return false;
  const reference = nodeTypes.footnote_reference.create({ label });
  const definition = nodeTypes.footnote_definition.create({ label, text: '' });
  const transaction = state.tr.replaceSelectionWith(reference);
  transaction.insert(transaction.doc.content.size, definition);
  dispatch(transaction.scrollIntoView());
  return true;
};
export const insertLink: Command = (state, dispatch) => {
  if (!dispatch) return true;
  const href = window.prompt('链接地址', 'https://');
  if (!href) return false;
  const { from, to, empty } = state.selection;
  if (empty) {
    const text = window.prompt('链接文字', href) ?? href;
    dispatch(state.tr.insertText(text).addMark(from, from + text.length, markTypes.link.create({ href, title: '' })));
  } else {
    dispatch(state.tr.addMark(from, to, markTypes.link.create({ href, title: '' })));
  }
  return true;
};

export const insertImage: Command = (state, dispatch) => {
  if (!dispatch) return true;
  const src = window.prompt('图片地址', 'https://');
  if (!src) return false;
  const alt = window.prompt('图片描述', '') ?? '';
  dispatch(state.tr.replaceSelectionWith(nodeTypes.image.create({ src, alt, title: null, width: null })));
  return true;
};

export function tableCommands() {
  return {
    addRowBefore,
    addRowAfter,
    deleteRow,
    addColumnBefore,
    addColumnAfter,
    deleteColumn,
    deleteTable
  };
}

export function leaveNode(position: number, nodeSize: number, direction: 'before' | 'after'): Command {
  return (state, dispatch) => {
    if (direction === 'before') {
      if (position <= 0) return false;
      const selection = Selection.near(state.doc.resolve(position), -1);
      if (selection instanceof AllSelection) return false;
      if (dispatch) dispatch(state.tr.setSelection(selection).scrollIntoView());
      return true;
    }
    const after = position + nodeSize;
    const $after = state.doc.resolve(after);
    if ($after.nodeAfter) {
      const selection = Selection.near($after, 1);
      if (!(selection instanceof AllSelection)) {
        if (dispatch) dispatch(state.tr.setSelection(selection).scrollIntoView());
        return true;
      }
    }
    if (!dispatch) return true;
    const transaction = state.tr.insert(after, nodeTypes.paragraph.create());
    transaction.setSelection(TextSelection.create(transaction.doc, after + 1));
    dispatch(transaction.scrollIntoView());
    return true;
  };
}

export function appendParagraphAfterTrailingBlock(state: EditorState): Transaction | null {
  const last = state.doc.lastChild;
  if (!last) return null;
  if (last.type !== nodeTypes.code_block && !last.type.spec.atom) return null;
  const at = state.doc.content.size;
  const transaction = state.tr.insert(at, nodeTypes.paragraph.create());
  transaction.setSelection(TextSelection.create(transaction.doc, at + 1));
  return transaction;
}

export function inkstoneKeymap(): ReturnType<typeof keymap> {
  const leaveSelectedNode = (direction: 'before' | 'after'): Command => (state, dispatch) => {
    const selection = state.selection;
    if (!(selection instanceof NodeSelection) || !selection.node.isBlock) return false;
    return leaveNode(selection.from, selection.node.nodeSize, direction)(state, dispatch);
  };
  return keymap({
    Enter: chainCommands(convertFencedCodeBlockOnEnter, splitListItemOnEnter),
    ArrowDown: leaveSelectedNode('after'),
    ArrowUp: leaveSelectedNode('before'),
    'Mod-b': toggleBold,
    'Mod-i': toggleItalic,
    'Mod-u': toggleUnderline,
    'Mod-Shift-x': toggleStrike,
    'Mod-e': toggleInlineCode,
    'Mod-Shift-h': toggleHighlight,
    'Mod-Alt-1': setHeading(1),
    'Mod-Alt-2': setHeading(2),
    'Mod-Alt-3': setHeading(3),
    'Mod-Alt-4': setHeading(4),
    'Mod-Alt-5': setHeading(5),
    'Mod-Alt-6': setHeading(6),
    'Mod-Alt-0': setBlockType(nodeTypes.paragraph),
    'Mod-k': insertLink,
    'Mod-Shift-i': insertImage,
    'Mod-Shift-7': toggleOrderedList,
    'Mod-Shift-8': toggleBulletList,
    'Mod-Shift-9': toggleBlockquote,
    'Mod-Shift-t': toggleTaskList,
    'Mod-z': undo,
    'Mod-y': redo,
    'Shift-Mod-z': redo,
    Tab: sinkListItem(nodeTypes.list_item),
    'Shift-Tab': liftListItem(nodeTypes.list_item)
  });
}

function markInputRule(
  pattern: RegExp,
  markType: MarkType,
  contentGroup = 1,
  openLength = 1,
  closeLength = openLength
): InputRule {
  return new InputRule(pattern, (state, match, start, end, text) => {
    const content = match[contentGroup] ?? '';
    if (!content) return null;
    const existingCloseLength = Math.max(0, closeLength - Math.min(text.length, closeLength));
    const transaction = state.tr;
    if (existingCloseLength > 0) transaction.delete(end - existingCloseLength, end);
    transaction.delete(start, start + openLength);
    transaction.addMark(start, start + content.length, markType.create());
    return transaction;
  });
}

function inlineNodeInputRule(
  pattern: RegExp,
  createNode: (content: string) => PMNode,
  contentGroup = 1
): InputRule {
  return new InputRule(pattern, (state, match, start, end) => {
    const content = match[contentGroup] ?? '';
    if (!content) return null;
    return state.tr.delete(start, end).replaceSelectionWith(createNode(content));
  });
}

function taskListInputRule(): InputRule {
  return new InputRule(/^\[([ xX])\]\s$/, (state, match, start, end) => {
    const item = findParent(state, nodeTypes.list_item, true);
    if (!item) return null;
    return state.tr.delete(start, end).setNodeMarkup(item.pos, undefined, {
      ...item.node.attrs,
      checked: match[1].toLowerCase() === 'x'
    });
  });
}

function smartEmDashInputRule(): InputRule {
  return new InputRule(/(^|[^-])--([^-])$/, (state, match, start) => {
    const prefix = match[1] ?? '';
    const suffix = match[2] ?? '';
    const dashStart = start + prefix.length;
    const transaction = state.tr.replaceWith(dashStart, dashStart + 2, state.schema.text('—'));
    if (suffix) transaction.insertText(suffix, dashStart + 1);
    return transaction;
  });
}

export function inkstoneInputRules(smartPunctuation = true): ReturnType<typeof inputRules> {
  return inputRules({
    rules: [
      textblockTypeInputRule(/^(#{1,6})\s$/, nodeTypes.heading, (match) => ({ level: match[1].length })),
      wrappingInputRule(/^\s*>\s$/, nodeTypes.blockquote),
      wrappingInputRule(/^\s*([-+*])\s$/, nodeTypes.bullet_list),
      wrappingInputRule(/^\s*(\d+)\.\s$/, nodeTypes.ordered_list, (match) => ({ order: Number(match[1]) })),
      taskListInputRule(),
      new InputRule(/^\$\$$/, (state, _match, start, end) => state.tr.delete(start, end).replaceSelectionWith(nodeTypes.math_block.create({ text: '' }))),
      new InputRule(/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/, (state, _match, start, end) =>
        state.tr.delete(start, end).replaceSelectionWith(nodeTypes.horizontal_rule.create())
      ),
      inlineNodeInputRule(/(?<!\\)\$(?=\S)([^$\n]*\S)\$$/, (content) => nodeTypes.math_inline.create({ text: content })),
      markInputRule(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1$/, markTypes.strong, 2, 2, 2),
      markInputRule(/(?<!\\)(?<![*_])([*_])(?=\S)(?!\1)(.+?)(?<=\S)\1(?![*_])$/, markTypes.em, 2),
      markInputRule(/(~~)(?=\S)(.+?)(?<=\S)\1$/, markTypes.strike, 2, 2, 2),
      markInputRule(/(==)(?=\S)(.+?)(?<=\S)\1$/, markTypes.highlight, 2, 2, 2),
      markInputRule(/(?<!\\)(?<!`)(`)(?=\S)(?!`)([^`\n]*\S)`(?!`)$/, markTypes.code, 2),
      markInputRule(/(<u>)(?=\S)(.+?)(?<=\S)(<\/u>)$/i, markTypes.underline, 2, 3, 4),
      markInputRule(/(?<!\\)(?<!~)~(?=\S)(?!~)([^~\n]*\S)~(?![~])$/, markTypes.subscript),
      markInputRule(/(?<!\\)(?<!\^)\^(?=\S)(?!\^)([^^\n]*\S)\^(?!\^)$/, markTypes.superscript),
      ...(smartPunctuation ? [smartEmDashInputRule(), ellipsis, ...smartQuotes] : [])
    ]
  });
}

export const baseKeymapPlugin = keymap(baseKeymap);
