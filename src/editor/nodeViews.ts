import DOMPurify from 'dompurify';
import { Compartment, EditorState as CodeMirrorState } from '@codemirror/state';
import type { Extension, SelectionRange } from '@codemirror/state';
import { EditorView as CodeMirrorView, drawSelection, dropCursor, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, HighlightStyle, indentOnInput, indentUnit, LanguageDescription, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import type { Node as PMNode } from 'prosemirror-model';
import { TextSelection } from 'prosemirror-state';
import type { EditorView, NodeView } from 'prosemirror-view';
import { leaveNode } from './commands';
import { renderDiagram } from './diagrams';
import { typesetMath } from './mathjax';
import { NodeSelectMenu } from './nodeSelect';
import { renderMarkdownInline } from './markdown';
import { scrollProseMirrorPositionToRatio } from './scrollPosition';

export interface NodeViewLabels {
  edit: string;
  save: string;
  cancel: string;
  copy: string;
  copied: string;
  code: string;
  formula: string;
  diagram: string;
  yaml: string;
  html: string;
  toc: string;
  footnote: string;
  emptyDiagram: string;
  renderError: string;
  language: string;
  type: string;
  insert: string;
  upload: string;
  replaceImage?: string;
  openImage?: string;
  copyImagePath?: string;
  removeImage?: string;
}

export interface NodeViewServices {
  labels: NodeViewLabels;
  notify: (message: string, kind?: 'info' | 'error') => void;
  resolveImageSource: (source: string) => Promise<string>;
  uploadImage: (source: string) => Promise<string>;
  copyImage: (source: string) => Promise<void>;
  replaceImage: (source: string) => Promise<string | null>;
  openImage: (source: string, reveal: boolean) => Promise<void>;
  deleteImageFile?: (source: string) => Promise<void>;
  centerCodeBlock?: (position: number) => void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, className = 'node-action'): HTMLButtonElement {
  const node = element('button', className, label);
  node.type = 'button';
  return node;
}

const imageToolIcons = {
  replace: '<path d="M4.25 6.25h8.5M10.75 3.5l2.75 2.75-2.75 2.75"/><path d="M15.75 13.75h-8.5M9.25 11l-2.75 2.75 2.75 2.75"/>',
  open: '<path d="M3 6.5h5l1.5 1.75H17l-2 7.75H4.5z"/><path d="M3 6.5V4.75h5L9.5 6.5"/>',
  path: '<path d="M8.25 11.75 11.75 8.25M7 14.5H5.5a3.5 3.5 0 1 1 0-7H7M13 5.5h1.5a3.5 3.5 0 1 1 0 7H13"/>',
  remove: '<path d="M4.5 6h11M8 3.5h4M6 6l.75 10.5h6.5L14 6M8.25 9v4.5M11.75 9v4.5"/>',
  copy: '<rect x="7" y="3.5" width="9.5" height="10.5" rx="1.5"/><path d="M13.5 16.5H4.75A1.75 1.75 0 0 1 3 14.75V7"/>',
  upload: '<rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M10 13V7.5M7.5 10 10 7.5l2.5 2.5"/>'
} as const;

function imageIconButton(label: string, className: string, icon: keyof typeof imageToolIcons): HTMLButtonElement {
  const node = button('', `node-icon-action ${className}`);
  node.title = label;
  node.setAttribute('aria-label', label);
  node.innerHTML = `<svg class="image-tool-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${imageToolIcons[icon]}</svg>`;
  return node;
}

function currentTheme(): 'light' | 'dark' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

const inkstoneCodeHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword], color: 'var(--syntax-keyword)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--syntax-string)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--syntax-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--syntax-function)' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--syntax-type)' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--syntax-property)' },
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--syntax-tag)' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: 'var(--syntax-operator)' },
  { tag: [tags.heading, tags.strong], fontWeight: '650' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.link, color: 'var(--accent-strong)', textDecoration: 'underline' }
]);

abstract class AtomNodeView implements NodeView {
  dom: HTMLElement;
  protected node: PMNode;
  protected readonly editorView: EditorView;
  protected readonly getPos: () => number;
  protected readonly services: NodeViewServices;

  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices, className: string, inline = false) {
    this.node = node;
    this.editorView = editorView;
    this.getPos = getPos;
    this.services = services;
    this.dom = element(inline ? 'span' : 'div', `atom-node ${className}`);
    this.dom.setAttribute('contenteditable', 'false');
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.refresh();
    return true;
  }

  selectNode(): void {
    this.dom.classList.add('is-selected');
  }

  deselectNode(): void {
    this.dom.classList.remove('is-selected');
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Node && this.dom.contains(event.target);
  }

  ignoreMutation(): boolean {
    return true;
  }

  protected abstract refresh(): void;

  protected applyAttributes(attrs: Record<string, unknown>): void {
    const position = this.getPos();
    if (typeof position !== 'number') return;
    this.editorView.dispatch(
      this.editorView.state.tr.setNodeMarkup(position, undefined, { ...this.node.attrs, ...attrs })
    );
  }
}

async function languageExtension(language: string): Promise<Extension> {
  if (!language) return [];
  const { languages } = await import('@codemirror/language-data');
  const description = LanguageDescription.matchLanguageName(languages, language, true);
  if (!description) return [];
  try {
    return await description.load();
  } catch {
    return [];
  }
}

