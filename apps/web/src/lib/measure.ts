import { palette, type MeasureText, type RenderStyle } from '@ascii-ai/core';

const cache = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null | undefined;

/** Measures text with the same font stack the SVG uses, so boxes fit their labels exactly. */
export function browserMeasure(style: RenderStyle): MeasureText {
  const family = palette(style, 'light').fontFamily;
  return (text, fontSize, weight = 'normal') => {
    const key = `${style}|${weight}|${fontSize}|${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    if (typeof document !== 'undefined') ctx ??= document.createElement('canvas').getContext('2d');
    if (!ctx) return text.length * fontSize * 0.55;
    // labels render at weight 500
    ctx.font = `${weight === 'bold' ? 600 : 500} ${fontSize}px ${family}`;
    const w = ctx.measureText(text).width;
    if (cache.size > 5000) cache.clear();
    cache.set(key, w);
    return w;
  };
}
