import { useEffect, useMemo, useState } from 'react';
import { translate, type MessageKey } from '../lib/i18n';
import { api } from '../lib/tauri';
import { useActiveTab, useAppStore } from '../store/appStore';
import { buildStandaloneHtml, exportDocumentStyles, sanitizedMarkdownHtml } from '../lib/exportDocument';
import { Icon } from './Icon';
import { SelectMenu } from './SelectMenu';

type ExportFormat =
  | 'html'
  | 'html-no-styles'
  | 'pdf-print'
  | 'pdf-pandoc'
  | 'png'
  | 'jpeg'
  | 'docx'
  | 'odt'
  | 'epub'
  | 'rtf'
  | 'latex'
  | 'mediawiki'
  | 'rst'
  | 'textile'
  | 'opml'
  | 'native'
  | 'gfm'
  | 'commonmark'
  | 'markdown-strict'
  | 'custom'
  | 'custom-command';

const pandocTargets = new Set<ExportFormat>([
  'docx', 'odt', 'epub', 'rtf', 'latex', 'mediawiki', 'rst', 'textile', 'opml', 'native', 'gfm', 'commonmark', 'markdown-strict', 'pdf-pandoc', 'custom'
]);

export function ExportDialog() {
  const open = useAppStore((state) => state.exportOpen);
  const setOpen = useAppStore((state) => state.setExportOpen);
  const settings = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const activeTab = useActiveTab();
  const notify = useAppStore((state) => state.notify);
  const [format, setFormat] = useState<ExportFormat>('html');
  const [busy, setBusy] = useState(false);
  const [pandoc, setPandoc] = useState<{ available: boolean; path: string; version: string; error: string | null } | null>(null);
  const [rawTarget, setRawTarget] = useState('markdown');
  const [extraArgs, setExtraArgs] = useState('');
  const [referenceDoc, setReferenceDoc] = useState('');
  const [pdfEngine, setPdfEngine] = useState('');
  const [outputPath, setOutputPath] = useState('');
  const [customProgram, setCustomProgram] = useState('');
  const [customArgs, setCustomArgs] = useState('');
  const [lastPath, setLastPath] = useState<string | null>(null);
  const [selectedPreset, setSelectedPreset] = useState('');
  const t = (key: MessageKey, variables?: Record<string, string | number>) => translate(settings.language, key, variables);
  const title = activeTab?.title || 'Inkstone';
  const bodyHtml = useMemo(() => sanitizedMarkdownHtml(activeTab?.text ?? ''), [activeTab?.text]);

  useEffect(() => {
    if (!open) return;
    setLastPath(null);
    const overrides = parseExportFrontMatter(activeTab?.text ?? '');
    if (overrides.format) setFormat(overrides.format);
    if (overrides.rawTarget) setRawTarget(overrides.rawTarget);
    if (overrides.extraArgs) setExtraArgs(overrides.extraArgs);
    if (overrides.referenceDoc) setReferenceDoc(overrides.referenceDoc);
    if (overrides.pdfEngine) setPdfEngine(overrides.pdfEngine);
    if (overrides.outputPath) setOutputPath(overrides.outputPath);
    setSelectedPreset('');
    void api.getPandocInfo(settings.pandocPath).then(setPandoc).catch((error) => setPandoc({
      available: false,
      path: '',
      version: '',
      error: error instanceof Error ? error.message : String(error)
    }));
  }, [activeTab?.text, open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) setOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [busy, open, setOpen]);

  if (!open) return null;

  const paperSizeOptions = [{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }, { value: 'legal', label: 'Legal' }, { value: 'a3', label: 'A3' }, { value: 'a5', label: 'A5' }];
  const exportFormatOptions = [
    { value: 'html' as ExportFormat, label: t('export.html') },
    { value: 'html-no-styles' as ExportFormat, label: t('export.htmlNoStyles') },
    { value: 'pdf-print' as ExportFormat, label: t('export.pdfPrint') },
    { value: 'pdf-pandoc' as ExportFormat, label: t('export.pdfPandoc') },
    { value: 'png' as ExportFormat, label: t('export.png') },
    { value: 'jpeg' as ExportFormat, label: t('export.jpeg') },
    { value: 'docx' as ExportFormat, label: t('export.docx'), group: 'Pandoc' },
    { value: 'odt' as ExportFormat, label: t('export.odt'), group: 'Pandoc' },
    { value: 'epub' as ExportFormat, label: t('export.epub'), group: 'Pandoc' },
    { value: 'rtf' as ExportFormat, label: t('export.rtf'), group: 'Pandoc' },
    { value: 'latex' as ExportFormat, label: t('export.latex'), group: 'Pandoc' },
    { value: 'mediawiki' as ExportFormat, label: t('export.mediawiki'), group: 'Pandoc' },
    { value: 'rst' as ExportFormat, label: t('export.rst'), group: 'Pandoc' },
    { value: 'textile' as ExportFormat, label: t('export.textile'), group: 'Pandoc' },
    { value: 'opml' as ExportFormat, label: t('export.opml'), group: 'Pandoc' },
    { value: 'native' as ExportFormat, label: t('export.native'), group: 'Pandoc' },
    { value: 'gfm' as ExportFormat, label: t('export.gfm'), group: 'Pandoc' },
    { value: 'commonmark' as ExportFormat, label: t('export.commonmark'), group: 'Pandoc' },
    { value: 'markdown-strict' as ExportFormat, label: t('export.markdownStrict'), group: 'Pandoc' },
    { value: 'custom' as ExportFormat, label: t('export.custom'), group: 'Pandoc' },
    { value: 'custom-command' as ExportFormat, label: t('export.customCommand') }
  ];
  const updatePaperSize = (paper: string) => {
    const sizes: Record<string, [number, number]> = { a4: [210, 297], letter: [216, 279], legal: [216, 356], a3: [297, 420], a5: [148, 210] };
    const [pageWidthMm, pageHeightMm] = sizes[paper] ?? sizes.a4;
    void updateSettings({ pdfLayout: { ...settings.pdfLayout, paperSize: paper, pageWidthMm, pageHeightMm } });
  };

  const run = async () => {
    if (!activeTab) return;
    setBusy(true);
    setLastPath(null);
    try {
      if (format === 'html' || format === 'html-no-styles') {
        const result = await api.exportHtml({
          title,
          bodyHtml,
          standalone: true,
          includeStyles: format === 'html',
          outputPath: outputPath.trim() || null
        });
        setLastPath(result.path);
        notify(t('export.completed', { path: result.path }));
      } else if (format === 'pdf-print') {
        const result = await api.exportPdf({ title, html: buildStandaloneHtml(title, bodyHtml, true), layout: settings.pdfLayout, outputPath: outputPath.trim() || null });
        setLastPath(result.path);
        notify(t('export.completed', { path: result.path }));
      } else if (format === 'png' || format === 'jpeg') {
        const host = document.createElement('div');
        host.className = 'inkstone-export export-capture-host';
host.style.width = `${Math.max(320, settings.imageExportWidth)}px`;
        host.style.background = '#f7f4ed';
        host.style.color = '#23221f';
        const style = document.createElement('style');
        style.textContent = exportDocumentStyles;
        host.appendChild(style);
        const content = document.createElement('div');
        content.className = 'inkstone-export-body';
        content.innerHTML = bodyHtml;
        host.appendChild(content);
        document.body.appendChild(host);
        try {
          await document.fonts.ready;
          const { toJpeg, toPng } = await import('html-to-image');
          const dataUrl = format === 'png'
            ? await toPng(host, { backgroundColor: '#f7f4ed', pixelRatio: 1, cacheBust: false })
            : await toJpeg(host, { backgroundColor: '#f7f4ed', pixelRatio: 1, quality: settings.imageExportQuality, cacheBust: false });
          const result = await api.exportImageData({ title, dataUrl, format });
          setLastPath(result.path);
          notify(t('export.completed', { path: result.path }));
        } finally {
          host.remove();
        }
      } else if (format === 'custom-command') {
        const program = customProgram.trim();
        const output = outputPath.trim();
        if (!program || !output) {
          notify(t('export.customCommandRequired'), 'error');
          return;
        }
        const args = parseExtraArguments(customArgs);
        if (!window.confirm(t('export.commandConfirm', { command: [program, ...args].join(' ') }))) return;
        const result = await api.runCustomExport({
          sourcePath: activeTab.path,
          markdown: activeTab.text,
          title,
          program,
          args,
          outputPath: output
        });
        setLastPath(result.path);
        notify(t('export.completed', { path: result.path }));
      } else if (pandocTargets.has(format)) {
        if (!pandoc?.available) {
          notify(pandoc?.error || t('export.pandocMissing'), 'error');
          return;
        }
        const args = parseExtraArguments(extraArgs);
        if (format === 'custom' || args.length > 0) {
          const commandSummary = `pandoc${args.length ? ` ${args.join(' ')}` : ''}`;
          if (!window.confirm(t('export.commandConfirm', { command: commandSummary }))) return;
        }
        const result = await api.exportWithPandoc({
          sourcePath: activeTab.path,
          markdown: activeTab.text,
          title,
          target: format === 'pdf-pandoc' ? 'pdf' : format,
          rawTarget: format === 'custom' ? rawTarget : null,
          extraArgs: args,
          pandocPath: pandoc.path || null,
          referenceDoc: referenceDoc.trim() || null,
          pdfEngine: pdfEngine.trim() || null,
          outputPath: outputPath.trim() || null
        });
        setLastPath(result.path);
        notify(t('export.completed', { path: result.path }));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) setOpen(false);
    }}>
      <section className="preferences-dialog export-dialog" role="dialog" aria-modal="true" aria-label={t('export.title')}>
        <header className="dialog-head">
          <div>
            <span className="eyebrow">EXPORT</span>
            <h2>{t('export.title')}</h2>
            <p>{title}</p>
          </div>
          <button className="icon-button" disabled={busy} onClick={() => setOpen(false)} aria-label={t('editor.cancel')}>
            <Icon name="close" size={15} />
          </button>
        </header>
        <div className="export-dialog-body">
          <div className="export-preset-row">
            <SelectMenu ariaLabel={t('export.presetDefaultName')} value={selectedPreset} options={[{value:'',label:t('export.noPreset')},...settings.exportPresets.map((preset) => ({value:preset.id,label:preset.name}))]} onChange={(id) => { setSelectedPreset(id); const preset = settings.exportPresets.find((item) => item.id === id); if (!preset) return; setFormat(preset.format as ExportFormat); setRawTarget(preset.rawTarget ?? 'markdown'); setExtraArgs(preset.extraArgs.join(' ')); setReferenceDoc(preset.referenceDoc ?? ''); setPdfEngine(preset.pdfEngine ?? ''); setOutputPath(preset.outputPath ?? ''); setCustomProgram(preset.customProgram ?? ''); setCustomArgs((preset.customArgs ?? []).join(' ')); }} />
            <button className="secondary-button" onClick={() => {
              const name = window.prompt(t('export.presetName'), `${t('export.presetDefaultName')} ${settings.exportPresets.length + 1}`);
              if (!name?.trim()) return;
              const preset = {
                id: globalThis.crypto?.randomUUID?.() ?? `preset-${Date.now()}`,
                name: name.trim(),
                format,
                rawTarget: format === 'custom' ? rawTarget : null,
                extraArgs: extraArgs.trim() ? extraArgs.trim().split(/\s+/) : [],
                referenceDoc: referenceDoc.trim() || null,
                pdfEngine: pdfEngine.trim() || null,
                outputPath: outputPath.trim() || null,
                includeStyles: format !== 'html-no-styles',
                customProgram: customProgram.trim() || null,
                customArgs: parseExtraArguments(customArgs)
              };
              setSelectedPreset(preset.id);
              void updateSettings({ exportPresets: [...settings.exportPresets, preset] });
            }}>{t('export.savePreset')}</button>
            {selectedPreset ? <button className="secondary-button" onClick={() => {
              void updateSettings({ exportPresets: settings.exportPresets.filter((preset) => preset.id !== selectedPreset) });
              setSelectedPreset('');
            }}>{t('export.deletePreset')}</button> : null}
          </div>
          <label className="field-label" htmlFor="export-format">{t('export.format')}</label>
          <SelectMenu id="export-format" ariaLabel={t('export.format')} value={format} options={exportFormatOptions} onChange={setFormat} />

          {format === 'pdf-print' ? (
            <div className="pdf-layout-controls">
              <label className="field-label export-field">
                <span>{t('export.paperSize')}</span>
                <SelectMenu ariaLabel={t('export.paperSize')} value={settings.pdfLayout.paperSize} options={paperSizeOptions} onChange={updatePaperSize} />
              </label>
              <label className="field-label export-field">
                <span>{t('export.margins')}</span>
                <input type="number" min={0} max={80} value={settings.pdfLayout.marginTopMm} onChange={(event) => {
                  const margin = Math.max(0, Math.min(80, Number(event.target.value) || 0));
                  void updateSettings({ pdfLayout: { ...settings.pdfLayout, marginTopMm: margin, marginBottomMm: margin, marginLeftMm: margin, marginRightMm: margin } });
                }} />
              </label>
              <label className="pdf-check"><input type="checkbox" checked={settings.pdfLayout.printBackground} onChange={(event) => void updateSettings({ pdfLayout: { ...settings.pdfLayout, printBackground: event.target.checked } })} /><span>{t('export.printBackground')}</span></label>
              <label className="pdf-check"><input type="checkbox" checked={settings.pdfLayout.headerFooter} onChange={(event) => void updateSettings({ pdfLayout: { ...settings.pdfLayout, headerFooter: event.target.checked } })} /><span>{t('export.headerFooter')}</span></label>
              {settings.pdfLayout.headerFooter ? (
                <>
                  <label className="field-label export-field">
                    <span>{t('export.headerTitle')}</span>
                    <input value={settings.pdfLayout.headerTitle} onChange={(event) => void updateSettings({ pdfLayout: { ...settings.pdfLayout, headerTitle: event.target.value } })} placeholder={title} />
                  </label>
                  <label className="field-label export-field">
                    <span>{t('export.footerText')}</span>
                    <input value={settings.pdfLayout.footerText} onChange={(event) => void updateSettings({ pdfLayout: { ...settings.pdfLayout, footerText: event.target.value } })} placeholder="Inkstone" />
                  </label>
                </>
              ) : null}
            </div>
          ) : null}
          {pandocTargets.has(format) ? (
            <div className={`export-pandoc-status ${pandoc?.available ? 'is-ready' : 'is-missing'}`}>
              <strong>{pandoc?.available ? t('export.pandocReady', { version: pandoc.version }) : t('export.pandocMissing')}</strong>
              {pandoc?.path ? <span>{pandoc.path}</span> : null}
              {pandoc?.error ? <small>{pandoc.error}</small> : null}
            </div>
          ) : null}

          {format === 'custom' ? (
            <label className="field-label export-field">
              <span>{t('export.customTarget')}</span>
              <input value={rawTarget} onChange={(event) => setRawTarget(event.target.value)} placeholder="markdown" />
            </label>
          ) : null}

          {format === 'custom-command' ? (
            <>
              <label className="field-label export-field">
                <span>{t('export.commandProgram')}</span>
                <input value={customProgram} onChange={(event) => setCustomProgram(event.target.value)} placeholder={t('export.commandProgramHint')} />
              </label>
              <label className="field-label export-field">
                <span>{t('export.commandArgs')}</span>
                <input value={customArgs} onChange={(event) => setCustomArgs(event.target.value)} placeholder="--input ${input} --output ${output}" />
              </label>
              <p className="pref-description">{t('export.commandVariables')}</p>
            </>
          ) : null}

          {format === 'pdf-print' ? (
            <div className="pdf-layout-controls">
              <label className="field-label export-field">
                <span>{t('export.paperSize')}</span>
                <SelectMenu ariaLabel={t('export.paperSize')} value={settings.pdfLayout.paperSize} options={paperSizeOptions} onChange={updatePaperSize} />
              </label>
              <label className="field-label export-field">
                <span>{t('export.margins')}</span>
                <input type="number" min={0} max={80} value={settings.pdfLayout.marginTopMm} onChange={(event) => {
                  const margin = Math.max(0, Math.min(80, Number(event.target.value) || 0));
                  void updateSettings({ pdfLayout: { ...settings.pdfLayout, marginTopMm: margin, marginBottomMm: margin, marginLeftMm: margin, marginRightMm: margin } });
                }} />
              </label>
              <label className="pdf-check"><input type="checkbox" checked={settings.pdfLayout.printBackground} onChange={(event) => void updateSettings({ pdfLayout: { ...settings.pdfLayout, printBackground: event.target.checked } })} /><span>{t('export.printBackground')}</span></label>
              <label className="pdf-check"><input type="checkbox" checked={settings.pdfLayout.headerFooter} onChange={(event) => void updateSettings({ pdfLayout: { ...settings.pdfLayout, headerFooter: event.target.checked } })} /><span>{t('export.headerFooter')}</span></label>
            </div>
          ) : null}
          {pandocTargets.has(format) ? (
            <>
              <label className="field-label export-field">
                <span>{t('export.extraArgs')}</span>
                <input value={extraArgs} onChange={(event) => setExtraArgs(event.target.value)} placeholder="--toc --number-sections" />
              </label>
              {['docx', 'odt', 'epub', 'latex'].includes(format) ? (
                <label className="field-label export-field">
                  <span>{t('export.referenceDoc')}</span>
                  <input value={referenceDoc} onChange={(event) => setReferenceDoc(event.target.value)} placeholder={t('export.optionalPath')} />
                </label>
              ) : null}
              {format === 'pdf-pandoc' ? (
                <label className="field-label export-field">
                  <span>{t('export.pdfEngine')}</span>
                  <input value={pdfEngine} onChange={(event) => setPdfEngine(event.target.value)} placeholder="xelatex" />
                </label>
              ) : null}
            </>
          ) : null}
          {format !== 'png' && format !== 'jpeg' ? (
            <label className="field-label export-field">
              <span>{t('export.outputPath')}</span>
              <input value={outputPath} onChange={(event) => setOutputPath(event.target.value)} placeholder={t('export.optionalPath')} />
            </label>
          ) : null}

          <div className="export-summary">
            <span>{t('export.sourceFormat')}</span>
            <strong>Markdown</strong>
            <span>{t('export.characterCount', { count: Array.from(activeTab?.text ?? '').length })}</span>
          </div>
          {lastPath ? <div className="export-result"><Icon name="check" size={14} /><span>{lastPath}</span></div> : null}
        </div>
        <footer className="dialog-actions export-actions">
          <button className="secondary-button" disabled={busy} onClick={() => setOpen(false)}>{t('editor.cancel')}</button>
          <button className="primary-button" disabled={busy || !activeTab} onClick={() => void run()}>
            {busy ? t('export.exporting') : t('export.run')}
          </button>
        </footer>
      </section>
    </div>
  );
}
function parseExtraArguments(value: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (const character of value) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }
    if (character === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (character === quote) quote = null;
      else current += character;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (/\s/.test(character)) {
      if (current) {
        args.push(current);
        current = '';
      }
      continue;
    }
    current += character;
  }
  if (escaped) current += '\\';
  if (current) args.push(current);
  return args;
}
interface ExportFrontMatterOverrides {
  format?: ExportFormat;
  rawTarget?: string;
  extraArgs?: string;
  referenceDoc?: string;
  pdfEngine?: string;
  outputPath?: string;
}

