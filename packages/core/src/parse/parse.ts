import {
  DELTA,
  DIRS,
  OPPOSITE,
  connectorInfo,
  hasPort,
  isBlank,
  isHorizontal,
  isWordChar,
  type ConnectorInfo,
  type Dir,
} from '../chars.js';
import type { Cell, DiagramEdge, DiagramGroup, DiagramIR, DiagramNode, DiagramText, EdgeStyle, NodeShape, Span } from '../ir.js';
import { normalize, type Grid, type NormalizeOptions } from '../normalize.js';
import { inferKind } from '../semantic.js';
import { boxContains, findBoxes, isBorderCell, type Box } from './boxes.js';
import { detectUnsupported, type UnsupportedInfo } from './detect.js';
import { isTreeDiagram, parseTree } from './tree.js';

export interface ParseOptions extends NormalizeOptions {
  /** Treat `[Redis]` appearing twice as the same node (default true). Boxes are never merged. */
  mergeDuplicateLabels?: boolean;
}

export interface Diagnostic {
  /** Grid position (normalized input). */
  row: number;
  col: number;
  length: number;
  /** Position in the original input: 0-based line and UTF-16 offsets. */
  line: number;
  start: number;
  end: number;
  severity: 'info' | 'warning';
  message: string;
}

export interface ParseResult {
  ir: DiagramIR;
  diagnostics: Diagnostic[];
  unsupported?: UnsupportedInfo;
  grid: Grid;
}

// ---------------------------------------------------------------------------

interface Owner {
  id: string;
  kind: 'node' | 'group';
}

interface Run {
  idx: number;
  row: number;
  c0: number;
  c1: number;
  text: string;
  paren: boolean;
  used: false | 'label' | 'node' | 'group' | 'text';
}

interface Link {
  to: number;
  dir: Dir;
  kind: 'direct' | 'hop' | 'dash' | 'bridge';
  run?: number;
}

interface Terminal {
  key: number;
  dir: Dir;
  owner: string;
}

interface Dangling {
  key: number;
  dir: Dir;
}

interface NodeRec extends DiagramNode {
  source: 'box' | 'inline' | 'bare';
}

interface GroupRec extends DiagramGroup {
  box: Box;
}

interface EdgeRec extends Omit<DiagramEdge, 'id'> {
  labels: string[];
  labelRuns: Run[];
  minKey: number;
}

const PAREN_LABEL = (t: string) => {
  if (!t.startsWith('(') || !t.endsWith(')')) return false;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++;
    else if (t[i] === ')') depth--;
    if (depth === 0 && i < t.length - 1) return false;
  }
  return depth === 0;
};

const stripParens = (t: string) => (PAREN_LABEL(t) ? t.slice(1, -1).trim() : t.trim());
const collapse = (t: string) => t.replace(/\s+/g, ' ').trim();
const HAS_WORD = /[\p{L}\p{N}]/u;
const ONLY_LINES = /^[\s─━═┄┅┈┉╌╍\-=│┃║|├┤┬┴┼┌┐└┘╭╮╰╯+.:]*$/;

/** How far (in cells) a horizontal line end may sit from the box or text it points at. */
const H_REACH = 5;

const ASCII_SEEDS = [
  /<?(?:-+|={2,}|\.{2,})>|<(?:-+|={2,}|\.{2,})/g,
  /-{2,}|={3,}/g,
  /(?:<\s?)?-(?:\s-){2,}(?:\s?>)?/g,
];

function slugify(label: string): string {
  return (
    label
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || ''
  );
}

class GridParser {
  readonly g: Grid;
  readonly W: number;
  readonly H: number;
  readonly opts: Required<Pick<ParseOptions, 'mergeDuplicateLabels'>>;

  warnings: string[] = [];
  diagnostics: Diagnostic[] = [];
  penalty = 0;

  owner: (Owner | null)[];
  protectedCell: boolean[];
  accepted: (ConnectorInfo | null)[];
  runAt: Int32Array;
  runs: Run[] = [];
  links = new Map<number, Link[]>();

  nodes: NodeRec[] = [];
  groups: GroupRec[] = [];
  edges: EdgeRec[] = [];
  texts: Omit<DiagramText, 'id'>[] = [];
  usedIds = new Set<string>();
  labelIndex = new Map<string, string>();

  constructor(g: Grid, opts: ParseOptions) {
    this.g = g;
    this.W = g.width;
    this.H = g.height;
    this.opts = { mergeDuplicateLabels: opts.mergeDuplicateLabels ?? true };
    const n = this.W * this.H;
    this.owner = new Array(n).fill(null);
    this.protectedCell = new Array(n).fill(false);
    this.accepted = new Array(n).fill(null);
    this.runAt = new Int32Array(n).fill(-1);
  }

  // ---- grid helpers -------------------------------------------------------

