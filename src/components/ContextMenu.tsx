import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export type ContextMenuEntry =
  | { type: 'separator'; id?: string }
  | { type: 'label'; id?: string; label: string }
  | {
      type: 'item';
      id: string;
      label: string;
      icon?: IconName;
      shortcut?: string;
      disabled?: boolean;
      danger?: boolean;
      checked?: boolean;
      children?: readonly ContextMenuEntry[];
      onSelect?: () => void | Promise<void>;
    };

export interface ContextMenuOptions {
  items: readonly ContextMenuEntry[];
  ariaLabel: string;
}

interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuEntry[];
  ariaLabel: string;
}

interface SubmenuState {
  parentIndex: number;
  parentLabel: string;
  items: ContextMenuEntry[];
  anchor: { left: number; right: number; top: number };
  focusOnMount: boolean;
}

interface ContextMenuApi {
  openContextMenu: (event: MouseEvent | ReactMouseEvent, options: ContextMenuOptions) => void;
  closeContextMenu: (restoreFocus?: boolean) => void;
}

const ContextMenuContext = createContext<ContextMenuApi | null>(null);

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const closeContextMenu = useCallback((restoreFocus = false) => {
    setMenu(null);
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    if (restoreFocus && target?.isConnected) {
      window.requestAnimationFrame(() => target.focus());
    }
  }, []);

  const openContextMenu = useCallback((event: MouseEvent | ReactMouseEvent, options: ContextMenuOptions) => {
    event.preventDefault();
    event.stopPropagation();
    const items = normalizeEntries(options.items);
    if (items.length === 0) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMenu({
      x: event.clientX,
      y: event.clientY,
      items,
      ariaLabel: options.ariaLabel
    });
  }, []);

  useEffect(() => {
    const suppressNativeMenu = (event: MouseEvent) => {
      event.preventDefault();
    };
    document.addEventListener('contextmenu', suppressNativeMenu);
    return () => document.removeEventListener('contextmenu', suppressNativeMenu);
  }, []);

  const api = useMemo(() => ({ openContextMenu, closeContextMenu }), [closeContextMenu, openContextMenu]);

  return (
    <ContextMenuContext.Provider value={api}>
      {children}
      {menu ? <ContextMenuView menu={menu} onClose={closeContextMenu} /> : null}
    </ContextMenuContext.Provider>
  );
}

export function useContextMenu(): ContextMenuApi {
  const context = useContext(ContextMenuContext);
  if (!context) throw new Error('useContextMenu must be used inside ContextMenuProvider');
  return context;
}

function normalizeEntries(entries: readonly ContextMenuEntry[]): ContextMenuEntry[] {
  const normalized: ContextMenuEntry[] = [];
  for (const entry of entries) {
    if (entry.type === 'separator') {
      if (normalized.length === 0 || normalized.at(-1)?.type === 'separator') continue;
      normalized.push(entry);
      continue;
    }
    if (entry.type === 'item' && entry.children) {
      const children = normalizeEntries(entry.children);
      if (children.length === 0) continue;
      normalized.push({ ...entry, children });
      continue;
    }
    normalized.push(entry);
  }
  while (normalized.at(-1)?.type === 'separator') normalized.pop();
  return normalized;
}

function enabledItemIndices(items: readonly ContextMenuEntry[]): number[] {
  return items
    .map((entry, index) => entry.type === 'item' && !entry.disabled ? index : -1)
    .filter((index) => index >= 0);
}

