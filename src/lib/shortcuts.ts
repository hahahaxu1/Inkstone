export interface ShortcutSpec {
  id: string;
  chord: string;
}

export const DEFAULT_SHORTCUTS: ShortcutSpec[] = [
  { id: 'command.new', chord: 'Ctrl+N' },
  { id: 'command.newWindow', chord: 'Ctrl+Shift+N' },
  { id: 'command.open', chord: 'Ctrl+O' },
  { id: 'command.openFolder', chord: 'Ctrl+Shift+O' },
  { id: 'command.quickOpen', chord: 'Ctrl+P' },
  { id: 'command.reopenClosed', chord: 'Ctrl+Shift+T' },
  { id: 'command.save', chord: 'Ctrl+S' },
  { id: 'command.saveAs', chord: 'Ctrl+Shift+S' },
  { id: 'command.saveAll', chord: 'Ctrl+Alt+S' },
  { id: 'command.export', chord: 'Ctrl+Shift+E' },
  { id: 'command.searchFolder', chord: 'Ctrl+Shift+F' },
  { id: 'command.find', chord: 'Ctrl+F' },
  { id: 'command.replace', chord: 'Ctrl+H' },
  { id: 'command.preferences', chord: 'Ctrl+,' },
  { id: 'command.toggleSidebar', chord: 'Ctrl+Shift+L' },
  { id: 'command.closeWindow', chord: 'Ctrl+Shift+W' },
  { id: 'command.closeTab', chord: 'Ctrl+W' },
  { id: 'view.focus', chord: 'F8' },
  { id: 'view.typewriter', chord: 'F9' },
  { id: 'view.sourceMode', chord: 'Ctrl+/' },
  { id: 'view.liveMode', chord: 'Ctrl+Shift+/' },
  { id: 'editor.bold', chord: 'Ctrl+B' },
  { id: 'editor.italic', chord: 'Ctrl+I' },
  { id: 'editor.underline', chord: 'Ctrl+U' },
  { id: 'editor.strike', chord: 'Ctrl+Shift+X' },
  { id: 'editor.code', chord: 'Ctrl+E' },
  { id: 'editor.highlight', chord: 'Ctrl+Shift+H' },
  { id: 'editor.subscript', chord: 'Ctrl+Alt+,' },
  { id: 'editor.superscript', chord: 'Ctrl+Alt+.' },
  { id: 'editor.clearFormatting', chord: 'Ctrl+Shift+Space' },
  { id: 'editor.paragraph', chord: 'Ctrl+Alt+0' },
  { id: 'editor.heading1', chord: 'Ctrl+Alt+1' },
  { id: 'editor.heading2', chord: 'Ctrl+Alt+2' },
  { id: 'editor.heading3', chord: 'Ctrl+Alt+3' },
  { id: 'editor.heading4', chord: 'Ctrl+Alt+4' },
  { id: 'editor.heading5', chord: 'Ctrl+Alt+5' },
  { id: 'editor.heading6', chord: 'Ctrl+Alt+6' },
  { id: 'editor.quote', chord: 'Ctrl+Shift+9' },
  { id: 'editor.bulletList', chord: 'Ctrl+Shift+8' },
  { id: 'editor.orderedList', chord: 'Ctrl+Shift+7' },
  { id: 'editor.taskList', chord: 'Ctrl+Alt+K' },
  { id: 'editor.horizontalRule', chord: 'Ctrl+Alt+R' },
  { id: 'editor.footnote', chord: 'Ctrl+Alt+F' },
  { id: 'editor.toc', chord: 'Ctrl+Alt+O' },
  { id: 'editor.codeBlock', chord: 'Ctrl+Shift+C' },
  { id: 'editor.mathBlock', chord: 'Ctrl+Shift+M' },
  { id: 'editor.diagramBlock', chord: 'Ctrl+Shift+D' },
  { id: 'editor.table', chord: 'Ctrl+Alt+T' },
  { id: 'editor.link', chord: 'Ctrl+K' },
  { id: 'editor.image', chord: 'Ctrl+Shift+I' }
];

export function shortcutBindings(custom: Record<string, string>): Record<string, string> {
  return Object.fromEntries(DEFAULT_SHORTCUTS.map((shortcut) => [shortcut.id, custom[shortcut.id] ?? shortcut.chord]));
}

export function chordFromEvent(event: KeyboardEvent): string {
  const modifiers: string[] = [];
  if (event.ctrlKey || event.metaKey) modifiers.push('Ctrl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');
  let key = event.key;
  if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  else if (key === 'Escape') key = 'Esc';
  return [...modifiers, key].join('+');
}

export function commandForEvent(event: KeyboardEvent, bindings: Record<string, string>): string | null {
  const chord = chordFromEvent(event);
  return Object.entries(bindings).find(([, value]) => value === chord)?.[0] ?? null;
}
export function shouldHandleGlobalShortcut(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  if (target.closest('input, textarea, select')) return false;
  const editable = target.closest<HTMLElement>('[contenteditable="true"]');
  if (!editable) return true;
  return Boolean(editable.closest('.inkstone-prosemirror, .cm-editor'));
}
