interface MathJaxApi {
  startup: { promise: Promise<void> };
  typesetPromise?: (elements: HTMLElement[]) => Promise<void>;
  typesetClear?: (elements: HTMLElement[]) => void;
  tex2svg?: (tex: string, options?: { display?: boolean }) => HTMLElement;
  tex2svgPromise?: (tex: string, options?: { display?: boolean }) => Promise<Element>;
}

declare global {
  interface Window {
    MathJax?: MathJaxApi;
  }
}

let mathJaxLoader: Promise<void> | null = null;

function loadScript(source: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-inkstone-mathjax]');
    if (existing?.dataset.loaded === 'true') {
      resolve();
      return;
    }
    const script = existing ?? document.createElement('script');
    script.dataset.inkstoneMathjax = 'true';
    script.async = true;
    script.src = source;
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true';
      resolve();
    }, { once: true });
    script.addEventListener('error', () => reject(new Error('MathJax failed to load')), { once: true });
    if (!existing) document.head.appendChild(script);
  });
}

export function ensureMathJax(): Promise<void> {
  if (mathJaxLoader) return mathJaxLoader;
  mathJaxLoader = (async () => {
    if (!window.MathJax) {
      window.MathJax = {
        loader: { load: ['[tex]/physics', '[tex]/boldsymbol', '[tex]/html'] },
        tex: {
          packages: { '[+]': ['physics', 'boldsymbol', 'html'] },
          macros: {
            RR: '{\\mathbb{R}}',
            NN: '{\\mathbb{N}}',
            ZZ: '{\\mathbb{Z}}'
          }
        },
        svg: { fontCache: 'local' },
        options: { enableMenu: false, enableExplorer: false },
        startup: { typeset: false }
      } as unknown as MathJaxApi;
      await loadScript(new URL('mathjax/tex-svg.js', document.baseURI).href);
    }
    await window.MathJax?.startup.promise;
  })().catch((error) => {
    mathJaxLoader = null;
    throw error;
  });
  return mathJaxLoader;
}

export async function typesetMath(element: HTMLElement, tex: string, display: boolean): Promise<void> {
  await ensureMathJax();
  if (window.MathJax?.tex2svg) {
    element.replaceChildren(window.MathJax.tex2svg(tex, { display }));
    return;
  }
  if (window.MathJax?.tex2svgPromise) {
    const rendered = await window.MathJax.tex2svgPromise(tex, { display });
    element.replaceChildren(rendered);
    return;
  }
  if (!window.MathJax?.typesetPromise) throw new Error('MathJax typesetter is unavailable');
  window.MathJax.typesetClear?.([element]);
  element.replaceChildren();
  element.textContent = display ? `\\[${tex}\\]` : `\\(${tex}\\)`;
  await window.MathJax.typesetPromise([element]);
}



