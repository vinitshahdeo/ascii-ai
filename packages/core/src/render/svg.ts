import rough from 'roughjs';
import type { DiagramLayout, LayoutEdge, LayoutGroup, LayoutNode, Point } from '../layout/types.js';
import { FONT_SIZE, ICON_GAP, ICON_SIZE, LABEL_FONT_SIZE, LABEL_LINE_HEIGHT, LINE_HEIGHT } from '../layout/types.js';
import { estimateTextWidth } from '../layout/measure.js';
import { iconFor, iconSvg } from './icons.js';
import { colorsFor, palette, type Palette, type RenderStyle, type Theme } from './theme.js';

export interface SvgOptions {
  style?: RenderStyle;
  theme?: Theme;
  /** Draw Lucide icons for nodes with a known kind. */
  icons?: boolean;
  /** Fill the canvas with the theme background (turn off for a transparent PNG). */
  background?: boolean;
  /** Accessible title; the description lists every node and edge. */
  title?: string;
}

type RoughGen = ReturnType<typeof rough.generator>;
type Drawable = ReturnType<RoughGen['rectangle']>;

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => Math.round(v * 10) / 10;

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 2 ** 31 || 1;
}

function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h / 2);
  return `M${n(x + rr)} ${n(y)}H${n(x + w - rr)}A${rr} ${rr} 0 0 1 ${n(x + w)} ${n(y + rr)}V${n(y + h - rr)}A${rr} ${rr} 0 0 1 ${n(x + w - rr)} ${n(y + h)}H${n(x + rr)}A${rr} ${rr} 0 0 1 ${n(x)} ${n(y + h - rr)}V${n(y + rr)}A${rr} ${rr} 0 0 1 ${n(x + rr)} ${n(y)}Z`;
}

function cylinderRy(node: LayoutNode) {
  return Math.min(9, node.height * 0.14);
}

function cylinderPaths(x: number, y: number, w: number, h: number, ry: number): { body: string; rim: string } {
  const rx = w / 2;
  return {
    body: `M${n(x)} ${n(y + ry)}A${n(rx)} ${n(ry)} 0 0 1 ${n(x + w)} ${n(y + ry)}V${n(y + h - ry)}A${n(rx)} ${n(ry)} 0 0 1 ${n(x)} ${n(y + h - ry)}Z`,
    rim: `M${n(x)} ${n(y + ry)}A${n(rx)} ${n(ry)} 0 0 0 ${n(x + w)} ${n(y + ry)}`,
  };
}

function cloudPath(x: number, y: number, w: number, h: number): string {
  const p = (fx: number, fy: number) => `${n(x + fx * w)} ${n(y + fy * h)}`;
  return `M${p(0.25, 0.85)}C${p(0.02, 0.85)} ${p(0.0, 0.55)} ${p(0.16, 0.47)}C${p(0.1, 0.2)} ${p(0.4, 0.08)} ${p(0.5, 0.25)}C${p(0.6, 0.05)} ${p(0.9, 0.12)} ${p(0.84, 0.4)}C${p(1.02, 0.45)} ${p(1.0, 0.85)} ${p(0.76, 0.85)}Z`;
}

/** Where the label block goes inside a node, by shape. */
function labelArea(node: LayoutNode): { x: number; y: number; width: number; height: number } {
  if (node.shape === 'cylinder') {
    const ry = cylinderRy(node);
    return { x: node.x, y: node.y + ry * 2, width: node.width, height: node.height - ry * 2.5 };
  }
  if (node.shape === 'actor') return { x: node.x, y: node.y + 32, width: node.width, height: node.height - 34 };
  if (node.shape === 'queue') return { x: node.x, y: node.y, width: node.width - 20, height: node.height };
  if (node.shape === 'cloud') return { x: node.x, y: node.y + node.height * 0.18, width: node.width, height: node.height * 0.62 };
  return node;
}

function textBlock(
  text: string,
  cx: number,
  cy: number,
  size: number,
  lineHeight: number,
  color: string,
  weight: 'normal' | '500' | '600' = 'normal',
  anchor: 'middle' | 'start' = 'middle',
): string {
  const lines = text.split('\n');
  // baseline offset instead of dominant-baseline, which some SVG renderers ignore
  const top = cy - ((lines.length - 1) * lineHeight) / 2 + size * 0.35;
  const tspans = lines.map((l, i) => `<tspan x="${n(cx)}" y="${n(top + i * lineHeight)}">${esc(l) || ' '}</tspan>`).join('');
  return `<text font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${tspans}</text>`;
}

