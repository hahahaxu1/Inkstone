import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ContextMenuProvider, useContextMenu } from './ContextMenu';

afterEach(cleanup);

function Launcher({ onCopy, onDelete }: { onCopy: () => void; onDelete: () => void }) {
  const { openContextMenu } = useContextMenu();
  return (
    <button
      type="button"
      onContextMenu={(event) => openContextMenu(event, {
        ariaLabel: 'Test menu',
        items: [
          { type: 'item', id: 'copy', label: 'Copy', shortcut: 'Ctrl+C', onSelect: onCopy },
          { type: 'separator' },
          { type: 'item', id: 'delete', label: 'Delete', danger: true, disabled: true, onSelect: onDelete }
        ]
      })}
    >
      Target
    </button>
  );
}

function SubmenuLauncher({ onBold }: { onBold: () => void }) {
  const { openContextMenu } = useContextMenu();
  return (
    <button
      type="button"
      onContextMenu={(event) => openContextMenu(event, {
        ariaLabel: 'Editor menu',
        items: [{
          type: 'item',
          id: 'format',
          label: 'Format',
          icon: 'bold',
          children: [
            { type: 'item', id: 'bold', label: 'Bold', shortcut: 'Ctrl+B', onSelect: onBold },
            { type: 'item', id: 'italic', label: 'Italic', shortcut: 'Ctrl+I', onSelect: () => undefined }
          ]
        }]
      })}
    >
      Editor target
    </button>
  );
}
describe('ContextMenu', () => {
  it('opens a themed menu, focuses an enabled item, and runs its command', async () => {
    const onCopy = vi.fn();
    const onDelete = vi.fn();
    render(
      <ContextMenuProvider>
        <Launcher onCopy={onCopy} onDelete={onDelete} />
      </ContextMenuProvider>
    );

    const target = screen.getByRole('button', { name: 'Target' });
    target.focus();
    fireEvent.contextMenu(target, { clientX: 120, clientY: 80 });

    const menu = screen.getByRole('menu', { name: 'Test menu' });
    expect(menu.className).toContain('context-menu');
    const copy = screen.getByRole('menuitem', { name: /Copy/ });
    await waitFor(() => expect(document.activeElement).toBe(copy));
    expect(screen.getByRole('menuitem', { name: 'Delete' }).hasAttribute('disabled')).toBe(true);

    fireEvent.click(copy);
    await waitFor(() => expect(onCopy).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('opens a keyboard-accessible submenu and executes its child action', async () => {
    const onBold = vi.fn();
    render(
      <ContextMenuProvider>
        <SubmenuLauncher onBold={onBold} />
      </ContextMenuProvider>
    );

    const target = screen.getByRole('button', { name: 'Editor target' });
    target.focus();
    fireEvent.contextMenu(target, { clientX: 80, clientY: 60 });
    const parent = screen.getByRole('menuitem', { name: /Format/ });
    fireEvent.keyDown(parent, { key: 'ArrowRight' });
    const submenu = await screen.findByRole('menu', { name: 'Format' });
    const bold = screen.getByRole('menuitem', { name: /Bold/ });
    await waitFor(() => expect(document.activeElement).toBe(bold));
    expect(submenu.textContent).toContain('Italic');

    fireEvent.keyDown(bold, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Format' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(parent));

    fireEvent.keyDown(parent, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('menuitem', { name: /Bold/ }));
    await waitFor(() => expect(onBold).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('suppresses the native menu and closes on Escape with focus restored', async () => {
    const onCopy = vi.fn();
    const onDelete = vi.fn();
    render(
      <ContextMenuProvider>
        <Launcher onCopy={onCopy} onDelete={onDelete} />
      </ContextMenuProvider>
    );

    const nativeEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.body.dispatchEvent(nativeEvent);
    expect(nativeEvent.defaultPrevented).toBe(true);

    const target = screen.getByRole('button', { name: 'Target' });
    target.focus();
    fireEvent.contextMenu(target, { clientX: 40, clientY: 50 });
    const menu = screen.getByRole('menu', { name: 'Test menu' });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(target));
  });
});