function ContextMenuView({
  menu,
  onClose
}: {
  menu: ContextMenuState;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({
    left: menu.x,
    top: menu.y,
    visibility: 'hidden',
    maxHeight: Math.max(120, window.innerHeight - 16)
  });
  const [submenu, setSubmenu] = useState<SubmenuState | null>(null);
  const [submenuStyle, setSubmenuStyle] = useState<CSSProperties>({ visibility: 'hidden' });

  const closeSubmenu = useCallback((restoreFocus = false) => {
    setSubmenu((current) => {
      if (restoreFocus && current) {
        window.requestAnimationFrame(() => {
          menuRef.current?.querySelector<HTMLButtonElement>(`[data-context-index="${current.parentIndex}"]`)?.focus({ preventScroll: true });
        });
      }
      return null;
    });
  }, []);

  const openSubmenu = useCallback((parentIndex: number, focusOnMount: boolean) => {
    const entry = menu.items[parentIndex];
    if (!entry || entry.type !== 'item' || entry.disabled || !entry.children?.length) return;
    const button = menuRef.current?.querySelector<HTMLButtonElement>(`[data-context-index="${parentIndex}"]`);
    if (!button) return;
    const rect = button.getBoundingClientRect();
    setSubmenuStyle({ visibility: 'hidden', maxHeight: Math.max(120, window.innerHeight - 16) });
    setSubmenu({
      parentIndex,
      parentLabel: entry.label,
      items: normalizeEntries(entry.children),
      anchor: { left: rect.left, right: rect.right, top: rect.top },
      focusOnMount
    });
  }, [menu.items]);

  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const margin = 8;
    const spaceBelow = window.innerHeight - menu.y - margin;
    const spaceAbove = menu.y - margin;
    const maxHeight = Math.max(120, window.innerHeight - margin * 2);
    const openAbove = rect.height > spaceBelow && spaceAbove > spaceBelow;
    const left = Math.max(margin, Math.min(menu.x, window.innerWidth - rect.width - margin));
    const top = openAbove
      ? Math.max(margin, menu.y - Math.min(rect.height, maxHeight))
      : Math.min(menu.y, window.innerHeight - Math.min(rect.height, maxHeight) - margin);
    setStyle({ left, top, visibility: 'visible', maxHeight });
  }, [menu]);

  useLayoutEffect(() => {
    const element = submenuRef.current;
    if (!submenu || !element) return;
    const rect = element.getBoundingClientRect();
    const margin = 8;
    const maxHeight = Math.max(120, window.innerHeight - margin * 2);
    const spaceRight = window.innerWidth - submenu.anchor.right - margin;
    const spaceLeft = submenu.anchor.left - margin;
    const openLeft = rect.width > spaceRight && spaceLeft > spaceRight;
    const preferredLeft = openLeft ? submenu.anchor.left - rect.width - 4 : submenu.anchor.right + 4;
    const left = Math.max(margin, Math.min(preferredLeft, window.innerWidth - rect.width - margin));
    const top = Math.max(margin, Math.min(submenu.anchor.top, window.innerHeight - Math.min(rect.height, maxHeight) - margin));
    setSubmenuStyle({ left, top, visibility: 'visible', maxHeight });
  }, [submenu]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && layerRef.current?.contains(event.target)) return;
      onClose(false);
    };
    const onBlur = () => onClose(false);
    const onResize = () => onClose(false);
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && layerRef.current?.contains(event.target)) return;
      onClose(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);

  const selectLeaf = (entry: Extract<ContextMenuEntry, { type: 'item' }>) => {
    if (entry.disabled || entry.children?.length) return;
    onClose(false);
    if (entry.onSelect) void entry.onSelect();
  };

  const onMainHover = (entry: ContextMenuEntry, index: number) => {
    if (entry.type !== 'item') return;
    if (entry.children?.length) openSubmenu(index, false);
    else if (submenu) closeSubmenu(false);
  };

  return createPortal(
    <div className="context-menu-layer" ref={layerRef}>
      <MenuPanel
        items={menu.items}
        ariaLabel={menu.ariaLabel}
        panelRef={menuRef}
        style={style}
        focusOnMount
        onSelect={selectLeaf}
        onHover={onMainHover}
        onOpenSubmenu={(index) => openSubmenu(index, true)}
        onBeforeNavigate={() => closeSubmenu(false)}
        expandedIndex={submenu?.parentIndex ?? null}
        onEscape={() => onClose(true)}
      />
      {submenu ? (
        <MenuPanel
          key={`${submenu.parentIndex}-${submenu.parentLabel}`}
          items={submenu.items}
          ariaLabel={submenu.parentLabel}
          panelRef={submenuRef}
          style={submenuStyle}
          className="context-menu-submenu"
          focusOnMount={submenu.focusOnMount}
          onSelect={selectLeaf}
          onEscape={() => closeSubmenu(true)}
          onArrowLeft={() => closeSubmenu(true)}
        />
      ) : null}
    </div>,
    document.body
  );
}

