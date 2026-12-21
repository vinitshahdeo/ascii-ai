import type { DiagramIR } from './ir.js';
import { layout, layoutSync } from './layout/index.js';
import type { DiagramLayout, LayoutOptions } from './layout/types.js';
import { parse, type ParseOptions, type ParseResult } from './parse/parse.js';
import { toDrawio } from './render/drawio.js';
import { toExcalidrawClipboard, toExcalidrawFile } from './render/excalidraw.js';
import { toMermaid } from './render/mermaid.js';
import { renderSvg, type SvgOptions } from './render/svg.js';

export type ExportFormat = 'svg' | 'excalidraw' | 'excalidraw-clipboard' | 'drawio' | 'mermaid' | 'json';

export interface ConvertOptions extends ParseOptions, LayoutOptions, SvgOptions {}

export interface Conversion {
  result: ParseResult;
  layout: DiagramLayout;
  svg: string;
}

function svgOptions(o: ConvertOptions): SvgOptions {
  return {
    ...(o.style ? { style: o.style } : {}),
    ...(o.theme ? { theme: o.theme } : {}),
    ...(o.icons !== undefined ? { icons: o.icons } : {}),
    ...(o.background !== undefined ? { background: o.background } : {}),
    ...(o.title ? { title: o.title } : {}),
  };
}

/** Parse, lay out and render to SVG. */
export async function convert(text: string, options: ConvertOptions = {}): Promise<Conversion> {
  const result = parse(text, options);
  const l = await layout(result.ir, options);
  return { result, layout: l, svg: renderSvg(l, svgOptions(options)) };
}

/** Synchronous version using the faithful layout, for live previews. */
export function convertSync(text: string, options: Omit<ConvertOptions, 'mode'> = {}): Conversion {
  const result = parse(text, options);
  const l = layoutSync(result.ir, options);
  return { result, layout: l, svg: renderSvg(l, svgOptions(options)) };
}

/** Text export in any format, from an IR plus its layout. */
export function exportText(format: ExportFormat, ir: DiagramIR, l: DiagramLayout, options: ConvertOptions = {}): string {
  switch (format) {
    case 'svg':
      return renderSvg(l, svgOptions(options));
    case 'excalidraw':
      return JSON.stringify(toExcalidrawFile(l, { style: options.style ?? 'sketch', theme: options.theme ?? 'light' }), null, 2);
    case 'excalidraw-clipboard':
      return toExcalidrawClipboard(l, { style: options.style ?? 'sketch', theme: options.theme ?? 'light' });
    case 'drawio':
      return toDrawio(l);
    case 'mermaid':
      return toMermaid(ir, {
        ...(options.direction ? { direction: options.direction } : {}),
        ...(options.semantic !== undefined ? { semantic: options.semantic } : {}),
      });
    case 'json':
      return JSON.stringify(ir, null, 2);
  }
}
