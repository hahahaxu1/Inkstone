import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export interface SelectMenuOption<T extends string | number> {
  value: T;
  label: string;
  disabled?: boolean;
  group?: string;
}

interface SelectMenuProps<T extends string | number> {
  value: T;
  options: readonly SelectMenuOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  id?: string;
  disabled?: boolean;
}

export function SelectMenu<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  id,
  disabled = false
}: SelectMenuProps<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const positionMenu = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
    const available = Math.max(120, Math.min(300, openAbove ? spaceAbove : spaceBelow));
    setMenuStyle({
      left: rect.left,
      top: openAbove ? rect.top - 4 : rect.bottom + 4,
      minWidth: Math.max(rect.width, 150),
      maxHeight: available,
      transform: openAbove ? 'translateY(-100%)' : undefined
    });
  };

  const showMenu = (index = selectedIndex) => {
    if (disabled) return;
    positionMenu();
    setHighlighted(index >= 0 ? index : firstEnabledIndex(options));
    setOpen(true);
  };

  const hideMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const choose = (option: SelectMenuOption<T>) => {
    if (option.disabled) return;
    onChange(option.value);
    hideMenu(true);
  };

  useEffect(() => {
    if (!open) return;
    positionMenu();
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      hideMenu();
    };
    const resize = () => hideMenu();
    document.addEventListener('pointerdown', close, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);
    items[highlighted]?.focus();
  }, [highlighted, open]);

  const moveHighlight = (direction: 1 | -1) => {
    if (options.length === 0) return;
    let next = highlighted;
    for (let attempt = 0; attempt < options.length; attempt += 1) {
      next = (next + direction + options.length) % options.length;
      if (!options[next]?.disabled) {
        setHighlighted(next);
        return;
      }
    }
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      showMenu(event.key === 'ArrowDown' ? selectedIndex : selectedIndex >= 0 ? selectedIndex : options.length - 1);
    } else if (event.key === 'Escape') {
      hideMenu();
    }
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      hideMenu(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveHighlight(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveHighlight(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setHighlighted(firstEnabledIndex(options));
    } else if (event.key === 'End') {
      event.preventDefault();
      for (let index = options.length - 1; index >= 0; index -= 1) {
        if (!options[index]?.disabled) {
          setHighlighted(index);
          break;
        }
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      const option = options[highlighted];
      if (option) {
        event.preventDefault();
        choose(option);
      }
    }
  };

  return (
    <>
      <div className="inkstone-select">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          className={`inkstone-select-trigger ${className} ${open ? 'is-open' : ''}`}
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => open ? hideMenu() : showMenu()}
          onKeyDown={onTriggerKeyDown}
        >
          <span className="inkstone-select-value">{selected?.label ?? String(value)}</span>
          <Icon name="chevronDown" size={12} />
        </button>
      </div>
      {open ? createPortal(
        <div
          ref={menuRef}
          className="inkstone-select-menu"
          style={menuStyle}
          role="listbox"
          aria-label={ariaLabel}
          onKeyDown={onMenuKeyDown}
        >
          {options.map((option, index) => {
            const previousGroup = index > 0 ? options[index - 1]?.group : undefined;
            return (
              <div key={`${String(option.value)}-${index}`}>
                {option.group && option.group !== previousGroup ? <div className="inkstone-select-group">{option.group}</div> : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  className={`inkstone-select-option ${option.value === value ? 'is-selected' : ''}`}
                  disabled={option.disabled}
                  tabIndex={-1}
                  onMouseEnter={() => setHighlighted(index)}
                  onClick={() => choose(option)}
                >
                  <span className="inkstone-select-check">{option.value === value ? <Icon name="check" size={12} /> : null}</span>
                  <span>{option.label}</span>
                </button>
              </div>
            );
          })}
        </div>,
        document.body
      ) : null}
    </>
  );
}

function firstEnabledIndex<T extends string | number>(options: readonly SelectMenuOption<T>[]): number {
  const index = options.findIndex((option) => !option.disabled);
  return index >= 0 ? index : 0;
}