export class CodeBlockView extends AtomNodeView {
  private readonly languageCompartment = new Compartment();
  private readonly readOnlyCompartment = new Compartment();
  private readonly codeView: CodeMirrorView;
  private readonly languageSelect: NodeSelectMenu;
  private readonly copyButton: HTMLButtonElement;
  private applyingParent = false;

  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices) {
    super(node, editorView, getPos, services, 'code-node');
    const header = element('div', 'code-node-header');
    const commonLanguages = ['', 'javascript', 'typescript', 'html', 'css', 'json', 'markdown', 'python', 'rust', 'csharp', 'java', 'sql', 'bash', 'powershell', 'yaml', 'toml', 'go', 'cpp'];
    const currentLanguage = String(node.attrs.language ?? '');
    const languageOptions = commonLanguages.map((name) => ({ value: name, label: name || 'text' }));
    if (!commonLanguages.includes(currentLanguage)) {
      languageOptions.push({ value: currentLanguage, label: currentLanguage });
    }
    this.languageSelect = new NodeSelectMenu({
      ariaLabel: services.labels.language,
      value: currentLanguage,
      options: languageOptions,
      triggerClass: 'code-language',
      menuClass: 'node-select-menu-compact',
      minMenuWidth: 160,
      onChange: (language) => {
        if (!this.editorView.editable) return;
        this.applyAttributes({ language });
        void this.setLanguage(language);
      }
    });
    this.copyButton = button(services.labels.copy, 'node-icon-action');
    this.copyButton.title = services.labels.copy;
    header.append(this.languageSelect.root, this.copyButton);

    const host = element('div', 'code-editor-host');
    this.codeView = new CodeMirrorView({
      state: CodeMirrorState.create({
        doc: node.textContent,
        extensions: [
          history(),
          drawSelection(),
          dropCursor(),
          indentOnInput(),
          bracketMatching(),
          indentUnit.of('  '),
          CodeMirrorState.tabSize.of(2),
          this.readOnlyCompartment.of(CodeMirrorState.readOnly.of(!editorView.editable)),
          keymap.of([
            { key: 'ArrowDown', run: (target) => this.exitAtBoundary(target, 'after') },
            { key: 'ArrowUp', run: (target) => this.exitAtBoundary(target, 'before') },
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab
          ]),
          CodeMirrorView.lineWrapping,
          syntaxHighlighting(inkstoneCodeHighlight, { fallback: true }),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          this.languageCompartment.of([]),
          CodeMirrorView.updateListener.of((update) => {
            if (!update.docChanged || this.applyingParent) return;
            this.commitText(update.state.doc.toString());
          })
        ]
      })
    });
    host.appendChild(this.codeView.dom);
    this.dom.append(header, host);
    this.codeView.dom.addEventListener('pointerdown', this.centerInTypewriter);
    void this.setLanguage(String(node.attrs.language ?? ''));
    this.copyButton.addEventListener('click', () => void this.copyCode());
    this.editorView.dom.addEventListener('inkstone:readonly-changed', this.syncReadOnly);

  }

  protected refresh(): void {
    const text = this.node.textContent;
    if (this.codeView.state.doc.toString() !== text) {
      this.applyingParent = true;
      this.codeView.dispatch({ changes: { from: 0, to: this.codeView.state.doc.length, insert: text } });
      this.applyingParent = false;
    }
    this.syncReadOnly();
    const language = String(this.node.attrs.language ?? '');
    if (this.languageSelect.currentValue !== language) {
      this.languageSelect.setValue(language);
      void this.setLanguage(language);
    }
  }

  private readonly syncReadOnly = () => {
    this.languageSelect.setDisabled(!this.editorView.editable);
    this.codeView.dispatch({
      effects: this.readOnlyCompartment.reconfigure(CodeMirrorState.readOnly.of(!this.editorView.editable))
    });
  };

  private commitText(text: string): void {
    const position = this.getPos();
    if (typeof position !== 'number') return;
    const start = position + 1;
    const end = position + this.node.nodeSize - 1;
    const transaction = text.length > 0
      ? this.editorView.state.tr.replaceWith(start, end, this.editorView.state.schema.text(text))
      : this.editorView.state.tr.delete(start, end);
    this.editorView.dispatch(transaction);
  }

  private async setLanguage(language: string): Promise<void> {
    const extension = await languageExtension(language);
    this.codeView.dispatch({ effects: this.languageCompartment.reconfigure(extension) });
  }

  private async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.node.textContent);
      this.copyButton.textContent = this.services.labels.copied;
      window.setTimeout(() => { this.copyButton.textContent = this.services.labels.copy; }, 1200);
    } catch {
      this.services.notify(this.services.labels.renderError, 'error');
    }
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Node && (this.dom === event.target || this.dom.contains(event.target));
  }

  destroy(): void {
    this.editorView.dom.removeEventListener('inkstone:readonly-changed', this.syncReadOnly);
    this.codeView.dom.removeEventListener('pointerdown', this.centerInTypewriter);
    this.languageSelect.destroy();
    this.codeView.destroy();
  }

  private readonly centerInTypewriter = () => {
    const position = this.getPos();
    if (typeof position === 'number') this.services.centerCodeBlock?.(position);
  };

  private readonly exitAtBoundary = (cmView: CodeMirrorView, direction: 'before' | 'after'): boolean => {
    if (!this.editorView.editable) return false;
    const selection = cmView.state.selection;
    if (selection.ranges.length !== 1) return false;
    const range = selection.main;
    if (!range.empty) return false;
    const line = cmView.state.doc.lineAt(range.head);
    if (direction === 'after' ? line.number !== cmView.state.doc.lines : line.number !== 1) return false;
    if (this.hasVisualLineInDirection(cmView, range, direction)) return false;
    const position = this.getPos();
    if (typeof position !== 'number') return false;
    const command = leaveNode(position, this.node.nodeSize, direction);
    if (!command(this.editorView.state, this.editorView.dispatch, this.editorView)) return false;
    this.editorView.focus();
    return true;
  };

  private hasVisualLineInDirection(view: CodeMirrorView, range: SelectionRange, direction: 'before' | 'after'): boolean {
    const moved = view.moveVertically(range, direction === 'after');
    if (moved.head === range.head) return false;
    const current = view.coordsAtPos(range.head);
    const adjacent = view.coordsAtPos(moved.head);
    if (!current || !adjacent) return false;
    return direction === 'after'
      ? adjacent.top > current.top + 1
      : adjacent.top < current.top - 1;
  }
}

