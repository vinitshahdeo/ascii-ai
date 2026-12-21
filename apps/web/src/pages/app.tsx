import { StrictMode, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { toExcalidrawElements } from '@ascii-ai/core';
import { Editor } from '../components/Editor';
import { ExportMenu } from '../components/ExportMenu';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Preview } from '../components/Preview';
import { Segmented } from '../components/Segmented';
import { ToastProvider, useToast } from '../components/Toast';
import { EXAMPLES, GOLDEN } from '../lib/examples';
import { copyText } from '../lib/exports';
import { DEFAULT_OPTIONS, buildHash, readHash, shareUrl, type DiagramOptions } from '../lib/options';
import { usePageTheme } from '../lib/pageTheme';
import { useDiagram } from '../lib/useDiagram';
import { palette } from '@ascii-ai/core';
import '../styles/base.css';

const CanvasEditor = lazy(() => {
  // serve Excalidraw's fonts from this site instead of a CDN
  (window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = '/';
  return import('../components/CanvasEditor');
});

const STORAGE_KEY = 'last-ascii';

function initialState(pageTheme: 'light' | 'dark') {
  const defaults = { ...DEFAULT_OPTIONS, theme: pageTheme };
  const fromHash = readHash(location.hash, defaults);
  let ascii = fromHash.ascii;
  if (ascii === null) {
    try {
      ascii = localStorage.getItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  return { ascii: ascii ?? GOLDEN, options: fromHash.options };
}

function App() {
  const [pageTheme] = usePageTheme();
  const init = useMemo(() => initialState(pageTheme), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [ascii, setAscii] = useState(init.ascii);
  const [options, setOptions] = useState<DiagramOptions>(init.options);
  const [canvas, setCanvas] = useState<{ elements: ReturnType<typeof toExcalidrawElements> } | null>(null);
  const toast = useToast();
  const set = <K extends keyof DiagramOptions>(k: K, v: DiagramOptions[K]) => setOptions((o) => ({ ...o, [k]: v }));

  const state = useDiagram(ascii, options);

  // trees read best top-down with auto layout
  const lastHint = useRef<string | undefined>(undefined);
  useEffect(() => {
    const hint = state?.result.ir.meta?.layoutHint;
    if (hint === 'tree' && lastHint.current !== 'tree') setOptions((o) => ({ ...o, layout: 'auto', direction: 'TB' }));
    lastHint.current = hint;
  }, [state?.result.ir.meta?.layoutHint]);

  // keep the URL shareable and the text safe across reloads (both stay on this device)
  useEffect(() => {
    const t = setTimeout(() => {
      history.replaceState(null, '', buildHash(ascii, options));
      try {
        localStorage.setItem(STORAGE_KEY, ascii);
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [ascii, options]);

  // deep links from the extension can arrive while the page is open
  useEffect(() => {
    const onHash = () => {
      const h = readHash(location.hash, options);
      if (h.ascii !== null && h.ascii !== ascii) {
        setAscii(h.ascii);
        setOptions(h.options);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [ascii, options]);

  const openCanvas = () => {
    if (!state) return;
    setCanvas({ elements: toExcalidrawElements(state.layout, { style: options.style }) });
  };

  const bg = palette(options.style, options.theme).background;
  const lineCount = ascii ? ascii.split('\n').length : 0;

  return (
    <>
      <Header current="app" />
      <main className="app-main">
        <h1 className="sr-only">ASCII diagram editor</h1>
        <div className="toolbar" role="toolbar" aria-label="Diagram options">
          <label className="select">
            <span className="sr-only">Load an example</span>
            <Icon name="file" size={14} className="select-icon" />
            <select
              value=""
              onChange={(e) => {
                const ex = EXAMPLES.find((x) => x.id === e.target.value);
                if (ex) {
                  setAscii(ex.ascii);
                  setCanvas(null);
                }
              }}
              data-testid="examples"
            >
              <option value="">Examples…</option>
              {EXAMPLES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
          </label>
          <span className="toolbar-divider" aria-hidden="true" />
          <Segmented
            label="Style"
            value={options.style}
            onChange={(v) => set('style', v)}
            options={[
              { value: 'clean', label: 'Clean', title: 'Crisp, like Eraser or draw.io' },
              { value: 'sketch', label: 'Sketch', title: 'Hand-drawn, like Excalidraw' },
            ]}
          />
          <Segmented
            label="Diagram theme"
            value={options.theme}
            onChange={(v) => set('theme', v)}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
          <span className="toolbar-divider" aria-hidden="true" />
          <Segmented
            label="Layout"
            value={options.layout}
            onChange={(v) => set('layout', v)}
            options={[
              { value: 'faithful', label: 'Faithful', title: 'Keep the positions from the ASCII' },
              { value: 'auto', label: 'Auto', title: 'Re-arrange with a layered layout' },
            ]}
          />
          <Segmented
            label="Direction"
            value={options.direction}
            onChange={(v) => set('direction', v)}
            disabled={options.layout !== 'auto'}
            options={[
              { value: 'LR', label: '→', title: 'Left to right', ariaLabel: 'Left to right' },
              { value: 'TB', label: '↓', title: 'Top to bottom', ariaLabel: 'Top to bottom' },
            ]}
          />
          <span className="toolbar-divider" aria-hidden="true" />
          <label className="toggle" title="Semantic shapes and icons (database → cylinder, Redis → cache icon…)">
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={options.icons}
              onChange={(e) => set('icons', e.target.checked)}
              data-testid="icons-toggle"
            />
            Icons
          </label>
          <div className="toolbar-actions">
            <button
              type="button"
              className="ghost"
              onClick={async () => {
                await copyText(shareUrl(ascii, options));
                toast('Share link copied. The diagram lives in the link itself.');
              }}
            >
              <Icon name="link" size={15} />
              Share
            </button>
            {canvas ? (
              <button type="button" onClick={() => setCanvas(null)} data-testid="back-to-preview">
                <Icon name="arrowLeft" size={15} />
                Back to preview
              </button>
            ) : (
              <button type="button" onClick={openCanvas} disabled={!state || !state.result.ir.nodes.length} data-testid="edit-canvas">
                <Icon name="pencil" size={15} />
                Edit on canvas
              </button>
            )}
            <ExportMenu state={state} options={options} ascii={ascii} />
          </div>
        </div>
        <div className="split">
          <section className="pane editor-pane" aria-label="ASCII input">
            <div className="pane-header">
              <span className="pane-title">
                <Icon name="terminal" size={14} />
                ASCII
              </span>
              <span className="pane-meta">
                {lineCount} {lineCount === 1 ? 'line' : 'lines'} · paste or drop a .txt file
              </span>
            </div>
            <Editor value={ascii} onChange={setAscii} diagnostics={state?.result.diagnostics ?? []} label="ASCII diagram input" />
          </section>
          <section className="pane preview-pane" aria-label={canvas ? 'Canvas editor' : 'Diagram preview'}>
            {canvas ? (
              <div className="canvas-wrap">
                <div className="pane-header">
                  <span className="pane-title">
                    <Icon name="pencil" size={14} />
                    Canvas
                  </span>
                </div>
                <div className="banner" role="note">
                  <Icon name="info" size={14} />
                  <span>Editing a copy on the canvas. Changes to the text won’t update it; use “Back to preview” to start again from the text.</span>
                </div>
                <Suspense fallback={<div className="preview-empty">Loading the canvas editor…</div>}>
                  <CanvasEditor elements={canvas.elements} theme={options.theme} />
                </Suspense>
              </div>
            ) : (
              <Preview state={state} empty={!ascii.trim()} background={bg} />
            )}
          </section>
        </div>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
);
