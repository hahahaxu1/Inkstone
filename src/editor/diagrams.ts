import DOMPurify from 'dompurify';

type MermaidApi = (typeof import('mermaid'))['default'];

let mermaidLoader: Promise<MermaidApi> | null = null;
let activeTheme: 'light' | 'dark' | null = null;
const diagramCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 48;

async function getMermaid(): Promise<MermaidApi> {
  if (!mermaidLoader) {
    mermaidLoader = (async () => {
      const module = await import('mermaid');
      const mermaid = module.default;
      const zenuml = (await import('@mermaid-js/mermaid-zenuml')).default;
      await mermaid.registerExternalDiagrams([zenuml], { lazyLoad: true });
      return mermaid;
    })().catch((error) => {
      mermaidLoader = null;
      throw error;
    });
  }
  return mermaidLoader;
}

async function configureMermaid(theme: 'light' | 'dark'): Promise<MermaidApi> {
  const mermaid = await getMermaid();
  if (activeTheme === theme) return mermaid;
  const dark = theme === 'dark';
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: 'base',
    fontFamily: '"Segoe UI Variable Text", "Microsoft YaHei UI", sans-serif',
    themeVariables: dark
      ? {
          background: '#242520',
          primaryColor: '#29342e',
          primaryTextColor: '#eae5da',
          primaryBorderColor: '#789183',
          secondaryColor: '#30312c',
          secondaryTextColor: '#eae5da',
          tertiaryColor: '#282923',
          lineColor: '#9db8a9',
          textColor: '#eae5da',
          mainBkg: '#29342e',
          nodeBorder: '#789183',
          clusterBkg: '#22231f',
          clusterBorder: '#4b5a51',
          edgeLabelBackground: '#242520'
        }
      : {
          background: '#fffdf8',
          primaryColor: '#edf2ee',
          primaryTextColor: '#23221f',
          primaryBorderColor: '#7c9688',
          secondaryColor: '#f2eee5',
          secondaryTextColor: '#23221f',
          tertiaryColor: '#f8f5ee',
          lineColor: '#586f63',
          textColor: '#23221f',
          mainBkg: '#edf2ee',
          nodeBorder: '#7c9688',
          clusterBkg: '#f8f5ee',
          clusterBorder: '#b9c5bd',
          edgeLabelBackground: '#fffdf8'
        },
    flowchart: { htmlLabels: true, curve: 'basis' },
    sequence: { mirrorActors: false, messageAlign: 'center' },
    gantt: { useWidth: 960 }
  });
  activeTheme = theme;
  return mermaid;
}

function trimCache(): void {
  while (diagramCache.size > MAX_CACHE_ENTRIES) {
    const first = diagramCache.keys().next().value as string | undefined;
    if (!first) break;
    diagramCache.delete(first);
  }
}

async function renderWithFlowchart(text: string, dark: boolean): Promise<string> {
  const module = await import('flowchart.js');
  const flowchart = module.default;
  const host = document.createElement('div');
  const parsed = flowchart.parse(text);
  if (!parsed) throw new Error('Unable to parse legacy flowchart');
  parsed.drawSVG(host, {
    'line-color': dark ? '#9db8a9' : '#586f63',
    'element-color': dark ? '#789183' : '#7c9688',
    'fill': dark ? '#29342e' : '#edf2ee',
    'font-color': dark ? '#eae5da' : '#23221f',
    'font-family': '"Segoe UI Variable Text", "Microsoft YaHei UI", sans-serif',
    'line-width': 1.4,
    'arrow-end': 'classic'
  });
  const svg = host.querySelector('svg');
  if (!svg) throw new Error('Unable to render legacy flowchart');
  return svg.outerHTML;
}

function convertLegacyFlowchart(text: string): string | null {
  const nodes = new Map<string, string>();
  const edges: string[] = [];
  const escape = (value: string) => value.replaceAll('"', '\\"').replace(/\r?\n/g, ' ');
  const declare = (id: string, type = 'operation', label = id) => {
    const value = escape(label || id);
    if (type === 'start' || type === 'end') return `${id}(["${value}"])`;
    if (type === 'condition') return `${id}{"${value}"}`;
    if (type === 'inputoutput') return `${id}[/"${value}"/]`;
    if (type === 'subroutine') return `${id}[["${value}"]]`;
    return `${id}["${value}"]`;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    const node = /^([A-Za-z0-9_]+)\s*=>\s*([A-Za-z]+)\s*:\s*(.*)$/.exec(line);
    if (node) {
      nodes.set(node[1], declare(node[1], node[2].toLowerCase(), node[3]));
      continue;
    }
    if (!line.includes('->')) continue;
    const parts = line.split(/\s*->\s*/).filter(Boolean);
    for (let index = 0; index < parts.length; index += 1) {
      const part = /^([A-Za-z0-9_]+)(?:\(([^)]+)\))?$/.exec(parts[index]);
      if (!part) continue;
      if (!nodes.has(part[1])) nodes.set(part[1], declare(part[1], 'operation', part[1]));
      if (index > 0) {
        const previous = /^([A-Za-z0-9_]+)(?:\(([^)]+)\))?$/.exec(parts[index - 1]);
        if (!previous) continue;
        const edgeLabel = previous[2] ? `|${escape(previous[2])}|` : '';
        edges.push(`${previous[1]} -->${edgeLabel} ${part[1]}`);
      }
    }
  }

  if (nodes.size === 0) return null;
  return ['flowchart TD', ...Array.from(nodes.values()).map((line) => `  ${line}`), ...edges.map((line) => `  ${line}`)].join('\n');
}

function normalizeMermaidSource(kind: string, text: string): string {
  if (kind === 'sequence' && !/^\s*sequenceDiagram\b/i.test(text)) return `sequenceDiagram\n${text}`;
  if (kind === 'zenuml' && !/^\s*zenuml\b/i.test(text)) return `zenuml\n${text}`;
  return text;
}

export async function renderDiagram(kind: string, text: string, theme: 'light' | 'dark'): Promise<string> {
  const cacheKey = `${theme}:${kind}:${text}`;
  const cached = diagramCache.get(cacheKey);
  if (cached) return cached;

  let svg: string;
  if (kind === 'flow' || kind === 'flowchart') {
    try {
      const legacySource = convertLegacyFlowchart(text);
      if (!legacySource) throw new Error('Not a legacy flowchart');
      const mermaid = await configureMermaid(theme);
      const result = await mermaid.render(`inkstone_flow_${crypto.randomUUID().replaceAll('-', '')}`, legacySource);
      svg = result.svg;
    } catch {
      svg = await renderWithFlowchart(text, theme === 'dark');
    }
  } else {
    const mermaid = await configureMermaid(theme);
    const source = normalizeMermaidSource(kind, text);
    const result = await mermaid.render(`inkstone_diagram_${crypto.randomUUID().replaceAll('-', '')}`, source);
    svg = result.svg;
  }

  const safeSvg = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['foreignObject'],
    ADD_ATTR: ['dominant-baseline', 'vector-effect', 'paint-order']
  });
  diagramCache.set(cacheKey, safeSvg);
  trimCache();
  return safeSvg;
}

export function clearDiagramCache(): void {
  diagramCache.clear();
  activeTheme = null;
}