export class MathNodeView extends AtomNodeView {
  private readonly toolbar: HTMLElement;
  private readonly renderHost: HTMLElement;
  private readonly editorWrap: HTMLElement;
  private readonly textarea: HTMLTextAreaElement;
  private readonly inline: boolean;
  private renderSequence = 0;
  private editing = false;
  private toolbarHideTimer: number | null = null;

  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices) {
    const inline = node.type.name === 'math_inline';
    super(node, editorView, getPos, services, inline ? 'math-inline-node' : 'math-block-node', inline);
    this.inline = inline;
    this.toolbar = element('div', 'node-toolbar');
    this.toolbar.append(element('span', 'node-label', services.labels.formula));
    const copy = button(services.labels.copy, 'node-icon-action');
    copy.title = services.labels.copy;
    const edit = button(services.labels.edit, 'node-icon-action node-edit-action');
    edit.title = services.labels.edit;
    this.toolbar.append(copy, edit);

    this.renderHost = element('div', inline ? 'math-inline-render' : 'math-block-render');
    this.editorWrap = element('div', 'node-editor-wrap');
    this.editorWrap.hidden = true;
    this.textarea = element('textarea', 'node-source-editor');
    this.textarea.value = String(node.attrs.text ?? '');
    this.textarea.spellcheck = false;
    this.textarea.rows = inline ? 2 : 5;
    const actions = element('div', 'node-editor-actions');
    const cancel = button(services.labels.cancel, 'node-text-action');
    const save = button(services.labels.save, 'node-text-action primary');
    actions.append(cancel, save);
    this.editorWrap.append(this.textarea, actions);
    this.dom.append(this.toolbar, this.renderHost, this.editorWrap);
    this.dom.addEventListener('pointerdown', this.onReadOnlyPointerEvent, true);
    this.dom.addEventListener('pointerup', this.onReadOnlyPointerEvent, true);
    this.dom.addEventListener('click', this.onReadOnlyPointerEvent, true);
    this.dom.addEventListener('dblclick', this.onDoubleClick, true);
    this.dom.addEventListener('mousedown', this.onMouseDown, true);
    this.dom.addEventListener('selectstart', this.onSelectStart, true);
    if (inline) {
      this.dom.addEventListener('pointerenter', this.onPointerEnter);
      this.dom.addEventListener('pointerleave', this.onPointerLeave);
    }
    copy.addEventListener('click', () => void this.copyTex());
    edit.addEventListener('click', () => this.setEditing(true));
    cancel.addEventListener('click', () => this.setEditing(false));
    save.addEventListener('click', () => this.saveEdit());
    this.textarea.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        this.saveEdit();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.setEditing(false);
      }
    });
    void this.render();
  }

  protected refresh(): void {
    if (!this.editing) this.textarea.value = String(this.node.attrs.text ?? '');
    void this.render();
  }

  private setEditing(editing: boolean): void {
    if (editing && !this.editorView.editable) return;
    this.editing = editing;
    this.renderHost.hidden = editing;
    this.editorWrap.hidden = !editing;
    this.dom.classList.toggle('is-editing', editing);
    if (editing) {
      this.textarea.value = String(this.node.attrs.text ?? '');
      window.requestAnimationFrame(() => this.textarea.focus());
    } else {
      void this.render();
    }
  }

  private saveEdit(): void {
    const text = this.textarea.value;
    this.applyAttributes({ text });
    this.editing = false;
    this.renderHost.hidden = false;
    this.editorWrap.hidden = true;
    this.dom.classList.remove('is-editing');
    void this.render();
  }

  private async render(): Promise<void> {
    if (this.editing) return;
    const token = ++this.renderSequence;
    this.renderHost.classList.remove('has-error');
    try {
      await typesetMath(this.renderHost, String(this.node.attrs.text ?? ''), this.node.type.name === 'math_block');
    } catch {
      if (token !== this.renderSequence) return;
      this.renderHost.classList.add('has-error');
      this.renderHost.textContent = this.services.labels.renderError;
    }
  }

  stopEvent(event: Event): boolean {
    const target = event.target;
    if (!(target instanceof Node)) return false;
    if (!this.editorView.editable) return this.dom.contains(target);
    if (this.toolbar.contains(target) || this.editorWrap.contains(target)) return true;
    return this.node.type.name === 'math_block' && this.dom.contains(target);
  }

  private readonly onDoubleClick = (event: MouseEvent) => {
    const target = event.target;
    if (target instanceof Node && this.toolbar.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    if (this.editorView.editable) this.setEditing(true);
  };

  private readonly onReadOnlyPointerEvent = (event: Event) => {
    if (this.editorView.editable) return;
    const target = event.target;
    if (target instanceof Node && this.toolbar.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  private readonly onMouseDown = (event: MouseEvent) => {
    if (this.editorView.editable) return;
    const target = event.target;
    if (target instanceof Node && this.toolbar.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  private readonly onSelectStart = (event: Event) => {
    if (this.editorView.editable) return;
    const target = event.target;
    if (target instanceof Node && this.renderHost.contains(target)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  private readonly onPointerEnter = () => {
    if (!this.inline) return;
    if (this.toolbarHideTimer !== null) window.clearTimeout(this.toolbarHideTimer);
    this.toolbarHideTimer = null;
    this.dom.classList.add('is-toolbar-visible');
  };

  private readonly onPointerLeave = () => {
    if (!this.inline) return;
    if (this.toolbarHideTimer !== null) window.clearTimeout(this.toolbarHideTimer);
    this.toolbarHideTimer = window.setTimeout(() => {
      this.toolbarHideTimer = null;
      this.dom.classList.remove('is-toolbar-visible');
    }, 250);
  };

  private async copyTex(): Promise<void> {
    try {
      await navigator.clipboard.writeText(String(this.node.attrs.text ?? ''));
      this.services.notify(this.services.labels.copied);
    } catch {
      this.services.notify(this.services.labels.renderError, 'error');
    }
  }

  destroy(): void {
    this.renderSequence += 1;
    if (this.toolbarHideTimer !== null) window.clearTimeout(this.toolbarHideTimer);
    this.dom.removeEventListener('pointerdown', this.onReadOnlyPointerEvent, true);
    this.dom.removeEventListener('pointerup', this.onReadOnlyPointerEvent, true);
    this.dom.removeEventListener('click', this.onReadOnlyPointerEvent, true);
    this.dom.removeEventListener('dblclick', this.onDoubleClick, true);
    this.dom.removeEventListener('mousedown', this.onMouseDown, true);
    this.dom.removeEventListener('selectstart', this.onSelectStart, true);
    if (this.inline) {
      this.dom.removeEventListener('pointerenter', this.onPointerEnter);
      this.dom.removeEventListener('pointerleave', this.onPointerLeave);
    }
  }
}

export class DiagramNodeView extends AtomNodeView {
  private readonly renderHost: HTMLElement;
  private readonly editorWrap: HTMLElement;
  private readonly textarea: HTMLTextAreaElement;
  private readonly kindSelect: NodeSelectMenu;
  private readonly themeObserver: MutationObserver;
  private renderSequence = 0;
  private editing = false;

  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices) {
    super(node, editorView, getPos, services, 'diagram-node');
    const toolbar = element('div', 'node-toolbar');
    toolbar.append(element('span', 'node-label', services.labels.diagram));
    this.kindSelect = new NodeSelectMenu({
      ariaLabel: services.labels.diagram,
      value: String(node.attrs.kind ?? 'mermaid'),
      options: ['mermaid', 'sequence', 'flow', 'zenuml'].map((kind) => ({ value: kind, label: kind })),
      triggerClass: 'diagram-kind',
      menuClass: 'node-select-menu-compact',
      minMenuWidth: 140,
      onChange: (kind) => {
        if (!this.editorView.editable) return;
        this.applyAttributes({ kind });
      }
    });
    const copy = button(services.labels.copy, 'node-icon-action');
    copy.title = services.labels.copy;
    const edit = button(services.labels.edit, 'node-icon-action node-edit-action');
    edit.title = services.labels.edit;
    toolbar.append(this.kindSelect.root, copy, edit);

    this.renderHost = element('div', 'diagram-render');
    this.editorWrap = element('div', 'node-editor-wrap');
    this.editorWrap.hidden = true;
    this.textarea = element('textarea', 'node-source-editor diagram-source-editor');
    this.textarea.value = String(node.attrs.text ?? '');
    this.textarea.spellcheck = false;
    this.textarea.rows = 10;
    const actions = element('div', 'node-editor-actions');
    const cancel = button(services.labels.cancel, 'node-text-action');
    const save = button(services.labels.save, 'node-text-action primary');
    actions.append(cancel, save);
    this.editorWrap.append(this.textarea, actions);
    this.dom.append(toolbar, this.renderHost, this.editorWrap);

    copy.addEventListener('click', () => void this.copySource());
    edit.addEventListener('click', () => this.setEditing(true));
    cancel.addEventListener('click', () => this.setEditing(false));
    save.addEventListener('click', () => this.saveEdit());

    this.textarea.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        this.saveEdit();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.setEditing(false);
      }
    });
    this.themeObserver = new MutationObserver(() => void this.render());
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    void this.render();
  }

  protected refresh(): void {
    if (!this.editing) {
      this.textarea.value = String(this.node.attrs.text ?? '');
      this.kindSelect.setValue(String(this.node.attrs.kind ?? 'mermaid'));
    }
    this.kindSelect.setDisabled(!this.editorView.editable);
    void this.render();
  }

  private setEditing(editing: boolean): void {
    if (editing && !this.editorView.editable) return;
    this.editing = editing;
    this.renderHost.hidden = editing;
    this.editorWrap.hidden = !editing;
    this.dom.classList.toggle('is-editing', editing);
    if (editing) {
      this.textarea.value = String(this.node.attrs.text ?? '');
      window.requestAnimationFrame(() => this.textarea.focus());
    } else {
      void this.render();
    }
  }

  private saveEdit(): void {
    this.applyAttributes({ text: this.textarea.value });
    this.editing = false;
    this.renderHost.hidden = false;
    this.editorWrap.hidden = true;
    this.dom.classList.remove('is-editing');
    void this.render();
  }

  private async render(): Promise<void> {
    if (this.editing) return;
    const text = String(this.node.attrs.text ?? '');
    if (!text.trim()) {
      this.renderHost.textContent = this.services.labels.emptyDiagram;
      this.renderHost.classList.add('is-empty');
      return;
    }
    this.renderHost.classList.remove('is-empty');
    const token = ++this.renderSequence;
    this.renderHost.classList.add('is-loading');
    try {
      const svg = await renderDiagram(String(this.node.attrs.kind ?? 'mermaid'), text, currentTheme());
      if (token !== this.renderSequence) return;
      this.renderHost.innerHTML = svg;
      this.renderHost.classList.remove('has-error');
    } catch {
      if (token !== this.renderSequence) return;
      this.renderHost.classList.add('has-error');
      this.renderHost.textContent = this.services.labels.renderError;
    } finally {
      if (token === this.renderSequence) this.renderHost.classList.remove('is-loading');
    }
  }

  private async copySource(): Promise<void> {
    try {
      await navigator.clipboard.writeText(String(this.node.attrs.text ?? ''));
      this.services.notify(this.services.labels.copied);
    } catch {
      this.services.notify(this.services.labels.renderError, 'error');
    }
  }

  destroy(): void {
    this.renderSequence += 1;
    this.themeObserver.disconnect();
    this.kindSelect.destroy();
  }
}

export class TaskItemView implements NodeView {
  dom: HTMLLIElement;
  contentDOM: HTMLDivElement;
  private readonly checkbox: HTMLInputElement;
  private node: PMNode;
  private readonly editorView: EditorView;
  private readonly getPos: () => number;

  constructor(node: PMNode, editorView: EditorView, getPos: () => number) {
    this.node = node;
    this.editorView = editorView;
    this.getPos = getPos;
    this.dom = document.createElement('li');
    this.dom.className = 'task-item task-item-view';
    const control = element('label', 'task-checkbox-wrap');
    this.checkbox = element('input', 'task-checkbox');
    this.checkbox.type = 'checkbox';
    this.checkbox.checked = Boolean(node.attrs.checked);
    this.checkbox.disabled = !editorView.editable;
    this.checkbox.setAttribute('aria-label', '');
    control.appendChild(this.checkbox);
    this.contentDOM = element('div', 'task-content');
    this.dom.append(control, this.contentDOM);
    this.editorView.dom.addEventListener('inkstone:readonly-changed', this.syncReadOnly);
    this.checkbox.addEventListener('change', () => {
      if (!this.editorView.editable) return;
      const position = this.getPos();
      if (typeof position !== 'number') return;
      this.editorView.dispatch(
        this.editorView.state.tr.setNodeMarkup(position, undefined, { ...this.node.attrs, checked: this.checkbox.checked })
      );
    });
  }

  private readonly syncReadOnly = () => {
    this.checkbox.disabled = !this.editorView.editable;
  };

  update(node: PMNode): boolean {
    if (node.type !== this.node.type || node.attrs.checked === null) return false;
    this.node = node;
    this.checkbox.checked = Boolean(node.attrs.checked);
    this.checkbox.disabled = !this.editorView.editable;
    this.dom.dataset.checked = String(Boolean(node.attrs.checked));
    return true;
  }

  stopEvent(event: Event): boolean {
    return event.target === this.checkbox || (event.target instanceof Node && this.checkbox.contains(event.target));
  }

  ignoreMutation(mutation: { type: string; target: Node }): boolean {
    return mutation.type === 'attributes' && mutation.target === this.checkbox;
  }

  destroy(): void {
    this.editorView.dom.removeEventListener('inkstone:readonly-changed', this.syncReadOnly);
  }
}

export class ImageNodeView implements NodeView {
  dom: HTMLSpanElement;
  private readonly image: HTMLImageElement;
  private readonly resizeHandle: HTMLSpanElement;
  private readonly tools: HTMLSpanElement;
  private readonly uploadButton: HTMLButtonElement;
  private readonly replaceButton: HTMLButtonElement;
  private readonly openButton: HTMLButtonElement;
  private readonly pathButton: HTMLButtonElement;
  private readonly removeButton: HTMLButtonElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly editorView: EditorView;
  private readonly getPos: () => number;
  private readonly services: NodeViewServices;
  private node: PMNode;
  private requestId = 0;

  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices) {
    this.node = node;
    this.editorView = editorView;
    this.getPos = getPos;
    this.services = services;
    this.dom = element('span', 'image-node');
    this.dom.setAttribute('contenteditable', 'false');
    this.image = element('img', 'markdown-image');
    this.image.draggable = false;
    this.resizeHandle = element('span', 'image-resize-handle');
    this.resizeHandle.title = services.labels.edit;
    this.resizeHandle.addEventListener('pointerdown', this.startResize);
    this.tools = element('span', 'image-tools');
    this.uploadButton = imageIconButton(services.labels.upload, 'image-upload-action', 'upload');
    this.uploadButton.addEventListener('click', this.upload);
    this.copyButton = imageIconButton(services.labels.copy, 'image-copy-action', 'copy');
    this.copyButton.addEventListener('click', this.copy);
    this.replaceButton = imageIconButton(services.labels.replaceImage ?? services.labels.edit, 'image-replace-action', 'replace');
    this.replaceButton.addEventListener('click', this.replace);
    this.openButton = imageIconButton(services.labels.openImage ?? services.labels.edit, 'image-open-action', 'open');
    this.openButton.addEventListener('click', this.open);
    this.pathButton = imageIconButton(services.labels.copyImagePath ?? services.labels.copy, 'image-path-action', 'path');
    this.pathButton.addEventListener('click', this.copyPath);
    this.removeButton = imageIconButton(services.labels.removeImage ?? services.labels.cancel, 'image-remove-action', 'remove');
    this.removeButton.addEventListener('click', this.remove);
    this.tools.appendChild(this.replaceButton);
    this.tools.appendChild(this.openButton);
    this.tools.appendChild(this.pathButton);
    this.tools.appendChild(this.copyButton);
    this.tools.appendChild(this.uploadButton);
    this.tools.appendChild(this.removeButton);
    this.dom.append(this.image, this.tools, this.resizeHandle);
    void this.refresh();
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    const sourceChanged = node.attrs.src !== this.node.attrs.src;
    this.node = node;
    if (sourceChanged) void this.refresh();
    else this.applyDimensions();
    return true;
  }

  selectNode(): void {
    this.dom.classList.add('is-selected');
  }

  deselectNode(): void {
    this.dom.classList.remove('is-selected');
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Node && (this.resizeHandle.contains(event.target) || this.tools.contains(event.target));
  }

  ignoreMutation(): boolean {
    return true;
  }

  private copy = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const source = String(this.node.attrs.src ?? '');
    if (!source) return;
    this.copyButton.disabled = true;
    try {
      await this.services.copyImage(source);
      this.services.notify(this.services.labels.copied);
    } catch (error) {
      this.services.notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      this.copyButton.disabled = false;
    }
  };

  private upload = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const source = String(this.node.attrs.src ?? '');
    if (!source) return;
    this.uploadButton.disabled = true;
    try {
      const url = await this.services.uploadImage(source);
      const position = this.getPos();
      if (typeof position !== 'number') return;
      this.editorView.dispatch(
        this.editorView.state.tr.setNodeMarkup(position, undefined, {
          ...this.node.attrs,
          src: url
        })
      );
      this.services.notify(this.services.labels.copied);
    } catch (error) {
      this.services.notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      this.uploadButton.disabled = false;
    }
  };
  private replace = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const source = String(this.node.attrs.src ?? '');
    if (!source) return;
    this.replaceButton.disabled = true;
    try {
      const replacement = await this.services.replaceImage(source);
      if (!replacement) return;
      const position = this.getPos();
      if (typeof position !== 'number') return;
      this.editorView.dispatch(this.editorView.state.tr.setNodeMarkup(position, undefined, {
        ...this.node.attrs,
        src: replacement
      }));
      this.services.notify(this.services.labels.copied);
    } catch (error) {
      this.services.notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      this.replaceButton.disabled = false;
    }
  };

  private open = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const source = String(this.node.attrs.src ?? '');
    if (!source) return;
    try {
      await this.services.openImage(source, event.shiftKey);
    } catch (error) {
      this.services.notify(error instanceof Error ? error.message : String(error), 'error');
    }
  };

  private copyPath = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const source = String(this.node.attrs.src ?? '');
    if (!source) return;
    try {
      await navigator.clipboard.writeText(source);
      this.services.notify(this.services.labels.copied);
    } catch (error) {
      this.services.notify(error instanceof Error ? error.message : String(error), 'error');
    }
  };

  private remove = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const source = String(this.node.attrs.src ?? '');
    if (event.shiftKey && source && this.services.deleteImageFile) {
      try {
        await this.services.deleteImageFile(source);
        this.services.notify(this.services.labels.copied);
      } catch (error) {
        this.services.notify(error instanceof Error ? error.message : String(error), 'error');
        return;
      }
    }
    const position = this.getPos();
    if (typeof position !== 'number') return;
    this.editorView.dispatch(this.editorView.state.tr.delete(position, position + this.node.nodeSize));
    this.editorView.focus();
  };

  private startResize = (event: PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = this.image.getBoundingClientRect().width || Number(this.node.attrs.width) || 480;
    const maxWidth = Math.max(160, this.editorView.dom.clientWidth - 48);
    let nextWidth = startWidth;
    const move = (moveEvent: PointerEvent) => {
      nextWidth = Math.max(80, Math.min(maxWidth, Math.round(startWidth + moveEvent.clientX - startX)));
      this.image.style.width = `${nextWidth}px`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const position = this.getPos();
      if (typeof position !== 'number') return;
      this.editorView.dispatch(
        this.editorView.state.tr.setNodeMarkup(position, undefined, {
          ...this.node.attrs,
          width: nextWidth
        })
      );
      this.editorView.focus();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
  };

  private applyDimensions(): void {
    const width = Number(this.node.attrs.width);
    if (Number.isFinite(width) && width > 0) this.image.style.width = `${width}px`;
    else this.image.style.removeProperty('width');
  }

  private async refresh(): Promise<void> {
    const requestId = ++this.requestId;
    const source = String(this.node.attrs.src ?? '');
    this.dom.dataset.imageSource = source;
    this.image.alt = String(this.node.attrs.alt ?? '');
    this.dom.dataset.alt = this.image.alt || 'Image unavailable';
    if (this.node.attrs.title) this.image.title = String(this.node.attrs.title);
    else this.image.removeAttribute('title');
    this.applyDimensions();
    this.dom.dataset.loading = 'loading';
    this.image.onerror = () => {
      if (requestId === this.requestId) this.dom.dataset.loading = 'error';
    };
    this.image.onload = () => {
      if (requestId === this.requestId) this.dom.dataset.loading = 'loaded';
    };
    try {
      const resolved = /^(?:https?:|data:|blob:|http:\/\/inkstone-asset\.localhost)/i.test(source)
        ? source
        : await this.services.resolveImageSource(source);
      if (requestId === this.requestId) this.image.src = resolved;
    } catch (error) {
      if (requestId !== this.requestId) return;
      this.dom.dataset.loading = 'error';
      this.services.notify(error instanceof Error ? error.message : String(error), 'error');
    }
  }
}
abstract class RawNodeView extends AtomNodeView {
  protected readonly renderHost: HTMLElement;
  protected readonly textarea: HTMLTextAreaElement;
  protected readonly editorWrap: HTMLElement;
  private editing = false;

  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices, className: string, label: string) {
    super(node, editorView, getPos, services, className);
    const toolbar = element('div', 'node-toolbar');
    toolbar.append(element('span', 'node-label', label));
    const copy = button(services.labels.copy, 'node-icon-action');
    copy.title = services.labels.copy;
    const edit = button(services.labels.edit, 'node-icon-action node-edit-action');
    edit.title = services.labels.edit;
    toolbar.append(copy, edit);
    this.renderHost = element('div', 'raw-node-render');
    this.editorWrap = element('div', 'node-editor-wrap');
    this.editorWrap.hidden = true;
    this.textarea = element('textarea', 'node-source-editor raw-source-editor');
    this.textarea.spellcheck = false;
    this.textarea.rows = 8;
    const actions = element('div', 'node-editor-actions');
    const cancel = button(services.labels.cancel, 'node-text-action');
    const save = button(services.labels.save, 'node-text-action primary');
    actions.append(cancel, save);
    this.editorWrap.append(this.textarea, actions);
    this.dom.append(toolbar, this.renderHost, this.editorWrap);
    copy.addEventListener('click', () => void this.copyRaw());
    edit.addEventListener('click', () => this.setEditing(true));
    cancel.addEventListener('click', () => this.setEditing(false));
    save.addEventListener('click', () => this.saveEdit());
    this.textarea.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        this.saveEdit();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.setEditing(false);
      }
    });
    this.refresh();
  }

  protected abstract rawValue(): string;
  protected abstract rawAttribute(): string;
  protected abstract renderRaw(value: string): void;

  protected refresh(): void {
    const value = this.rawValue();
    if (!this.editing) this.textarea.value = value;
    this.renderRaw(value);
  }

  private setEditing(editing: boolean): void {
    if (editing && !this.editorView.editable) return;
    this.editing = editing;
    this.renderHost.hidden = editing;
    this.editorWrap.hidden = !editing;
    if (editing) {
      this.textarea.value = this.rawValue();
      window.requestAnimationFrame(() => this.textarea.focus());
    } else {
      this.refresh();
    }
  }

  private saveEdit(): void {
    this.applyAttributes({ [this.rawAttribute()]: this.textarea.value });
    this.setEditing(false);
  }

  private async copyRaw(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.rawValue());
      this.services.notify(this.services.labels.copied);
    } catch {
      this.services.notify(this.services.labels.renderError, 'error');
    }
  }
}

