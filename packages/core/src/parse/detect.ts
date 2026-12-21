import type { Grid } from '../normalize.js';
import { findBoxes, isBorderCell } from './boxes.js';

export type UnsupportedKind = 'sequence' | 'table' | 'er';

export interface UnsupportedInfo {
  kind: UnsupportedKind;
  message: string;
}

const MESSAGES: Record<UnsupportedKind, string> = {
  sequence:
    'This looks like a sequence diagram (lifelines with messages between them). Sequence diagrams are not supported yet; try asking the AI for a Mermaid sequenceDiagram instead.',
  table: 'This looks like a table, not a diagram. Tables are not supported yet.',
  er: "This looks like an ER diagram with crow's-foot notation. ER diagrams are not supported yet; boxes and plain arrows work best.",
};

const MD_TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const GRID_TABLE_SEPARATOR = /^\s*\+(?:[-=]{2,}\+){2,}\s*$/;
const GRID_TABLE_ROW = /^\s*\|(?:[^|]*\|){2,}\s*$/;
const CROWS_FOOT_STRONG = /\}o|o\{|\}\||\|\{/g;
const CROWS_FOOT_WEAK = /\|\|--|--\|\||\|o--|--o\|/g;
const VERTICAL = new Set([...'│|┆╎┊:║┃']);
const HORIZONTAL = new Set([...'─-━═┄╌.']);
const ARROWHEAD_H = new Set([...'><▶◀►◄→←']);

function detectTable(lines: string[]): boolean {
  if (lines.some((l) => MD_TABLE_SEPARATOR.test(l) && l.includes('|'))) {
    return lines.filter((l) => l.trim().startsWith('|') || l.split('|').length > 2).length >= 2;
  }
  // Grid tables (+---+---+): a row next to a separator has a | under every +.
  // Box diagrams also produce +----+----+ (a line leaving a box bottom), but
  // their neighbouring rows never line up with all the junctions.
  let aligned = 0;
  lines.forEach((l, i) => {
    if (!GRID_TABLE_SEPARATOR.test(l)) return;
    const plus = [...l].flatMap((ch, c) => (ch === '+' ? [c] : []));
    for (const n of [lines[i - 1], lines[i + 1]]) {
      if (n && GRID_TABLE_ROW.test(n) && plus.every((c) => n[c] === '|')) {
        aligned++;
        break;
      }
    }
  });
  return aligned >= 2;
}

function detectER(text: string): boolean {
  const strong = (text.match(CROWS_FOOT_STRONG) ?? []).length;
  const weak = (text.match(CROWS_FOOT_WEAK) ?? []).length;
  return strong >= 1 || weak >= 2;
}

/**
 * Lifelines: two or more long vertical runs that are not box borders, with at
 * least two horizontal arrows running between them.
 */
function detectSequence(g: Grid): boolean {
  if (g.height < 4) return false;
  const boxes = findBoxes(g);
  const onBorder = (r: number, c: number) => boxes.some((b) => isBorderCell(b, r, c));
  const lifelines: number[] = [];
  for (let c = 0; c < g.width; c++) {
    let run = 0;
    let best = 0;
    for (let r = 0; r < g.height; r++) {
      const ch = g.cells[r]![c]!;
      if ((VERTICAL.has(ch) || ch === '├' || ch === '┤' || ch === '┼') && !onBorder(r, c)) {
        run++;
        best = Math.max(best, run);
      } else if (ch === ' ' && run > 0 && r + 1 < g.height && VERTICAL.has(g.cells[r + 1]![c]!)) {
        // tolerate a single gap (labels drawn across the lifeline)
      } else {
        run = 0;
      }
    }
    if (best >= 4) lifelines.push(c);
  }
  // merge adjacent columns
  const lines = lifelines.filter((c, i) => i === 0 || c - lifelines[i - 1]! > 1);
  if (lines.length < 2) return false;

  let messages = 0;
  for (let r = 0; r < g.height; r++) {
    const row = g.cells[r]!;
    for (let i = 0; i + 1 < lines.length; i++) {
      const a = lines[i]!;
      const b = lines[i + 1]!;
      let horiz = 0;
      let head = false;
      for (let c = a + 1; c < b; c++) {
        const ch = row[c]!;
        if (HORIZONTAL.has(ch)) horiz++;
        if (ARROWHEAD_H.has(ch)) head = true;
      }
      const touchesA = HORIZONTAL.has(row[a + 1] ?? '') || ARROWHEAD_H.has(row[a + 1] ?? '') || row[a] === '├';
      const touchesB = HORIZONTAL.has(row[b - 1] ?? '') || ARROWHEAD_H.has(row[b - 1] ?? '') || row[b] === '┤';
      if (head && horiz >= 2 && touchesA && touchesB) messages++;
    }
  }
  return messages >= 2;
}

export function detectUnsupported(g: Grid): UnsupportedInfo | undefined {
  const lines = g.text.split('\n');
  let kind: UnsupportedKind | undefined;
  if (detectER(g.text)) kind = 'er';
  else if (detectTable(lines)) kind = 'table';
  else if (detectSequence(g)) kind = 'sequence';
  return kind ? { kind, message: MESSAGES[kind] } : undefined;
}
