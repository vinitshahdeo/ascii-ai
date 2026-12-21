import type { Cell, DiagramEdge, DiagramNode } from '../ir.js';
import type { Grid } from '../normalize.js';
import { inferKind } from '../semantic.js';
import { displayWidth } from '../width.js';

/** `├── name`, `└─ name`, `|-- name`, `` `-- name ``, `+-- name`, with any `│   ` prefix. */
const TREE_LINE = /^((?:[│|┃ ])*?)([├└┣┗|`+])([─━-]{1,4})(?:[ ]+|$)(.*)$/;
const FILLER = /^[\s│|┃]+$/;
const ARROWHEADS = /[<>▶◀▲▼►◄→←↑↓]/;
const BOX_CORNERS = /[┌┐┘╭╮╰╯╔╗╚╝]/;
const COMMENT = /\s+(?:#|\/\/|<--?|←)\s*(.*)$/;

interface TreeLine {
  row: number;
  branchCol: number;
  branchLen: number;
  textCol: number;
  text: string;
}

function rowString(g: Grid, r: number): string {
  // Tree prefixes are single-cell characters, so string offsets before the label equal columns.
  return g.cells[r]!.join('');
}

function matchLine(g: Grid, r: number): TreeLine | null {
  const s = rowString(g, r).replace(/\s+$/, '');
  const m = TREE_LINE.exec(s);
  if (!m) return null;
  const text = m[4]!.trim();
  if (!text || ARROWHEADS.test(m[4]!.slice(0, 3))) return null;
  const branchCol = m[1]!.length;
  const textCol = s.length - m[4]!.length;
  return { row: r, branchCol, branchLen: 1 + m[3]!.length, textCol, text };
}

export function isTreeDiagram(g: Grid): boolean {
  if (BOX_CORNERS.test(g.text)) return false;
  let tree = 0;
  let other = 0;
  for (let r = 0; r < g.height; r++) {
    const s = rowString(g, r);
    if (!s.trim()) continue;
    if (matchLine(g, r)) tree++;
    else if (FILLER.test(s)) continue;
    else {
      if (ARROWHEADS.test(s) && /[-─]/.test(s)) return false;
      other++;
    }
  }
  return tree >= 2 && other <= Math.max(1, Math.floor(tree / 3));
}

function cleanLabel(text: string): string {
  let label = text;
  let comment = '';
  const m = COMMENT.exec(label);
  if (m && m.index > 0) {
    comment = m[1]!.trim();
    label = label.slice(0, m.index);
  }
  label = label.trim().replace(/^\[\[?\s*(.*?)\s*\]?\]$/, '$1');
  return comment ? `${label}\n${comment}` : label;
}

/** Parses `├──` / `└──` hierarchies into a top-down tree of nodes and parent → child edges. */
export function parseTree(g: Grid, newId: (label: string) => string): { nodes: DiagramNode[]; edges: DiagramEdge[] } {
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const stack: { col: number; id: string; row: number }[] = [];

  for (let r = 0; r < g.height; r++) {
    const s = rowString(g, r);
    if (!s.trim() || FILLER.test(s)) continue;
    const line = matchLine(g, r);
    if (!line) {
      // a root (or a heading line of its own)
      const textCol = s.length - s.trimStart().length;
      const label = cleanLabel(s.trim());
      const id = newId(label);
      nodes.push(node(id, label, r, textCol, s.trim()));
      while (stack.length && stack[stack.length - 1]!.col >= textCol - 1) stack.pop();
      stack.push({ col: textCol - 1, id, row: r });
      continue;
    }
    while (stack.length && stack[stack.length - 1]!.col >= line.branchCol) stack.pop();
    const parent = stack[stack.length - 1];
    const label = cleanLabel(line.text);
    const id = newId(label);
    nodes.push(node(id, label, r, line.textCol, line.text));
    if (parent) {
      const path: Cell[] = [];
      for (let rr = parent.row + 1; rr < r; rr++) path.push({ row: rr, col: line.branchCol });
      for (let c = line.branchCol; c < line.branchCol + line.branchLen; c++) path.push({ row: r, col: c });
      edges.push({
        id: `e${edges.length + 1}`,
        from: parent.id,
        to: id,
        arrowStart: false,
        arrowEnd: false,
        style: 'solid',
        path,
      });
    }
    stack.push({ col: line.branchCol, id, row: r });
  }
  return { nodes, edges };
}

function node(id: string, label: string, row: number, col: number, raw: string): DiagramNode {
  const kind = inferKind(label);
  return {
    id,
    label,
    shape: 'rect',
    ...(kind ? { kind } : {}),
    span: { row, col, width: Math.max(1, displayWidth(raw)), height: 1 },
  };
}