export class HtmlBlockView extends RawNodeView {
  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices) {
    super(node, editorView, getPos, services, 'html-node', services.labels.html);
  }

  protected rawValue(): string {
    return String(this.node.attrs.html ?? '');
  }

  protected rawAttribute(): string {
    return 'html';
  }

  protected renderRaw(value: string): void {
    this.renderHost.innerHTML = DOMPurify.sanitize(value, {
      FORBID_TAGS: ['script', 'style', 'object', 'embed', 'form'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
      ADD_TAGS: ['video', 'source', 'iframe'],
      ADD_ATTR: ['controls', 'poster', 'allowfullscreen', 'sandbox']
    });
    for (const frame of this.renderHost.querySelectorAll('iframe')) {
      frame.setAttribute('sandbox', 'allow-scripts allow-presentation');
      frame.setAttribute('loading', 'lazy');
    }
  }
}

export class FrontMatterView extends RawNodeView {
  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices) {
    super(node, editorView, getPos, services, 'front-matter-node', services.labels.yaml);
  }

  protected rawValue(): string {
    return String(this.node.attrs.text ?? '');
  }

  protected rawAttribute(): string {
    return 'text';
  }

  protected renderRaw(value: string): void {
    this.renderHost.replaceChildren();
    const pre = element('pre', 'front-matter-code', value || '{}');
    this.renderHost.appendChild(pre);
  }
}

