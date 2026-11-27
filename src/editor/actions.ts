export type EditorAction =
  | 'undo'
  | 'redo'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'code'
  | 'highlight'
  | 'subscript'
  | 'superscript'
  | 'clearFormatting'
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'heading4'
  | 'heading5'
  | 'heading6'
  | 'quote'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'horizontalRule'
  | 'codeBlock'
  | 'mathBlock'
  | 'footnote'
  | 'toc'
  | 'diagramBlock'
  | 'table'
  | 'link'
  | 'image'
  | 'find'
  | 'replace'
  | 'tableRowBefore'
  | 'tableRowAfter'
  | 'tableColumnBefore'
  | 'tableColumnAfter'
  | 'tableDeleteRow'
  | 'tableDeleteColumn'
  | 'tableDelete'
  | 'tableAlignLeft'
  | 'tableAlignCenter'
  | 'tableAlignRight';

export type EditorViewAction = 'focus' | 'typewriter' | 'toggleSource' | 'liveMode' | 'sourceMode' | 'editMode' | 'readOnlyMode';
export type EditorCommandId = EditorAction | EditorViewAction;

export const EDITOR_COMMAND_EVENT = 'inkstone:editor-command';

export function emitEditorCommand(command: EditorCommandId): void {
  window.dispatchEvent(new CustomEvent<EditorCommandId>(EDITOR_COMMAND_EVENT, { detail: command }));
}



export const INSERT_IMAGE_PATHS_EVENT = 'inkstone:insert-image-paths';

export function emitInsertImagePaths(paths: string[]): void {
  if (paths.length === 0) return;
  window.dispatchEvent(new CustomEvent<string[]>(INSERT_IMAGE_PATHS_EVENT, { detail: paths }));
}
