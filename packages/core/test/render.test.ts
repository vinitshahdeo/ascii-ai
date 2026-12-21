// @vitest-environment jsdom
import { DOMParser } from '@xmldom/xmldom';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  convert,
  drawioUrl,
  exportText,
  layout,
  parse,
  renderSvg,
  toDrawio,
  toExcalidrawElements,
  toExcalidrawFile,
  toMermaid,
  type DiagramLayout,
} from '../src/index.js';
import { loadFixtures } from './helpers.js';

const fixtures = loadFixtures().filter((f) => !f.expect.unsupported);

function wellFormed(xml: string): string[] {
  const errors: string[] = [];
  const doc = new DOMParser({
    onError: (level: string, msg: string) => {
      if (level !== 'warning') errors.push(msg);
    },
  }).parseFromString(xml, 'image/svg+xml');
  if (!doc.documentElement) errors.push('no root element');
  return errors;
}

type Restore = (els: unknown[], local: null) => Record<string, unknown>[];
let restoreElements: Restore;
let mermaidParse: (text: string) => Promise<unknown>;

beforeAll(async () => {
  // Excalidraw touches a 2D canvas when it loads; jsdom has none.
  // core's tsconfig has no DOM lib, so reach the jsdom global through globalThis
  const canvas = (globalThis as unknown as { HTMLCanvasElement: { prototype: { getContext: () => unknown } } }).HTMLCanvasElement;
  canvas.prototype.getContext = () =>
    new Proxy(
      { filter: 'none', font: '10px sans-serif', measureText: (t: string) => ({ width: t.length * 8 }) },
      { get: (o: Record<string, unknown>, k: string) => (k in o ? o[k] : () => undefined) },
    );
  restoreElements = (await import('@excalidraw/excalidraw')).restoreElements as unknown as Restore;
  const mermaid = (await import('mermaid')).default;
  mermaidParse = (text) => mermaid.parse(text);
}, 60_000);

describe.each(['faithful', 'auto'] as const)('%s layout', (mode) => {
  for (const fx of fixtures) {
    describe(fx.name, () => {
      let ir: ReturnType<typeof parse>['ir'];
      let l: DiagramLayout;
      beforeAll(async () => {
        ir = parse(fx.input).ir;
        l = await layout(ir, { mode, semantic: true, icons: true });
      });

      it('places every node, group, edge and text with finite coordinates', () => {
        expect(l.nodes).toHaveLength(ir.nodes.length);
        expect(l.groups).toHaveLength(ir.groups.length);
        expect(l.edges).toHaveLength(ir.edges.length);
        const nums = [
          ...l.nodes.flatMap((n) => [n.x, n.y, n.width, n.height]),
          ...l.edges.flatMap((e) => e.points.flatMap((p) => [p.x, p.y])),
        ];
        expect(nums.every(Number.isFinite)).toBe(true);
        for (const e of l.edges) expect(e.points.length).toBeGreaterThanOrEqual(2);
        for (const e of l.edges.filter((x) => x.label)) expect(e.labelAt).toBeDefined();
      });

      it('keeps nodes from overlapping', () => {
        for (let i = 0; i < l.nodes.length; i++) {
          for (let j = i + 1; j < l.nodes.length; j++) {
            const a = l.nodes[i]!;
            const b = l.nodes[j]!;
            const overlap = a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
            expect(overlap, `${a.label} overlaps ${b.label}`).toBe(false);
          }
        }
      });

      it('renders well-formed SVG in every style and theme', () => {
        for (const style of ['clean', 'sketch'] as const) {
          for (const theme of ['light', 'dark'] as const) {
            const svg = renderSvg(l, { style, theme, icons: true });
            expect(wellFormed(svg)).toEqual([]);
            expect(svg).toContain('<title id="diagram-title">');
          }
        }
      });

      it('exports a .excalidraw file that survives Excalidraw restore unchanged', () => {
        const els = toExcalidrawElements(l, { style: 'sketch' });
        const restored = restoreElements(els, null);
        expect(restored).toHaveLength(els.length);
        els.forEach((el, i) => {
          const r = restored[i]!;
          for (const key of ['id', 'type', 'text', 'containerId', 'points', 'startBinding', 'endBinding', 'endArrowhead', 'startArrowhead', 'boundElements', 'index']) {
            // restore normalises an empty boundElements from null to []
            const want = key === 'boundElements' && el[key] === null ? [] : el[key];
            if (key in el) expect(r[key], `${el.id}.${key}`).toEqual(want);
          }
        });
        const ids = new Set(els.map((e) => e.id));
        for (const el of els) {
          for (const b of ['startBinding', 'endBinding'] as const) {
            const binding = el[b] as { elementId: string } | null | undefined;
            if (binding) expect(ids.has(binding.elementId)).toBe(true);
          }
          if (el.containerId) expect(ids.has(el.containerId as string)).toBe(true);
        }
        // one arrow per edge, with its label bound to it
        expect(els.filter((e) => e.type === 'arrow')).toHaveLength(ir.edges.length);
        expect(els.filter((e) => e.type === 'text' && typeof e.containerId === 'string' && e.containerId.startsWith('edge-'))).toHaveLength(
          ir.edges.filter((e) => e.label).length,
        );
      });

      it('exports well-formed draw.io XML', () => {
        const xml = toDrawio(l);
        expect(wellFormed(xml)).toEqual([]);
        expect(xml.match(/ edge="1"/g)?.length ?? 0).toBe(ir.edges.length);
        expect(xml.match(/ vertex="1"/g)?.length ?? 0).toBe(ir.nodes.length + ir.groups.length + ir.texts.length);
      });
    });
  }
});