export class FootnoteDefinitionView extends RawNodeView {
  constructor(node: PMNode, editorView: EditorView, getPos: () => number, services: NodeViewServices) {
    super(node, editorView, getPos, services, 'footnote-definition-node', services.labels.footnote);
  }

  protected rawValue(): string {
    return String(this.node.attrs.text ?? '');
  }

  protected rawAttribute(): string {
    return 'text';
  }

  protected renderRaw(value: string): void {
    this.renderHost.innerHTML = DOMPurify.sanitize(renderMarkdownInline(value), {
      FORBID_TAGS: ['script', 'style', 'object', 'embed', 'form', 'iframe'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover']
    });
    const label = element('span', 'footnote-definition-label', String(this.node.attrs.label ?? ''));
    this.renderHost.prepend(label);
  }
}

export class TocNodeView implements NodeView {
  dom: HTMLDivElement;
  private node: PMNode;
  private readonly editorView: EditorView;
  private readonly services: NodeViewServices;
  private readonly headings: HTMLElement;
  private readonly onDocumentUpdate = () => this.renderHeadings();

  constructor(node: PMNode, editorView: EditorView, services: NodeViewServices) {
    this.node = node;
    this.editorView = editorView;
    this.services = services;
    this.dom = element('div', 'atom-node toc-node');
    this.dom.setAttribute('contenteditable', 'false');
    const header = element('div', 'node-toolbar');
    header.append(element('span', 'node-label', services.labels.toc));
    this.headings = element('nav', 'toc-headings');
    this.dom.append(header, this.headings);
    this.renderHeadings();
    editorView.dom.addEventListener('inkstone:document-updated', this.onDocumentUpdate);
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.renderHeadings();
    return true;
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof HTMLButtonElement;
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this.editorView.dom.removeEventListener('inkstone:document-updated', this.onDocumentUpdate);
  }

