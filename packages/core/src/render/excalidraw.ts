import type { DiagramLayout, LayoutNode } from '../layout/types.js';
import { FONT_SIZE, LABEL_FONT_SIZE } from '../layout/types.js';
import { estimateTextWidth } from '../layout/measure.js';
import { colorsFor, palette, type RenderStyle, type Theme } from './theme.js';

export interface ExcalidrawOptions {
  style?: RenderStyle;
  theme?: Theme;
  /** Where the file says it came from. */
  source?: string;
}

/** A plain-object Excalidraw element (the subset of fields Excalidraw 0.18 stores). */
export type ExcalidrawElement = Record<string, unknown> & { id: string; type: string };

export interface ExcalidrawFile {
  type: 'excalidraw';
  version: 2;
  source: string;
  elements: ExcalidrawElement[];
  appState: { viewBackgroundColor: string; theme: Theme; gridSize: null };
  files: Record<string, never>;
}

const LINE_HEIGHT = 1.25;
const FONT_HAND = 5; // Excalifont
const FONT_SANS = 2; // Helvetica
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Fractional indices in Excalidraw's format: a0..az, then b00..bzz, then c000... */
function fractionalIndex(i: number): string {
  let digits = 1;
  let start = 0;
  let size = 62;
  while (i >= start + size) {
    start += size;
    digits++;
    size = 62 ** digits;
  }
  let k = i - start;
  let s = '';
  for (let d = 0; d < digits; d++) {
    s = BASE62[k % 62] + s;
    k = Math.floor(k / 62);
  }
  return String.fromCharCode('a'.charCodeAt(0) + digits - 1) + s;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 2 ** 31 || 1;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function toExcalidrawElements(layout: DiagramLayout, options: ExcalidrawOptions = {}): ExcalidrawElement[] {
  const style = options.style ?? 'sketch';
  const sketch = style === 'sketch';
  // Excalidraw renders dark mode with a filter, so elements always use light colors.
  const p = palette(sketch ? 'sketch' : 'clean', 'light');
  const fontFamily = sketch ? FONT_HAND : FONT_SANS;
  const elements: ExcalidrawElement[] = [];
  const updated = 1;

  const base = (id: string, type: string, x: number, y: number, width: number, height: number, extra: Record<string, unknown> = {}) => {
    const el: ExcalidrawElement = {
      id,
      type,
      x: r2(x),
      y: r2(y),
      width: r2(width),
      height: r2(height),
      angle: 0,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: sketch ? 'hachure' : 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: sketch ? 1 : 0,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: null,
      seed: hash(id),
      version: 1,
      versionNonce: hash(id + ':nonce'),
      isDeleted: false,
      boundElements: null,
      updated,
      link: null,
      locked: false,
      ...extra,
    };
    elements.push(el);
    return el;
  };

  const text = (id: string, value: string, cx: number, cy: number, fontSize: number, extra: Record<string, unknown> = {}) => {
    const lines = value.split('\n');
    const width = Math.max(1, ...lines.map((l) => estimateTextWidth(l, fontSize) * (sketch ? 1.12 : 1)));
    const height = lines.length * fontSize * LINE_HEIGHT;
    return base(id, 'text', cx - width / 2, cy - height / 2, width, height, {
      text: value,
      originalText: value,
      fontSize,
      fontFamily,
      textAlign: 'center',
      verticalAlign: 'middle',
      containerId: null,
      autoResize: true,
      lineHeight: LINE_HEIGHT,
      ...extra,
    });
  };

  const idOf = new Map<string, string>();
  const bound = new Map<string, { id: string; type: 'text' | 'arrow' }[]>();
  const bind = (owner: string, item: { id: string; type: 'text' | 'arrow' }) => bound.set(owner, [...(bound.get(owner) ?? []), item]);

  for (const g of [...layout.groups].sort((a, b) => a.depth - b.depth)) {
    const id = `group-${g.id}`;
    idOf.set(g.id, id);
    base(id, 'rectangle', g.x, g.y, g.width, g.height, {
      strokeColor: '#868e96',
      strokeStyle: 'dashed',
      strokeWidth: 1,
      roundness: { type: 3 },
    });
    if (g.label) {
      const w = estimateTextWidth(g.label, 16) * (sketch ? 1.12 : 1);
      text(`${id}-title`, g.label, g.x + 14 + w / 2, g.y + 16, 16, { textAlign: 'left', strokeColor: '#495057' });
    }
  }

  const shapeType = (n: LayoutNode) => (n.shape === 'cloud' || n.shape === 'actor' ? 'ellipse' : 'rectangle');
  for (const n of layout.nodes) {
    const id = `node-${n.id}`;
    idOf.set(n.id, id);
    const c = colorsFor(p, n.kind);
    base(id, shapeType(n), n.x, n.y, n.width, n.height, {
      backgroundColor: sketch ? (n.kind && p.kinds[n.kind] ? c.fill : 'transparent') : c.fill,
      strokeColor: sketch ? '#1e1e1e' : c.stroke === p.node.stroke ? '#475569' : c.accent,
      roundness: shapeType(n) === 'rectangle' && n.shape !== 'rect' ? { type: 3 } : shapeType(n) === 'rectangle' ? { type: 3 } : { type: 2 },
    });
    const label = text(`${id}-label`, n.label, n.x + n.width / 2, n.y + n.height / 2, FONT_SIZE + 2, { containerId: id });
    bind(id, { id: label.id, type: 'text' });
  }

  for (const e of layout.edges) {
    if (e.points.length < 2) continue;
    const id = `edge-${e.id}`;
    const [first] = e.points as [{ x: number; y: number }];
    const pts = e.points.map((q) => [r2(q.x - first.x), r2(q.y - first.y)]);
    const xs = pts.map((q) => q[0]!);
    const ys = pts.map((q) => q[1]!);
    const from = idOf.get(e.from);
    const to = idOf.get(e.to);
    base(id, 'arrow', first.x, first.y, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), {
      strokeStyle: e.style === 'dashed' ? 'dashed' : 'solid',
      strokeWidth: e.style === 'double' ? 4 : 2,
      strokeColor: sketch ? '#1e1e1e' : '#475569',
      points: pts,
      lastCommittedPoint: null,
      startBinding: from ? { elementId: from, focus: 0, gap: 1 } : null,
      endBinding: to ? { elementId: to, focus: 0, gap: 1 } : null,
      startArrowhead: e.arrowStart ? 'arrow' : null,
      endArrowhead: e.arrowEnd ? 'arrow' : null,
      elbowed: false,
    });
    if (from) bind(from, { id, type: 'arrow' });
    if (to) bind(to, { id, type: 'arrow' });
    if (e.label) {
      const at = e.labelAt ?? e.points[Math.floor(e.points.length / 2)]!;
      const label = text(`${id}-label`, e.label, at.x, at.y, LABEL_FONT_SIZE + 2, { containerId: id });
      bind(id, { id: label.id, type: 'text' });
    }
  }

  for (const t of layout.texts) {
    text(`text-${t.id}`, t.text, t.x + t.width / 2, t.y + t.height / 2, 14, { textAlign: 'left', strokeColor: '#495057' });
  }

  elements.forEach((el, i) => {
    el.index = fractionalIndex(i);
    const b = bound.get(el.id);
    if (b) el.boundElements = b;
  });
  return elements;
}

/** A `.excalidraw` file. */
export function toExcalidrawFile(layout: DiagramLayout, options: ExcalidrawOptions = {}): ExcalidrawFile {
  return {
    type: 'excalidraw',
    version: 2,
    source: options.source ?? 'ascii-ai',
    elements: toExcalidrawElements(layout, options),
    appState: { viewBackgroundColor: '#ffffff', theme: options.theme ?? 'light', gridSize: null },
    files: {},
  };
}

/** Clipboard text that excalidraw.com pastes as editable shapes. */
export function toExcalidrawClipboard(layout: DiagramLayout, options: ExcalidrawOptions = {}): string {
  return JSON.stringify({ type: 'excalidraw/clipboard', elements: toExcalidrawElements(layout, options), files: {} });
}
