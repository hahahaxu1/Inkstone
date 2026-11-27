export interface NodeSelectOption {
  value: string;
  label: string;
}

interface NodeSelectMenuOptions {
  ariaLabel: string;
  value: string;
  options: readonly NodeSelectOption[];
  onChange: (value: string) => void;
  triggerClass?: string;
  menuClass?: string;
  minMenuWidth?: number;
}

const chevronIcon = '<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4.5 7.5 5.5 5.5 5.5-5.5"/></svg>';
const checkIcon = '<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4.5 10.25 3.5 3.5 7.5-8"/></svg>';

export class NodeSelectMenu {
  readonly root: HTMLSpanElement;

  private readonly trigger: HTMLButtonElement;
  private readonly valueNode: HTMLSpanElement;
  private readonly menu: HTMLDivElement;
  private readonly options: readonly NodeSelectOption[];
  private readonly onChange: (value: string) => void;
  private readonly minMenuWidth: number;
  private value: string;
  private highlighted = -1;
  private open = false;

  constructor(options: NodeSelectMenuOptions) {
    this.options = options.options;
    this.onChange = options.onChange;
    this.value = options.value;
    this.minMenuWidth = options.minMenuWidth ?? 150;

    this.root = document.createElement('span');
    this.root.className = 'inkstone-select node-select';

    this.trigger = document.createElement('button');
    this.trigger.type = 'button';
    this.trigger.className = `inkstone-select-trigger ${options.triggerClass ?? ''}`.trim();
    this.trigger.setAttribute('aria-label', options.ariaLabel);
    this.trigger.setAttribute('aria-haspopup', 'listbox');
    this.trigger.setAttribute('aria-expanded', 'false');

    this.valueNode = document.createElement('span');
    this.valueNode.className = 'inkstone-select-value';
    this.trigger.append(this.valueNode);
    this.trigger.insertAdjacentHTML('beforeend', chevronIcon);
    this.root.append(this.trigger);

    this.menu = document.createElement('div');
    this.menu.className = `inkstone-select-menu node-select-menu ${options.menuClass ?? ''}`.trim();
    this.menu.setAttribute('role', 'listbox');
    this.menu.setAttribute('aria-label', options.ariaLabel);
    this.menu.hidden = true;
    this.buildOptions();
    document.body.append(this.menu);

    this.trigger.addEventListener('click', this.toggle);
    this.trigger.addEventListener('keydown', this.onTriggerKeyDown);
    this.menu.addEventListener('keydown', this.onMenuKeyDown);
    document.addEventListener('pointerdown', this.onDocumentPointerDown, true);
    document.addEventListener('scroll', this.onDocumentScroll, true);
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('blur', this.onWindowBlur);
    this.setValue(this.value);
  }

  get currentValue(): string {
    return this.value;
  }

  setValue(value: string): void {
    this.value = value;
    const selected = this.options.find((option) => option.value === value);
    this.valueNode.textContent = selected?.label ?? value;
    this.root.dataset.value = value;
    this.updateSelectedOption();
  }

  setDisabled(disabled: boolean): void {
    this.trigger.disabled = disabled;
    this.root.classList.toggle('is-disabled', disabled);
    if (disabled) this.close();
  }

  destroy(): void {
    this.close();
    this.trigger.removeEventListener('click', this.toggle);
    this.trigger.removeEventListener('keydown', this.onTriggerKeyDown);
    this.menu.removeEventListener('keydown', this.onMenuKeyDown);
    document.removeEventListener('pointerdown', this.onDocumentPointerDown, true);
    document.removeEventListener('scroll', this.onDocumentScroll, true);
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('blur', this.onWindowBlur);
    this.menu.remove();
    this.root.remove();
  }

  private buildOptions(): void {
    this.menu.replaceChildren();
    this.options.forEach((option, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'inkstone-select-option';
      button.setAttribute('role', 'option');
      button.setAttribute('tabindex', '-1');
      button.dataset.value = option.value;
      button.innerHTML = `<span class="inkstone-select-check"></span><span>${escapeHtml(option.label)}</span>`;
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.choose(index);
      });
      button.addEventListener('mouseenter', () => {
        this.highlighted = index;
        this.focusHighlightedOption();
      });
      this.menu.append(button);
    });
  }

  private updateSelectedOption(): void {
    const buttons = Array.from(this.menu.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    buttons.forEach((button, index) => {
      const selected = this.options[index]?.value === this.value;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-selected', String(selected));
      const check = button.querySelector<HTMLElement>('.inkstone-select-check');
      if (check) check.innerHTML = selected ? checkIcon : '';
    });
  }

  private readonly toggle = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    if (this.open) this.close(true);
    else this.show();
  };

  private show(highlightIndex?: number): void {
    if (this.trigger.disabled || this.open) return;
    this.open = true;
    this.menu.hidden = false;
    this.positionMenu();
    this.highlighted = highlightIndex ?? this.options.findIndex((option) => option.value === this.value);
    if (this.highlighted < 0) this.highlighted = 0;
    this.trigger.classList.add('is-open');
    this.trigger.setAttribute('aria-expanded', 'true');
    window.requestAnimationFrame(() => this.focusHighlightedOption());
  }

  private close(restoreFocus = false): void {
    if (!this.open) return;
    this.open = false;
    this.menu.hidden = true;
    this.trigger.classList.remove('is-open');
    this.trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) window.requestAnimationFrame(() => this.trigger.focus());
  }

  private choose(index: number): void {
    const option = this.options[index];
    if (!option) return;
    this.setValue(option.value);
    this.close(true);
    this.onChange(option.value);
  }

  private positionMenu(): void {
    const rect = this.trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
    const available = Math.max(120, Math.min(300, openAbove ? spaceAbove : spaceBelow));
    this.menu.style.left = `${rect.left}px`;
    this.menu.style.top = `${openAbove ? rect.top - 4 : rect.bottom + 4}px`;
    this.menu.style.minWidth = `${Math.max(rect.width, this.minMenuWidth)}px`;
    this.menu.style.maxHeight = `${available}px`;
    this.menu.style.transform = openAbove ? 'translateY(-100%)' : '';
  }

  private focusHighlightedOption(): void {
    const buttons = this.menu.querySelectorAll<HTMLButtonElement>('[role="option"]');
    buttons[this.highlighted]?.focus();
  }

  private moveHighlight(direction: 1 | -1): void {
    if (this.options.length === 0) return;
    this.highlighted = (this.highlighted + direction + this.options.length) % this.options.length;
    this.focusHighlightedOption();
  }

  private readonly onTriggerKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const selected = this.options.findIndex((option) => option.value === this.value);
      this.show(selected >= 0 ? selected : 0);
    } else if (event.key === 'Escape') {
      this.close();
    }
  };

  private readonly onMenuKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveHighlight(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveHighlight(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.highlighted = 0;
      this.focusHighlightedOption();
    } else if (event.key === 'End') {
      event.preventDefault();
      this.highlighted = this.options.length - 1;
      this.focusHighlightedOption();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.choose(this.highlighted);
    }
  };

  private readonly onDocumentPointerDown = (event: PointerEvent): void => {
    const target = event.target;
    if (target instanceof Node && (this.root.contains(target) || this.menu.contains(target))) return;
    this.close();
  };

  private readonly onDocumentScroll = (event: Event): void => {
    const target = event.target;
    if (target instanceof Node && this.menu.contains(target)) return;
    this.close();
  };

  private readonly onWindowResize = (): void => this.close();
  private readonly onWindowBlur = (): void => this.close();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
