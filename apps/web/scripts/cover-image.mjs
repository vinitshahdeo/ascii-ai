// Draws the README cover, docs/cover-light.png and docs/cover-dark.png, using the real engine.
// Run `pnpm cover` after changing the name or tagline.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { convertSync, palette } from '@ascii-ai/core';
import { chromium } from '@playwright/test';
import { APP_NAME, APP_TAGLINE } from '../src/brand.ts';

const ASCII = `[Web App] ──(HTTPS)──> [API Gateway]
                             │
                 ┌───────────┴───────────┐
                 ▼                       ▼
          [Order Service]         [Redis Cache]
                 │
                 ▼
            [Orders DB]`;

const THEMES = {
  light: { bg: '#fafafa', surface: '#ffffff', border: '#e4e4e7', text: '#09090b', muted: '#52525b', accent: '#4b4bc4' },
  dark: { bg: '#09090b', surface: '#111113', border: '#2b2b31', text: '#fafafa', muted: '#c4c4cc', accent: '#a5a6ff' },
};

const split = APP_TAGLINE.indexOf('. ') + 1;
const outDir = resolve(import.meta.dirname, '../../../docs');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
for (const [theme, c] of Object.entries(THEMES)) {
  const { svg } = convertSync(ASCII, { theme, semantic: true, icons: true, title: 'Example diagram' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 600 }, deviceScaleFactor: 2 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    * { margin: 0; box-sizing: border-box; }
    body { width: 1280px; height: 600px; padding: 48px 56px 56px; display: flex; flex-direction: column; background: ${c.bg}; color: ${c.text};
      font-family: 'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
    .brand { display: flex; align-items: center; justify-content: center; gap: 12px; font-size: 24px; font-weight: 650; letter-spacing: -0.015em; }
    h1 { margin-top: 20px; text-align: center; font-size: 46px; font-weight: 700; line-height: 1.1; letter-spacing: -0.035em; }
    h1 span { color: ${c.accent}; }
    .demo { flex: 1; min-height: 0; margin-top: 40px; display: grid; grid-template-columns: 1fr 40px 1fr; gap: 16px; align-items: center; justify-items: center; }
    .card { width: 100%; height: 100%; min-height: 0; padding: 20px; display: flex; align-items: center; justify-content: center; border: 1px solid ${c.border}; border-radius: 16px; background: ${c.surface}; }
    pre { font: 17px/1.2 'JetBrains Mono', 'SF Mono', Menlo, monospace; color: ${c.muted}; }
    .card svg { max-width: 100%; max-height: 100%; height: auto; }
  </style>
  <div class="brand">
    <svg width="40" height="40" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#5b5bd6"/><rect x="9" y="22" width="18" height="20" rx="4" fill="none" stroke="#fff" stroke-width="3.5"/><rect x="37" y="22" width="18" height="20" rx="4" fill="#fff"/><path d="M27 32h7M31.5 27.5 36 32l-4.5 4.5" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    ${APP_NAME}
  </div>
  <h1>${APP_TAGLINE.slice(0, split)} <span>${APP_TAGLINE.slice(split)}</span></h1>
  <div class="demo">
    <div class="card"><pre>${ASCII.replace(/</g, '&lt;')}</pre></div>
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="${c.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
    <div class="card" style="background:${palette('clean', theme).background}">${svg}</div>
  </div>`);
  await page.screenshot({ path: resolve(outDir, `cover-${theme}.png`) });
  await page.close();
}
await browser.close();
