export type RenderStyle = 'clean' | 'sketch';
export type Theme = 'light' | 'dark';

export interface KindColors {
  fill: string;
  stroke: string;
  /** Icon and accent color. */
  accent: string;
}

export interface Palette {
  background: string;
  text: string;
  muted: string;
  edge: string;
  node: KindColors;
  group: { fill: string; stroke: string; text: string };
  kinds: Record<string, KindColors>;
  fontFamily: string;
}

const SANS = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const HAND = "Excalifont, Virgil, 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";

const KIND_HUES: Record<string, [light: KindColors, dark: KindColors]> = {
  database: [
    { fill: '#eff6ff', stroke: '#93c5fd', accent: '#2563eb' },
    { fill: '#172554', stroke: '#3b82f6', accent: '#93c5fd' },
  ],
  cache: [
    { fill: '#fef2f2', stroke: '#fca5a5', accent: '#dc2626' },
    { fill: '#450a0a', stroke: '#ef4444', accent: '#fca5a5' },
  ],
  queue: [
    { fill: '#fffbeb', stroke: '#fcd34d', accent: '#d97706' },
    { fill: '#451a03', stroke: '#f59e0b', accent: '#fcd34d' },
  ],
  loadbalancer: [
    { fill: '#f0fdf4', stroke: '#86efac', accent: '#16a34a' },
    { fill: '#052e16', stroke: '#22c55e', accent: '#86efac' },
  ],
  gateway: [
    { fill: '#f5f3ff', stroke: '#c4b5fd', accent: '#7c3aed' },
    { fill: '#2e1065', stroke: '#8b5cf6', accent: '#c4b5fd' },
  ],
  cdn: [
    { fill: '#ecfeff', stroke: '#67e8f9', accent: '#0891b2' },
    { fill: '#083344', stroke: '#06b6d4', accent: '#67e8f9' },
  ],
  storage: [
    { fill: '#fff7ed', stroke: '#fdba74', accent: '#ea580c' },
    { fill: '#431407', stroke: '#f97316', accent: '#fdba74' },
  ],
  auth: [
    { fill: '#fdf2f8', stroke: '#f9a8d4', accent: '#db2777' },
    { fill: '#500724', stroke: '#ec4899', accent: '#f9a8d4' },
  ],
  search: [
    { fill: '#f0fdfa', stroke: '#5eead4', accent: '#0d9488' },
    { fill: '#042f2e', stroke: '#14b8a6', accent: '#5eead4' },
  ],
};

/** Excalidraw's own palette, used by the sketch style. */
const SKETCH_FILLS: Record<string, string> = {
  database: '#a5d8ff',
  cache: '#ffc9c9',
  queue: '#ffec99',
  loadbalancer: '#b2f2bb',
  gateway: '#d0bfff',
  cdn: '#99e9f2',
  storage: '#ffd8a8',
  auth: '#fcc2d7',
  search: '#96f2d7',
};

export function palette(style: RenderStyle, theme: Theme): Palette {
  const dark = theme === 'dark';
  if (style === 'sketch') {
    const stroke = dark ? '#e3e3e8' : '#1e1e1e';
    const kinds: Record<string, KindColors> = {};
    for (const [k, fill] of Object.entries(SKETCH_FILLS)) {
      kinds[k] = { fill: dark ? `${fill}55` : fill, stroke, accent: stroke };
    }
    return {
      background: dark ? '#121212' : '#ffffff',
      text: stroke,
      muted: dark ? '#b0b0b8' : '#495057',
      edge: stroke,
      node: { fill: dark ? '#ffffff14' : '#f8f9fa', stroke, accent: stroke },
      group: { fill: 'none', stroke: dark ? '#8a8a96' : '#868e96', text: dark ? '#cfcfd6' : '#495057' },
      kinds,
      fontFamily: HAND,
    };
  }
  const kinds: Record<string, KindColors> = {};
  for (const [k, [light, darkC]] of Object.entries(KIND_HUES)) kinds[k] = dark ? darkC : light;
  return dark
    ? {
        background: '#0b1120',
        text: '#e2e8f0',
        muted: '#94a3b8',
        edge: '#94a3b8',
        node: { fill: '#1e293b', stroke: '#475569', accent: '#cbd5e1' },
        group: { fill: '#94a3b80d', stroke: '#475569', text: '#cbd5e1' },
        kinds,
        fontFamily: SANS,
      }
    : {
        background: '#ffffff',
        text: '#0f172a',
        muted: '#475569',
        edge: '#64748b',
        node: { fill: '#f8fafc', stroke: '#cbd5e1', accent: '#475569' },
        group: { fill: '#f1f5f980', stroke: '#cbd5e1', text: '#334155' },
        kinds,
        fontFamily: SANS,
      };
}

export function colorsFor(p: Palette, kind: string | undefined): KindColors {
  return (kind && p.kinds[kind]) || p.node;
}
