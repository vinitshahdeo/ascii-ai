import { graphemes, graphemeWidth } from '../width.js';
import {
  FONT_SIZE,
  ICON_GAP,
  ICON_SIZE,
  LABEL_FONT_SIZE,
  LABEL_LINE_HEIGHT,
  LINE_HEIGHT,
  NODE_PAD_X,
  NODE_PAD_Y,
  type MeasureText,
} from './types.js';

const NARROW = new Set([...'iljtfr.,:;!|\'"`()[]{} ']);
const WIDE = new Set([...'mwMW@%']);

/**
 * Font-metrics estimate for a sans-serif UI font (Inter, Helvetica, system-ui).
 * Good to within ~10%, which is all the layout needs; the browser passes a canvas-based measurer.
 */
export const estimateTextWidth: MeasureText = (text, fontSize, weight = 'normal') => {
  let em = 0;
  for (const { segment } of graphemes(text)) {
    if (graphemeWidth(segment) === 2) em += 1.05;
    else if (NARROW.has(segment)) em += 0.3;
    else if (WIDE.has(segment)) em += 0.85;
    else if (/[A-Z]/.test(segment)) em += 0.67;
    else if (/[0-9]/.test(segment)) em += 0.58;
    else em += 0.54;
  }
  return em * fontSize * (weight === 'bold' ? 1.06 : 1);
};

export function textBlockSize(text: string, measure: MeasureText, fontSize: number, lineHeight: number) {
  const lines = text.split('\n');
  return {
    width: Math.max(0, ...lines.map((l) => measure(l, fontSize))),
    height: lines.length * lineHeight,
  };
}

/** The smallest box that fits a node's label (plus icon). */
export function nodeContentSize(label: string, measure: MeasureText, withIcon: boolean, shape: string) {
  const t = textBlockSize(label || ' ', measure, FONT_SIZE, LINE_HEIGHT);
  let width = t.width + 2 * NODE_PAD_X + (withIcon ? ICON_SIZE + ICON_GAP : 0);
  let height = t.height + 2 * NODE_PAD_Y;
  if (shape === 'cylinder') height += 14;
  if (shape === 'queue') width += 20;
  if (shape === 'cloud') {
    width *= 1.3;
    height *= 1.5;
  }
  if (shape === 'actor') height += 30;
  return { width: Math.max(width, 64), height: Math.max(height, 40) };
}

export function edgeLabelSize(label: string, measure: MeasureText) {
  const t = textBlockSize(label, measure, LABEL_FONT_SIZE, LABEL_LINE_HEIGHT);
  return { width: t.width + 12, height: t.height + 6 };
}
