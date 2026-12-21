import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api.js';
import type { DiagramIR, Span } from '../ir.js';
import { resolveShape } from '../semantic.js';
import { simplify } from './faithful.js';
import { edgeLabelSize, estimateTextWidth, nodeContentSize, textBlockSize } from './measure.js';
import {
  LINE_HEIGHT,
  MARGIN,
  type DiagramLayout,
  type LayoutEdge,
  type LayoutGroup,
  type LayoutNode,
  type LayoutOptions,
  type LayoutText,
} from './types.js';

let elk: InstanceType<typeof ELK> | undefined;

/** Spacing applies per graph level, so groups (compound nodes) need it too. */
const SPACING: Record<string, string> = {
  'elk.spacing.nodeNode': '40',
  'elk.layered.spacing.nodeNodeBetweenLayers': '64',
  'elk.spacing.edgeNode': '20',
  'elk.spacing.edgeEdge': '16',
  'elk.layered.spacing.edgeNodeBetweenLayers': '20',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
  'elk.edgeLabels.placement': 'CENTER',
};

function contains(outer: Span, inner: Span) {
  return (
    inner.row > outer.row &&
    inner.col > outer.col &&
    inner.row + inner.height < outer.row + outer.height &&
    inner.col + inner.width < outer.col + outer.width
  );
}

/**
 * Auto layout: ELK's layered algorithm with orthogonal edge routing. Groups
 * become compound nodes, so their members stay together.
 */
export async function layoutAuto(ir: DiagramIR, options: LayoutOptions = {}): Promise<DiagramLayout> {
  elk ??= new ELK();
  const measure = options.measure ?? estimateTextWidth;
  const semantic = options.semantic ?? false;
  const icons = options.icons ?? false;
  const direction = options.direction ?? (ir.meta?.layoutHint === 'tree' ? 'TB' : 'LR');

  // group nesting from spans
  const groupParent = new Map<string, string>();
  for (const g of ir.groups) {
    const parent = ir.groups
      .filter((o) => o !== g && contains(o.span, g.span))
      .sort((a, b) => a.span.width * a.span.height - b.span.width * b.span.height)[0];
    if (parent) groupParent.set(g.id, parent.id);
  }

  const elkNodes = new Map<string, ElkNode>();
  for (const g of ir.groups) {
    const titleW = g.label ? measure(g.label, 13, 'bold') + 40 : 0;
    elkNodes.set(g.id, {
      id: g.id,
      children: [],
      layoutOptions: {
        ...SPACING,
        'elk.padding': `[top=${g.label ? 44 : 24},left=20,bottom=20,right=20]`,
        'elk.nodeSize.minimum': `(${titleW}, 40)`,
        'elk.nodeSize.constraints': 'MINIMUM_SIZE',
      },
    });
  }
  for (const n of ir.nodes) {
    const size = nodeContentSize(n.label, measure, icons && !!n.kind, resolveShape(n, semantic));
    elkNodes.set(n.id, { id: n.id, width: Math.ceil(size.width), height: Math.ceil(size.height) });
  }

  const root: ElkNode = {
    id: '__root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      ...SPACING,
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.padding': `[top=${MARGIN},left=${MARGIN},bottom=${MARGIN},right=${MARGIN}]`,
    },
    children: [],
    edges: [],
  };

  const parentOf = (id: string): ElkNode => {
    const n = ir.nodes.find((x) => x.id === id);
    const gid = n ? n.groupId : groupParent.get(id);
    return gid ? elkNodes.get(gid)! : root;
  };
  for (const g of ir.groups) parentOf(g.id).children!.push(elkNodes.get(g.id)!);
  for (const n of ir.nodes) parentOf(n.id).children!.push(elkNodes.get(n.id)!);

  for (const e of ir.edges) {
    const edge: ElkExtendedEdge = { id: e.id, sources: [e.from], targets: [e.to] };
    if (e.label) {
      const size = edgeLabelSize(e.label, measure);
      edge.labels = [{ text: e.label, width: Math.ceil(size.width), height: Math.ceil(size.height) }];
    }
    root.edges!.push(edge);
  }

  const result = await elk.layout(root);

  // absolute positions
  const abs = new Map<string, { x: number; y: number }>([['__root', { x: 0, y: 0 }]]);
  const boxes = new Map<string, { x: number; y: number; width: number; height: number }>();
  const walk = (n: ElkNode, ox: number, oy: number) => {
    for (const c of n.children ?? []) {
      const x = ox + (c.x ?? 0);
      const y = oy + (c.y ?? 0);
      abs.set(c.id, { x, y });
      boxes.set(c.id, { x, y, width: c.width ?? 0, height: c.height ?? 0 });
      walk(c, x, y);
    }
  };
  walk(result, 0, 0);

  const nodes: LayoutNode[] = ir.nodes.map((n) => ({
    id: n.id,
    label: n.label,
    shape: resolveShape(n, semantic),
    ...(n.kind ? { kind: n.kind } : {}),
    ...(n.groupId ? { groupId: n.groupId } : {}),
    ...boxes.get(n.id)!,
  }));

  const depthOf = (id: string): number => (groupParent.has(id) ? 1 + depthOf(groupParent.get(id)!) : 0);
  const groups: LayoutGroup[] = ir.groups.map((g) => ({
    id: g.id,
    ...(g.label ? { label: g.label } : {}),
    depth: depthOf(g.id),
    ...(groupParent.has(g.id) ? { parentId: groupParent.get(g.id)! } : {}),
    ...boxes.get(g.id)!,
  }));

  const resultEdges = collectEdges(result);
  const edges: LayoutEdge[] = ir.edges.map((e) => {
    const re = resultEdges.get(e.id);
    const container = (re as { container?: string } | undefined)?.container ?? '__root';
    const o = abs.get(container) ?? { x: 0, y: 0 };
    const section = re?.sections?.[0];
    const pts = section
      ? [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((p) => ({ x: p.x + o.x, y: p.y + o.y }))
      : [];
    const out: LayoutEdge = {
      id: e.id,
      from: e.from,
      to: e.to,
      points: simplify(pts),
      arrowStart: e.arrowStart,
      arrowEnd: e.arrowEnd,
      style: e.style,
    };
    if (e.label) {
      out.label = e.label;
      const l = re?.labels?.[0];
      out.labelSize = edgeLabelSize(e.label, measure);
      if (l && l.x !== undefined && l.y !== undefined) {
        out.labelAt = { x: o.x + l.x + (l.width ?? 0) / 2, y: o.y + l.y + (l.height ?? 0) / 2 };
      }
    }
    return out;
  });

  // free text goes under the diagram, in reading order
  let y = (result.height ?? 0) + 4;
  const texts: LayoutText[] = ir.texts.map((t) => {
    const size = textBlockSize(t.text, measure, 13, LINE_HEIGHT);
    const item = { id: t.id, text: t.text, x: MARGIN, y, width: size.width, height: size.height };
    y += size.height + 8;
    return item;
  });
  const width = Math.max(result.width ?? 0, ...texts.map((t) => t.x + t.width + MARGIN));
  const height = texts.length ? y + MARGIN - 8 : (result.height ?? 0);

  return { nodes, groups, edges, texts, width, height };
}

function collectEdges(n: ElkNode, out = new Map<string, ElkExtendedEdge>()) {
  for (const e of n.edges ?? []) out.set(e.id, e);
  for (const c of n.children ?? []) collectEdges(c, out);
  return out;
}