  key(r: number, c: number): number {
    return r * this.W + c;
  }
  rc(k: number): [number, number] {
    return [Math.floor(k / this.W), k % this.W];
  }
  inside(r: number, c: number): boolean {
    return r >= 0 && c >= 0 && r < this.H && c < this.W;
  }
  ch(r: number, c: number): string {
    return this.inside(r, c) ? this.g.cells[r]![c]! : ' ';
  }
  step(k: number, d: Dir): number | null {
    const [r, c] = this.rc(k);
    const [dr, dc] = DELTA[d];
    return this.inside(r + dr, c + dc) ? this.key(r + dr, c + dc) : null;
  }
  ownerAt(r: number, c: number): Owner | null {
    return this.inside(r, c) ? this.owner[this.key(r, c)]! : null;
  }
  acc(r: number, c: number): ConnectorInfo | null {
    return this.inside(r, c) ? this.accepted[this.key(r, c)]! : null;
  }
  newId(label: string, prefix = ''): string {
    const base = prefix + (slugify(label) || (prefix ? 'unnamed' : 'node'));
    let id = base;
    for (let i = 2; this.usedIds.has(id); i++) id = `${base}-${i}`;
    this.usedIds.add(id);
    return id;
  }
  /** Ids share one namespace across nodes, groups, edges and texts. */
  reserve(base: string): string {
    let id = base;
    for (let i = 2; this.usedIds.has(id); i++) id = `${base}-${i}`;
    this.usedIds.add(id);
    return id;
  }
  diag(row: number, c0: number, c1: number, message: string, severity: Diagnostic['severity'] = 'warning') {
    const src = this.g.src[row]!;
    this.diagnostics.push({
      row,
      col: c0,
      length: c1 - c0 + 1,
      line: src.line,
      start: src.start[c0]!,
      end: src.end[c1]!,
      severity,
      message,
    });
  }
  cellsText(r: number, c0: number, c1: number): string {
    return this.g.cells[r]!.slice(c0, c1 + 1).join('');
  }

  // ---- 1. nodes and groups -----------------------------------------------

  findNodes() {
    const boxes = findBoxes(this.g);
    const onBorder = new Set<number>();
    for (const b of boxes) {
      for (let r = b.top; r <= b.bottom; r++) {
        for (let c = b.left; c <= Math.max(b.right, ...b.rightCols); c++) {
          if (isBorderCell(b, r, c)) onBorder.add(this.key(r, c));
        }
      }
    }

    const inline = this.findInlineNodes(onBorder);
    const isGroup = boxes.map(
      (b) =>
        boxes.some((o) => o !== b && boxContains(b, o)) ||
        inline.some((n) => boxContains(b, { top: n.row, bottom: n.row, left: n.c0, right: n.c1 })),
    );

    // groups first so nodes inside them can claim their cells
    boxes.forEach((b, i) => {
      if (!isGroup[i]) return;
      const id = this.newId(b.title?.text ?? 'group', 'group-');
      this.groups.push({
        id,
        ...(b.title ? { label: b.title.text } : {}),
        span: { row: b.top, col: b.left, width: b.right - b.left + 1, height: b.bottom - b.top + 1 },
        box: b,
      });
      for (let r = b.top; r <= b.bottom; r++) {
        for (let c = b.left; c <= Math.max(b.right, ...b.rightCols); c++) {
          if (isBorderCell(b, r, c)) this.owner[this.key(r, c)] = { id, kind: 'group' };
        }
      }
    });

    boxes.forEach((b, i) => {
      if (isGroup[i]) return;
      const lines: string[] = [];
      for (let r = b.top + 1; r < b.bottom; r++) {
        const right = b.rightCols[r - b.top]!;
        const text = collapse(this.cellsText(r, b.left + 1, right - 1));
        if (text && !ONLY_LINES.test(text)) lines.push(text);
      }
      const label = lines.join('\n');
      const shape: NodeShape = b.style === 'rounded' ? 'rounded' : 'rect';
      const id = this.newId(label);
      this.addNode({
        id,
        label,
        shape,
        span: { row: b.top, col: b.left, width: b.right - b.left + 1, height: b.bottom - b.top + 1 },
        source: 'box',
      });
      for (let r = b.top; r <= b.bottom; r++) {
        const right = Math.max(b.right, b.rightCols[r - b.top]!);
        for (let c = b.left; c <= right; c++) {
          const k = this.key(r, c);
          if (!this.owner[k] || this.owner[k]!.kind === 'group') {
            if (c === right && right !== b.rightCols[r - b.top] && this.ch(r, c) !== ' ') continue;
            this.owner[k] = { id, kind: 'node' };
          }
        }
      }
    });

    for (const n of inline) this.claimRun(n.row, n.c0, n.c1, n.label, n.double ? 'rounded' : 'rect', 'inline');
  }

  findInlineNodes(onBorder: Set<number>) {
    const found: { row: number; c0: number; c1: number; label: string; double: boolean }[] = [];
    for (let r = 0; r < this.H; r++) {
      let c = 0;
      while (c < this.W) {
        if (this.ch(r, c) !== '[' || onBorder.has(this.key(r, c))) {
          c++;
          continue;
        }
        const dbl = this.ch(r, c + 1) === '[';
        const inner = dbl ? c + 2 : c + 1;
        let end = -1;
        for (let k = inner; k < this.W; k++) {
          const ch = this.ch(r, k);
          if (onBorder.has(this.key(r, k)) || ch === '[') break;
          if (ch === ']') {
            if (!dbl) end = k;
            else if (this.ch(r, k + 1) === ']') end = k + 1;
            break;
          }
        }
        if (end < 0) {
          c = dbl ? c + 1 : c + 1;
          continue;
        }
        const label = collapse(this.cellsText(r, inner, dbl ? end - 2 : end - 1));
        if (!HAS_WORD.test(label) || this.ch(r, end + 1) === '(') {
          c = end + 1;
          continue;
        }
        found.push({ row: r, c0: c, c1: end, label, double: dbl });
        c = end + 1;
      }
    }
    return found;
  }

  addNode(n: NodeRec) {
    const kind = inferKind(n.label);
    if (kind) n.kind = kind;
    this.nodes.push(n);
  }

  /** Makes a single-row node from `[Label]` or from bare text at the end of an arrow. */
  claimRun(row: number, c0: number, c1: number, label: string, shape: NodeShape, source: NodeRec['source']): string {
    const norm = label.toLowerCase();
    let id = this.opts.mergeDuplicateLabels ? this.labelIndex.get(norm) : undefined;
    if (!id) {
      id = this.newId(label);
      this.labelIndex.set(norm, id);
      this.addNode({ id, label, shape, span: { row, col: c0, width: c1 - c0 + 1, height: 1 }, source });
    }
    for (let c = c0; c <= c1; c++) this.owner[this.key(row, c)] = { id, kind: 'node' };
    return id;
  }

