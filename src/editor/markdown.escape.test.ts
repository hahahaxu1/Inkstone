import { describe, expect, it } from 'vitest';
import { parseMarkdown, renderMarkdownInline } from './markdown';

function countNodeType(documentNode: ReturnType<typeof parseMarkdown>['doc'], typeName: string): number {
  let count = 0;
  documentNode.descendants((node) => {
    if (node.type.name === typeName) count += 1;
    return true;
  });
  return count;
}

describe('Markdown backslash escapes', () => {
  it('prioritizes escaped punctuation when LaTeX delimiters are disabled', () => {
    const source = 'Escaped \\(alpha\\) and \\[beta\\] and \\*literal\\*.';
    const parsed = parseMarkdown(source, { latexMathDelimiters: false });
    expect(parsed.doc.textContent).toBe('Escaped (alpha) and [beta] and *literal*.');
    expect(countNodeType(parsed.doc, 'math_inline')).toBe(0);
    expect(countNodeType(parsed.doc, 'math_block')).toBe(0);
    expect(renderMarkdownInline('\\*literal\\*')).toContain('*literal*');
  });

  it('recognizes LaTeX delimiters only when explicitly enabled', () => {
    const source = '\\(a+b\\) and $c$';
    const disabled = parseMarkdown(source, { latexMathDelimiters: false });
    const enabled = parseMarkdown(source, { latexMathDelimiters: true });
    const byDefault = parseMarkdown(source);
    expect(countNodeType(disabled.doc, 'math_inline')).toBe(1);
    expect(countNodeType(enabled.doc, 'math_inline')).toBe(2);
    expect(countNodeType(byDefault.doc, 'math_inline')).toBe(2);
  });

  it('does not consume an unterminated display math block', () => {
    const parsed = parseMarkdown('\\[unterminated\n\nNext paragraph.\n', { latexMathDelimiters: true });
    expect(countNodeType(parsed.doc, 'math_block')).toBe(0);
    expect(parsed.doc.childCount).toBe(2);
    expect(parsed.doc.textContent).toContain('Next paragraph.');
  });
});
