import { useEffect, useRef, useState } from 'react';
import { exportText, toDrawio, toExcalidrawClipboard, toExcalidrawFile, toMermaid } from '@ascii-ai/core';
import { APP_NAME } from '../brand';
import { copyPng, copyText, download, drawioUrl, exportSvg, mermaidLiveUrl, slugFilename, svgToPng } from '../lib/exports';
import type { DiagramOptions } from '../lib/options';
import type { DiagramState } from '../lib/useDiagram';
import { Icon, type IconName } from './Icon';
import { useToast } from './Toast';

export function ExportMenu({ state, options, ascii }: { state: DiagramState | null; options: DiagramOptions; ascii: string }) {
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(2);
  const [transparent, setTransparent] = useState(false);
  const toast = useToast();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const usable = !!state && !state.result.unsupported && state.result.ir.nodes.length > 0;
  const name = slugFilename(ascii);
  const svgOpts = (bg = true) => ({ style: options.style, theme: options.theme, icons: options.icons, background: bg, title: `${name} diagram` });
  const exOpts = { style: options.style, theme: options.theme, source: APP_NAME };

  const run = (label: string, fn: () => unknown | Promise<unknown>) => async () => {
    if (!state) return;
    try {
      await fn();
      toast(label);
    } catch (e) {
      toast(`Failed: ${(e as Error).message}`, 'error');
    }
  };

  const actions = state
    ? {
        svg: run('SVG downloaded', async () => download(`${name}.svg`, await exportSvg(state.layout, svgOpts()), 'image/svg+xml')),
        copySvg: run('SVG copied', async () => copyText(await exportSvg(state.layout, svgOpts()))),
        png: run('PNG downloaded', async () => download(`${name}@${scale}x.png`, await svgToPng(await exportSvg(state.layout, svgOpts(!transparent)), scale))),
        copyPng: run('PNG copied', () => copyPng(exportSvg(state.layout, svgOpts(!transparent)).then((s) => svgToPng(s, scale)))),
        excalidrawCopy: run('Copied. Paste into excalidraw.com with Ctrl/Cmd+V', () => copyText(toExcalidrawClipboard(state.layout, exOpts))),
        excalidrawFile: run('.excalidraw downloaded', () =>
          download(`${name}.excalidraw`, JSON.stringify(toExcalidrawFile(state.layout, exOpts), null, 2), 'application/json'),
        ),
        drawio: run('.drawio downloaded', () => download(`${name}.drawio`, toDrawio(state.layout, { title: name }), 'application/xml')),
        drawioOpen: run('Opened in diagrams.net', async () => window.open(await drawioUrl(toDrawio(state.layout, { title: name })), '_blank', 'noopener')),
        mermaid: run('Mermaid copied', () =>
          copyText(toMermaid(state.result.ir, { semantic: options.icons, ...(options.layout === 'auto' ? { direction: options.direction } : {}) })),
        ),
        mermaidOpen: run('Opened in Mermaid Live', async () =>
          window.open(await mermaidLiveUrl(toMermaid(state.result.ir, { semantic: options.icons })), '_blank', 'noopener'),
        ),
        json: run('IR JSON downloaded', () => download(`${name}.json`, exportText('json', state.result.ir, state.layout), 'application/json')),
      }
    : null;

  const item = (icon: IconName, label: string, hint: string, fn: (() => void) | undefined, testid: string) => (
    <button
      type="button"
      role="menuitem"
      className="menu-item"
      onClick={() => {
        setOpen(false);
        fn?.();
      }}
      data-testid={testid}
    >
      <Icon name={icon} size={15} className="menu-icon" />
      <span className="menu-label">{label}</span>
      <span className="menu-hint">{hint}</span>
    </button>
  );

  return (
    <div className="menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="primary"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!usable}
        onClick={() => setOpen((o) => !o)}
        data-testid="export-button"
      >
        <Icon name="download" size={15} />
        Export
        <Icon name="chevronDown" size={14} className="chevron" />
      </button>
      {open && actions && (
        <div className="menu-panel" role="menu" aria-label="Export">
          <div className="menu-section">Image</div>
          {item('download', 'Download SVG', 'vector', actions.svg, 'export-svg')}
          {item('copy', 'Copy SVG', 'markup', actions.copySvg, 'export-copy-svg')}
          <div className="menu-row" role="group" aria-label="PNG options">
            <span className="menu-row-label">PNG scale</span>
            {[1, 2, 4].map((s) => (
              <button key={s} type="button" aria-pressed={scale === s} onClick={() => setScale(s)} className="chip">
                {s}×
              </button>
            ))}
            <label className="check">
              <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> transparent
            </label>
          </div>
          {item('image', 'Download PNG', `${scale}×${transparent ? ', transparent' : ''}`, actions.png, 'export-png')}
          {item('copy', 'Copy PNG', 'to clipboard', actions.copyPng, 'export-copy-png')}
          <div className="menu-section">Editable</div>
          {item('shapes', 'Copy for Excalidraw', 'paste into excalidraw.com', actions.excalidrawCopy, 'export-excalidraw-copy')}
          {item('download', 'Download .excalidraw', 'file', actions.excalidrawFile, 'export-excalidraw')}
          {item('workflow', 'Download .drawio', 'draw.io / diagrams.net', actions.drawio, 'export-drawio')}
          {item('external', 'Open in diagrams.net', 'new tab', actions.drawioOpen, 'export-drawio-open')}
          {item('code', 'Copy Mermaid', 'GitHub, Notion', actions.mermaid, 'export-mermaid')}
          {item('external', 'Open in Mermaid Live', 'new tab', actions.mermaidOpen, 'export-mermaid-open')}
          <div className="menu-section">Data</div>
          {item('braces', 'Download IR (JSON)', 'nodes, edges, labels', actions.json, 'export-json')}
        </div>
      )}
    </div>
  );
}