describe('Mermaid export', () => {
  for (const fx of fixtures) {
    it(`${fx.name} passes the Mermaid parser`, async () => {
      const ir = parse(fx.input).ir;
      const text = toMermaid(ir, { semantic: true });
      await expect(mermaidParse(text)).resolves.toBeTruthy();
      for (const e of ir.edges) if (e.label) expect(text).toContain(e.label.replace(/"/g, '#quot;'));
    });
  }

  it('writes the golden example as expected', () => {
    const fx = loadFixtures().find((f) => f.name === '01-golden-websocket')!;
    expect(toMermaid(parse(fx.input).ir)).toBe(
      [
        'flowchart LR',
        '  client_app["Client App"]',
        '  l4_load_balancer["L4 Load Balancer"]',
        '  websocket_gateway_node["WebSocket Gateway Node"]',
        '  stateless_backend_services["Stateless Backend Services"]',
        '  client_app -->|"Persistent WebSocket"| l4_load_balancer',
        '  l4_load_balancer --> websocket_gateway_node',
        '  websocket_gateway_node -->|"HTTP/gRPC"| stateless_backend_services',
        '  stateless_backend_services -->|"Redis Pub/Sub / Kafka"| websocket_gateway_node',
        '',
      ].join('\n'),
    );
  });
});

describe('golden example rendering', () => {
  const golden = loadFixtures().find((f) => f.name === '01-golden-websocket')!;

  it.each(['faithful', 'auto'] as const)('%s: the two vertical edges are parallel, do not overlap, and each label sits on its own edge', async (mode) => {
    const { result, layout: l, svg } = await convert(golden.input, { mode });
    const byLabel = (s: string) => l.edges.find((e) => e.label === s)!;
    const down = byLabel('HTTP/gRPC');
    const up = byLabel('Redis Pub/Sub / Kafka');
    // no shared segment: sample both polylines and check the minimum distance
    const sample = (pts: { x: number; y: number }[]) =>
      pts.slice(1).flatMap((b, i) => {
        const a = pts[i]!;
        return Array.from({ length: 21 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / 20, y: a.y + ((b.y - a.y) * k) / 20 }));
      });
    const sd = sample(down.points);
    const su = sample(up.points);
    const minDist = Math.min(...sd.flatMap((p) => su.map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
    expect(minDist).toBeGreaterThanOrEqual(10);
    // label centers lie on their own polyline
    const onLine = (e: typeof down) => Math.min(...sample(e.points).map((p) => Math.hypot(p.x - e.labelAt!.x, p.y - e.labelAt!.y)));
    expect(onLine(down)).toBeLessThan(onLine({ ...up, labelAt: down.labelAt }) + 0.001);
    expect(onLine(up)).toBeLessThan(onLine({ ...down, labelAt: up.labelAt }) + 0.001);
    // the first edge keeps its arrowhead and has one bound label
    const first = l.edges.find((e) => e.label === 'Persistent WebSocket')!;
    expect(first.arrowEnd).toBe(true);
    expect(svg.match(/class="edge"/g)).toHaveLength(4);
    expect(svg.match(/class="edge-label"/g)).toHaveLength(3);
    expect(result.ir.texts).toEqual([]);
  });

  it('labels in .excalidraw are bound to their arrows, not loose text', async () => {
    const { layout: l } = await convert(golden.input);
    const els = toExcalidrawElements(l);
    const labels = els.filter((e) => e.type === 'text' && ['Persistent WebSocket', 'HTTP/gRPC', 'Redis Pub/Sub / Kafka'].includes(e.text as string));
    expect(labels).toHaveLength(3);
    for (const t of labels) {
      const arrow = els.find((e) => e.id === t.containerId)!;
      expect(arrow.type).toBe('arrow');
      expect(arrow.boundElements).toContainEqual({ id: t.id, type: 'text' });
    }
  });

  it('every export format produces output', async () => {
    const { result, layout: l } = await convert(golden.input);
    for (const f of ['svg', 'excalidraw', 'excalidraw-clipboard', 'drawio', 'mermaid', 'json'] as const) {
      expect(exportText(f, result.ir, l).length).toBeGreaterThan(50);
    }
    expect(JSON.parse(exportText('excalidraw-clipboard', result.ir, l)).type).toBe('excalidraw/clipboard');
    const file = toExcalidrawFile(l);
    expect(file).toMatchObject({ type: 'excalidraw', version: 2 });
  });

  it('pins draw.io edge ends so the golden parallel pair stays apart', async () => {
    const { layout: l } = await convert(golden.input);
    const doc = new DOMParser().parseFromString(toDrawio(l), 'application/xml');
    const edges = Array.from(doc.getElementsByTagName('mxCell')).filter((c) => c.getAttribute('edge') === '1');
    const exitX = (label: string) => {
      const style = edges.find((c) => c.getAttribute('value') === label)!.getAttribute('style')!;
      return Number(/exitX=([\d.]+)/.exec(style)![1]);
    };
    const down = exitX('HTTP/gRPC'); // leaves the gateway's bottom edge
    const up = edges.find((c) => c.getAttribute('value') === 'Redis Pub/Sub / Kafka')!.getAttribute('style')!;
    expect(/exitY=1;/.test(edges.find((c) => c.getAttribute('value') === 'HTTP/gRPC')!.getAttribute('style')!)).toBe(true);
    expect(/exitY=0;/.test(up)).toBe(true); // leaves the backend's top edge
    expect(Math.abs(down - Number(/entryX=([\d.]+)/.exec(up)![1]))).toBeGreaterThan(0.02);
    for (const e of edges) expect(e.getAttribute('style')).toMatch(/exitX=[\d.]+;exitY=[\d.]+;.*entryX=[\d.]+;entryY=[\d.]+/);
  });

  it('builds a draw.io link whose payload round-trips', async () => {
    const { layout: l } = await convert(golden.input);
    const xml = toDrawio(l);
    const url = await drawioUrl(xml);
    expect(url.startsWith('https://app.diagrams.net/#R')).toBe(true);
    const b64 = decodeURIComponent(url.slice('https://app.diagrams.net/#R'.length));
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    void writer.write(bytes);
    void writer.close();
    const text = decodeURIComponent(await new Response(ds.readable).text());
    expect(text).toBe(xml);
  });
});
