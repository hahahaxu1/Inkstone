import { describe, expect, it } from 'vitest';
import { chordFromEvent, commandForEvent, DEFAULT_SHORTCUTS, shouldHandleGlobalShortcut, shortcutBindings } from './shortcuts';

describe('shortcut helpers', () => {
  it('normalizes keyboard chords', () => {
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, shiftKey: true });
    expect(chordFromEvent(event)).toBe('Ctrl+Shift+S');
  });

  it('resolves custom bindings', () => {
    const bindings = shortcutBindings({ 'command.save': 'Ctrl+Alt+K' });
    const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, altKey: true });
    expect(commandForEvent(event, bindings)).toBe('command.save');
  });

  it('keeps default shortcuts conflict-free', () => {
    const seen = new Map<string, string>();
    for (const shortcut of DEFAULT_SHORTCUTS) {
      expect(seen.has(shortcut.chord), `${shortcut.id} conflicts with ${seen.get(shortcut.chord)}`).toBe(false);
      seen.set(shortcut.chord, shortcut.id);
    }
  });

  it('does not intercept form fields', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    expect(shouldHandleGlobalShortcut(input)).toBe(false);
    expect(shouldHandleGlobalShortcut(textarea)).toBe(false);
  });

  it('keeps shortcuts active inside rich editors only', () => {
    const preview = document.createElement('div');
    preview.className = 'inkstone-prosemirror';
    preview.setAttribute('contenteditable', 'true');
    const source = document.createElement('div');
    source.className = 'cm-content';
    source.setAttribute('contenteditable', 'true');
    const editor = document.createElement('div');
    editor.className = 'cm-editor';
    editor.append(source);
    const dialogEditor = document.createElement('div');
    dialogEditor.setAttribute('contenteditable', 'true');

    expect(shouldHandleGlobalShortcut(preview)).toBe(true);
    expect(shouldHandleGlobalShortcut(source)).toBe(true);
    expect(shouldHandleGlobalShortcut(dialogEditor)).toBe(false);
  });
});
