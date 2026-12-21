import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import type { Direction, LayoutMode, RenderStyle, Theme } from '@ascii-ai/core';

export interface DiagramOptions {
  style: RenderStyle;
  theme: Theme;
  layout: LayoutMode;
  direction: Direction;
  /** Semantic shapes and icons. */
  icons: boolean;
}

export const DEFAULT_OPTIONS: DiagramOptions = {
  style: 'clean',
  theme: 'light',
  layout: 'faithful',
  direction: 'LR',
  icons: true,
};

const pick = <T extends string>(v: string | null, allowed: readonly T[], fallback: T): T =>
  v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;

/** Reads `#ascii=<lz-string>&style=…` (also the deep link the extension opens). */
export function readHash(hash: string, defaults: DiagramOptions): { ascii: string | null; options: DiagramOptions } {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const raw = params.get('ascii');
  let ascii: string | null = null;
  if (raw) ascii = decompressFromEncodedURIComponent(raw) || null;
  return {
    ascii,
    options: {
      style: pick(params.get('style'), ['clean', 'sketch'] as const, defaults.style),
      theme: pick(params.get('theme'), ['light', 'dark'] as const, defaults.theme),
      layout: pick(params.get('layout'), ['faithful', 'auto'] as const, defaults.layout),
      direction: pick(params.get('dir'), ['LR', 'TB'] as const, defaults.direction),
      icons: params.has('icons') ? params.get('icons') !== '0' : defaults.icons,
    },
  };
}

/** Everything lives in the hash: it is never sent to a server. */
export function buildHash(ascii: string, o: DiagramOptions): string {
  const params = new URLSearchParams();
  params.set('ascii', compressToEncodedURIComponent(ascii));
  params.set('style', o.style);
  params.set('theme', o.theme);
  params.set('layout', o.layout);
  if (o.layout === 'auto') params.set('dir', o.direction);
  params.set('icons', o.icons ? '1' : '0');
  return `#${params.toString()}`;
}

export function shareUrl(ascii: string, o: DiagramOptions): string {
  return `${location.origin}/app/${buildHash(ascii, o)}`;
}