  // ---- 2. connectors -------------------------------------------------------

  protectParens() {
    for (let r = 0; r < this.H; r++) {
      for (let c = 0; c < this.W; c++) {
        if (this.ch(r, c) !== '(' || this.ownerAt(r, c)) continue;
        let depth = 0;
        for (let k = c; k < this.W; k++) {
          if (this.ownerAt(r, k)) break;
          const ch = this.ch(r, k);
          if (ch === '(') depth++;
          else if (ch === ')') depth--;
          if (depth === 0) {
            for (let j = c; j <= k; j++) this.protectedCell[this.key(r, j)] = true;
            c = k;
            break;
          }
        }
      }
    }
  }

  candidate(r: number, c: number): ConnectorInfo | null {
    if (!this.inside(r, c)) return null;
    const k = this.key(r, c);
    if (this.owner[k] || this.protectedCell[k]) return null;
    const ch = this.ch(r, c);
    const info = connectorInfo(ch);
    if (!info) return null;
    if (!info.ambiguous) return info;
    const L = this.ch(r, c - 1);
    const R = this.ch(r, c + 1);
    switch (ch) {
      case '-':
      case '=':
      case '|':
      case '^':
      case '<':
      case '>':
        if (isWordChar(L) && isWordChar(R)) return null;
        break;
      default:
        if (isWordChar(L) || isWordChar(R)) return null;
    }
    return info;
  }

  acceptConnectors() {
    const queue: number[] = [];
    const accept = (r: number, c: number, info: ConnectorInfo) => {
      const k = this.key(r, c);
      if (this.accepted[k]) return;
      this.accepted[k] = info;
      queue.push(k);
    };

    for (let r = 0; r < this.H; r++) {
      // single UTF-16 unit per cell so regex offsets equal columns
      const row = this.g.cells[r]!.map((ch, c) => (this.candidate(r, c) && ch.length === 1 ? ch : ch === ' ' ? ' ' : '\u0000')).join('');
      for (const re of ASCII_SEEDS) {
        re.lastIndex = 0;
        for (let m = re.exec(row); m; m = re.exec(row)) {
          for (let c = m.index; c < m.index + m[0].length; c++) {
            const info = this.candidate(r, c);
            if (info) accept(r, c, info);
          }
        }
      }
      for (let c = 0; c < this.W; c++) {
        const info = this.candidate(r, c);
        if (!info) continue;
        if (!info.ambiguous) {
          accept(r, c, info);
          continue;
        }
        for (const d of info.ports) {
          const [dr, dc] = DELTA[d];
          // vertical ASCII pairs: | over |, | over v, ^ over |
          if (!isHorizontal(d)) {
            const other = this.candidate(r + dr, c + dc);
            if (other && other.ports.includes(OPPOSITE[d]) && !(info.points && other.points)) accept(r, c, info);
          }
          // touching a node
          if (this.ownerAt(r + dr, c + dc)?.kind === 'node') accept(r, c, info);
          else if (isHorizontal(d) && isBlank(this.ch(r + dr, c + dc)) && this.ownerAt(r + 2 * dr, c + 2 * dc)?.kind === 'node')
            accept(r, c, info);
        }
      }
    }

    while (queue.length) {
      const k = queue.pop()!;
      const [r, c] = this.rc(k);
      for (const d of this.accepted[k]!.ports) {
        const [dr, dc] = DELTA[d];
        const nr = r + dr;
        const nc = c + dc;
        if (!this.inside(nr, nc) || this.accepted[this.key(nr, nc)]) continue;
        const info = this.candidate(nr, nc);
        if (info && info.ports.includes(OPPOSITE[d])) accept(nr, nc, info);
      }
    }
  }

  // ---- 3. text runs --------------------------------------------------------

  isTextCell(r: number, c: number): boolean {
    if (!this.inside(r, c)) return false;
    const k = this.key(r, c);
    return this.g.cells[r]![c] !== ' ' && !this.owner[k] && !this.accepted[k];
  }

  buildRuns() {
    this.runs = [];
    this.runAt.fill(-1);
    for (let r = 0; r < this.H; r++) {
      let c = 0;
      while (c < this.W) {
        if (!this.isTextCell(r, c)) {
          c++;
          continue;
        }
        const c0 = c;
        let c1 = c;
        let k = c + 1;
        while (k < this.W) {
          if (this.isTextCell(r, k)) {
            c1 = k++;
          } else if (this.ch(r, k) === ' ' && this.isTextCell(r, k + 1)) {
            k++;
          } else break;
        }
        const text = this.cellsText(r, c0, c1);
        const run: Run = { idx: this.runs.length, row: r, c0, c1, text, paren: PAREN_LABEL(text), used: false };
        this.runs.push(run);
        for (let j = c0; j <= c1; j++) this.runAt[this.key(r, j)] = run.idx;
        c = c1 + 1;
      }
    }
  }

  // ---- 4. links ------------------------------------------------------------

  addLink(a: number, b: number, dir: Dir, kind: Link['kind'], run?: number) {
    const la = this.links.get(a) ?? [];
    const lb = this.links.get(b) ?? [];
    if (la.some((l) => l.to === b)) return;
    la.push({ to: b, dir, kind, ...(run !== undefined ? { run } : {}) });
    lb.push({ to: a, dir: OPPOSITE[dir], kind, ...(run !== undefined ? { run } : {}) });
    this.links.set(a, la);
    this.links.set(b, lb);
  }

  linkedIn(k: number, d: Dir): boolean {
    return this.links.get(k)?.some((l) => l.dir === d) ?? false;
  }

