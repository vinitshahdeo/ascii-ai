import type { Cell, DiagramIR, Span } from '../ir.js';
import { resolveShape } from '../semantic.js';
import { edgeLabelSize, estimateTextWidth, nodeContentSize, textBlockSize } from './measure.js';
import {
  LINE_HEIGHT,
  MARGIN,
  type DiagramLayout,
  type LayoutEdge,
  type LayoutGroup,
  type LayoutNode,
  type LayoutOptions,
  type Point,
  type Rect,
} from './types.js';

/** Base size of one ASCII cell on the canvas, before stretching. */
const CELL_W = 8.5;
const CELL_H = 18;
const MIN_H_SEGMENT = 34;
const MIN_V_SEGMENT = 46;

interface Constraint {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
  w: number;
  h: number;
}

export interface Segment {
  orient: 'h' | 'v';
  /** Row for horizontal segments, column for vertical ones. */
  fixed: number;
  a: number;
  b: number;
}

/** Splits a grid path into straight runs. */
export function pathSegments(path: Cell[]): Segment[] {
  if (path.length === 0) return [];
  if (path.length === 1) return [{ orient: 'h', fixed: path[0]!.row, a: path[0]!.col, b: path[0]!.col }];
  const segs: Segment[] = [];
  let i = 0;
  while (i < path.length - 1) {
    const horiz = path[i + 1]!.row === path[i]!.row;
    let j = i;
    while (j + 1 < path.length && (horiz ? path[j + 1]!.row === path[i]!.row : path[j + 1]!.col === path[i]!.col)) j++;
    const run = path.slice(i, j + 1);
    if (horiz) {
      segs.push({ orient: 'h', fixed: path[i]!.row, a: Math.min(...run.map((c) => c.col)), b: Math.max(...run.map((c) => c.col)) });
    } else {
      segs.push({ orient: 'v', fixed: path[i]!.col, a: Math.min(...run.map((c) => c.row)), b: Math.max(...run.map((c) => c.row)) });
    }
    i = j;
    if (i === path.length - 1) break;
  }
  return segs;
}

function spanCenter(s: Span) {
  return { row: s.row + (s.height - 1) / 2, col: s.col + (s.width - 1) / 2 };
}

/** The segment a label belongs on: closest to where the label was written, else the longest. */
export function labelSegment(segs: Segment[], labelSpan?: Span): Segment | undefined {
  if (!segs.length) return undefined;
  if (!labelSpan) return [...segs].sort((x, y) => y.b - y.a - (x.b - x.a))[0];
  const c = spanCenter(labelSpan);
  const dist = (s: Segment) => {
    if (s.orient === 'h') {
      const dc = c.col < s.a ? s.a - c.col : c.col > s.b ? c.col - s.b : 0;
      return Math.abs(c.row - s.fixed) * 2 + dc;
    }
    const dr = c.row < s.a ? s.a - c.row : c.row > s.b ? c.row - s.b : 0;
    return Math.abs(c.col - s.fixed) + dr * 2;
  };
  return [...segs].sort((x, y) => dist(x) - dist(y))[0];
}

/**
 * Faithful layout: keep the ASCII positions, then stretch grid columns and rows
 * until every label (in a proportional font) fits. Stretching is monotone, so
 * nothing that was apart in the ASCII ends up overlapping.
 */
