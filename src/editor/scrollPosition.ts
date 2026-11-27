import type { EditorView as ProseMirrorView } from 'prosemirror-view';
import type { EditorView as CodeMirrorView } from '@codemirror/view';

export function scrollProseMirrorPositionToRatio(
  view: ProseMirrorView,
  position: number,
  ratio = 0.3
): void {
  window.requestAnimationFrame(() => {
    const scroller = view.dom.closest('.editor-scroll') as HTMLElement | null;
    if (!scroller) return;
    const safePosition = Math.max(0, Math.min(position, view.state.doc.content.size));
    const domAt = view.domAtPos(safePosition);
    let blockElement = domAt.node.nodeType === Node.ELEMENT_NODE
      ? domAt.node as HTMLElement
      : domAt.node.parentElement;
    while (blockElement?.parentElement && blockElement.parentElement !== view.dom) {
      blockElement = blockElement.parentElement;
    }
    if (blockElement?.parentElement !== view.dom) blockElement = null;
    const targetTop = blockElement?.getBoundingClientRect().top ?? view.coordsAtPos(safePosition)?.top;
    if (targetTop === undefined) return;
    const rect = scroller.getBoundingClientRect();
    const anchor = rect.top + scroller.clientHeight * ratio;
    scroller.scrollTop += targetTop - anchor;
  });
}

export function scrollCodeMirrorPositionToRatio(
  view: CodeMirrorView,
  position: number,
  ratio = 0.3
): void {
  window.requestAnimationFrame(() => {
    const coords = view.coordsAtPos(position);
    if (!coords) return;
    const outerScroller = view.dom.closest<HTMLElement>('.editor-scroll');
    const scroller = outerScroller && outerScroller.scrollHeight > outerScroller.clientHeight + 1
      ? outerScroller
      : view.scrollDOM;
    const rect = scroller.getBoundingClientRect();
    const anchor = rect.top + scroller.clientHeight * ratio;
    scroller.scrollTop += coords.top - anchor;
  });
}