function arrowHead(tip: Point, from: Point, size: number): Point[] {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const back = { x: tip.x - ux * size, y: tip.y - uy * size };
  const half = size * 0.55;
  return [
    { x: back.x - uy * half, y: back.y + ux * half },
    tip,
    { x: back.x + uy * half, y: back.y - ux * half },
  ];
}

/** Orthogonal polyline with rounded corners. */
function roundedPolyline(points: Point[], radius: number): string {
  if (points.length < 2) return '';
  let d = `M${n(points[0]!.x)} ${n(points[0]!.y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const c = points[i + 1]!;
    const l1 = Math.hypot(b.x - a.x, b.y - a.y);
    const l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const p1 = { x: b.x - ((b.x - a.x) / l1) * r, y: b.y - ((b.y - a.y) / l1) * r };
    const p2 = { x: b.x + ((c.x - b.x) / l2) * r, y: b.y + ((c.y - b.y) / l2) * r };
    d += `L${n(p1.x)} ${n(p1.y)}Q${n(b.x)} ${n(b.y)} ${n(p2.x)} ${n(p2.y)}`;
  }
  const last = points[points.length - 1]!;
  return d + `L${n(last.x)} ${n(last.y)}`;
}

/** Pulls the ends of a polyline back so the line stops under the arrowhead, not through its tip. */
function trimEnds(points: Point[], start: number, end: number): Point[] {
  const pts = points.map((p) => ({ ...p }));
  const pull = (i: number, j: number, d: number) => {
    const a = pts[i]!;
    const b = pts[j]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= d + 1) return;
    a.x += ((b.x - a.x) / len) * d;
    a.y += ((b.y - a.y) / len) * d;
  };
  if (start && pts.length > 1) pull(0, 1, start);
  if (end && pts.length > 1) pull(pts.length - 1, pts.length - 2, end);
  return pts;
}

function describe(layout: DiagramLayout): string {
  const name = (id: string) => layout.nodes.find((x) => x.id === id)?.label ?? layout.groups.find((g) => g.id === id)?.label ?? id;
  const flat = (s: string) => s.replace(/\n/g, ' ');
  const parts = [
    `${layout.nodes.length} components: ${layout.nodes.map((x) => flat(x.label)).join(', ')}.`,
    ...layout.edges.map((e) => {
      const arrow = e.arrowStart && e.arrowEnd ? 'connects both ways with' : e.arrowEnd ? 'connects to' : 'is linked to';
      return `${flat(name(e.from))} ${arrow} ${flat(name(e.to))}${e.label ? ` (${flat(e.label)})` : ''}.`;
    }),
  ];
  return parts.join(' ');
}

class SvgBuilder {
  out: string[] = [];
  gen: RoughGen | null;
  constructor(
    readonly layout: DiagramLayout,
    readonly p: Palette,
    readonly opts: Required<Omit<SvgOptions, 'title'>> & { title: string },
  ) {
    this.gen = opts.style === 'sketch' ? rough.generator() : null;
  }

  rough(d: Drawable, extra = ''): string {
    return this.gen!
      .toPaths(d)
      .map(
        (p) =>
          `<path d="${p.d}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" fill="${p.fill ?? 'none'}"${extra && p.stroke !== 'none' ? ' ' + extra : ''}/>`,
      )
      .join('');
  }

  roughOpts(seedKey: string, extra: Record<string, unknown> = {}) {
    return { seed: hashSeed(seedKey), roughness: 1.1, bowing: 1, strokeWidth: 1.6, ...extra };
  }

  group(g: LayoutGroup) {
    const p = this.p;
    if (this.gen) {
      const d = this.gen.path(roundedRectPath(g.x, g.y, g.width, g.height, 10), this.roughOpts(g.id, { stroke: p.group.stroke, strokeWidth: 1.3 }));
      this.out.push(`<g class="group" data-id="${esc(g.id)}">${this.rough(d, 'stroke-dasharray="8 6"')}`);
    } else {
      this.out.push(
        `<g class="group" data-id="${esc(g.id)}"><rect x="${n(g.x)}" y="${n(g.y)}" width="${n(g.width)}" height="${n(g.height)}" rx="12" fill="${p.group.fill}" stroke="${p.group.stroke}" stroke-width="1.25" stroke-dasharray="6 4"/>`,
      );
    }
    if (g.label) this.out.push(textBlock(g.label, g.x + 14, g.y + 16, 13, 16, p.group.text, '600', 'start'));
    this.out.push('</g>');
  }

  node(node: LayoutNode) {
    const p = this.p;
    const c = colorsFor(p, node.kind);
    const { x, y, width: w, height: h } = node;
    const parts: string[] = [];
    if (this.gen) {
      const o = this.roughOpts(node.id, { stroke: c.stroke, fill: c.fill, fillStyle: 'hachure', hachureGap: 7, fillWeight: 0.6 });
      const g = this.gen;
      if (node.shape === 'cylinder') {
        const ry = cylinderRy(node);
        const { body, rim } = cylinderPaths(x, y, w, h, ry);
        parts.push(this.rough(g.path(body, o)), this.rough(g.path(rim, { ...o, fill: undefined })));
      } else if (node.shape === 'cloud') {
        parts.push(this.rough(g.path(cloudPath(x, y, w, h), o)));
      } else {
        parts.push(this.rough(g.path(roundedRectPath(x, y, w, h, node.shape === 'rect' ? 4 : 14), o)));
        if (node.shape === 'queue') {
          for (const k of [1, 2, 3]) parts.push(this.rough(g.line(x + w - k * 7, y + 6, x + w - k * 7, y + h - 6, { ...o, fill: undefined })));
        }
      }
    } else {
      const stroke = `stroke="${c.stroke}" stroke-width="1.5"`;
      if (node.shape === 'cylinder') {
        const ry = cylinderRy(node);
        const { body, rim } = cylinderPaths(x, y, w, h, ry);
        parts.push(`<path d="${body}" fill="${c.fill}" ${stroke}/>`, `<path d="${rim}" fill="none" ${stroke}/>`);
      } else if (node.shape === 'cloud') {
        parts.push(`<path d="${cloudPath(x, y, w, h)}" fill="${c.fill}" ${stroke}/>`);
      } else {
        const rx = node.shape === 'rounded' || node.shape === 'actor' ? 16 : 8;
        parts.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${rx}" fill="${c.fill}" ${stroke}/>`);
        if (node.shape === 'queue') {
          for (const k of [1, 2, 3])
            parts.push(`<line x1="${n(x + w - k * 7)}" y1="${n(y + 7)}" x2="${n(x + w - k * 7)}" y2="${n(y + h - 7)}" ${stroke}/>`);
        }
      }
    }
    if (node.shape === 'actor') {
      const cx = x + w / 2;
      const s = `stroke="${c.accent}" stroke-width="1.6" fill="none" stroke-linecap="round"`;
      parts.push(
        `<circle cx="${n(cx)}" cy="${n(y + 10)}" r="5" ${s}/>`,
        `<path d="M${n(cx)} ${n(y + 15)}V${n(y + 24)}M${n(cx - 7)} ${n(y + 18)}H${n(cx + 7)}M${n(cx)} ${n(y + 24)}L${n(cx - 5)} ${n(y + 31)}M${n(cx)} ${n(y + 24)}L${n(cx + 5)} ${n(y + 31)}" ${s}/>`,
      );
    }

    const area = labelArea(node);
    const icon = this.opts.icons && node.shape !== 'actor' ? iconFor(node.kind, node.label) : undefined;
    const lines = (node.label || '').split('\n');
    const textW = Math.max(0, ...lines.map((l) => estimateTextWidth(l, FONT_SIZE)));
    const cy = area.y + area.height / 2;
    if (icon) {
      const total = ICON_SIZE + ICON_GAP + textW;
      const left = area.x + (area.width - total) / 2;
      parts.push(iconSvg(icon, left, cy - ICON_SIZE / 2, ICON_SIZE, c.accent));
      parts.push(textBlock(node.label, left + ICON_SIZE + ICON_GAP + textW / 2, cy, FONT_SIZE, LINE_HEIGHT, this.p.text, '500'));
    } else {
      parts.push(textBlock(node.label, area.x + area.width / 2, cy, FONT_SIZE, LINE_HEIGHT, this.p.text, '500'));
    }
    this.out.push(`<g class="node" data-id="${esc(node.id)}">${parts.join('')}</g>`);
  }

  edge(e: LayoutEdge) {
    if (e.points.length < 2) return;
    const p = this.p;
    const color = p.edge;
    const head = 10;
    const pts = trimEnds(e.points, e.arrowStart ? head - 2 : 0, e.arrowEnd ? head - 2 : 0);
    const dash = e.style === 'dashed' ? ' stroke-dasharray="7 5"' : '';
    const parts: string[] = [];
    const first = e.points[0]!;
    const last = e.points[e.points.length - 1]!;
    if (this.gen) {
      const o = this.roughOpts(e.id, { stroke: color, strokeWidth: e.style === 'double' ? 2.6 : 1.6, roughness: 0.9 });
      parts.push(this.rough(this.gen.linearPath(pts.map((q) => [q.x, q.y] as [number, number]), o), dash.trim()));
      const heads: Point[][] = [];
      if (e.arrowEnd) heads.push(arrowHead(last, e.points[e.points.length - 2]!, head + 2));
      if (e.arrowStart) heads.push(arrowHead(first, e.points[1]!, head + 2));
      for (const [a, tip, b] of heads as [Point, Point, Point][]) {
        parts.push(this.rough(this.gen.linearPath([[a.x, a.y], [tip.x, tip.y], [b.x, b.y]], { ...o, seed: o.seed + 1 })));
      }
    } else {
      const d = roundedPolyline(pts, 8);
      if (e.style === 'double') {
        parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>`);
        parts.push(`<path d="${d}" fill="none" stroke="${p.background}" stroke-width="2" stroke-linejoin="round"/>`);
      } else {
        parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"${dash}/>`);
      }
      const tri = (q: Point[]) => `<path d="M${q.map((v) => `${n(v.x)} ${n(v.y)}`).join('L')}Z" fill="${color}" stroke="${color}" stroke-width="1" stroke-linejoin="round"/>`;
      if (e.arrowEnd) parts.push(tri(arrowHead(last, e.points[e.points.length - 2]!, head)));
      if (e.arrowStart) parts.push(tri(arrowHead(first, e.points[1]!, head)));
    }
    this.out.push(`<g class="edge" data-id="${esc(e.id)}" data-from="${esc(e.from)}" data-to="${esc(e.to)}">${parts.join('')}</g>`);
  }

  edgeLabel(e: LayoutEdge) {
    if (!e.label || !e.labelAt) return;
    const size = e.labelSize ?? { width: estimateTextWidth(e.label, LABEL_FONT_SIZE) + 12, height: LABEL_LINE_HEIGHT + 6 };
    const { x, y } = e.labelAt;
    this.out.push(
      `<g class="edge-label" data-edge="${esc(e.id)}"><rect x="${n(x - size.width / 2)}" y="${n(y - size.height / 2)}" width="${n(size.width)}" height="${n(size.height)}" rx="4" fill="${this.p.background}" fill-opacity="0.92"/>${textBlock(e.label, x, y, LABEL_FONT_SIZE, LABEL_LINE_HEIGHT, this.p.muted)}</g>`,
    );
  }

  build(): string {
    const { layout, p, opts } = this;
    const W = Math.ceil(layout.width);
    const H = Math.ceil(layout.height);
    this.out.push(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="diagram-title diagram-desc" font-family="${esc(p.fontFamily)}">`,
      `<title id="diagram-title">${esc(opts.title)}</title><desc id="diagram-desc">${esc(describe(layout))}</desc>`,
    );
    if (opts.background) this.out.push(`<rect width="100%" height="100%" fill="${p.background}"/>`);
    [...layout.groups].sort((a, b) => a.depth - b.depth).forEach((g) => this.group(g));
    layout.edges.forEach((e) => this.edge(e));
    layout.nodes.forEach((x) => this.node(x));
    layout.edges.forEach((e) => this.edgeLabel(e));
    for (const t of layout.texts) {
      const lines = t.text.split('\n');
      const tspans = lines
        .map((l, i) => `<tspan x="${n(t.x)}" y="${n(t.y + t.height / 2 - ((lines.length - 1) * LINE_HEIGHT) / 2 + i * LINE_HEIGHT + 13 * 0.35)}">${esc(l)}</tspan>`)
        .join('');
      this.out.push(`<text class="free-text" font-size="13" fill="${p.muted}">${tspans}</text>`);
    }
    this.out.push('</svg>');
    return this.out.join('\n');
  }
}

/** Renders a laid-out diagram to a standalone SVG document. */
export function renderSvg(layout: DiagramLayout, options: SvgOptions = {}): string {
  const style = options.style ?? 'clean';
  const theme = options.theme ?? 'light';
  return new SvgBuilder(layout, palette(style, theme), {
    style,
    theme,
    icons: options.icons ?? false,
    background: options.background ?? true,
    title: options.title ?? 'Diagram',
  }).build();
}
