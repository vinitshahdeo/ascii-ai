// Draws public/og.png, the 1200×630 link preview image. Run `pnpm og` after changing the name or tagline.
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { APP_NAME, APP_TAGLINE } from '../src/brand.ts';

const split = APP_TAGLINE.indexOf('. ') + 1;
const box = (x, w, label, fill, stroke) =>
  `<rect x="${x}" y="2" width="${w}" height="60" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="2"/><text x="${x + w / 2}" y="40" text-anchor="middle">${label}</text>`;
const arrow = (x1, x2) => `<path d="M${x1} 32H${x2 - 10}" stroke="#64748b" stroke-width="2.5"/><path d="M${x2 - 14} 24 ${x2} 32l-14 8z" fill="#64748b"/>`;

const html = `<!doctype html><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; padding: 72px 80px; display: flex; flex-direction: column; background: #fafafa; color: #09090b;
    font-family: 'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
  .brand { display: flex; align-items: center; gap: 18px; font-size: 34px; font-weight: 650; letter-spacing: -0.015em; }
  h1 { margin-top: 56px; font-size: 84px; font-weight: 700; line-height: 1.08; letter-spacing: -0.04em; }
  h1 span { display: block; color: #4b4bc4; }
  .demo { margin-top: auto; display: flex; align-items: center; justify-content: space-between; }
  pre { font: 26px 'JetBrains Mono', 'SF Mono', Menlo, monospace; color: #71717a; }
  svg text { font-size: 24px; font-weight: 500; fill: #0f172a; }
</style>
<div class="brand">
  <svg width="60" height="60" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#5b5bd6"/><rect x="9" y="22" width="18" height="20" rx="4" fill="none" stroke="#fff" stroke-width="3.5"/><rect x="37" y="22" width="18" height="20" rx="4" fill="#fff"/><path d="M27 32h7M31.5 27.5 36 32l-4.5 4.5" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
  ${APP_NAME}
</div>
<h1>${APP_TAGLINE.slice(0, split)}<span>${APP_TAGLINE.slice(split)}</span></h1>
<div class="demo">
  <pre>[Client] ──&gt; [API] ──&gt; [DB]</pre>
  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#5b5bd6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
  <svg width="450" height="64">${box(1, 120, 'Client', '#f8fafc', '#cbd5e1')}${arrow(121, 171)}${box(171, 100, 'API', '#f5f3ff', '#c4b5fd')}${arrow(271, 321)}${box(321, 100, 'DB', '#eff6ff', '#93c5fd')}</svg>
</div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.screenshot({ path: resolve(import.meta.dirname, '../public/og.png') });
await browser.close();
