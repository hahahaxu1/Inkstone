import { baseKeymap, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { emDash, ellipsis, InputRule, inputRules, smartQuotes, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import type { MarkType, Node as PMNode, NodeType } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';
import { liftListItem, sinkListItem, wrapInList } from 'prosemirror-schema-list';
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

export function inkstoneKeymap(): ReturnType<typeof keymap> {
  return keymap({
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

function markInputRule(pattern: RegExp, markType: MarkType): InputRule {
  return new InputRule(pattern, (state, match, start, end) => {
    const transaction = state.tr;
    const full = match[0];
    const content = match[1] ?? '';
    if (!content) return null;
    const contentStart = start + full.indexOf(content);
    const openLength = contentStart - start;
    const closeLength = full.length - openLength - content.length;
    transaction.delete(end - closeLength, end);
    transaction.delete(start, start + openLength);
    transaction.addMark(start, start + content.length, markType.create());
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
      textblockTypeInputRule(/^```([a-zA-Z0-9+#._-]*)\s$/, nodeTypes.code_block, (match) => ({ language: match[1] })),
      new InputRule(/^\$\$$/, (state, _match, start, end) => state.tr.delete(start, end).replaceSelectionWith(nodeTypes.math_block.create({ text: '' }))),
      new InputRule(/^---$/, (state, _match, start, end) => state.tr.delete(start, end).replaceSelectionWith(nodeTypes.horizontal_rule.create())),
      markInputRule(/(?:\*\*|__)(.+)(?:\*\*|__)$/, markTypes.strong),
      markInputRule(/(?:\*|_)(.+)(?:\*|_)$/, markTypes.em),
      markInputRule(/==(.+)==$/, markTypes.highlight),
      markInputRule(/~~(.+)~~$/, markTypes.strike),
      ...(smartPunctuation ? [emDash, ellipsis, ...smartQuotes] : [])
    ]
  });
}

export const baseKeymapPlugin = keymap(baseKeymap);



