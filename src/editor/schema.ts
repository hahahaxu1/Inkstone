import { Schema, type MarkSpec, type NodeSpec, type Node as PMNode } from 'prosemirror-model';
import { schema as basicSchema } from 'prosemirror-schema-basic';
import { addListNodes } from 'prosemirror-schema-list';
import { tableNodes } from 'prosemirror-tables';

function taskItemToDOM(node: PMNode) {
  const checked = node.attrs.checked as boolean | null;
  if (checked === null) return ['li', 0] as const;
  return ['li', { class: 'task-item', 'data-checked': String(checked) }, 0] as const;
}

let nodes = addListNodes(basicSchema.spec.nodes, 'paragraph block*', 'block');

nodes = nodes.update('list_item', {
  ...(nodes.get('list_item') as NodeSpec),
  attrs: { checked: { default: null } },
  toDOM: taskItemToDOM
} as NodeSpec);

const tableNodeSpecs = tableNodes({
  tableGroup: 'block',
  cellContent: 'block+',
  cellAttributes: {}
});

for (const [name, spec] of Object.entries(tableNodeSpecs)) {
  nodes = nodes.append({ [name]: spec as NodeSpec });
}

nodes = nodes.update('blockquote', {
  ...nodes.get('blockquote'),
  attrs: { alert: { default: null } },
  toDOM: (node) => ['blockquote', node.attrs.alert ? { 'data-alert': node.attrs.alert, class: `md-alert md-alert-${node.attrs.alert}` } : {}, 0]
} as NodeSpec);

nodes = nodes.update('code_block', {
  ...nodes.get('code_block'),
  attrs: { language: { default: '' } },
  toDOM: (node) => ['pre', { 'data-language': node.attrs.language || '', class: 'md-code-block' }, ['code', 0]]
} as NodeSpec);

for (const cellName of ['table_cell', 'table_header']) {
  const current = nodes.get(cellName) as NodeSpec;
  nodes = nodes.update(cellName, {
    ...current,
    attrs: { ...(current.attrs || {}), alignment: { default: null } },
    toDOM: (node) => {
      const attributes: Record<string, string | number> = {};
      if (Number(node.attrs.colspan) > 1) attributes.colspan = Number(node.attrs.colspan);
      if (Number(node.attrs.rowspan) > 1) attributes.rowspan = Number(node.attrs.rowspan);
      if (Array.isArray(node.attrs.colwidth)) attributes['data-colwidth'] = node.attrs.colwidth.join(',');
      if (node.attrs.alignment) attributes.style = `text-align: ${String(node.attrs.alignment)}`;
      return [cellName === 'table_header' ? 'th' : 'td', attributes, 0] as const;
    }
  } as NodeSpec);
}

