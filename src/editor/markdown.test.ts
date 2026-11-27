import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMarkdown, serializeMarkdown, serializeMarkdownMinimal } from './markdown';
import { inkstoneSchema } from './schema';

const sample = `---
title: G2 Parser
---

# Heading

Paragraph with **bold**, *italic*, ~~strike~~, ==highlight==, H~2~O and X^2^.

> [!NOTE]
> Alert body.

- [x] Complete task
- [ ] Open task

| Column A | Column B |
| :--- | ---: |
| one | two |

Inline math $a^2 + b^2 = c^2$.

$$
\\int_0^1 x^2 dx
$$

\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

[^note]: Footnote body.
`;

const comprehensive = readFileSync(resolve(process.cwd(), 'tests/fixtures/markdown/comprehensive.md'), 'utf8');

describe('markdown parser and serializer', () => {
  it('round-trips the comprehensive Markdown fixture', () => {
    const parsed = parseMarkdown(comprehensive);
    const names = Array.from({ length: parsed.doc.childCount }, (_, index) => parsed.doc.child(index).type.name);
    expect(names).toContain('front_matter');
    expect(names).toContain('table');
    expect(names).toContain('html_block');
    expect(names).toContain('diagram_block');
    expect(names).toContain('toc_block');
    expect(names).toContain('link_reference');
    const output = serializeMarkdown(parsed.doc);
    expect(output).toContain('[inline link](https://example.com');
    expect(output).toContain('```python');
    expect(output).toContain('| Layer | Purpose | Spacing |');
    expect(output).toContain('[^quiet]:');
    expect(output).toContain('[ref]: https://example.com/reference');
  });
  it('parses all core node families', () => {
    const parsed = parseMarkdown(sample);
    const names = Array.from({ length: parsed.doc.childCount }, (_, index) => parsed.doc.child(index).type.name);
    expect(names).toContain('front_matter');
    expect(names).toContain('heading');
    expect(names).toContain('blockquote');
    expect(names).toContain('bullet_list');
    expect(names).toContain('table');
    expect(names).toContain('math_block');
    expect(names).toContain('diagram_block');
    expect(names).toContain('footnote_definition');
  });

  it('marks task list state and serializes it', () => {
    const parsed = parseMarkdown(sample);
    const list = Array.from({ length: parsed.doc.childCount }, (_, index) => parsed.doc.child(index))
      .find((node) => node.type.name === 'bullet_list');
    expect(list?.child(0).attrs.checked).toBe(true);
    expect(list?.child(1).attrs.checked).toBe(false);
    const output = serializeMarkdown(parsed.doc);
    expect(output).toContain('[x] Complete task');
    expect(output).toContain('[ ] Open task');
  });

  it('serializes a table and diagrams', () => {
    const output = serializeMarkdown(parseMarkdown(sample).doc);
    expect(output).toContain('| Column A | Column B |');
    expect(output).toContain('```mermaid');
    expect(output).toContain('\$\$');
  });

  it('preserves untouched irregular source blocks', () => {
    const source = '# Kept\n\n- item   1\n- item   2\n\nChanged block.\n';
    const parsed = parseMarkdown(source);
    const changed = parsed.doc.child(2);
    const replacement = inkstoneSchema.nodes.paragraph.create(null, inkstoneSchema.text('Changed block.'));
    const children = Array.from({ length: parsed.doc.childCount }, (_, index) => index === 2 ? replacement : parsed.doc.child(index));
    const transactionDocument = inkstoneSchema.nodes.doc.create(null, children);
    const output = serializeMarkdownMinimal(transactionDocument, parsed.blocks);
    expect(output).toContain('- item   1\n- item   2');
    expect(output).toContain('Changed block.');
    expect(changed.type.name).toBe('paragraph');
  });
});








describe('CJK quoted emphasis', () => {
  it('parses strong emphasis around quotes after CJK text', () => {
    const parsed = parseMarkdown('这是一份关于**“像素风 3D 树叶”**的文档。');
    expect(parsed.doc.textContent).toBe('这是一份关于“像素风 3D 树叶”的文档。');
    let strong = false;
    parsed.doc.descendants((node) => {
      if (node.isText && node.marks.some((mark) => mark.type.name === 'strong')) strong = true;
      return true;
    });
    expect(strong).toBe(true);
  });

  it('does not pair strong emphasis delimiters with multiplication inside inline code', () => {
    const source = '当树叶状态切换，或在空中受到剧烈阵风时，角速度不会瞬间突变，而是通过**指数平滑**（`1 - Math.exp(-dt * k)`）向目标角速度缓入缓出，视觉上更加柔和。';
    const parsed = parseMarkdown(source);
    const strongTexts: string[] = [];
    const codeTexts: string[] = [];
    parsed.doc.descendants((node) => {
      if (!node.isText) return true;
      if (node.marks.some((mark) => mark.type.name === 'strong')) strongTexts.push(node.text ?? '');
      if (node.marks.some((mark) => mark.type.name === 'code')) codeTexts.push(node.text ?? '');
      return true;
    });
    expect(parsed.doc.textContent).toBe('当树叶状态切换，或在空中受到剧烈阵风时，角速度不会瞬间突变，而是通过指数平滑（1 - Math.exp(-dt * k)）向目标角速度缓入缓出，视觉上更加柔和。');
    expect(strongTexts).toContain('指数平滑');
    expect(codeTexts).toContain('1 - Math.exp(-dt * k)');
    expect(parsed.doc.textContent).not.toContain('</em>');
    expect(parsed.doc.textContent).not.toContain('**');
    const output = serializeMarkdown(parsed.doc);
    expect(output).toContain('**指数平滑**');
    expect(output).toContain('`1 - Math.exp(-dt * k)`');
  });

  it('leaves quoted emphasis markers inside inline code untouched', () => {
    const source = '`*“代码”*` 与 `**“代码”**`，然后**“正文”**。';
    const parsed = parseMarkdown(source);
    const strongTexts: string[] = [];
    const codeTexts: string[] = [];
    parsed.doc.descendants((node) => {
      if (!node.isText) return true;
      if (node.marks.some((mark) => mark.type.name === 'strong')) strongTexts.push(node.text ?? '');
      if (node.marks.some((mark) => mark.type.name === 'code')) codeTexts.push(node.text ?? '');
      return true;
    });
    expect(codeTexts).toEqual(['*“代码”*', '**“代码”**']);
    expect(strongTexts).toContain('“正文”');
    expect(parsed.doc.textContent).toBe('*“代码”* 与 **“代码”**，然后“正文”。');
  });

  it('keeps escaped quoted emphasis literal', () => {
    const parsed = parseMarkdown('这是一份关于\\*\\*“像素风”\\*\\*的文档。');
    expect(parsed.doc.textContent).toBe('这是一份关于**“像素风”**的文档。');
  });
});
