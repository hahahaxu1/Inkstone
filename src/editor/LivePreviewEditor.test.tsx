import { createRef } from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditorView as CodeMirrorView } from '@codemirror/view';
import type { Command } from 'prosemirror-state';
import { LivePreviewEditor } from './LivePreviewEditor';
import type { LivePreviewHandle } from './LivePreviewEditor';
import type { NodeViewLabels } from './nodeViews';

Object.defineProperty(Node.prototype, 'getClientRects', { configurable: true, value: () => [] as unknown as DOMRectList });
Object.defineProperty(Node.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) });
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => undefined;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) });
const labels: NodeViewLabels = {
  edit: 'Edit', save: 'Save', cancel: 'Cancel', copy: 'Copy', copied: 'Copied',
  code: 'Code', formula: 'Formula', diagram: 'Diagram', yaml: 'YAML', html: 'HTML',
  toc: 'Contents', footnote: 'Footnote', emptyDiagram: 'No content', renderError: 'Render failed',
  language: 'Language', type: 'Type', insert: 'Insert', upload: 'Upload'
};

function pasteClipboard(target: Element, text: string, html = ''): void {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      files: [],
      getData: (type: string) => (type === 'text/html' ? html : type === 'text/plain' ? text : '')
    }
  });
  fireEvent(target, event);
}

