import type { DiagramIR } from '../ir.js';
import { layoutFaithful } from './faithful.js';
import type { DiagramLayout, LayoutEdge, LayoutOptions, Point } from './types.js';

export * from './types.js';
export { estimateTextWidth } from './measure.js';
export { layoutFaithful, pathSegments } from './faithful.js';

const PARALLEL_GAP = 7;

/**
 * Two edges between the same pair of nodes that would be drawn on top of each
 * other (A → B and B → A on one straight line) are pushed apart into two
 * parallel lines.
 */
export function separateParallelEdges(layout: DiagramLayout): DiagramLayout {
  const byPair = new Map<string, LayoutEdge[]>();
  for (const e of layout.edges) {
    const key = [e.from, e.to].sort().join('\u0000');
    byPair.set(key, [...(byPair.get(key) ?? []), e]);
  }
  for (const list of byPair.values()) {
    if (list.length < 2) continue;
    const straight = list.filter((e) => e.points.length === 2);
    for (let i = 0; i < straight.length; i++) {
      for (let j = i + 1; j < straight.length; j++) {
        const a = straight[i]!;
        const b = straight[j]!;
        if (!overlaps(a.points, b.points)) continue;
        const vertical = Math.abs(a.points[0]!.x - a.points[1]!.x) < 0.5;
        const shift = (e: LayoutEdge, d: number) => {
          e.points = e.points.map((p) => (vertical ? { x: p.x + d, y: p.y } : { x: p.x, y: p.y + d }));
          if (e.labelAt) e.labelAt = vertical ? { x: e.labelAt.x + d, y: e.labelAt.y } : { x: e.labelAt.x, y: e.labelAt.y + d };
        };
        shift(a, -PARALLEL_GAP);
        shift(b, PARALLEL_GAP);
        // labels move outwards so they don't sit on top of each other
        if (a.labelAt && b.labelAt && a.labelSize && b.labelSize) {
          if (vertical) {
            a.labelAt.x -= a.labelSize.width / 2 + 4;
            b.labelAt.x += b.labelSize.width / 2 + 4;
          } else {
            a.labelAt.y -= a.labelSize.height / 2 + 2;
            b.labelAt.y += b.labelSize.height / 2 + 2;
          }
        }
      }
    }
  }
  return layout;
}

function overlaps(p: Point[], q: Point[]): boolean {
  const [a, b] = p as [Point, Point];
  const [c, d] = q as [Point, Point];
  const vert = (u: Point, v: Point) => Math.abs(u.x - v.x) < 0.5;
  if (vert(a, b) && vert(c, d) && Math.abs(a.x - c.x) < 3) {
    return Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) > Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
  }
  const horiz = (u: Point, v: Point) => Math.abs(u.y - v.y) < 0.5;
  if (horiz(a, b) && horiz(c, d) && Math.abs(a.y - c.y) < 3) {
    return Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) > Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x));
  }
  return false;
}

/** Lays out the IR. Faithful mode is synchronous under the hood; auto mode runs ELK. */
export async function layout(ir: DiagramIR, options: LayoutOptions = {}): Promise<DiagramLayout> {
  // ELK is large; load it only when auto layout is used.
  const result = options.mode === 'auto' ? await (await import('./auto.js')).layoutAuto(ir, options) : layoutFaithful(ir, options);
  return separateParallelEdges(result);
}

/** Synchronous faithful layout, for live previews. */
export function layoutSync(ir: DiagramIR, options: Omit<LayoutOptions, 'mode'> = {}): DiagramLayout {
  return separateParallelEdges(layoutFaithful(ir, options));
}