  buildLinks() {
    for (let k = 0; k < this.accepted.length; k++) {
      const info = this.accepted[k];
      if (!info) continue;
      const [r, c] = this.rc(k);
      for (const d of ['E', 'S'] as const) {
        if (!info.ports.includes(d)) continue;
        const [dr, dc] = DELTA[d];
        const b = this.acc(r + dr, c + dc);
        if (b && b.ports.includes(OPPOSITE[d])) {
          this.addLink(k, this.key(r + dr, c + dc), d, 'direct');
          continue;
        }
        const far = this.acc(r + 2 * dr, c + 2 * dc);
        if (!far || !far.ports.includes(OPPOSITE[d])) continue;
        const farKey = this.key(r + 2 * dr, c + 2 * dc);
        // crossing: ─│─ or a line passing through a group border
        const perpendicular = b && b.straight === (isHorizontal(d) ? 'v' : 'h');
        const groupBorder = this.ownerAt(r + dr, c + dc)?.kind === 'group';
        if (perpendicular || groupBorder) {
          this.addLink(k, farKey, d, 'hop');
          continue;
        }
        // spaced dashes: - - ->
        if (
          d === 'E' &&
          this.ch(r, c) === '-' &&
          this.ch(r, c + 1) === ' ' &&
          (this.ch(r, c + 2) === '-' || this.ch(r, c + 2) === '>') &&
          this.ch(r, c - 1) !== '-' &&
          (this.ch(r, c + 2) === '>' || this.ch(r, c + 3) !== '-')
        ) {
          this.addLink(k, farKey, d, 'dash');
        }
      }
    }
  }

  /** `──(label)──>` and `── label ──>` on one row, or a label line splitting a vertical line. */
  buildBridges() {
    for (let k = 0; k < this.accepted.length; k++) {
      const info = this.accepted[k];
      if (!info) continue;
      const [r, c] = this.rc(k);
      const pointsA = info.points ?? [];
      if (info.ports.includes('E') && !this.linkedIn(k, 'E')) {
        let s = c + 1;
        if (this.ch(r, s) === ' ') s++;
        const ri = this.inside(r, s) ? this.runAt[this.key(r, s)]! : -1;
        const run = ri >= 0 ? this.runs[ri]! : null;
        if (run && run.c0 === s && !run.used) {
          let e = run.c1 + 1;
          if (this.ch(r, e) === ' ') e++;
          const b = this.acc(r, e);
          const bk = this.inside(r, e) ? this.key(r, e) : -1;
          if (b && b.ports.includes('W') && !this.linkedIn(bk, 'W') && this.bridgeable(run, pointsA.includes('E'), b.points?.includes('W') ?? false)) {
            this.addLink(k, bk, 'E', 'bridge', run.idx);
            run.used = 'label';
          }
        }
      }
      if (info.ports.includes('S') && !this.linkedIn(k, 'S')) {
        const ri = this.inside(r + 1, c) ? this.runAt[this.key(r + 1, c)]! : -1;
        const run = ri >= 0 ? this.runs[ri]! : null;
        if (!run || run.used) continue;
        for (const off of [0, -1, 1]) {
          const b = this.acc(r + 2, c + off);
          if (!b || !b.ports.includes('N')) continue;
          const bk = this.key(r + 2, c + off);
          if (this.linkedIn(bk, 'N')) continue;
          if (!this.bridgeable(run, pointsA.includes('S'), b.points?.includes('N') ?? false)) break;
          this.addLink(k, bk, 'S', 'bridge', run.idx);
          run.used = 'label';
          break;
        }
      }
    }
  }

  bridgeable(run: Run, arrowIntoText: boolean, arrowOutOfText: boolean): boolean {
    if (run.paren) return true;
    if (run.text.includes('[') || run.text.length > 40) return false;
    // `A ──> B ──> C`: an arrowhead pointing at the text makes the text a node.
    return !arrowIntoText && !arrowOutOfText;
  }

  // ---- 5. components, terminals, dangling ends -----------------------------

  components(): Map<number, number> {
    const comp = new Map<number, number>();
    let id = 0;
    for (let k = 0; k < this.accepted.length; k++) {
      if (!this.accepted[k] || comp.has(k)) continue;
      const stack = [k];
      comp.set(k, id);
      while (stack.length) {
        const x = stack.pop()!;
        for (const l of this.links.get(x) ?? []) {
          if (!comp.has(l.to)) {
            comp.set(l.to, id);
            stack.push(l.to);
          }
        }
      }
      id++;
    }
    return comp;
  }

  ownerInDir(k: number, d: Dir): Owner | null {
    const [r, c] = this.rc(k);
    const [dr, dc] = DELTA[d];
    if (isHorizontal(d)) {
      for (let s = 1; s <= H_REACH; s++) {
        const o = this.ownerAt(r, c + s * dc);
        if (o) return o;
        if (!isBlank(this.ch(r, c + s * dc)) || !this.inside(r, c + s * dc)) return null;
      }
      return null;
    }
    for (let s = 1; s <= 2; s++) {
      const rr = r + s * dr;
      if (!this.inside(rr, c)) return null;
      const center = this.ownerAt(rr, c);
      if (center) return center;
      if (!isBlank(this.ch(rr, c))) return null;
      for (const off of [-1, 1, -2, 2]) {
        const o = this.ownerAt(rr, c + off);
        if (o && o.kind === 'node') return o;
      }
    }
    return null;
  }

