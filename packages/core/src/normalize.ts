import { graphemes, graphemeWidth } from './width.js';

/** Marks the second cell of a wide (2-column) character. */
export const WIDE_CONTINUATION = '';

export interface SourceRow {
  /** 0-based line number in the original input. */
  line: number;
  /** UTF-16 offset in that line where each cell's character starts / ends. */
  start: number[];
  end: number[];
}

export interface Grid {
  /** cells[row][col]: one grapheme, ' ' for blank, '' for the right half of a wide character. */
  cells: string[][];
  width: number;
  height: number;
  /** Maps every grid row back to the original input, so the editor can highlight characters. */
  src: SourceRow[];
  /** The normalized text, one line per row. */
  text: string;
}

export interface NormalizeOptions {
  tabSize?: number;
}

export interface NormalizeResult {
  grid: Grid;
  warnings: string[];
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const ODD_SPACE = /^[\u00A0\u1680\u2000-\u200A\u202F\u205F]$/;
const IDEOGRAPHIC_SPACE = '\u3000';
const INVISIBLE = /^[\u200B\u2060\uFEFF\u00AD]$/;
const DIAGRAM_CHARS = /[─━│┃┌┐└┘├┤┬┴┼╭╮╰╯═║╔╗╚╝\[\]<>▶◀▲▼►◄→←↑↓|+\-]/g;

interface Block {
  first: number; // first content line (inclusive)
  last: number; // last content line (exclusive)
}

function findFencedBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let open: { marker: string; first: number } | null = null;
  lines.forEach((line, i) => {
    const m = FENCE.exec(line);
    if (!m) return;
    const marker = m[1]!;
    if (!open) {
      open = { marker, first: i + 1 };
    } else if (marker[0] === open.marker[0] && marker.length >= open.marker.length && line.trim() === marker) {
      blocks.push({ first: open.first, last: i });
      open = null;
    }
  });
  if (open) blocks.push({ first: (open as { first: number }).first, last: lines.length });
  return blocks;
}

function score(lines: string[]): number {
  let s = 0;
  for (const l of lines) s += (l.match(DIAGRAM_CHARS) ?? []).length;
  return s;
}

/**
 * Normalize raw pasted text into a 2D grid of display cells.
 *
 * - picks the most diagram-like fenced code block when markdown fences are present
 * - expands tabs, replaces NBSP and other unusual spaces, removes invisible characters
 * - gives wide characters (CJK, emoji) two cells so columns line up
 * - removes trailing blanks, blank edge rows and common indentation
 */
export function normalize(input: string, options: NormalizeOptions = {}): NormalizeResult {
  const tabSize = Math.max(1, options.tabSize ?? 4);
  const warnings: string[] = [];
  const lines = input.split(/\r\n|\r|\n/);

  let lineIdx: number[] = lines.map((_, i) => i);
  const blocks = findFencedBlocks(lines);
  if (blocks.length > 0) {
    let best = blocks[0]!;
    let bestScore = -1;
    for (const b of blocks) {
      const s = score(lines.slice(b.first, b.last));
      if (s > bestScore) {
        best = b;
        bestScore = s;
      }
    }
    lineIdx = [];
    for (let i = best.first; i < best.last; i++) lineIdx.push(i);
    const outside = lines.some(
      (l, i) => (i < best.first - 1 || i > best.last) && l.trim() !== '' && !FENCE.test(l),
    );
    if (outside || blocks.length > 1) {
      warnings.push('Used the most diagram-like code block; text outside it was ignored.');
    }
  }

  let rows: { cells: string[]; start: number[]; end: number[]; line: number }[] = lineIdx.map((li) => {
    const line = lines[li]!;
    const cells: string[] = [];
    const start: number[] = [];
    const end: number[] = [];
    const push = (ch: string, s: number, e: number) => {
      cells.push(ch);
      start.push(s);
      end.push(e);
    };
    for (const { segment, index } of graphemes(line)) {
      const e = index + segment.length;
      if (segment === '\t') {
        const n = tabSize - (cells.length % tabSize);
        for (let k = 0; k < n; k++) push(' ', index, e);
        continue;
      }
      if (ODD_SPACE.test(segment)) {
        push(' ', index, e);
        continue;
      }
      if (segment === IDEOGRAPHIC_SPACE) {
        push(' ', index, e);
        push(' ', index, e);
        continue;
      }
      if (INVISIBLE.test(segment)) continue;
      const w = graphemeWidth(segment);
      if (w === 0) {
        if (cells.length > 0 && segment.codePointAt(0)! >= 0x20) {
          const last = cells.length - 1;
          cells[last] += segment;
          end[last] = e;
        }
        continue;
      }
      push(segment, index, e);
      if (w === 2) push(WIDE_CONTINUATION, index, e);
    }
    // trim trailing blanks
    while (cells.length > 0 && cells[cells.length - 1] === ' ') {
      cells.pop();
      start.pop();
      end.pop();
    }
    return { cells, start, end, line: li };
  });

  while (rows.length > 0 && rows[0]!.cells.length === 0) rows.shift();
  while (rows.length > 0 && rows[rows.length - 1]!.cells.length === 0) rows.pop();

  let indent = Infinity;
  for (const r of rows) {
    if (r.cells.length === 0) continue;
    let k = 0;
    while (k < r.cells.length && r.cells[k] === ' ') k++;
    indent = Math.min(indent, k);
  }
  if (indent === Infinity) indent = 0;
  if (indent > 0) {
    rows = rows.map((r) => ({
      ...r,
      cells: r.cells.slice(indent),
      start: r.start.slice(indent),
      end: r.end.slice(indent),
    }));
  }

  const width = rows.reduce((m, r) => Math.max(m, r.cells.length), 0);
  const cells: string[][] = [];
  const src: SourceRow[] = [];
  for (const r of rows) {
    const lineLen = lines[r.line]!.length;
    while (r.cells.length < width) {
      r.cells.push(' ');
      r.start.push(lineLen);
      r.end.push(lineLen);
    }
    cells.push(r.cells);
    src.push({ line: r.line, start: r.start, end: r.end });
  }

  return {
    grid: {
      cells,
      width,
      height: cells.length,
      src,
      text: cells.map((r) => r.join('').replace(/ +$/, '')).join('\n'),
    },
    warnings,
  };
}
