import type { EdgeStyle, NodeShape } from '../ir.js';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutNode extends Rect {
  id: string;
  label: string;
  /** Shape to draw, after semantic shapes were applied (or not). */
  shape: NodeShape;
  kind?: string;
  groupId?: string;
}

export interface LayoutGroup extends Rect {
  id: string;
  label?: string;
  /** 0 for outermost groups; renderers draw lower depths first. */
  depth: number;
  parentId?: string;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  /** Orthogonal polyline from the source's border to the target's border. */
  points: Point[];
  label?: string;
  /** Center of the label; it always sits on its own edge. */
  labelAt?: Point;
  labelSize?: { width: number; height: number };
  arrowStart: boolean;
  arrowEnd: boolean;
  style: EdgeStyle;
}

export interface LayoutText extends Rect {
  id: string;
  text: string;
}

export interface DiagramLayout {
  nodes: LayoutNode[];
  groups: LayoutGroup[];
  edges: LayoutEdge[];
  texts: LayoutText[];
  width: number;
  height: number;
}

/** Measures the width of a single line of text in pixels. */
export type MeasureText = (text: string, fontSize: number, weight?: 'normal' | 'bold') => number;

export type LayoutMode = 'faithful' | 'auto';
export type Direction = 'LR' | 'TB';

export interface LayoutOptions {
  /** 'faithful' keeps the ASCII positions (default); 'auto' runs ELK's layered layout. */
  mode?: LayoutMode;
  /** Direction for auto layout. */
  direction?: Direction;
  /** Map semantic kinds to shapes (database → cylinder, ...). */
  semantic?: boolean;
  /** Leave room for an icon left of each label that has a known kind. */
  icons?: boolean;
  /** Text measurement; defaults to a font-metrics estimate that needs no DOM. */
  measure?: MeasureText;
}

export const FONT_SIZE = 14;
export const LABEL_FONT_SIZE = 12;
export const LINE_HEIGHT = 18;
export const LABEL_LINE_HEIGHT = 16;
export const ICON_SIZE = 18;
export const ICON_GAP = 6;
export const NODE_PAD_X = 16;
export const NODE_PAD_Y = 11;
export const MARGIN = 24;