  runInDir(k: number, d: Dir): Run | null {
    const [r, c] = this.rc(k);
    const [dr, dc] = DELTA[d];
    const runOf = (rr: number, cc: number) => {
      if (!this.inside(rr, cc)) return null;
      const i = this.runAt[this.key(rr, cc)]!;
      return i >= 0 ? this.runs[i]! : null;
    };
    if (isHorizontal(d)) {
      for (let s = 1; s <= H_REACH; s++) {
        const cc = c + s * dc;
        const run = runOf(r, cc);
        if (run) return (dc > 0 ? run.c0 === cc : run.c1 === cc) ? run : null;
        if (!isBlank(this.ch(r, cc))) return null;
      }
      return null;
    }
    for (let s = 1; s <= 2; s++) {
      const rr = r + s * dr;
      for (const off of [0, -1, 1, -2, 2]) {
        const run = runOf(rr, c + off);
        if (run) return run;
        if (off === 0 && !isBlank(this.ch(rr, c))) return null;
      }
    }
    return null;
  }

  ends(): { terminals: Terminal[]; dangling: Dangling[] } {
    const terminals: Terminal[] = [];
    const dangling: Dangling[] = [];
    for (let k = 0; k < this.accepted.length; k++) {
      const info = this.accepted[k];
      if (!info) continue;
      const nLinks = this.links.get(k)?.length ?? 0;
      for (const d of info.ports) {
        if (this.linkedIn(k, d)) continue;
        const o = this.ownerInDir(k, d);
        if (o) terminals.push({ key: k, dir: d, owner: o.id });
        else if (!(info.junction && nLinks >= 2)) dangling.push({ key: k, dir: d });
      }
    }
    return { terminals, dangling };
  }

  // ---- 6. edges ------------------------------------------------------------

