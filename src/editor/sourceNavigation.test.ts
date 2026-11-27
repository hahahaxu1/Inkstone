import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './markdown';
import { locateSourceBlock, sourceNavigationTarget, sourceOffsetAtDocumentPosition, sourceOffsetAtLineColumn } from './sourceNavigation';

describe('source navigation', () => {
  it('converts Rust-style one-based code point columns to UTF-16 source offsets', () => {
    expect(sourceOffsetAtLineColumn('first\n\u{1F600} needle\n', 2, 3)).toBe(9);
  });

  it('locates the source block containing an offset', () => {
    const source = '# Alpha\n\nFirst paragraph.\n\nSecond paragraph.\n';
    const parsed = parseMarkdown(source);
    const offset = source.indexOf('Second');
    const span = locateSourceBlock(source, parsed.blocks, offset);
    expect(span?.index).toBe(2);
    expect(parsed.blocks[span?.index ?? -1].node.textContent).toBe('Second paragraph.');
  });

  it('maps a paragraph match into a selectable ProseMirror range', () => {
    const source = '# Alpha\n\nA paragraph with quiet-stone inside.\n';
    const parsed = parseMarkdown(source);
    const offset = source.indexOf('quiet-stone');
    const target = sourceNavigationTarget(parsed.doc, source, parsed.blocks, offset, 'quiet-stone');
    expect(target).not.toBeNull();
    expect(parsed.doc.textBetween(target!.from, target!.to)).toBe('quiet-stone');
  });

  it('maps a list item match without relying on a heading', () => {
    const source = '- first item\n- second item with quiet-stone\n';
    const parsed = parseMarkdown(source);
    const offset = source.indexOf('quiet-stone');
    const target = sourceNavigationTarget(parsed.doc, source, parsed.blocks, offset, 'quiet-stone');
    expect(target).not.toBeNull();
    expect(parsed.doc.textBetween(target!.from, target!.to)).toBe('quiet-stone');
  });

  it('maps a ProseMirror cursor back to the original source offset', () => {
    const source = '# Alpha\n\nA paragraph with \\*quiet\\* stone.\n';
    const parsed = parseMarkdown(source);
    const blockIndex = 1;
    let blockStart = 0;
    for (let index = 0; index < blockIndex; index += 1) blockStart += parsed.doc.child(index).nodeSize;
    const relative = parsed.doc.child(blockIndex).textContent.indexOf('quiet');
    const docPosition = blockStart + 1 + relative;
    const sourcePosition = sourceOffsetAtDocumentPosition(parsed.doc, source, parsed.blocks, docPosition);
    expect(source.slice(sourcePosition, sourcePosition + 'quiet'.length)).toBe('quiet');
  });
});


