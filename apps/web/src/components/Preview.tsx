import { useState, type ReactNode } from 'react';
import type { DiagramState } from '../lib/useDiagram';
import { Icon, type IconName } from './Icon';

function confidenceLabel(c: number): { text: string; tone: 'good' | 'ok' | 'low' } {
  if (c >= 0.9) return { text: 'High confidence', tone: 'good' };
  if (c >= 0.6) return { text: 'Medium confidence', tone: 'ok' };
  return { text: 'Low confidence', tone: 'low' };
}

function Shell({ tools, children }: { tools?: ReactNode; children: ReactNode }) {
  return (
    <div className="preview">
      <div className="pane-header">
        <span className="pane-title">
          <Icon name="eye" size={14} />
          Preview
        </span>
        {tools}
      </div>
      {children}
    </div>
  );
}

function Empty({ icon, children, ...rest }: { icon: IconName; children: ReactNode } & Record<string, unknown>) {
  return (
    <div className="preview-empty" {...rest}>
      <span className="empty-icon">
        <Icon name={icon} size={20} />
      </span>
      {children}
    </div>
  );
}

export function Preview({ state, empty, background }: { state: DiagramState | null; empty: boolean; background: string }) {
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [showWarnings, setShowWarnings] = useState(false);

  if (empty) {
    return (
      <Shell>
        <Empty icon="file">
          <p>Paste an ASCII diagram on the left, or pick an example.</p>
        </Empty>
      </Shell>
    );
  }
  if (!state)
    return (
      <Shell>
        <div className="preview-empty" aria-busy="true">
          <span className="spinner" aria-hidden="true" />
          Laying out…
        </div>
      </Shell>
    );

  const { result, svg, ms } = state;
  const ir = result.ir;
  if (result.unsupported) {
    return (
      <Shell>
        <Empty icon="info" role="status" data-testid="unsupported">
          <h3>Not supported yet</h3>
          <p>{result.unsupported.message}</p>
          <p>
            <a href="/guide/#not-supported">What works today</a>
          </p>
        </Empty>
      </Shell>
    );
  }
  if (ir.nodes.length === 0) {
    return (
      <Shell>
        <Empty icon="alert" role="status">
          <h3>No diagram found</h3>
          <p>
            The parser looks for <code>[Boxes]</code> or drawn rectangles joined by lines such as <code>──&gt;</code>.{' '}
            <a href="/guide/">See the syntax guide</a>.
          </p>
        </Empty>
      </Shell>
    );
  }

  const conf = confidenceLabel(ir.confidence);
  const labels = ir.edges.filter((e) => e.label).length;
  const zoomTools = (
    <div className="zoom-controls" role="group" aria-label="Zoom">
      <button type="button" onClick={() => setZoom((z) => Math.max(0.25, (z === 'fit' ? 1 : z) / 1.25))} aria-label="Zoom out">
        <Icon name="minus" size={14} />
      </button>
      <button type="button" className="zoom-fit" onClick={() => setZoom('fit')} aria-pressed={zoom === 'fit'}>
        {zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`}
      </button>
      <button type="button" onClick={() => setZoom((z) => Math.min(4, (z === 'fit' ? 1 : z) * 1.25))} aria-label="Zoom in">
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
  return (
    <Shell tools={zoomTools}>
      <div className="preview-stage">
        <div className="preview-scroll" style={{ background }}>
          <div
            className={`preview-canvas ${zoom === 'fit' ? 'fit' : ''}`}
            data-testid="preview"
            style={zoom === 'fit' ? undefined : { width: `${state.layout.width * zoom}px` }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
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
      <div className="status-bar">
        <span data-testid="stats">
          {ir.nodes.length} nodes · {ir.edges.length} edges · {labels} labels
          {ir.groups.length ? ` · ${ir.groups.length} groups` : ''}
        </span>
        <span className={`badge badge-${conf.tone}`} title={`Parser confidence ${Math.round(ir.confidence * 100)}%`}>
          {conf.text}
        </span>
        {ir.warnings.length > 0 && (
          <button type="button" className="link-button" aria-expanded={showWarnings} onClick={() => setShowWarnings((s) => !s)}>
            <Icon name="alert" size={13} />
            {ir.warnings.length} {ir.warnings.length === 1 ? 'note' : 'notes'}
          </button>
        )}
        <span className="muted status-ms">{ms.toFixed(0)} ms</span>
      </div>
    </Shell>
  );
}