  bfs(from: number, to: number, allowed: (k: number) => boolean): { key: number; link?: Link }[] | null {
    const prev = new Map<number, { from: number; link: Link }>();
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const x = queue.shift()!;
      if (x === to) break;
      for (const l of this.links.get(x) ?? []) {
        if (seen.has(l.to) || !allowed(l.to)) continue;
        seen.add(l.to);
        prev.set(l.to, { from: x, link: l });
        queue.push(l.to);
      }
    }
    if (!seen.has(to)) return null;
    const out: { key: number; link?: Link }[] = [];
    for (let x = to; x !== from; ) {
      const p = prev.get(x)!;
      out.push({ key: x, link: p.link });
      x = p.from;
    }
    out.push({ key: from });
    return out.reverse();
  }

  /** Direction of travel between two cells on the same row or column. */
  dirBetween(a: number, b: number): Dir {
    const [ra, ca] = this.rc(a);
    const [rb, cb] = this.rc(b);
    if (ra === rb) return cb > ca ? 'E' : 'W';
    return rb > ra ? 'S' : 'N';
  }

  /** Arrow analysis along a path from terminal `t1` to terminal `t2`. */
  arrowsAlong(path: { key: number }[], startDir: Dir, endDir: Dir): { fwd: boolean; back: boolean } {
    let fwd = false;
    let back = false;
    path.forEach((p, i) => {
      const pts = this.accepted[p.key]?.points;
      if (!pts) return;
      const din = i > 0 ? this.dirBetween(path[i - 1]!.key, p.key) : OPPOSITE[startDir];
      const dout = i < path.length - 1 ? this.dirBetween(p.key, path[i + 1]!.key) : endDir;
      for (const pd of pts) {
        if (pd === din || pd === dout) fwd = true;
        if (pd === OPPOSITE[din] || pd === OPPOSITE[dout]) back = true;
      }
    });
    return { fwd, back };
  }

  /** Walks from a terminal into the component until a junction; reports arrowheads pointing at the terminal. */
  isHead(t: Terminal, terminalKeys: Set<number>): boolean {
    let prev = -1;
    let cur = t.key;
    let towardTerminal: Dir = t.dir;
    for (let guard = 0; guard < 10000; guard++) {
      const pts = this.accepted[cur]?.points ?? [];
      if (pts.includes(towardTerminal)) return true;
      const next = (this.links.get(cur) ?? []).filter((l) => l.to !== prev);
      if (next.length !== 1 || (cur !== t.key && terminalKeys.has(cur))) return false;
      towardTerminal = OPPOSITE[next[0]!.dir];
      prev = cur;
      cur = next[0]!.to;
    }
    return false;
  }

  fillPath(keys: number[]): Cell[] {
    const out: Cell[] = [];
    keys.forEach((k, i) => {
      const [r, c] = this.rc(k);
      if (i > 0) {
        const [pr, pc] = this.rc(keys[i - 1]!);
        if (pr === r) for (let x = pc + Math.sign(c - pc); x !== c; x += Math.sign(c - pc)) out.push({ row: r, col: x });
        else if (pc === c) for (let y = pr + Math.sign(r - pr); y !== r; y += Math.sign(r - pr)) out.push({ row: y, col: c });
        else out.push({ row: r, col: pc }); // bridge with a one-column offset
      }
      out.push({ row: r, col: c });
    });
    return out;
  }

  edgeStyle(path: { key: number; link?: Link }[]): EdgeStyle {
    let dashed = false;
    let double = 0;
    let straight = 0;
    for (const p of path) {
      if (p.link?.kind === 'dash') dashed = true;
      const info = this.accepted[p.key];
      if (!info) continue;
      if (info.style === 'dashed' && !info.ambiguous) dashed = true;
      if (info.style === 'dashed' && this.ch(...this.rc(p.key)) === '.') dashed = true;
      if (info.straight) {
        straight++;
        if (info.style === 'double') double++;
      }
    }
    if (dashed) return 'dashed';
    return straight > 0 && double * 2 >= straight ? 'double' : 'solid';
  }

  makeEdge(from: Terminal, to: Terminal, comp: Map<number, number>, arrowStart: boolean, arrowEnd: boolean) {
    const cid = comp.get(from.key);
    const path = this.bfs(from.key, to.key, (k) => comp.get(k) === cid);
    if (!path) return;
    const labels: string[] = [];
    const labelRuns: Run[] = [];
    for (const p of path) {
      if (p.link?.kind === 'bridge' && p.link.run !== undefined) {
        labels.push(stripParens(this.runs[p.link.run]!.text));
        labelRuns.push(this.runs[p.link.run]!);
      }
    }
    const cells = this.fillPath(path.map((p) => p.key));
    this.edges.push({
      from: from.owner,
      to: to.owner,
      arrowStart,
      arrowEnd,
      style: this.edgeStyle(path),
      path: cells,
      labels,
      labelRuns,
      minKey: Math.min(...cells.map((x) => x.row * this.W + x.col)),
    });
  }

  buildEdges() {
    let { terminals, dangling } = this.ends();
    let comp = this.components();

    // Promote bare text at the end of an arrow to a node: `User ──> API Gateway`.
    const compInfo = (cid: number) => {
      const owners = new Set(terminals.filter((t) => comp.get(t.key) === cid).map((t) => t.owner));
      let arrow = false;
      for (const [k, c] of comp) if (c === cid && this.accepted[k]!.points) arrow = true;
      return { owners: owners.size, arrow };
    };
    const candidates = new Map<number, { end: Dangling; run: Run }[]>();
    for (const e of dangling) {
      const run = this.runInDir(e.key, e.dir);
      if (!run || run.used || run.paren) continue;
      const cid = comp.get(e.key)!;
      candidates.set(cid, [...(candidates.get(cid) ?? []), { end: e, run }]);
    }
    let promoted = false;
    for (const [cid, list] of candidates) {
      const { owners, arrow } = compInfo(cid);
      const distinctRuns = new Set(list.map((x) => x.run.idx)).size;
      if (!arrow && owners === 0 && distinctRuns < 2) continue;
      for (const { run } of list) {
        if (run.used) continue;
        run.used = 'node';
        this.claimRun(run.row, run.c0, run.c1, collapse(run.text), 'rect', 'bare');
        promoted = true;
      }
    }
    if (promoted) ({ terminals, dangling } = this.ends());

    const byComp = new Map<number, { terms: Terminal[]; dangling: Dangling[] }>();
    for (const k of comp.keys()) {
      const cid = comp.get(k)!;
      if (!byComp.has(cid)) byComp.set(cid, { terms: [], dangling: [] });
    }
    for (const t of terminals) byComp.get(comp.get(t.key)!)!.terms.push(t);
    for (const d of dangling) byComp.get(comp.get(d.key)!)!.dangling.push(d);

    const leftovers: number[] = [];
    for (const [cid, { terms, dangling: dl }] of byComp) {
      terms.sort((a, b) => a.key - b.key);
      const owners: string[] = [];
      const first = new Map<string, Terminal>();
      for (const t of terms) {
        if (!first.has(t.owner)) {
          first.set(t.owner, t);
          owners.push(t.owner);
        }
      }

      if (owners.length >= 2) {
        if (dl.length) {
          this.penalty += 0.05;
          for (const d of dl) {
            const [r, c] = this.rc(d.key);
            this.diag(r, c, c, 'This line branch does not reach a box or label.', 'info');
          }
        }
      }

      if (owners.length === 2) {
        const t1 = first.get(owners[0]!)!;
        const t2 = first.get(owners[1]!)!;
        const path = this.bfs(t1.key, t2.key, (k) => comp.get(k) === cid);
        if (!path) continue;
        const { fwd, back } = this.arrowsAlong(path, t1.dir, t2.dir);
        if (back && !fwd) this.makeEdge(t2, t1, comp, false, true);
        else this.makeEdge(t1, t2, comp, fwd && back, fwd || back);
        continue;
      }

      if (owners.length > 2) {
        const termKeys = new Set(terms.map((t) => t.key));
        const heads: Terminal[] = [];
        const tails: Terminal[] = [];
        for (const o of owners) {
          const ts = terms.filter((t) => t.owner === o);
          const t = ts.find((x) => this.isHead(x, termKeys));
          if (t) heads.push(t);
          else tails.push(first.get(o)!);
        }
        if (heads.length && tails.length) {
          for (const s of tails) for (const h of heads) this.makeEdge(s, h, comp, false, true);
        } else if (!heads.length) {
          const [hub, ...rest] = tails;
          for (const t of rest) this.makeEdge(hub!, t, comp, false, false);
        } else {
          const [hub, ...rest] = heads;
          for (const t of rest) this.makeEdge(hub!, t, comp, true, true);
        }
        continue;
      }

      if (owners.length === 1 && terms.length >= 2 && dl.length === 0) {
        // a loop back into the same box
        const [t1, t2] = [terms[0]!, terms[terms.length - 1]!];
        const path = this.bfs(t1.key, t2.key, (k) => comp.get(k) === cid);
        if (path) {
          const { fwd, back } = this.arrowsAlong(path, t1.dir, t2.dir);
          if (back && !fwd) this.makeEdge(t2, t1, comp, false, true);
          else this.makeEdge(t1, t2, comp, fwd && back, fwd || back);
          continue;
        }
      }

      leftovers.push(cid);
      const keys = [...comp].filter(([, c]) => c === cid).map(([k]) => k);
      const hasArrow = keys.some((k) => this.accepted[k]!.points);
      if (owners.length === 1 || hasArrow) {
        this.penalty += 0.15;
        this.warnings.push(
          owners.length === 1
            ? `A line from "${this.labelOf(owners[0]!)}" does not reach another box; kept it as text.`
            : 'An arrow does not connect two boxes; kept it as text.',
        );
      }
      this.keepAsText(keys, owners.length === 1 || hasArrow ? 'This line does not connect two boxes.' : null);
    }
  }

  labelOf(id: string): string {
    return this.nodes.find((n) => n.id === id)?.label ?? this.groups.find((g) => g.id === id)?.label ?? id;
  }

  keepAsText(keys: number[], message: string | null) {
    const byRow = new Map<number, number[]>();
    for (const k of keys) {
      const [r, c] = this.rc(k);
      byRow.set(r, [...(byRow.get(r) ?? []), c]);
    }
    for (const [r, cols] of [...byRow].sort((a, b) => a[0] - b[0])) {
      cols.sort((a, b) => a - b);
      let start = cols[0]!;
      for (let i = 1; i <= cols.length; i++) {
        if (i < cols.length && cols[i] === cols[i - 1]! + 1) continue;
        const end = cols[i - 1]!;
        this.texts.push({ text: this.cellsText(r, start, end), span: { row: r, col: start, width: end - start + 1, height: 1 } });
        if (message) this.diag(r, start, end, message);
        if (i < cols.length) start = cols[i]!;
      }
    }
  }

  // ---- 7. group labels, edge labels, free text ------------------------------

  labelGroups() {
    for (const grp of this.groups) {
      if (grp.label) continue;
      const b = grp.box;
      const children = this.nodes.filter((n) => boxContains(b, spanBox(n.span)));
      const inner = this.groups.filter((o) => o !== grp && boxContains(b, o.box));
      const firstChildRow = Math.min(...children.map((n) => n.span.row), ...inner.map((o) => o.box.top), b.bottom);
      const rowRuns = this.runs.filter(
        (r) => !r.used && r.row > b.top && r.row < firstChildRow && r.c0 > b.left && r.c1 < b.rightCols[r.row - b.top]!,
      );
      if (!rowRuns.length) continue;
      const row = Math.min(...rowRuns.map((r) => r.row));
      const titleRuns = rowRuns.filter((r) => r.row === row);
      grp.label = stripParens(titleRuns.map((r) => r.text).join(' '));
      for (const r of titleRuns) r.used = 'group';
    }
  }

  attachLabels() {
    interface Seg {
      edge: number;
      orient: 'h' | 'v';
      fixed: number;
      a: number;
      b: number;
    }
    const segs: Seg[] = [];
    this.edges.forEach((e, ei) => {
      const p = e.path;
      let i = 0;
      while (i < p.length) {
        let j = i;
        const horiz = j + 1 < p.length && p[j + 1]!.row === p[i]!.row;
        while (j + 1 < p.length && (horiz ? p[j + 1]!.row === p[i]!.row : p[j + 1]!.col === p[i]!.col)) j++;
        if (j === i && p.length > 1) {
          i++;
          continue;
        }
        const cells = p.slice(i, j + 1);
        if (horiz || (cells.length === 1 && hasPort(this.ch(cells[0]!.row, cells[0]!.col), 'E'))) {
          segs.push({ edge: ei, orient: 'h', fixed: p[i]!.row, a: Math.min(...cells.map((x) => x.col)), b: Math.max(...cells.map((x) => x.col)) });
        } else {
          segs.push({ edge: ei, orient: 'v', fixed: p[i]!.col, a: Math.min(...cells.map((x) => x.row)), b: Math.max(...cells.map((x) => x.row)) });
        }
        i = j + 1;
      }
    });
    if (!segs.length) return;

    for (const run of this.runs) {
      if (run.used) continue;
      const limit = run.paren ? 8 : 3;
      let best: { seg: Seg; dist: number }[] = [];
      for (const s of segs) {
        let dist: number;
        if (s.orient === 'v') {
          if (run.row < s.a || run.row > s.b) continue;
          if (run.c1 < s.fixed) dist = s.fixed - run.c1 - 1;
          else if (run.c0 > s.fixed) dist = run.c0 - s.fixed - 1;
          else continue;
        } else {
          if (run.row === s.fixed) continue;
          if (run.c0 < s.a - 2 || run.c1 > s.b + 2) continue;
          const rowGap = Math.abs(run.row - s.fixed) - 1;
          if (rowGap > 1) continue; // at most one blank row between a label and its line
          dist = rowGap * 2;
        }
        if (dist > limit) continue;
        if (!best.length || dist < best[0]!.dist) best = [{ seg: s, dist }];
        else if (dist === best[0]!.dist) best.push({ seg: s, dist });
      }
      const edgesHit = [...new Set(best.map((b) => b.seg.edge))];
      if (!edgesHit.length) continue;
      let chosen = edgesHit[0]!;
      if (edgesHit.length > 1) {
        const unlabeled = edgesHit.filter((e) => this.edges[e]!.labels.length === 0);
        // prefer the line the text sits to the right of / below
        const after = best.filter((b) => (b.seg.orient === 'v' ? run.c0 > b.seg.fixed : run.row > b.seg.fixed)).map((b) => b.seg.edge);
        chosen = unlabeled.find((e) => after.includes(e)) ?? unlabeled[0] ?? after[0] ?? chosen;
        this.penalty += 0.05;
        this.warnings.push(`Label "${stripParens(run.text)}" is equally close to two lines; attached it to one of them.`);
        this.diag(run.row, run.c0, run.c1, 'Ambiguous label: equally close to two lines.', 'info');
      }
      this.edges[chosen]!.labels.push(stripParens(run.text));
      this.edges[chosen]!.labelRuns.push(run);
      run.used = 'label';
    }
  }

  collectFreeText() {
    const free = this.runs.filter((r) => !r.used).sort((a, b) => a.row - b.row || a.c0 - b.c0);
    const merged: { lines: string[]; row: number; c0: number; c1: number; lastRow: number; runs: Run[] }[] = [];
    for (const run of free) {
      const prev = merged.find((m) => m.lastRow === run.row - 1 && m.c0 === run.c0);
      if (prev) {
        prev.lines.push(run.text);
        prev.lastRow = run.row;
        prev.c1 = Math.max(prev.c1, run.c1);
        prev.runs.push(run);
      } else {
        merged.push({ lines: [run.text], row: run.row, c0: run.c0, c1: run.c1, lastRow: run.row, runs: [run] });
      }
      run.used = 'text';
    }
    for (const m of merged) {
      this.texts.push({
        text: m.lines.join('\n'),
        span: { row: m.row, col: m.c0, width: m.c1 - m.c0 + 1, height: m.lastRow - m.row + 1 },
      });
      const isLabelish = m.runs.some((r) => r.paren);
      this.penalty += isLabelish ? 0.1 : 0.04;
      for (const r of m.runs) {
        this.diag(
          r.row,
          r.c0,
          r.c1,
          r.paren
            ? 'This looks like an edge label, but no line is close enough to attach it to. Kept as free text.'
            : 'Not attached to any box or line. Kept as free text.',
        );
      }
      if (isLabelish) this.warnings.push(`Could not attach "${m.lines.join(' ')}" to a line; kept it as free text.`);
    }
  }

  // ---- 8. assemble ---------------------------------------------------------

  run(): DiagramIR {
    this.findNodes();
    this.protectParens();
    this.acceptConnectors();
    this.buildRuns();
    this.buildLinks();
    this.buildBridges();
    this.buildEdges();
    this.labelGroups();
    this.attachLabels();
    this.collectFreeText();

    // group membership: innermost containing group
    const groupArea = (g: GroupRec) => g.span.width * g.span.height;
    const sortedGroups = [...this.groups].sort((a, b) => groupArea(a) - groupArea(b));
    for (const n of this.nodes) {
      const g = sortedGroups.find((x) => boxContains(x.box, spanBox(n.span)));
      if (g) n.groupId = g.id;
    }

    const byReading = (a: { span: Span }, b: { span: Span }) => a.span.row - b.span.row || a.span.col - b.span.col;
    const nodes: DiagramNode[] = [...this.nodes].sort(byReading).map(({ source: _s, ...n }) => n);
    const groups: DiagramGroup[] = [...this.groups].sort(byReading).map(({ box: _b, ...g }) => g);
    const edges: DiagramEdge[] = [...this.edges]
      .sort((a, b) => a.minKey - b.minKey)
      .map(({ labels, labelRuns, minKey: _m, ...e }, i) => ({
        id: this.reserve(`e${i + 1}`),
        from: e.from,
        to: e.to,
        ...(labels.length ? { label: labels.join(' ') } : {}),
        arrowStart: e.arrowStart,
        arrowEnd: e.arrowEnd,
        style: e.style,
        path: e.path,
        ...(labelRuns.length ? { labelSpan: runsSpan(labelRuns) } : {}),
      }));
    const texts: DiagramText[] = [...this.texts].sort(byReading).map((t, i) => ({ id: this.reserve(`t${i + 1}`), ...t }));

    let confidence = 1 - this.penalty;
    if (nodes.length === 0) confidence = 0;
    else if (edges.length === 0 && nodes.length > 1) confidence -= 0.2;
    confidence = Math.round(Math.min(1, Math.max(0, confidence)) * 100) / 100;

    return {
      nodes,
      edges,
      groups,
      texts,
      warnings: this.warnings,
      confidence,
      meta: { source: 'parser', layoutHint: 'flow', gridWidth: this.W, gridHeight: this.H },
    };
  }
}

