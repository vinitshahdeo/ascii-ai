import { useEffect, useMemo, useRef, useState } from 'react';
import { layout as runLayout, layoutSync, parse, renderSvg, type DiagramLayout, type ParseResult } from '@ascii-ai/core';
import { browserMeasure } from './measure';
import { loadSketchFont } from './fonts';
import type { DiagramOptions } from './options';

export interface DiagramState {
  result: ParseResult;
  layout: DiagramLayout;
  svg: string;
  /** Milliseconds for parse + layout + render. */
  ms: number;
}

/**
 * Parses and renders on every change. Faithful layout runs synchronously (well
 * under 100 ms for 100 lines); auto layout runs ELK asynchronously and drops stale results.
 */
export function useDiagram(ascii: string, o: DiagramOptions, title = 'Diagram'): DiagramState | null {
  const [fontReady, setFontReady] = useState(o.style !== 'sketch');
  useEffect(() => {
    if (o.style !== 'sketch') return;
    let live = true;
    loadSketchFont()
      .catch(() => undefined)
      .finally(() => live && setFontReady(true));
    return () => {
      live = false;
    };
  }, [o.style]);

  const sync = useMemo<DiagramState | null>(() => {
    if (o.layout !== 'faithful') return null;
    const t0 = performance.now();
    const result = parse(ascii);
    const measure = browserMeasure(o.style);
    const l = layoutSync(result.ir, { semantic: o.icons, icons: o.icons, measure });
    const svg = renderSvg(l, { style: o.style, theme: o.theme, icons: o.icons, title });
    return { result, layout: l, svg, ms: performance.now() - t0 };
    // fontReady re-measures once the sketch font has loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ascii, o.style, o.theme, o.layout, o.icons, title, fontReady]);

  const [auto, setAuto] = useState<DiagramState | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    if (o.layout !== 'auto') return;
    const id = ++seq.current;
    const t0 = performance.now();
    const result = parse(ascii);
    const measure = browserMeasure(o.style);
    runLayout(result.ir, { mode: 'auto', direction: o.direction, semantic: o.icons, icons: o.icons, measure }).then((l) => {
      if (id !== seq.current) return;
      const svg = renderSvg(l, { style: o.style, theme: o.theme, icons: o.icons, title });
      setAuto({ result, layout: l, svg, ms: performance.now() - t0 });
    });
  }, [ascii, o.style, o.theme, o.layout, o.direction, o.icons, title, fontReady]);

  return o.layout === 'faithful' ? sync : auto;
}
