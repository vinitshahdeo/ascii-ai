import type { DiagramLayout, LayoutNode } from '../layout/types.js';
import { colorsFor, palette } from './theme.js';

const xml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#xa;');
const html = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
const r = (v: number) => Math.round(v * 10) / 10;

function nodeStyle(n: LayoutNode): string {
  const c = colorsFor(palette('clean', 'light'), n.kind);
  const colors = `fillColor=${c.fill};strokeColor=${c.stroke === '#cbd5e1' ? '#94a3b8' : c.accent};fontColor=#0f172a;`;
  const common = 'whiteSpace=wrap;html=1;fontSize=14;';
  switch (n.shape) {
    case 'cylinder':
      return `shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=10;${common}${colors}`;
    case 'queue':
      return `shape=cylinder3;direction=south;boundedLbl=1;backgroundOutline=1;size=10;${common}${colors}`;
    case 'cloud':
      return `ellipse;shape=cloud;${common}${colors}`;
    case 'actor':
      return `shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;${common}${colors}`;
    case 'rounded':
      return `rounded=1;arcSize=30;${common}${colors}`;
    default:
      return `rounded=1;arcSize=12;${common}${colors}`;
  }
}

/** draw.io (mxGraph) XML, uncompressed so it diffs and opens everywhere. */
export function toDrawio(layout: DiagramLayout, options: { title?: string } = {}): string {
  const cells: string[] = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>'];
  const origin = new Map<string, { x: number; y: number }>([['1', { x: 0, y: 0 }]]);
  const cellId = (id: string) => `c-${id}`;

  for (const g of [...layout.groups].sort((a, b) => a.depth - b.depth)) {
    const parent = g.parentId ? cellId(g.parentId) : '1';
    const o = origin.get(parent)!;
    origin.set(cellId(g.id), { x: g.x, y: g.y });
    cells.push(
      `<mxCell id="${xml(cellId(g.id))}" value="${xml(html(g.label ?? ''))}" style="rounded=1;arcSize=4;dashed=1;fillColor=#f8fafc;strokeColor=#94a3b8;verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontStyle=1;fontColor=#334155;html=1;container=1;collapsible=0;" vertex="1" parent="${xml(parent)}"><mxGeometry x="${r(g.x - o.x)}" y="${r(g.y - o.y)}" width="${r(g.width)}" height="${r(g.height)}" as="geometry"/></mxCell>`,
    );
  }
  for (const n of layout.nodes) {
    const parent = n.groupId ? cellId(n.groupId) : '1';
    const o = origin.get(parent) ?? { x: 0, y: 0 };
    cells.push(
      `<mxCell id="${xml(cellId(n.id))}" value="${xml(html(n.label))}" style="${nodeStyle(n)}" vertex="1" parent="${xml(origin.has(parent) ? parent : '1')}"><mxGeometry x="${r(n.x - o.x)}" y="${r(n.y - o.y)}" width="${r(n.width)}" height="${r(n.height)}" as="geometry"/></mxCell>`,
    );
  }
  const boxes = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const b of [...layout.groups, ...layout.nodes]) boxes.set(b.id, b);
  /** Pins an edge end to where our layout put it; draw.io would otherwise snap both ends to the box centre. */
  const anchor = (kind: 'exit' | 'entry', id: string, p: { x: number; y: number } | undefined) => {
    const b = boxes.get(id);
    if (!b || !p || b.width <= 0 || b.height <= 0) return '';
    const f = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    return `${kind}X=${f((p.x - b.x) / b.width)};${kind}Y=${f((p.y - b.y) / b.height)};${kind}Dx=0;${kind}Dy=0;${kind}Perimeter=0`;
  };

  for (const e of layout.edges) {
    const first = e.points[0];
    const last = e.points[e.points.length - 1];
    const style = [
      'edgeStyle=orthogonalEdgeStyle',
      'rounded=1',
      'html=1',
      'fontSize=12',
      'strokeColor=#64748b',
      'fontColor=#475569',
      'labelBackgroundColor=#ffffff',
      `endArrow=${e.arrowEnd ? 'classic' : 'none'}`,
      `startArrow=${e.arrowStart ? 'classic' : 'none'}`,
      e.style === 'dashed' ? 'dashed=1' : '',
      e.style === 'double' ? 'shape=link' : '',
      anchor('exit', e.from, first),
      anchor('entry', e.to, last),
    ]
      .filter(Boolean)
      .join(';');
    const inner = e.points.slice(1, -1);
    const pts = inner.length ? `<Array as="points">${inner.map((p) => `<mxPoint x="${r(p.x)}" y="${r(p.y)}"/>`).join('')}</Array>` : '';
    const terminals =
      first && last
        ? `<mxPoint x="${r(first.x)}" y="${r(first.y)}" as="sourcePoint"/><mxPoint x="${r(last.x)}" y="${r(last.y)}" as="targetPoint"/>`
        : '';
    cells.push(
      `<mxCell id="${xml(cellId(e.id))}" value="${xml(html(e.label ?? ''))}" style="${style};" edge="1" parent="1" source="${xml(cellId(e.from))}" target="${xml(cellId(e.to))}"><mxGeometry relative="1" as="geometry">${terminals}${pts}</mxGeometry></mxCell>`,
    );
  }
  for (const t of layout.texts) {
    cells.push(
      `<mxCell id="${xml(cellId(t.id))}" value="${xml(html(t.text))}" style="text;html=1;align=left;verticalAlign=middle;fontColor=#475569;" vertex="1" parent="1"><mxGeometry x="${r(t.x)}" y="${r(t.y)}" width="${r(Math.max(t.width, 20))}" height="${r(t.height)}" as="geometry"/></mxCell>`,
    );
  }
  const W = Math.ceil(layout.width);
  const H = Math.ceil(layout.height);
  return [
    `<mxfile host="ascii-ai" agent="ascii-ai" type="device">`,
    `<diagram id="diagram" name="${xml(options.title ?? 'Diagram')}">`,
    `<mxGraphModel dx="${W}" dy="${H}" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${Math.max(W, 850)}" pageHeight="${Math.max(H, 1100)}" math="0" shadow="0">`,
    `<root>`,
    ...cells,
    `</root>`,
    `</mxGraphModel>`,
    `</diagram>`,
    `</mxfile>`,
  ].join('\n');
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * A link that opens the diagram in diagrams.net. The `#R` hash carries
 * base64(deflate-raw(encodeURIComponent(xml))); it never reaches their server.
 */
export async function drawioUrl(drawioXml: string): Promise<string> {
  const input = new TextEncoder().encode(encodeURIComponent(drawioXml));
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  void writer.write(input);
  void writer.close();
  const bytes = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  return `https://app.diagrams.net/#R${encodeURIComponent(toBase64(bytes))}`;
}
