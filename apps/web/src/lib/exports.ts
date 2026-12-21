import { drawioUrl, renderSvg, type DiagramLayout, type SvgOptions } from '@ascii-ai/core';
import { EXCALIFONT_URL } from './fonts';

export function download(filename: string, content: Blob | string, type = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
}

let fontDataUrl: Promise<string> | undefined;
async function excalifontDataUrl(): Promise<string> {
  fontDataUrl ??= fetch(EXCALIFONT_URL)
    .then((r) => r.blob())
    .then(
      (b) =>
        new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result as string);
          fr.onerror = () => reject(fr.error);
          fr.readAsDataURL(b);
        }),
    );
  return fontDataUrl;
}

/**
 * SVG for export. Sketch diagrams embed the hand-drawn font (as a data URL), so
 * the file looks the same wherever it is opened, including inside a PNG render.
 */
export async function exportSvg(layout: DiagramLayout, options: SvgOptions): Promise<string> {
  const svg = renderSvg(layout, options);
  if (options.style !== 'sketch') return svg;
  try {
    const font = await excalifontDataUrl();
    const css = `<defs><style>@font-face{font-family:Excalifont;src:url(${font}) format('woff2');}</style></defs>`;
    return svg.replace(/(<desc[^>]*>.*?<\/desc>)/s, `$1${css}`);
  } catch {
    return svg;
  }
}

/** Rasterises an SVG string at `scale` (1×, 2×, 4×). */
export async function svgToPng(svg: string, scale: number): Promise<Blob> {
  const m = /width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/.exec(svg);
  const w = m ? Number(m[1]) : 800;
  const h = m ? Number(m[2]) : 600;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function copyPng(png: Promise<Blob>) {
  // Passing the promise keeps the clipboard write inside the user gesture (Safari needs this).
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

export { drawioUrl };

function base64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** mermaid.live reads its state from the hash: pako (zlib) + base64url. Nothing is uploaded. */
export async function mermaidLiveUrl(code: string): Promise<string> {
  const state = JSON.stringify({ code, mermaid: JSON.stringify({ theme: 'default' }, null, 2), autoSync: true, updateDiagram: true });
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  void writer.write(new TextEncoder().encode(state));
  void writer.close();
  const bytes = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  return `https://mermaid.live/edit#pako:${base64Url(bytes)}`;
}

export function slugFilename(text: string): string {
  const first = text.match(/\[([^\]]+)\]|│\s*([^│]+?)\s*│|([A-Za-z][\w ]{2,})/);
  const name = (first?.[1] ?? first?.[2] ?? first?.[3] ?? 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return name.slice(0, 40) || 'diagram';
}
