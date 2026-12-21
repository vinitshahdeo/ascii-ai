import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const fixture = (name: string) => readFileSync(resolve(import.meta.dirname, '../../../fixtures', name, 'input.txt'), 'utf8');
const GOLDEN = fixture('01-golden-websocket');

async function pasteInto(page: Page, text: string) {
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('ControlOrMeta+V');
}

async function openApp(page: Page) {
  await page.goto('/app/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/app/');
  await expect(page.getByTestId('preview').locator('svg')).toBeVisible();
}

async function openExport(page: Page) {
  await page.getByTestId('export-button').click();
  await expect(page.getByRole('menu', { name: 'Export' })).toBeVisible();
}

async function downloadText(page: Page, testid: string): Promise<{ name: string; text: string; bytes: Buffer }> {
  await openExport(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]);
  const path = await dl.path();
  const bytes = readFileSync(path!);
  return { name: dl.suggestedFilename(), text: bytes.toString('utf8'), bytes };
}

test.describe('editor', () => {
  test('paste → render: the golden example becomes four boxes and four labelled arrows', async ({ page }) => {
    await openApp(page);
    await pasteInto(page, 'placeholder');
    await pasteInto(page, GOLDEN);
    const svg = page.getByTestId('preview').locator('svg');
    await expect(svg.locator('g.node')).toHaveCount(4);
    await expect(svg.locator('g.edge')).toHaveCount(4);
    await expect(svg.locator('g.edge-label')).toHaveCount(3);
    await expect(page.getByTestId('stats')).toHaveText('4 nodes · 4 edges · 3 labels');
    await expect(svg.locator('title')).toHaveText(/Diagram/);
    await expect(svg.locator('desc')).toContainText('Client App connects to L4 Load Balancer (Persistent WebSocket)');
  });

  test('re-renders in under 100 ms for a 100-line input', async ({ page }) => {
    await openApp(page);
    const block = fixture('14-chatgpt-url-shortener').split('\n');
    const lines: string[] = [];
    while (lines.length < 100) lines.push(...block);
    await pasteInto(page, lines.slice(0, 100).join('\n'));
    await expect(page.getByTestId('stats')).toContainText('nodes');
    const ms = Number((await page.locator('.status-bar .muted').first().textContent())!.replace(' ms', ''));
    expect(ms).toBeLessThan(100);
  });

  test('underlines text the parser could not use, with an explanation', async ({ page }) => {
    await openApp(page);
    await pasteInto(page, '[A] --> [B]\n\n\n\n            (orphan label)');
    await expect(page.locator('.cm-lintRange-warning')).toHaveCount(1);
    await page.locator('.cm-lintRange-warning').hover();
    await expect(page.locator('.cm-tooltip-lint')).toContainText('no line is close enough');
  });

  test('shows a friendly message for sequence diagrams', async ({ page }) => {
    await openApp(page);
    await pasteInto(page, fixture('25-sequence-unsupported'));
    await expect(page.getByTestId('unsupported')).toContainText('sequence diagram');
    await expect(page.getByTestId('export-button')).toBeDisabled();
  });

  test('toolbar options change the drawing', async ({ page }) => {
    await openApp(page);
    const svg = page.getByTestId('preview').locator('svg');
    const clean = await svg.innerHTML();
    await page.getByRole('radio', { name: 'Sketch' }).click();
    await expect.poll(async () => (await svg.getAttribute('font-family')) ?? '').toContain('Excalifont');
    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(svg.locator('rect').first()).toHaveAttribute('fill', '#121212');
    await page.getByRole('radio', { name: 'Auto' }).click();
    await page.getByRole('radio', { name: 'Top to bottom' }).click();
    await expect.poll(async () => (await svg.innerHTML()) !== clean).toBe(true);
    await page.getByTestId('icons-toggle').uncheck();
    await expect(svg.locator('g[aria-hidden="true"]')).toHaveCount(0);
  });

  test('share links and #ascii= deep links restore the diagram and options', async ({ page, context }) => {
    await openApp(page);
    await pasteInto(page, '[Web] --> [API] --> [DB]');
    await page.getByRole('radio', { name: 'Sketch' }).click();
    await page.getByRole('button', { name: 'Share' }).click();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toMatch(/\/app\/#ascii=.+&style=sketch/);
    const other = await context.newPage();
    await other.goto(url);
    await expect(other.getByTestId('stats')).toHaveText('3 nodes · 2 edges · 0 labels');
    await expect(other.getByRole('radio', { name: 'Sketch' })).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('exports', () => {
  test.beforeEach(async ({ page }) => openApp(page));

  test('SVG downloads as well-formed XML', async ({ page }) => {
    const { name, text } = await downloadText(page, 'export-svg');
    expect(name).toMatch(/\.svg$/);
    const errors = await page.evaluate((t) => new DOMParser().parseFromString(t, 'image/svg+xml').getElementsByTagName('parsererror').length, text);
    expect(errors).toBe(0);
  });

  test('PNG downloads at the chosen scale, optionally transparent', async ({ page }) => {
    const svgWidth = Number(await page.getByTestId('preview').locator('svg').getAttribute('width'));
    await openExport(page);
    await page.getByRole('button', { name: '4×' }).click();
    await page.getByLabel('transparent').check();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-png').click()]);
    const bytes = readFileSync((await dl.path())!);
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    expect(bytes.readUInt32BE(16)).toBe(Math.round(svgWidth * 4));
    const corner = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(1, 1, 1, 1).data);
    }, bytes.toString('base64'));
    expect(corner[3]).toBe(0); // transparent background
  });

  test('Copy PNG puts an image on the clipboard', async ({ page }) => {
    await openExport(page);
    await page.getByTestId('export-copy-png').click();
    await expect(page.locator('.toast')).toHaveText('PNG copied');
    const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
    expect(types).toContain('image/png');
  });

  test('Copy SVG and Copy Mermaid put text on the clipboard', async ({ page }) => {
    await openExport(page);
    await page.getByTestId('export-copy-svg').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^<svg /);
    await openExport(page);
    await page.getByTestId('export-mermaid').click();
    const mermaid = await page.evaluate(() => navigator.clipboard.readText());
    expect(mermaid).toContain('flowchart LR');
    expect(mermaid).toContain('client_app -->|"Persistent WebSocket"| l4_load_balancer');
  });

  test('Copy for Excalidraw writes excalidraw/clipboard JSON with bound labels', async ({ page }) => {
    await openExport(page);
    await page.getByTestId('export-excalidraw-copy').click();
    const data = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    expect(data.type).toBe('excalidraw/clipboard');
    const arrows = data.elements.filter((e: { type: string }) => e.type === 'arrow');
    expect(arrows).toHaveLength(4);
    const label = data.elements.find((e: { text?: string }) => e.text === 'HTTP/gRPC');
    expect(arrows.map((a: { id: string }) => a.id)).toContain(label.containerId);
  });

  test('.excalidraw, .drawio and JSON files download and parse', async ({ page }) => {
    const ex = await downloadText(page, 'export-excalidraw');
    expect(ex.name).toMatch(/\.excalidraw$/);
    expect(JSON.parse(ex.text)).toMatchObject({ type: 'excalidraw', version: 2 });

    const drawio = await downloadText(page, 'export-drawio');
    expect(drawio.name).toMatch(/\.drawio$/);
    const cells = await page.evaluate((t) => {
      const doc = new DOMParser().parseFromString(t, 'application/xml');
      return { errors: doc.getElementsByTagName('parsererror').length, edges: doc.querySelectorAll('mxCell[edge="1"]').length };
    }, drawio.text);
    expect(cells).toEqual({ errors: 0, edges: 4 });

    const json = await downloadText(page, 'export-json');
    expect(JSON.parse(json.text).nodes).toHaveLength(4);
  });

  test('Open in diagrams.net and Mermaid Live build hash links (nothing is uploaded)', async ({ page, context }) => {
    // stub the external sites so the test stays offline
    await context.route(/app\.diagrams\.net|mermaid\.live/, (r) => r.fulfill({ status: 200, body: 'ok' }));
    await openExport(page);
    const [drawio] = await Promise.all([context.waitForEvent('page'), page.getByTestId('export-drawio-open').click()]);
    expect(drawio.url()).toMatch(/^https:\/\/app\.diagrams\.net\/#R[A-Za-z0-9%]+/);
    await openExport(page);
    const [mermaid] = await Promise.all([context.waitForEvent('page'), page.getByTestId('export-mermaid-open').click()]);
    expect(mermaid.url()).toMatch(/^https:\/\/mermaid\.live\/edit#pako:[A-Za-z0-9_-]+$/);
  });

  test('Edit on canvas loads the diagram into Excalidraw through its restore path', async ({ page }) => {
    await page.getByTestId('edit-canvas').click();
    await expect(page.getByText('Editing a copy on the canvas')).toBeVisible();
    await expect(page.locator('.excalidraw')).toBeVisible({ timeout: 20_000 });
    const scene = await page.waitForFunction(() => {
      const api = (window as unknown as { __excalidrawAPI?: { getSceneElements(): { type: string; containerId?: string | null }[] } }).__excalidrawAPI;
      const els = api?.getSceneElements() ?? [];
      return els.length ? { total: els.length, arrows: els.filter((e) => e.type === 'arrow').length, boundText: els.filter((e) => e.containerId).length } : null;
    });
    // 4 boxes + 4 labels, 4 arrows + 3 arrow labels
    expect(await scene.jsonValue()).toEqual({ total: 15, arrows: 4, boundText: 7 });
    await page.getByTestId('back-to-preview').click();
    await expect(page.getByTestId('preview')).toBeVisible();
  });
});

test.describe('site', () => {
  test('landing page shows the live before/after demo and the gallery', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your AI drew it in ASCII. Get the real diagram.');
    await expect(page.getByTestId('landing-demo').locator('g.node')).toHaveCount(4);
    await expect(page.locator('.gallery .card')).toHaveCount(12);
    await page.locator('.gallery .card', { hasText: 'Chat app' }).click();
    await expect(page.getByTestId('stats')).toContainText('5 nodes · 4 edges');
  });

  test('guide offers a copyable prompt snippet', async ({ page }) => {
    await page.goto('/guide/');
    await page.getByRole('button', { name: 'Copy prompt' }).click();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain('[API Gateway]');
    expect(text).toContain('──(HTTPS)──>');
  });

  test('pages carry their own search and social metadata', async ({ request }) => {
    const heads = await Promise.all(['/', '/app/', '/guide/'].map(async (path) => (await request.get(path)).text()));
    const all = (re: RegExp) => heads.map((h) => h.match(re)?.[1]);
    for (const values of [all(/<title>(.+?)<\/title>/), all(/<meta name="description" content="(.+?)"/)]) {
      expect(values.every(Boolean)).toBe(true);
      expect(new Set(values).size).toBe(3);
    }
    for (const h of heads) expect(h).toMatch(/<meta property="og:image" content="https:\/\/[^"]+\/og\.png"/);
    const canonicals = all(/<link rel="canonical" href="(https:.+?)"/);
    expect(canonicals.map((url) => url && new URL(url).pathname)).toEqual(['/', '/app/', '/guide/']);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    for (const url of canonicals) expect(sitemap).toContain(`<loc>${url}</loc>`);
    const image = await request.get('/og.png');
    expect(image.headers()['content-type']).toBe('image/png');
    expect(await (await request.get('/robots.txt')).text()).toContain('Allow: /');
  });

  test('landing page and guide are readable without JavaScript', async ({ browser }) => {
    const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your AI drew it in ASCII. Get the real diagram.');
    await expect(page.locator('.gallery .card')).toHaveCount(12);
    await page.goto('/guide/');
    await expect(page.getByRole('heading', { name: 'Edge labels' })).toBeVisible();
    await expect(page.getByTestId('prompt-snippet')).toContainText('[API Gateway]');
  });

  test('works offline after the first visit (PWA)', async ({ page, context }) => {
    await page.goto('/app/');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('preview').locator('svg')).toBeVisible();
    await page.goto('/guide/');
    await expect(page.getByRole('heading', { name: 'Guide', level: 1 })).toBeVisible();
    await context.setOffline(false);
  });
});