function runsSpan(runs: Run[]): Span {
  const row = Math.min(...runs.map((r) => r.row));
  const col = Math.min(...runs.map((r) => r.c0));
  const right = Math.max(...runs.map((r) => r.c1));
  const bottom = Math.max(...runs.map((r) => r.row));
  return { row, col, width: right - col + 1, height: bottom - row + 1 };
}

function spanBox(s: Span) {
  return { top: s.row, left: s.col, bottom: s.row + s.height - 1, right: s.col + s.width - 1 };
}

// ---------------------------------------------------------------------------

/** Parse LLM-style ASCII art into the diagram IR. Deterministic and offline. */
export function parse(input: string, options: ParseOptions = {}): ParseResult {
  const { grid, warnings } = normalize(input, options);
  const meta = { source: 'parser' as const, gridWidth: grid.width, gridHeight: grid.height };
  const empty = (extra: string[]): DiagramIR => ({
    nodes: [],
    edges: [],
    groups: [],
    texts: [],
    warnings: [...warnings, ...extra],
    confidence: 0,
    meta,
  });

  if (grid.height === 0) return { ir: empty(['The input is empty.']), diagnostics: [], grid };

  const unsupported = detectUnsupported(grid);
  if (unsupported) return { ir: empty([unsupported.message]), diagnostics: [], unsupported, grid };

  if (isTreeDiagram(grid)) {
    const used = new Set<string>();
    const newId = (label: string) => {
      const base = slugify(label.split('\n')[0]!) || 'node';
      let id = base;
      for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
      used.add(id);
      return id;
    };
    const { nodes, edges } = parseTree(grid, newId);
    for (const e of edges) {
      let id = e.id;
      for (let i = 2; used.has(id); i++) id = `${e.id}-${i}`;
      used.add(id);
      e.id = id;
    }
    return {
      ir: { nodes, edges, groups: [], texts: [], warnings, confidence: nodes.length ? 1 : 0, meta: { ...meta, layoutHint: 'tree' } },
      diagnostics: [],
      grid,
    };
  }

  const parser = new GridParser(grid, options);
  const ir = parser.run();
  ir.warnings = [...warnings, ...ir.warnings];
  return { ir, diagnostics: parser.diagnostics, grid };
}