function MenuPanel({
  items,
  ariaLabel,
  panelRef,
  style,
  className = '',
  focusOnMount,
  onSelect,
  onHover,
  onOpenSubmenu,
  onBeforeNavigate,
  expandedIndex = null,
  onEscape,
  onArrowLeft
}: {
  items: readonly ContextMenuEntry[];
  ariaLabel: string;
  panelRef: RefObject<HTMLDivElement | null>;
  style: CSSProperties;
  className?: string;
  focusOnMount: boolean;
  onSelect: (entry: Extract<ContextMenuEntry, { type: 'item' }>) => void;
  onHover?: (entry: ContextMenuEntry, index: number) => void;
  onOpenSubmenu?: (index: number) => void;
  onBeforeNavigate?: () => void;
  expandedIndex?: number | null;
  onEscape: () => void;
  onArrowLeft?: () => void;
}) {
  const itemIndices = useMemo(() => enabledItemIndices(items), [items]);
  const [activeIndex, setActiveIndex] = useState(-1);

  useLayoutEffect(() => {
    setActiveIndex(focusOnMount ? itemIndices[0] ?? -1 : -1);
  }, [focusOnMount, itemIndices]);

  useLayoutEffect(() => {
    if (!focusOnMount || activeIndex < 0) return;
    panelRef.current?.querySelector<HTMLButtonElement>(`[data-context-index="${activeIndex}"]`)?.focus({ preventScroll: true });
  }, [activeIndex, focusOnMount, panelRef]);

  const moveActive = (direction: 1 | -1) => {
    if (itemIndices.length === 0) return;
    onBeforeNavigate?.();
    const currentPosition = itemIndices.indexOf(activeIndex);
    const nextPosition = currentPosition < 0
      ? (direction > 0 ? 0 : itemIndices.length - 1)
      : (currentPosition + direction + itemIndices.length) % itemIndices.length;
    setActiveIndex(itemIndices[nextPosition]);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onEscape();
    } else if (event.key === 'ArrowLeft' && onArrowLeft) {
      event.preventDefault();
      event.stopPropagation();
      onArrowLeft();
    } else if (event.key === 'ArrowRight' && onOpenSubmenu) {
      const entry = items[activeIndex];
      if (entry?.type === 'item' && entry.children?.length && !entry.disabled) {
        event.preventDefault();
        onOpenSubmenu(activeIndex);
      }
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      onBeforeNavigate?.();
      setActiveIndex(itemIndices[0] ?? -1);
    } else if (event.key === 'End') {
      event.preventDefault();
      onBeforeNavigate?.();
      setActiveIndex(itemIndices.at(-1) ?? -1);
    }
  };

  return (
    <div
      ref={panelRef}
      className={`context-menu ${className}`.trim()}
      role="menu"
      aria-label={ariaLabel}
      style={style}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((entry, index) => {
        if (entry.type === 'separator') return <div className="context-menu-separator" role="separator" key={entry.id ?? `separator-${index}`} />;
        if (entry.type === 'label') return <div className="context-menu-group-label" key={entry.id ?? `label-${index}`}>{entry.label}</div>;
        const hasChildren = Boolean(entry.children?.length);
        return (
          <button
            key={entry.id}
            type="button"
            role={entry.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={entry.checked === undefined ? undefined : entry.checked}
            aria-haspopup={hasChildren ? 'menu' : undefined}
            aria-expanded={hasChildren ? expandedIndex === index : undefined}
            data-context-index={index}
            className={`context-menu-item ${entry.danger ? 'is-danger' : ''} ${entry.checked ? 'is-checked' : ''} ${hasChildren ? 'has-submenu' : ''} ${hasChildren && expandedIndex === index ? 'is-submenu-open' : ''}`}
            disabled={entry.disabled}
            tabIndex={-1}
            onMouseEnter={() => {
              if (entry.disabled) return;
              setActiveIndex(index);
              onHover?.(entry, index);
            }}
            onClick={() => {
              if (entry.disabled) return;
              if (hasChildren) onOpenSubmenu?.(index);
              else onSelect(entry);
            }}
          >
            <span className="context-menu-icon">
              {entry.checked ? <Icon name="check" size={13} /> : entry.icon ? <Icon name={entry.icon} size={13} /> : null}
            </span>
            <span className="context-menu-label">{entry.label}</span>
            {hasChildren ? <Icon name="chevronRight" size={11} className="context-menu-chevron" /> : entry.shortcut ? <kbd>{entry.shortcut}</kbd> : null}
          </button>
        );
      })}
    </div>
  );
}