function parseExportFrontMatter(markdown: string): ExportFrontMatterOverrides {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  if (!match) return {};
  const values: Record<string, string> = {};
  let inExport = false;
  let currentList: string | null = null;
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, '');
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) {
      inExport = /^export\s*:\s*$/.test(line);
      continue;
    }
    if (!inExport) continue;
    const item = /^\s{2,}-\s+(.+)$/.exec(line);
    if (item && currentList) {
      values[currentList] = [values[currentList], item[1].trim()].filter(Boolean).join(' ');
      continue;
    }
    const field = /^\s{2,}([a-zA-Z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!field) continue;
    currentList = field[1].replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    values[currentList] = field[2].trim().replace(/^['"]|['"]$/g, '');
  }
  const formatAliases: Record<string, ExportFormat> = {
    html: 'html',
    pdf: values.pdfEngine ? 'pdf-pandoc' : 'pdf-print',
    docx: 'docx', odt: 'odt', rtf: 'rtf', epub: 'epub', latex: 'latex',
    mediawiki: 'mediawiki', rst: 'rst', textile: 'textile', opml: 'opml',
    native: 'native', gfm: 'gfm', commonmark: 'commonmark', markdown: 'markdown-strict',
    custom: 'custom'
  };
  const requestedFormat = (values.format ?? '').toLowerCase();
  return {
    format: formatAliases[requestedFormat],
    rawTarget: values.customTarget,
    extraArgs: values.extraArgs,
    referenceDoc: values.referenceDoc,
    pdfEngine: values.pdfEngine,
    outputPath: values.output
  };
}