nodes = nodes.append({
  math_block: {
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    attrs: { text: { default: '' } },
    parseDOM: [{ tag: 'div[data-math-block]', getAttrs: (dom) => ({ text: (dom as HTMLElement).dataset.text ?? '' }) }],
    toDOM: (node) => ['div', { 'data-math-block': 'true', 'data-text': node.attrs.text }, node.attrs.text],
    defining: true
  } as NodeSpec,
  math_inline: {
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    attrs: { text: { default: '' } },
    parseDOM: [{ tag: 'span[data-math-inline]', getAttrs: (dom) => ({ text: (dom as HTMLElement).dataset.text ?? '' }) }],
    toDOM: (node) => ['span', { 'data-math-inline': 'true', 'data-text': node.attrs.text }, node.attrs.text],
    defining: true
  } as NodeSpec,
  diagram_block: {
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    attrs: { kind: { default: 'mermaid' }, text: { default: '' } },
    parseDOM: [{ tag: 'div[data-diagram-block]', getAttrs: (dom) => {
      const element = dom as HTMLElement;
      return { kind: element.dataset.kind || 'mermaid', text: element.dataset.text || '' };
    }}],
    toDOM: (node) => ['div', { 'data-diagram-block': 'true', 'data-kind': node.attrs.kind, 'data-text': node.attrs.text }, node.attrs.text],
    defining: true
  } as NodeSpec,
  front_matter: {
    group: 'block',
    atom: true,
    selectable: true,
    attrs: { text: { default: '' } },
    parseDOM: [{ tag: 'pre[data-front-matter]', getAttrs: (dom) => ({ text: dom.textContent ?? '' }) }],
    toDOM: (node) => ['pre', { 'data-front-matter': 'true' }, node.attrs.text],
    defining: true
  } as NodeSpec,
  html_block: {
    group: 'block',
    atom: true,
    selectable: true,
    attrs: { html: { default: '' } },
    parseDOM: [{ tag: 'div[data-html-block]', getAttrs: (dom) => ({ html: (dom as HTMLElement).dataset.html ?? '' }) }],
    toDOM: (node) => ['div', { 'data-html-block': 'true', 'data-html': node.attrs.html }, node.attrs.html],
    defining: true
  } as NodeSpec,
  toc_block: {
    group: 'block',
    atom: true,
    selectable: true,
    parseDOM: [{ tag: 'div[data-toc-block]' }],
    toDOM: () => ['div', { 'data-toc-block': 'true' }, '目录'],
    defining: true
  } as NodeSpec,
  link_reference: {
    group: 'block',
    atom: true,
    selectable: true,
    attrs: { label: { default: '' }, href: { default: '' }, title: { default: '' } },
    parseDOM: [{ tag: 'div[data-link-reference]' }],
    toDOM: (node) => ['div', { 'data-link-reference': 'true', 'data-label': node.attrs.label, 'data-href': node.attrs.href, 'data-title': node.attrs.title, class: 'link-reference-node' }, `${node.attrs.label}: ${node.attrs.href}`],
    defining: true
  } as NodeSpec,
  footnote_definition: {
    group: 'block',
    atom: true,
    selectable: true,
    attrs: { label: { default: '' }, text: { default: '' } },
    parseDOM: [{ tag: 'div[data-footnote-definition]' }],
    toDOM: (node) => ['div', { 'data-footnote-definition': 'true', 'data-label': node.attrs.label, class: 'footnote-definition-node' }, node.attrs.text],
    defining: true
  } as NodeSpec,
  footnote_reference: {
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    attrs: { label: { default: '' } },
    parseDOM: [{ tag: 'sup[data-footnote-reference]', getAttrs: (dom) => ({ label: (dom as HTMLElement).dataset.label || '' }) }],
    toDOM: (node) => ['sup', { 'data-footnote-reference': 'true', 'data-label': node.attrs.label, class: 'footnote-reference-node' }, `[${node.attrs.label}]`],
    defining: true
  } as NodeSpec,
  html_inline: {
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    attrs: { html: { default: '' } },
    parseDOM: [{ tag: 'span[data-html-inline]' }],
    toDOM: (node) => ['span', { 'data-html-inline': 'true', 'data-html': node.attrs.html }, node.attrs.html],
    defining: true
  } as NodeSpec
});

nodes = nodes.update('image', {
  ...nodes.get('image'),
  attrs: {
    src: {},
    alt: { default: null },
    title: { default: null },
    width: { default: null }
  },
  toDOM: (node) => {
    const attrs: Record<string, string> = {
      src: node.attrs.src as string,
      alt: (node.attrs.alt as string | null) ?? ''
    };
    if (node.attrs.title) attrs.title = node.attrs.title as string;
    if (node.attrs.width) attrs.width = String(node.attrs.width);
    return ['img', attrs];
  }
} as NodeSpec);

const marks: Record<string, MarkSpec> = {};
for (const name of ['link', 'em', 'strong', 'code']) {
  const spec = basicSchema.spec.marks.get(name);
  if (spec) marks[name] = spec;
}

Object.assign(marks, {
  strike: {
    parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }, { style: 'text-decoration=line-through' }],
    toDOM: () => ['s', 0]
  },
  underline: {
    parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
    toDOM: () => ['u', 0]
  },
  highlight: {
    parseDOM: [{ tag: 'mark' }, { style: 'background-color!=transparent' }],
    toDOM: () => ['mark', { class: 'md-highlight' }, 0]
  },
  subscript: {
    parseDOM: [{ tag: 'sub' }],
    toDOM: () => ['sub', 0]
  },
  superscript: {
    parseDOM: [{ tag: 'sup' }],
    toDOM: () => ['sup', 0]
  }
});

export const inkstoneSchema = new Schema({ nodes, marks });

export const nodeTypes = inkstoneSchema.nodes;
export const markTypes = inkstoneSchema.marks;

export function emptyDocument(): PMNode {
  return nodeTypes.doc.create(null, [nodeTypes.paragraph.create()]);
}

export function plainTextFromDoc(doc: PMNode): string {
  return doc.textBetween(0, doc.content.size, '\n', '\n');
}








