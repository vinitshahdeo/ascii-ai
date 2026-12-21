import {
  BOX_BOTTOM_LEFT,
  BOX_BOTTOM_RIGHT,
  BOX_H,
  BOX_TOP_LEFT,
  BOX_TOP_RIGHT,
  BOX_V,
  DOUBLE_CORNERS,
  ROUNDED_CORNERS,
  isWordChar,
} from '../chars.js';
import type { Grid } from '../normalize.js';

export interface Box {
  top: number;
  left: number;
  bottom: number;
  /** Right border column on the top and bottom rows. */
  right: number;
  /** Right border column for each row from top to bottom (LLM boxes are often ragged by one). */
  rightCols: number[];
  style: 'rect' | 'rounded' | 'double';
  /** A title embedded in the top border, e.g. ┌── VPC ──┐. */
  title?: { text: string; row: number; c0: number; c1: number };
}

const STRAIGHT_V = new Set([...'│┃║|']);
const UNICODE_ONLY_CORNER = (ch: string) => ch !== '+';
const TITLE_STOP = new Set([...'[]│|┃║<>▶◀►◄']);

function at(g: Grid, r: number, c: number): string {
  return g.cells[r]?.[c] ?? ' ';
}

function tryClose(g: Grid, r0: number, c0: number, c1: number): Omit<Box, 'title' | 'style'> | null {
  const rightCols: number[] = [c1];
  for (let r = r0 + 1; r < g.height; r++) {
    const left = at(g, r, c0);
    if (BOX_BOTTOM_LEFT.has(left) && r >= r0 + 2) {
      let ok = BOX_BOTTOM_RIGHT.has(at(g, r, c1));
      for (let c = c0 + 1; ok && c < c1; c++) ok = BOX_H.has(at(g, r, c));
      if (ok) return { top: r0, left: c0, bottom: r, right: c1, rightCols: [...rightCols, c1] };
      if (UNICODE_ONLY_CORNER(left)) return null;
    }
    if (!BOX_V.has(left)) return null;
    // right border of this row, allowing one column of raggedness
    const exact = at(g, r, c1);
    if (BOX_V.has(exact)) {
      rightCols.push(c1);
    } else if (STRAIGHT_V.has(at(g, r, c1 - 1)) && c1 - 1 > c0 + 1) {
      rightCols.push(c1 - 1);
    } else if (STRAIGHT_V.has(at(g, r, c1 + 1)) && exact === ' ') {
      rightCols.push(c1 + 1);
    } else {
      return null;
    }
  }
  return null;
}

function tryBox(g: Grid, r0: number, c0: number): Box | null {
  let title: Box['title'];
  let titleStart = -1;
  let titleSeen = false;
  for (let c = c0 + 1; c < g.width; c++) {
    const ch = at(g, r0, c);
    const inTitle = titleStart >= 0;
    if (!inTitle && BOX_TOP_RIGHT.has(ch) && c - c0 >= 2) {
      const closed = tryClose(g, r0, c0, c);
      if (closed) {
        const corner = at(g, r0, c0);
        const style = ROUNDED_CORNERS.has(corner) ? 'rounded' : DOUBLE_CORNERS.has(corner) ? 'double' : 'rect';
        return { ...closed, style, ...(title ? { title } : {}) };
      }
      if (UNICODE_ONLY_CORNER(ch)) return null;
      continue;
    }
    if (BOX_H.has(ch) && ch !== '+') {
      if (inTitle) {
        // a dash inside a word ("us-east-1") stays part of the title
        if (isWordChar(at(g, r0, c - 1)) && isWordChar(at(g, r0, c + 1))) continue;
        const text = g.cells[r0]!.slice(titleStart, c).join('').trim();
        if (text) title = { text, row: r0, c0: titleStart, c1: c - 1 };
        titleStart = -1;
        titleSeen = true;
      }
      continue;
    }
    if (ch === '+') {
      if (inTitle) return null;
      continue;
    }
    // any other character starts (or continues) an embedded title
    if (TITLE_STOP.has(ch)) return null;
    if (inTitle) continue;
    if (titleSeen) return null;
    if (!BOX_H.has(at(g, r0, c - 1)) && at(g, r0, c - 1) !== '+' && c - 1 !== c0) return null;
    titleStart = c;
  }
  return null;
}

/** Finds closed rectangles drawn with Unicode box characters or ASCII + - |. */
export function findBoxes(g: Grid): Box[] {
  const boxes: Box[] = [];
  for (let r = 0; r < g.height; r++) {
    for (let c = 0; c < g.width; c++) {
      if (!BOX_TOP_LEFT.has(at(g, r, c))) continue;
      const box = tryBox(g, r, c);
      if (box) boxes.push(box);
    }
  }
  return boxes;
}

/** True when `inner` lies strictly inside `outer`'s border. */
export function boxContains(outer: Box, inner: { top: number; left: number; bottom: number; right: number }): boolean {
  const outerRight = Math.min(...outer.rightCols);
  return inner.top > outer.top && inner.bottom < outer.bottom && inner.left > outer.left && inner.right < outerRight;
}

export function isBorderCell(box: Box, r: number, c: number): boolean {
  if (r < box.top || r > box.bottom) return false;
  if (r === box.top || r === box.bottom) return c >= box.left && c <= box.right;
  return c === box.left || c === box.rightCols[r - box.top];
}

export function isInsideBox(box: Box, r: number, c: number): boolean {
  if (r <= box.top || r >= box.bottom) return false;
  return c > box.left && c < box.rightCols[r - box.top]!;
}