export function layoutFaithful(ir: DiagramIR, options: LayoutOptions = {}): DiagramLayout {
  const measure = options.measure ?? estimateTextWidth;
  const semantic = options.semantic ?? false;
  const icons = options.icons ?? false;

  let W = ir.meta?.gridWidth ?? 0;
  let H = ir.meta?.gridHeight ?? 0;
  const grow = (s: Span) => {
    W = Math.max(W, s.col + s.width);
    H = Math.max(H, s.row + s.height);
  };
  ir.nodes.forEach((n) => grow(n.span));
  ir.groups.forEach((g) => grow(g.span));
  ir.texts.forEach((t) => grow(t.span));
  ir.edges.forEach((e) => e.path.forEach((c) => grow({ ...c, width: 1, height: 1 })));

  const colW = new Array<number>(W).fill(CELL_W);
  const rowH = new Array<number>(H).fill(CELL_H);
  const constraints: Constraint[] = [];
  const add = (c0: number, c1: number, r0: number, r1: number, w: number, h: number) =>
    constraints.push({ c0, c1, r0, r1, w, h });

  for (const n of ir.nodes) {
    const shape = resolveShape(n, semantic);
    const size = nodeContentSize(n.label, measure, icons && !!n.kind, shape);
    const inset = insetOf(n.span);
    add(n.span.col, n.span.col + n.span.width - 1, n.span.row, n.span.row + n.span.height - 1, size.width + 2 * inset.x, size.height + 2 * inset.y);
  }
  for (const g of ir.groups) {
    const tw = g.label ? measure(g.label, 13, 'bold') + 32 : 0;
    add(g.span.col, g.span.col + g.span.width - 1, g.span.row, g.span.row + g.span.height - 1, tw, 0);
  }
  for (const t of ir.texts) {
    const size = textBlockSize(t.text, measure, 13, LINE_HEIGHT);
    add(t.span.col, t.span.col + t.span.width - 1, t.span.row, t.span.row + t.span.height - 1, size.width, size.height);
  }
  const labelSegs = new Map<string, Segment>();
  for (const e of ir.edges) {
    const segs = pathSegments(e.path);
    for (const s of segs) {
      if (s.orient === 'h') add(s.a, s.b, s.fixed, s.fixed, MIN_H_SEGMENT, 0);
      else add(s.fixed, s.fixed, s.a, s.b, 0, MIN_V_SEGMENT);
    }
    if (!e.label) continue;
    const seg = labelSegment(segs, e.labelSpan);
    if (!seg) continue;
    labelSegs.set(e.id, seg);
    const size = edgeLabelSize(e.label, measure);
    if (seg.orient === 'h') add(seg.a, seg.b, seg.fixed, seg.fixed, size.width + 36, size.height + 4);
    else add(seg.fixed, seg.fixed, seg.a, seg.b, size.width + 14, size.height + 24);
  }

  // narrow constraints first, so wide ones see the stretching already done
  constraints.sort((x, y) => x.c1 - x.c0 - (y.c1 - y.c0) || x.r1 - x.r0 - (y.r1 - y.r0));
  for (let pass = 0; pass < 3; pass++) {
    for (const k of constraints) {
      let cur = 0;
      for (let c = k.c0; c <= k.c1; c++) cur += colW[c]!;
      if (cur < k.w) for (let c = k.c0; c <= k.c1; c++) colW[c]! += (k.w - cur) / (k.c1 - k.c0 + 1);
      cur = 0;
      for (let r = k.r0; r <= k.r1; r++) cur += rowH[r]!;
      if (cur < k.h) for (let r = k.r0; r <= k.r1; r++) rowH[r]! += (k.h - cur) / (k.r1 - k.r0 + 1);
    }
  }

  const X = [MARGIN];
  for (let c = 0; c < W; c++) X.push(X[c]! + colW[c]!);
  const Y = [MARGIN];
  for (let r = 0; r < H; r++) Y.push(Y[r]! + rowH[r]!);
  const rectOf = (s: Span): Rect => ({
    x: X[s.col]!,
    y: Y[s.row]!,
    width: X[s.col + s.width]! - X[s.col]!,
    height: Y[s.row + s.height]! - Y[s.row]!,
  });
  const cx = (c: number) => X[c]! + colW[c]! / 2;
  const cy = (r: number) => Y[r]! + rowH[r]! / 2;

  /** A node's drawn box: single-row [Label] nodes sit inset in their cells so stacked rows don't touch. */
  const nodeRect = (s: Span): Rect => {
    const r = rectOf(s);
    const i = insetOf(s);
    return { x: r.x + i.x, y: r.y + i.y, width: r.width - 2 * i.x, height: r.height - 2 * i.y };
  };
  const nodes: LayoutNode[] = ir.nodes.map((n) => ({
    id: n.id,
    label: n.label,
    shape: resolveShape(n, semantic),
    ...(n.kind ? { kind: n.kind } : {}),
    ...(n.groupId ? { groupId: n.groupId } : {}),
    ...nodeRect(n.span),
  }));

  const contains = (outer: Span, inner: Span) =>
    inner.row > outer.row &&
    inner.col > outer.col &&
    inner.row + inner.height < outer.row + outer.height &&
    inner.col + inner.width < outer.col + outer.width;
  const groups: LayoutGroup[] = ir.groups.map((g) => {
    const parents = ir.groups.filter((o) => o !== g && contains(o.span, g.span));
    const parent = parents.sort((a, b) => a.span.width * a.span.height - b.span.width * b.span.height)[0];
    return {
      id: g.id,
      ...(g.label ? { label: g.label } : {}),
      depth: parents.length,
      ...(parent ? { parentId: parent.id } : {}),
      ...rectOf(g.span),
    };
  });

  const spans = new Map<string, Span>();
  const rects = new Map<string, Rect>();
  ir.nodes.forEach((n) => {
    spans.set(n.id, n.span);
    rects.set(n.id, nodeRect(n.span));
  });
  ir.groups.forEach((g) => {
    spans.set(g.id, g.span);
    rects.set(g.id, rectOf(g.span));
  });

  /** Where a path leaving `cell` meets the border of the box it is attached to. */
  const attach = (ownerId: string, cell: Cell): Point[] => {
    const s = spans.get(ownerId)!;
    const r = rects.get(ownerId)!;
    const p = { x: cx(cell.col), y: cy(cell.row) };
    const clampX = Math.min(Math.max(p.x, r.x + 8), r.x + r.width - 8);
    const clampY = Math.min(Math.max(p.y, r.y + 6), r.y + r.height - 6);
    let edge: Point;
    if (cell.col >= s.col + s.width) edge = { x: r.x + r.width, y: clampY };
    else if (cell.col < s.col) edge = { x: r.x, y: clampY };
    else if (cell.row >= s.row + s.height) edge = { x: clampX, y: r.y + r.height };
    else edge = { x: clampX, y: r.y };
    if (edge.x === p.x || edge.y === p.y) return [edge];
    // misaligned by a column or two: add an elbow so the line stays orthogonal
    if (edge.y === r.y || edge.y === r.y + r.height) {
      const midY = (edge.y + p.y) / 2;
      return [edge, { x: edge.x, y: midY }, { x: p.x, y: midY }];
    }
    const midX = (edge.x + p.x) / 2;
    return [edge, { x: midX, y: edge.y }, { x: midX, y: p.y }];
  };

  const edges: LayoutEdge[] = ir.edges.map((e) => {
    const centers = e.path.map((c) => ({ x: cx(c.col), y: cy(c.row) }));
    const start = attach(e.from, e.path[0]!);
    const end = attach(e.to, e.path[e.path.length - 1]!).reverse();
    const points = simplify([...start, ...centers, ...end]);
    const out: LayoutEdge = {
      id: e.id,
      from: e.from,
      to: e.to,
      points,
      arrowStart: e.arrowStart,
      arrowEnd: e.arrowEnd,
      style: e.style,
    };
    if (e.label) {
      out.label = e.label;
      out.labelSize = edgeLabelSize(e.label, measure);
      const seg = labelSegs.get(e.id);
      if (seg) {
        out.labelAt =
          seg.orient === 'h'
            ? { x: (cx(seg.a) + cx(seg.b)) / 2, y: cy(seg.fixed) }
            : { x: cx(seg.fixed), y: (cy(seg.a) + cy(seg.b)) / 2 };
      }
    }
    return out;
  });

  const texts = ir.texts.map((t) => ({ id: t.id, text: t.text, ...rectOf(t.span) }));

  return {
    nodes,
    groups,
    edges,
    texts,
    width: X[W]! + MARGIN,
    height: Y[H]! + MARGIN,
  };
}

function insetOf(s: Span): { x: number; y: number } {
  return s.height === 1 ? { x: 3, y: 5 } : { x: 0, y: 0 };
}

/** Drops repeated points and points in the middle of straight runs. */
export function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
    out.push({ x: round(p.x), y: round(p.y) });
  }
  for (let i = out.length - 2; i > 0; i--) {
    const a = out[i - 1]!;
    const b = out[i]!;
    const c = out[i + 1]!;
    const collinear = (Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01);
    if (collinear) out.splice(i, 1);
  }
  return out;
}

const round = (v: number) => Math.round(v * 10) / 10;

