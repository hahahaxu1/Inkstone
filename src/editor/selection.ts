import { redoDepth, undoDepth } from 'prosemirror-history';
import type { MarkType } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';
import { isInTable } from 'prosemirror-tables';
import { markActive } from './commands';
import { markTypes } from './schema';

export interface EditorSelectionSummary {
  empty: boolean;
  from: number;
  to: number;
  blockType: string;
  headingLevel: number | null;
  blockText: string;
  inTable: boolean;
  linkHref: string | null;
  canUndo: boolean;
  canRedo: boolean;
  marks: {
    strong: boolean;
    em: boolean;
    underline: boolean;
    strike: boolean;
    code: boolean;
    highlight: boolean;
    subscript: boolean;
    superscript: boolean;
  };
}

function activeMark(state: EditorState, type: MarkType): boolean {
  return markActive(state, type);
}

export function getSelectionSummary(state: EditorState): EditorSelectionSummary {
  const parent = state.selection.$from.parent;
  const marks = state.storedMarks ?? state.selection.$from.marks();
  const link = marks.find((mark) => mark.type === markTypes.link);
  return {
    empty: state.selection.empty,
    from: state.selection.from,
    to: state.selection.to,
    blockType: parent.type.name,
    headingLevel: parent.type.name === 'heading' ? Number(parent.attrs.level) : null,
    blockText: parent.textContent,
    inTable: isInTable(state),
    linkHref: link ? String(link.attrs.href ?? '') : null,
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
    marks: {
      strong: activeMark(state, markTypes.strong),
      em: activeMark(state, markTypes.em),
      underline: activeMark(state, markTypes.underline),
      strike: activeMark(state, markTypes.strike),
      code: activeMark(state, markTypes.code),
      highlight: activeMark(state, markTypes.highlight),
      subscript: activeMark(state, markTypes.subscript),
      superscript: activeMark(state, markTypes.superscript)
    }
  };
}

