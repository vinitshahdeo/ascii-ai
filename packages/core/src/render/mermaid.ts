import type { DiagramIR } from '../ir.js';
import { resolveShape } from '../semantic.js';
import type { Direction } from '../layout/types.js';

export interface MermaidOptions {
  direction?: Direction;
  semantic?: boolean;
}

const RESERVED = new Set(['end', 'graph', 'subgraph', 'flowchart', 'style', 'class', 'classdef', 'click', 'linkstyle', 'default', 'direction']);

/** Mermaid ids: letters, digits and underscores, never a keyword. */
function mid(id: string): string {
  let s = id.replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
  if (!s || /^[0-9]/.test(s) || RESERVED.has(s.toLowerCase()) || /^[ox]_/.test(s)) s = `n_${s}`;
  return s;
}

/** Quoted label: quotes become #quot;, newlines become <br/>. */
function q(label: string): string {
  return `"${label.replace(/"/g, '#quot;').replace(/\n/g, '<br/>')}"`;
}

function shape(label: string, shapeName: string): string {
  const t = q(label || ' ');
  switch (shapeName) {
    case 'rounded':
      return `(${t})`;
    case 'cylinder':
      return `[(${t})]`;
    case 'queue':
      return `[[${t}]]`;
    case 'cloud':
      return `((${t}))`;
    case 'actor':
      return `([${t}])`;
    default:
      return `[${t}]`;
  }
}

/** Guesses LR vs TD from the ASCII: mostly horizontal edges read left to right. */
function guessDirection(ir: DiagramIR): Direction {
  if (ir.meta?.layoutHint === 'tree') return 'TB';
  let h = 0;
  let v = 0;
  for (const e of ir.edges) {
    const a = e.path[0];
    const b = e.path[e.path.length - 1];
    if (!a || !b) continue;
    if (Math.abs(b.col - a.col) >= Math.abs(b.row - a.row) * 2) h++;
    else v++;
  }
  return v > h ? 'TB' : 'LR';
}

/** A Mermaid flowchart: renders in Mermaid Live, GitHub and Notion, and imports into Excalidraw and draw.io. */
export function toMermaid(ir: DiagramIR, options: MermaidOptions = {}): string {
  const dir = options.direction ?? guessDirection(ir);
  const lines = [`flowchart ${dir === 'TB' ? 'TD' : 'LR'}`];
  const ids = new Map<string, string>();
  const used = new Set<string>();
  const idFor = (id: string) => {
    let m = ids.get(id);
    if (m) return m;
    const base = mid(id);
    m = base;
    for (let i = 2; used.has(m); i++) m = `${base}_${i}`;
    used.add(m);
    ids.set(id, m);
    return m;
  };

  // groups → subgraphs, nested by span containment
  const contains = (o: DiagramIR['groups'][number], i: DiagramIR['groups'][number]) =>
    i.span.row > o.span.row &&
    i.span.col > o.span.col &&
    i.span.row + i.span.height < o.span.row + o.span.height &&
    i.span.col + i.span.width < o.span.col + o.span.width;
  const parentOf = new Map<string, string>();
  for (const g of ir.groups) {
    const p = ir.groups.filter((o) => o !== g && contains(o, g)).sort((a, b) => a.span.width * a.span.height - b.span.width * b.span.height)[0];
    if (p) parentOf.set(g.id, p.id);
  }
  const nodeLine = (n: DiagramIR['nodes'][number]) => `${idFor(n.id)}${shape(n.label, resolveShape(n, options.semantic ?? false))}`;
  const emitGroup = (gid: string, indent: string) => {
    const g = ir.groups.find((x) => x.id === gid)!;
    lines.push(`${indent}subgraph ${idFor(g.id)}[${q(g.label ?? ' ')}]`);
    for (const child of ir.groups.filter((x) => parentOf.get(x.id) === gid)) emitGroup(child.id, indent + '  ');
    for (const n of ir.nodes.filter((x) => x.groupId === gid)) lines.push(`${indent}  ${nodeLine(n)}`);
    lines.push(`${indent}end`);
  };
  for (const g of ir.groups.filter((x) => !parentOf.has(x.id))) emitGroup(g.id, '  ');
  for (const n of ir.nodes.filter((x) => !x.groupId)) lines.push(`  ${nodeLine(n)}`);

  for (const e of ir.edges) {
    const body = e.style === 'dashed' ? (e.arrowEnd ? '-.->' : '-.-') : e.style === 'double' ? (e.arrowEnd ? '==>' : '===') : e.arrowEnd ? '-->' : '---';
    const op = e.arrowStart && e.arrowEnd ? `<${body}` : body;
    const label = e.label ? `|${q(e.label)}|` : '';
    lines.push(`  ${idFor(e.from)} ${op}${label} ${idFor(e.to)}`);
  }
  for (const t of ir.texts) lines.push(`  %% note: ${t.text.replace(/\n/g, ' ')}`);
  return lines.join('\n') + '\n';
}
