import { useState } from 'react';
import type { DiagramState } from '../lib/useDiagram';

function confidenceLabel(c: number): { text: string; tone: 'good' | 'ok' | 'low' } {
  if (c >= 0.9) return { text: 'High confidence', tone: 'good' };
  if (c >= 0.6) return { text: 'Medium confidence', tone: 'ok' };
  return { text: 'Low confidence', tone: 'low' };
}

export function Preview({ state, empty, background }: { state: DiagramState | null; empty: boolean; background: string }) {
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [showWarnings, setShowWarnings] = useState(false);

  if (empty) {
    return (
      <div className="preview-empty">
        <p>Paste an ASCII diagram on the left, or pick an example.</p>
      </div>
    );
  }
  if (!state) return <div className="preview-empty" aria-busy="true">Laying out…</div>;

  const { result, svg, ms } = state;
  const ir = result.ir;
  if (result.unsupported) {
    return (
      <div className="preview-empty" role="status" data-testid="unsupported">
        <h3>Not supported yet</h3>
        <p>{result.unsupported.message}</p>
        <p>
          <a href="/guide/#not-supported">What works today</a>
        </p>
      </div>
    );
  }
  if (ir.nodes.length === 0) {
    return (
      <div className="preview-empty" role="status">
        <h3>No diagram found</h3>
        <p>
          The parser looks for <code>[Boxes]</code> or drawn rectangles joined by lines such as <code>──&gt;</code>.{' '}
          <a href="/guide/">See the syntax guide</a>.
        </p>
      </div>
    );
  }

  const conf = confidenceLabel(ir.confidence);
  const labels = ir.edges.filter((e) => e.label).length;
  return (
    <div className="preview">
      <div className="preview-scroll" style={{ background }}>
        <div
          className={`preview-canvas ${zoom === 'fit' ? 'fit' : ''}`}
          data-testid="preview"
          style={zoom === 'fit' ? undefined : { width: `${state.layout.width * zoom}px` }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
      <div className="zoom-controls" role="group" aria-label="Zoom">
        <button type="button" onClick={() => setZoom((z) => Math.max(0.25, (z === 'fit' ? 1 : z) / 1.25))} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={() => setZoom('fit')} aria-pressed={zoom === 'fit'}>
          Fit
        </button>
        <button type="button" onClick={() => setZoom((z) => Math.min(4, (z === 'fit' ? 1 : z) * 1.25))} aria-label="Zoom in">
          +
        </button>
      </div>
      <div className="status-bar">
        <span data-testid="stats">
          {ir.nodes.length} nodes · {ir.edges.length} edges · {labels} labels
          {ir.groups.length ? ` · ${ir.groups.length} groups` : ''}
        </span>
        <span className={`badge badge-${conf.tone}`} title={`Parser confidence ${Math.round(ir.confidence * 100)}%`}>
          {conf.text}
        </span>
        <span className="muted">{ms.toFixed(0)} ms</span>
        {ir.warnings.length > 0 && (
          <button type="button" className="link-button" aria-expanded={showWarnings} onClick={() => setShowWarnings((s) => !s)}>
            {ir.warnings.length} {ir.warnings.length === 1 ? 'note' : 'notes'}
          </button>
        )}
      </div>
      {showWarnings && (
        <ul className="warnings" data-testid="warnings">
          {ir.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
          <li className="muted">Underlined text in the editor shows exactly what was not understood; hover it for details.</li>
        </ul>
      )}
    </div>
  );
}