  private renderHeadings(): void {
    this.headings.replaceChildren();
    let count = 0;
    this.editorView.state.doc.descendants((node, position) => {
      if (node.type.name !== 'heading') return true;
      count += 1;
      const item = button(node.textContent || `Heading ${count}`, `toc-item toc-level-${node.attrs.level}`);
      item.dataset.position = String(position + 1);
      item.addEventListener('click', () => {
        const target = Number(item.dataset.position);
        if (!Number.isFinite(target)) return;
        const selection = TextSelection.near(this.editorView.state.doc.resolve(target));
        this.editorView.dispatch(this.editorView.state.tr.setSelection(selection));
        this.editorView.focus();
        scrollProseMirrorPositionToRatio(this.editorView, target, 0.3);
      });
      this.headings.appendChild(item);
      return false;
    });
    if (count === 0) {
      const empty = element('span', 'toc-empty', this.services.labels.emptyDiagram);
      this.headings.appendChild(empty);
    }
  }
}

export function createNodeViews(services: NodeViewServices) {
  return {
    code_block: (node: PMNode, view: EditorView, getPos: () => number) => new CodeBlockView(node, view, getPos, services),
    math_block: (node: PMNode, view: EditorView, getPos: () => number) => new MathNodeView(node, view, getPos, services),
    math_inline: (node: PMNode, view: EditorView, getPos: () => number) => new MathNodeView(node, view, getPos, services),
    diagram_block: (node: PMNode, view: EditorView, getPos: () => number) => new DiagramNodeView(node, view, getPos, services),
    list_item: (node: PMNode, view: EditorView, getPos: () => number) =>
      node.attrs.checked === null ? null : new TaskItemView(node, view, getPos),
    image: (node: PMNode, view: EditorView, getPos: () => number) => new ImageNodeView(node, view, getPos, services),
    html_block: (node: PMNode, view: EditorView, getPos: () => number) => new HtmlBlockView(node, view, getPos, services),
    front_matter: (node: PMNode, view: EditorView, getPos: () => number) => new FrontMatterView(node, view, getPos, services),
    footnote_definition: (node: PMNode, view: EditorView, getPos: () => number) => new FootnoteDefinitionView(node, view, getPos, services),
    toc_block: (node: PMNode, view: EditorView) => new TocNodeView(node, view, services)
  };
}













