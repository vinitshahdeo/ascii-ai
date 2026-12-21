<p align="center">
  <a href="https://peerlist.io/vinitshahdeo/project/asciiai">
    <img width="490" height="144" alt="ascii-ai" src="https://github.com/user-attachments/assets/800c1c84-41b8-4598-9497-2507666d21d4" />
  </a>
</p>


<h1 align="center">ascii-ai</h1>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/cover-dark.png">
  <img src="docs/cover-light.png" alt="ascii-ai: an ASCII architecture diagram on the left becomes a clean, editable diagram on the right">
</picture>

Turn the ASCII diagrams that ChatGPT, Claude and Gemini draw into real, editable diagrams.

**Try it at [asciiai.vercel.app](https://asciiai.vercel.app)**, or go straight to the [editor](https://asciiai.vercel.app/app/) or the [syntax guide](https://asciiai.vercel.app/guide/).

Paste ASCII art and export it to SVG, PNG, Excalidraw, draw.io, Mermaid or JSON. Everything runs in the browser: there is no server, and nothing is uploaded.

```text
[Client] ──(HTTPS)──> [API Gateway] ──> [Orders DB]
```

becomes, for example, this Mermaid flowchart:

```mermaid
flowchart LR
  client["Client"]
  api_gateway["API Gateway"]
  orders_db[("Orders DB")]
  client -->|"HTTPS"| api_gateway
  api_gateway --> orders_db
```

## Features

- **Tolerant parser:** reads `[Label]` nodes, Unicode and ASCII boxes, nested groups, edge labels, junctions, dashed and double lines, and file trees, even when columns are slightly misaligned.
- **Editable exports:** Excalidraw, draw.io and Mermaid files open as real shapes and connected arrows.
- **Layouts and styles:** keep the original positions or re-arrange automatically, in a clean or hand-drawn style, light or dark.
- **Semantic icons:** databases, caches, queues and similar components get matching shapes and icons.
- **Private sharing:** share links keep the diagram in the URL hash, which browsers don't send to the server.
- **Works offline:** the website is an installable PWA.

Text the parser can't place is kept as free text and flagged with a warning, never dropped. Sequence, table and ER diagrams are detected but not supported.

## Getting started

Requires Node.js 20 or later and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm --filter @ascii-ai/web dev      # http://localhost:5173
```

### Command line

```sh
pnpm --filter @ascii-ai/core build
echo '[A] --> [B]' | node packages/core/dist/cli.js - --to mermaid
node packages/core/dist/cli.js diagram.txt --to svg --style sketch > diagram.svg
```

Output formats are `json` (default), `svg`, `excalidraw`, `drawio` and `mermaid`. Run with `--help` for all options.

## Project structure

| Path | Description |
| --- | --- |
| `packages/core` | TypeScript engine: parser, layout and renderers. No DOM required; runs in browsers and Node.js. |
| `apps/web` | Static website (Vite and React): landing page, editor (`/app`) and syntax guide (`/guide`). |
| `fixtures` | ASCII samples with expected results, used by the tests and the example gallery. See [fixtures/README.md](fixtures/README.md). |

## Development

```sh
pnpm build        # build all packages; the static site goes to apps/web/dist
pnpm typecheck
pnpm test         # Vitest for the engine, Playwright for the website
```

Playwright needs a browser the first time: `pnpm --filter @ascii-ai/web exec playwright install chromium`.

### Deployment

The site is live at [asciiai.vercel.app](https://asciiai.vercel.app). `apps/web/dist` is a static site and can be hosted anywhere.

Canonical links, link previews, structured data and the sitemap need the site's address. On Vercel it is the project's production domain; elsewhere it defaults to `SITE_URL` in `apps/web/src/brand.ts`. To host the site at another address, set the `SITE_URL` environment variable when building:

```sh
SITE_URL=https://your-domain.com pnpm build
```

Page titles and descriptions live in `apps/web/src/seo.ts`. Run `pnpm --filter @ascii-ai/web og` to redraw the link preview image, and `pnpm --filter @ascii-ai/web cover` for the cover above.

## Third-party licenses

Dependencies are MIT, ISC or Apache-2.0 licensed, except:

- [elkjs](https://github.com/kieler/elkjs), used for the automatic layout, is `EPL-2.0 OR GPL-3.0-or-later`. This project uses it, unmodified, under EPL-2.0.
- The fonts bundled from Excalidraw are licensed under OFL-1.1.
