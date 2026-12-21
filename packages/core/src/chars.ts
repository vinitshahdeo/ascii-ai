/** Character classes for connectors, boxes and arrowheads. */

export type Dir = 'N' | 'E' | 'S' | 'W';
export const DIRS: readonly Dir[] = ['N', 'E', 'S', 'W'];
export const DELTA: Record<Dir, readonly [number, number]> = {
  N: [-1, 0],
  E: [0, 1],
  S: [1, 0],
  W: [0, -1],
};
export const OPPOSITE: Record<Dir, Dir> = { N: 'S', S: 'N', E: 'W', W: 'E' };
export const isHorizontal = (d: Dir) => d === 'E' || d === 'W';

export type LineStyle = 'solid' | 'dashed' | 'double';

export interface ConnectorInfo {
  ports: readonly Dir[];
  style: LineStyle;
  /** Arrowhead: the direction(s) it points to. */
  points?: readonly Dir[];
  /** ASCII characters that are also ordinary text ("-", "|", "v", ...). */
  ambiguous?: boolean;
  /** Straight line piece (used for crossing hops). */
  straight?: 'h' | 'v';
  /** Joins three or four directions. */
  junction?: boolean;
}

const H: Dir[] = ['E', 'W'];
const V: Dir[] = ['N', 'S'];
const ALL: Dir[] = ['N', 'E', 'S', 'W'];

const table = new Map<string, ConnectorInfo>();
function def(chars: string, info: ConnectorInfo) {
  for (const ch of chars) table.set(ch, info);
}

// Horizontal lines
def('─━╴╶╸╺', { ports: H, style: 'solid', straight: 'h' });
def('┄┅┈┉╌╍', { ports: H, style: 'dashed', straight: 'h' });
def('═', { ports: H, style: 'double', straight: 'h' });
def('-', { ports: H, style: 'solid', straight: 'h', ambiguous: true });
def('=', { ports: H, style: 'double', straight: 'h', ambiguous: true });
def('.·', { ports: H, style: 'dashed', straight: 'h', ambiguous: true });
// Vertical lines
def('│┃╵╷╹╻', { ports: V, style: 'solid', straight: 'v' });
def('┆┇┊┋╎╏', { ports: V, style: 'dashed', straight: 'v' });
def('║', { ports: V, style: 'double', straight: 'v' });
def('|', { ports: V, style: 'solid', straight: 'v', ambiguous: true });
def(':', { ports: V, style: 'dashed', straight: 'v', ambiguous: true });
// Corners
def('┌╭┏┍┎', { ports: ['E', 'S'], style: 'solid' });
def('╔╒╓', { ports: ['E', 'S'], style: 'double' });
def('┐╮┓┑┒', { ports: ['W', 'S'], style: 'solid' });
def('╗╕╖', { ports: ['W', 'S'], style: 'double' });
def('└╰┗┕┖', { ports: ['N', 'E'], style: 'solid' });
def('╚╘╙', { ports: ['N', 'E'], style: 'double' });
def('┘╯┛┙┚', { ports: ['N', 'W'], style: 'solid' });
def('╝╛╜', { ports: ['N', 'W'], style: 'double' });
// Junctions
def('├┣┝┞┟┠┡┢', { ports: ['N', 'S', 'E'], style: 'solid', junction: true });
def('╠╞╟', { ports: ['N', 'S', 'E'], style: 'double', junction: true });
def('┤┫┥┦┧┨┩┪', { ports: ['N', 'S', 'W'], style: 'solid', junction: true });
def('╣╡╢', { ports: ['N', 'S', 'W'], style: 'double', junction: true });
def('┬┳┯┰┭┮┱┲', { ports: ['W', 'E', 'S'], style: 'solid', junction: true });
def('╦╤╥', { ports: ['W', 'E', 'S'], style: 'double', junction: true });
def('┴┻┷┸┵┶┹┺', { ports: ['W', 'E', 'N'], style: 'solid', junction: true });
def('╩╧╨', { ports: ['W', 'E', 'N'], style: 'double', junction: true });
def('┼╋┿╂╀╁╃╄╅╆╇╈╉╊', { ports: ALL, style: 'solid', junction: true });
def('╬╪╫', { ports: ALL, style: 'double', junction: true });
def('+', { ports: ALL, style: 'solid', junction: true, ambiguous: true });
// Arrowheads
def('▶►▸▷→⟶⇒⇨➜➔➞⟹⇾➡', { ports: H, style: 'solid', points: ['E'] });
def('◀◄◂◁←⟵⇐⇦⬅', { ports: H, style: 'solid', points: ['W'] });
def('▲▴△↑⇑⬆', { ports: V, style: 'solid', points: ['N'] });
def('▼▾▽↓⇓⬇', { ports: V, style: 'solid', points: ['S'] });
def('↔⟷⇔', { ports: H, style: 'solid', points: ['E', 'W'] });
def('↕⇕', { ports: V, style: 'solid', points: ['N', 'S'] });
def('>', { ports: H, style: 'solid', points: ['E'], ambiguous: true });
def('<', { ports: H, style: 'solid', points: ['W'], ambiguous: true });
def('^', { ports: V, style: 'solid', points: ['N'], ambiguous: true });
def('vV', { ports: V, style: 'solid', points: ['S'], ambiguous: true });

export function connectorInfo(ch: string): ConnectorInfo | undefined {
  return table.get(ch);
}

export function hasPort(ch: string, d: Dir): boolean {
  return table.get(ch)?.ports.includes(d) ?? false;
}

// Box borders
export const BOX_TOP_LEFT = new Set([...'┌╭╔┏┍┎╒╓+']);
export const BOX_TOP_RIGHT = new Set([...'┐╮╗┓┑┒╕╖+']);
export const BOX_BOTTOM_LEFT = new Set([...'└╰╚┗┕┖╘╙+']);
export const BOX_BOTTOM_RIGHT = new Set([...'┘╯╝┛┙┚╛╜+']);
/** Characters allowed along a box's top or bottom border. */
export const BOX_H = new Set([...'─━═┄┅┈┉╌╍-=┬┴┼┳┻╦╩╤╧╥╨┯┷╋╬╪+']);
/** Characters allowed along a box's left or right border. */
export const BOX_V = new Set([...'│┃║┆┇┊┋╎╏|├┤┼┣┫╠╣╞╡╟╢┝┥╋╬╫+']);
export const ROUNDED_CORNERS = new Set([...'╭╮╰╯']);
export const DOUBLE_CORNERS = new Set([...'╔╗╚╝']);

export const isBlank = (ch: string | undefined) => ch === undefined || ch === ' ';
export const isWordChar = (ch: string | undefined) => ch !== undefined && /^[\p{L}\p{N}_]/u.test(ch);