describe('LivePreviewEditor', () => {
  it('renders Markdown as formatted ProseMirror content', async () => {
    const onChange = vi.fn();
    const { container } = render(
      <LivePreviewEditor
        tabId="test-tab"
        text={'# Alpha\n\nParagraph with **bold** text.\n'}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Test document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={onChange}
      />
    );
    await waitFor(() => expect(container.querySelector('h1')?.textContent).toBe('Alpha'));
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('moves the caret to the document end when clicking below the content', async () => {
    const ref = createRef<LivePreviewHandle>();
    const { container } = render(
      <LivePreviewEditor
        ref={ref}
        tabId="test-host-padding-click"
        text={'# Alpha\n\nFirst paragraph.\n\nLast paragraph.\n'}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Host padding document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        initialCursor={1}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={() => undefined}
      />
    );
    await waitFor(() => expect(ref.current?.getSummary()?.blockText).toBe('Alpha'));
    const host = container.querySelector<HTMLElement>('.live-preview-host');
    expect(host).not.toBeNull();
    fireEvent.mouseDown(host!, { clientX: 24, clientY: 40 });
    await waitFor(() => expect(ref.current?.getSummary()?.blockText).toBe('Last paragraph.'));
  });
  it('serializes edits and supports current-document search', async () => {
    const ref = createRef<LivePreviewHandle>();
    const onChange = vi.fn();
    render(
      <LivePreviewEditor
        ref={ref}
        tabId="test-tab-edit"
        text={'# Alpha\n\nSearchable paragraph.\n'}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Test document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={onChange}
      />
    );
    await waitFor(() => expect(ref.current).not.toBeNull());
    const insertAtStart: Command = (state, dispatch) => {
      dispatch?.(state.tr.insertText('Intro. ', 1));
      return true;
    };
    act(() => { ref.current?.runCommand(insertAtStart); });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toContain('Intro. Alpha');
    act(() => {
      const result = ref.current?.find('paragraph', false, false);
      expect(result?.total).toBe(1);
    });
  });

  it('removes the code block label and highlights fenced code', async () => {
    const { container } = render(
      <LivePreviewEditor
        tabId="test-code"
        text={'\u0060\u0060\u0060typescript\nconst quiet = 1;\n\u0060\u0060\u0060\n'}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Code document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={() => undefined}
      />
    );
    await waitFor(() => expect(container.querySelector('.code-node-header')).not.toBeNull());
    expect(container.querySelector('.code-node-header')?.textContent).not.toContain('Code');
    expect(container.querySelector('.code-node select')).toBeNull();
    expect(container.querySelector('.code-node .inkstone-select-trigger.code-language')).not.toBeNull();
    await waitFor(() => expect(container.querySelector('.cm-line span')).not.toBeNull(), { timeout: 5000 });
  });

  it('uses a themed custom select for diagram kinds', async () => {
    const { container } = render(
      <LivePreviewEditor
        tabId="test-diagram-select"
        text={'```mermaid\nflowchart LR\n  A --> B\n```\n'}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Diagram document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={() => undefined}
      />
    );
    await waitFor(() => expect(container.querySelector('.diagram-node')).not.toBeNull());
    expect(container.querySelector('.diagram-node select')).toBeNull();
    const trigger = container.querySelector<HTMLButtonElement>('.diagram-node .inkstone-select-trigger.diagram-kind');
    expect(trigger).not.toBeNull();
    act(() => trigger?.click());
    await waitFor(() => expect(document.querySelector('.node-select-menu-compact:not([hidden])')).not.toBeNull());
    const options = Array.from(document.querySelectorAll('.node-select-menu-compact:not([hidden]) [role="option"]')).map((option) => option.textContent);
    expect(options).toEqual(['mermaid', 'sequence', 'flow', 'zenuml']);
    const menu = document.querySelector<HTMLElement>('.node-select-menu-compact:not([hidden])');
    act(() => menu?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await waitFor(() => expect(document.querySelector('.node-select-menu-compact:not([hidden])')).toBeNull());
  });

  it('syncs source undo back to live preview without using a stale selection document', async () => {
    const props = {
      tabId: 'test-cross-mode-undo',
      text: '# Alpha\n\nOriginal paragraph with enough text for a cursor.\n',
      readOnly: false,
      placeholder: 'Write',
      ariaLabel: 'Cross mode document',
      focusMode: false,
      typewriterMode: false,
      spellCheck: false,
      spellchecker: null,
      active: true,
      initialCursor: 42,
      labels,
      notify: () => undefined,
      resolveImageSource: async (source: string) => source,
      uploadImageSource: async (source: string) => source,
      copyImageSource: async () => undefined,
      onImageFiles: () => undefined,
      onChange: () => undefined
    };
    const { container, rerender } = render(<LivePreviewEditor {...props} />);
    await waitFor(() => expect(container.textContent).toContain('Original paragraph'));
    rerender(<LivePreviewEditor {...props} text={'# Alpha\n\nUndone text.\n'} active={false} />);
    rerender(<LivePreviewEditor {...props} text={'# Alpha\n\nUndone text.\n'} active={true} />);
    await waitFor(() => expect(container.textContent).toContain('Undone text'));
    expect(container.textContent).not.toContain('Original paragraph');
  });

  it('renders pasted Markdown text as formatted content', async () => {
    const onChange = vi.fn();
    const { container } = render(
      <LivePreviewEditor
        tabId="test-paste-markdown"
        text={''}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Paste document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        initialCursor={1}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={onChange}
      />
    );
    await waitFor(() => expect(container.querySelector('.inkstone-prosemirror')).not.toBeNull());
    const editor = container.querySelector('.inkstone-prosemirror')!;
    pasteClipboard(editor, '# Title\n\n**bold** and *italic*\n\n```js\nconst a = 1;\n```');
    await waitFor(() => expect(editor.querySelector('h1')?.textContent).toBe('Title'));
    expect(editor.querySelector('strong')?.textContent).toBe('bold');
    expect(editor.querySelector('em')?.textContent).toBe('italic');
    expect(editor.querySelector('.code-node')).not.toBeNull();
    expect(onChange).toHaveBeenCalled();
    expect(String(onChange.mock.calls.at(-1)?.[0])).toContain('# Title');
  });

  it('renders rich HTML pasted from the clipboard', async () => {
    const { container } = render(
      <LivePreviewEditor
        tabId="test-paste-html"
        text={''}
        readOnly={false}
        placeholder="Write"
        ariaLabel="HTML paste document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        initialCursor={1}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={() => undefined}
      />
    );
    await waitFor(() => expect(container.querySelector('.inkstone-prosemirror')).not.toBeNull());
    const editor = container.querySelector('.inkstone-prosemirror')!;
    pasteClipboard(editor, 'Title bold', '<h1>Title</h1><p><strong>bold</strong></p>');
    await waitFor(() => expect(editor.querySelector('h1')?.textContent).toBe('Title'));
    expect(editor.querySelector('strong')?.textContent).toBe('bold');
  });

  it('merges inline Markdown pasted into the current paragraph', async () => {
    const { container } = render(
      <LivePreviewEditor
        tabId="test-paste-inline"
        text={''}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Inline paste document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        initialCursor={1}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={() => undefined}
      />
    );
    await waitFor(() => expect(container.querySelector('.inkstone-prosemirror')).not.toBeNull());
    const editor = container.querySelector('.inkstone-prosemirror')!;
    pasteClipboard(editor, '**bold** and *italic*');
    await waitFor(() => expect(editor.querySelector('strong')?.textContent).toBe('bold'));
    expect(editor.querySelector('em')?.textContent).toBe('italic');
    expect(editor.querySelectorAll('p')).toHaveLength(1);
    expect(editor.querySelector('p')?.textContent).toBe('bold and italic');
  });

  it('moves out of a trailing code block into a new paragraph with ArrowDown', async () => {
    const ref = createRef<LivePreviewHandle>();
    const { container } = render(
      <LivePreviewEditor
        ref={ref}
        tabId="test-code-arrow-down"
        text={'```js\nconst a = 1;\nconst b = 2;\n```\n'}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Code exit document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={() => undefined}
      />
    );
    await waitFor(() => expect(container.querySelector('.cm-editor')).not.toBeNull());
    const codeView = CodeMirrorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!);
    expect(codeView).not.toBeNull();
    codeView!.dispatch({ selection: { anchor: codeView!.state.doc.length } });
    codeView!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
    await waitFor(() => expect(ref.current?.getSummary()?.blockType).toBe('paragraph'));
    expect(container.querySelector('.inkstone-prosemirror')?.lastElementChild?.tagName).toBe('P');
  });

  it('creates a paragraph when clicking below a trailing code block', async () => {
    const ref = createRef<LivePreviewHandle>();
    const { container } = render(
      <LivePreviewEditor
        ref={ref}
        tabId="test-code-click-below"
        text={'```js\nconst a = 1;\n```\n'}
        readOnly={false}
        placeholder="Write"
        ariaLabel="Code click document"
        focusMode={false}
        typewriterMode={false}
        spellCheck={false}
        spellchecker={null}
        active={true}
        labels={labels}
        notify={() => undefined}
        resolveImageSource={async (source) => source}
        uploadImageSource={async (source) => source}
        copyImageSource={async () => undefined}
        onImageFiles={() => undefined}
        onChange={() => undefined}
      />
    );
    await waitFor(() => expect(container.querySelector('.cm-editor')).not.toBeNull());
    const host = container.querySelector<HTMLElement>('.live-preview-host');
    expect(host).not.toBeNull();
    fireEvent.mouseDown(host!, { clientX: 24, clientY: 1200 });
    await waitFor(() => expect(ref.current?.getSummary()?.blockType).toBe('paragraph'));
    expect(container.querySelector('.inkstone-prosemirror')?.lastElementChild?.tagName).toBe('P');
  });

  it('refreshes focus decorations when focus mode changes', async () => {
    const props = {
      tabId: 'test-focus',
      text: '# Alpha\n\nSecond paragraph.\n',
      readOnly: false,
      placeholder: 'Write',
      ariaLabel: 'Focus document',
      typewriterMode: false,
      spellCheck: false,
      spellchecker: null,
      active: true,
      labels,
      notify: () => undefined,
      resolveImageSource: async (source: string) => source,
      uploadImageSource: async (source: string) => source,
      copyImageSource: async () => undefined,
      onImageFiles: () => undefined,
      onChange: () => undefined
    };
    const { container, rerender } = render(<LivePreviewEditor {...props} focusMode={false} />);
    await waitFor(() => expect(container.querySelector('.inkstone-prosemirror')).not.toBeNull());
    rerender(<LivePreviewEditor {...props} focusMode={true} />);
    await waitFor(() => expect(container.querySelector('.pm-focus-block')).not.toBeNull());
  });

});









