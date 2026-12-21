# ascii-ai (working name)

Turns the ASCII diagrams that ChatGPT, Claude and Gemini draw into real, editable diagrams.

> Status: **Milestones 1–3 of 5.** The engine parses ASCII into a validated Diagram IR, lays it out
> and renders it to SVG, PNG, Excalidraw, draw.io, Mermaid and JSON. The website runs it all in the
> browser. The Chrome extension (milestone 4) and polish (milestone 5) are next.

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/core` | Pure TypeScript engine: normalize → parse → Diagram IR → layout → renderers. No DOM; runs in browsers, MV3 service workers and Node. |
| `fixtures/` | ASCII samples with hand-written expectations and IR snapshots, shared by every test suite. |
| `apps/web` | Static website (Vite + React): landing page, `/app` editor, `/guide`. Installable PWA that works offline. |
| `apps/extension` | Chrome extension (milestone 4) |

## Try it

```sh
pnpm install
pnpm --filter @ascii-ai/core test        # Vitest: fixtures, golden test, fuzzing, CLI
pnpm --filter @ascii-ai/core build
node packages/core/dist/cli.js fixtures/01-golden-websocket/input.txt --to json
node packages/core/dist/cli.js fixtures/01-golden-websocket/input.txt --to svg --style sketch > golden.svg
echo '[A] --> [B]' | node packages/core/dist/cli.js - --to mermaid
```

### Website

```sh
pnpm --filter @ascii-ai/web dev          # http://localhost:5173
pnpm --filter @ascii-ai/web build        # static site in apps/web/dist (deploy to Vercel or Cloudflare Pages)
pnpm --filter @ascii-ai/web test         # Playwright: builds, serves on :4173, runs every export
```

- **`/`**: the golden example as a live before/after demo, plus a gallery of 12 system designs built from `fixtures/`.
- **`/app`**: CodeMirror on the left (paste or drop a file), a live preview on the right. The toolbar has style (clean/sketch), theme, layout (faithful/auto) and direction, an icons toggle, Share, "Edit on canvas" (a one-way copy into an embedded Excalidraw) and Export. Text the parser couldn't use is underlined, and hovering it explains why.
- **`/guide`**: the syntax the parser understands, with live examples and a copyable "add this to your prompt" snippet.
- **Share links and deep links:** the ASCII and the options are lz-string-compressed into the URL hash (`#ascii=…&style=sketch&theme=dark&layout=auto&dir=TB&icons=0`). The hash never reaches a server.

### Exports

All exports are generated from the IR and the layout, in the browser:

| Export | Notes |
| --- | --- |
| SVG | Includes `<title>` and `<desc>` alt text. The sketch style embeds the Excalifont subset. |
| PNG | 1×, 2× or 4×; optional transparent background; download or copy to clipboard. |
| `.excalidraw` / Copy for Excalidraw | Labels are bound to their boxes and arrows, and arrows are bound to their nodes. The test suite runs the output through Excalidraw's own `restoreElements`. |
| `.drawio` / Open in diagrams.net | mxGraph XML with groups as containers and pinned edge ends. Opening uses `app.diagrams.net/#R<deflate+base64>`, which was checked against the live site in December 2026. |
| Mermaid / Open in Mermaid Live | A `flowchart` with subgraphs and shape hints. The output is checked by Mermaid's parser and was opened in the live editor. |
| JSON | The Diagram IR. |

## What the parser understands

- **Nodes:** `[Label]`, `[[Label]]`, closed boxes in Unicode (`┌┐└┘`, rounded `╭╮╰╯`, double `╔╗╚╝`) or ASCII (`+--+`, `|`), multi-line box labels, and bare words at either end of an arrow (`User -> API`).
- **Groups:** a box containing other boxes or nodes; a title in its top border (`┌── VPC ──┐`) or its first line becomes the label.
- **Connectors:** `─ - ═ ━ ┄ ╌ │ | ║ ┃ ┆ ╎`, corners, `├┤┬┴┼` junctions (fan-out and fan-in), `─│─` crossings, arrowheads `> < ^ v ▶ ◀ ▲ ▼ → ← ↔`, and `->`, `-->`, `==>`, `<->`, `- - ->`, `...>`. Dashes and `v` inside words ("Pub-Sub", "v2") stay text.
- **Labels:** `(text)` or plain text on a line becomes that edge's label; text beside a line (within about 3 cells, or 8 for `(text)`) attaches to the nearest segment.
- **Trees:** `├──` / `└──` / `|--` listings become a top-down hierarchy.
- **Misalignment:** vertical lines attach within ±2 columns, box right borders can be one column ragged, and CJK and emoji count as two columns.
- **Not yet:** sequence diagrams, tables and ER crow's-foot diagrams are detected and reported as not supported.
- **Nothing is dropped:** anything not used becomes a free text element, with a warning, a diagnostic that points at the source position, and a lower `confidence`.

## Dependencies and licenses

Everything is MIT, ISC or Apache-2.0 except **elkjs**, which is dual-licensed EPL-2.0 OR GPL-3.0-or-later; we use it under EPL-2.0. EPL-2.0 is a weak, file-level copyleft. Shipping the unmodified elkjs bundle inside our app is allowed, as long as its source is available (it is on npm and GitHub) and its license notice is kept. It is only loaded for the "Auto" layout. Flag it if your distribution policy forbids EPL.

| Package | Where | Used for | License |
| --- | --- | --- | --- |
| zod | core | IR schema validation | MIT |
| elkjs | core | Auto layout (layered, orthogonal edges) | EPL-2.0 OR GPL-3.0-or-later |
| roughjs | core | Sketch-style SVG strokes | MIT |
| lucide | core | Semantic icons (database, cache, queue, …) | ISC |
| react, react-dom | web | UI | MIT |
| @excalidraw/excalidraw | web | Embedded canvas editor; its fonts are served from `/fonts` | MIT (fonts: OFL-1.1) |
| codemirror, @codemirror/{view,state,commands,lint} | web | Text editor and diagnostics | MIT |
| lz-string | web | Share-link compression | MIT |
| vite, @vitejs/plugin-react | web (dev) | Build | MIT |
| vite-plugin-pwa | web (dev) | Service worker and offline support | MIT |
| @playwright/test | web (dev) | End-to-end tests | Apache-2.0 |
| @types/react, @types/react-dom | web (dev) | Typings | MIT |
| typescript | dev | Compiler | Apache-2.0 |
| vitest | core (dev) | Unit tests | MIT |
| tsx | core (dev) | Running TypeScript in tests and the CLI | MIT |
| @types/node | core (dev) | Node typings for the CLI | MIT |
| @xmldom/xmldom | core (dev) | Well-formedness checks for SVG and draw.io output | MIT |
| jsdom | core (dev) | DOM for Excalidraw's restore path in tests | MIT |
| mermaid | core (dev) | Parsing Mermaid output in tests | MIT |
