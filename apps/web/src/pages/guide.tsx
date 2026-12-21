import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { convertSync, palette } from '@ascii-ai/core';
import { Footer, Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { ToastProvider, useToast } from '../components/Toast';
import { copyText } from '../lib/exports';
import { usePageTheme } from '../lib/pageTheme';
import '../styles/base.css';

export const PROMPT_SNIPPET = `When you draw a diagram, use plain-text ASCII that a converter can turn into a real diagram:
- Put every component in square brackets: [API Gateway]
- Draw arrows with ──> (or -->); use <──> for two-way links
- Put an edge label in parentheses on the arrow: [Client] ──(HTTPS)──> [API]
- For vertical links, put │ directly under the box, with ▼ or ▲ next to the box it points at
- Draw a group as a box around its members, with the name in its top border: ┌── VPC ──┐
- Keep the whole diagram in one code block, aligned on a monospace grid`;

const SECTIONS: { id: string; title: string; body: string; ascii: string }[] = [
  {
    id: 'nodes',
    title: 'Components',
    body: 'Square brackets make a component. So does any closed box drawn with Unicode or ASCII characters; text inside a box becomes its label, even across several lines. Plain words at either end of an arrow also count.',
    ascii: `[Web App] ──> [API]

┌──────────┐     +---------+
│ Postgres │     | Workers |
│ primary  │     +---------+
└──────────┘`,
  },
  {
    id: 'arrows',
    title: 'Arrows and lines',
    body: 'Lines are ─ - ═ │ | ║ with corners and ├ ┤ ┬ ┴ ┼ junctions. The arrowhead decides the direction: none means undirected, both ends means two-way. Dashed ┄ ╌ - - - and double ═ = lines keep their style.',
    ascii: `[A] ──> [B]       [C] <──> [D]
[E] ┄┄┄> [F]      [G] ═══> [H]`,
  },
  {
    id: 'labels',
    title: 'Edge labels',
    body: 'Text in parentheses on a line labels that line. Text right next to a line (a few characters away) attaches to the closest segment.',
    ascii: `[Client] ──(HTTPS)──> [API]
                        │
                        │ SQL
                        ▼
                     [Database]`,
  },
  {
    id: 'fanout',
    title: 'Fan-out and fan-in',
    body: 'Junctions split one line into many. Arrowheads mark which ends are targets.',
    ascii: `             ┌──▶ [Orders]
[Gateway] ───┼──▶ [Payments]
             └──▶ [Users]`,
  },
  {
    id: 'groups',
    title: 'Groups',
    body: 'A box that contains other boxes is a group. Put its name in the top border or on its first line.',
    ascii: `┌──────────── VPC ────────────┐
│                             │
│  [Web] ───> [App] ───> [DB] │
│                             │
└─────────────────────────────┘`,
  },
  {
    id: 'trees',
    title: 'Trees',
    body: 'File trees and org charts drawn with ├── and └── become a top-down hierarchy.',
    ascii: `platform
├── api
│   └── auth
└── web`,
  },
];

const TOC = [
  { id: 'prompt', title: 'Add this to your prompt' },
  ...SECTIONS.map(({ id, title }) => ({ id, title })),
  { id: 'exports', title: 'Exports' },
  { id: 'not-supported', title: 'Not supported yet' },
];

function Example({ ascii, title }: { ascii: string; title: string }) {
  const [theme] = usePageTheme();
  const svg = useMemo(() => convertSync(ascii, { theme, semantic: true, icons: true, title }).svg, [ascii, theme, title]);
  return (
    <div className="guide-example">
      <div className="panel">
        <div className="panel-label">ASCII</div>
        <pre>{ascii}</pre>
      </div>
      <div className="panel">
        <div className="panel-label">Result</div>
        <div className="guide-svg" style={{ background: palette('clean', theme).background }} dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
    </div>
  );
}

export function Guide() {
  const toast = useToast();
  return (
    <>
      <Header current="guide" />
      <div className="guide">
        <nav className="toc" aria-label="On this page">
          <p className="toc-title">On this page</p>
          <ul>
            {TOC.map((t) => (
              <li key={t.id}>
                <a href={`#${t.id}`}>{t.title}</a>
              </li>
            ))}
          </ul>
        </nav>
      <main className="guide-content">
        <header className="guide-head">
          <p className="eyebrow">
            <Icon name="book" size={13} />
            Documentation
          </p>
          <h1>Guide</h1>
          <p className="lede">What the converter understands, and how to ask your AI for diagrams it reads perfectly.</p>
        </header>

        <section id="prompt" aria-labelledby="prompt-title" className="prompt-box">
          <h2 id="prompt-title">Add this to your prompt</h2>
          <p>Paste it into ChatGPT, Claude or Gemini (or your custom instructions) before asking for an architecture diagram.</p>
          <div className="code-block">
            <div className="code-block-bar">
              <span>prompt.txt</span>
              <button
                type="button"
                className="primary small"
                onClick={async () => {
                  await copyText(PROMPT_SNIPPET);
                  toast('Prompt copied');
                }}
              >
                <Icon name="copy" size={14} />
                Copy prompt
              </button>
            </div>
            <pre data-testid="prompt-snippet">{PROMPT_SNIPPET}</pre>
          </div>
        </section>

        {SECTIONS.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`}>
            <h2 id={`${s.id}-title`}>{s.title}</h2>
            <p>{s.body}</p>
            <Example ascii={s.ascii} title={s.title} />
          </section>
        ))}

        <section id="exports" aria-labelledby="exports-title">
          <h2 id="exports-title">Exports</h2>
          <ul className="export-list">
            <li>
              <strong>SVG and PNG</strong> (1×, 2× or 4×, optionally transparent), downloaded or copied to the clipboard.
            </li>
            <li>
              <strong>Excalidraw</strong>: “Copy for Excalidraw”, then paste into excalidraw.com for editable shapes, or download a <code>.excalidraw</code> file.
            </li>
            <li>
              <strong>draw.io</strong>: a <code>.drawio</code> file, or open it straight in diagrams.net. The diagram travels in the link’s hash, which is not sent to
              their server.
            </li>
            <li>
              <strong>Mermaid</strong>: a flowchart that renders in GitHub, Notion and Mermaid Live, and imports into Excalidraw and draw.io.
            </li>
            <li>
              <strong>JSON</strong>: the parsed diagram (nodes, edges, labels, groups) for your own tools.
            </li>
          </ul>
        </section>

        <section id="not-supported" aria-labelledby="ns-title">
          <h2 id="ns-title">Not supported yet</h2>
          <p>
            Sequence diagrams (lifelines with messages), tables and ER diagrams with crow’s-foot notation are recognised, and you get a message
            instead of a broken diagram. For those, ask the AI for Mermaid directly.
          </p>
          <p>
            Anything the parser cannot place is kept as free text and underlined in the editor, so nothing disappears silently. Hover the underline
            to see why.
          </p>
        </section>
      </main>
      </div>
      <Footer />
    </>
  );
}

if (!import.meta.env.SSR)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ToastProvider>
        <Guide />
      </ToastProvider>
    </StrictMode>,
  );
