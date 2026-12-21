import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { convert, palette } from '@ascii-ai/core';
import { APP_TAGLINE } from '../brand';
import { Footer, Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import { EXAMPLES, GOLDEN } from '../lib/examples';
import { buildHash, DEFAULT_OPTIONS, type DiagramOptions } from '../lib/options';
import { usePageTheme } from '../lib/pageTheme';
import { useDiagram } from '../lib/useDiagram';
import '../styles/base.css';

function Demo() {
  const [pageTheme] = usePageTheme();
  const [style, setStyle] = useState<DiagramOptions['style']>('clean');
  const options: DiagramOptions = { ...DEFAULT_OPTIONS, style, theme: pageTheme };
  const state = useDiagram(GOLDEN, options, 'WebSocket architecture diagram');
  return (
    <div className="demo">
      <figure className="demo-before">
        <figcaption>Before: what the chat gave you</figcaption>
        <pre aria-label="ASCII diagram">{GOLDEN}</pre>
      </figure>
      <figure className="demo-after">
        <figcaption>
          After: a real diagram
          <Segmented
            label="Demo style"
            value={style}
            onChange={setStyle}
            options={[
              { value: 'clean', label: 'Clean' },
              { value: 'sketch', label: 'Sketch' },
            ]}
          />
        </figcaption>
        <div
          className="demo-svg"
          style={{ background: palette(style, pageTheme).background }}
          data-testid="landing-demo"
          dangerouslySetInnerHTML={{ __html: state?.svg ?? '' }}
        />
      </figure>
    </div>
  );
}

function Gallery() {
  const [pageTheme] = usePageTheme();
  const [cards, setCards] = useState<((typeof EXAMPLES)[number] & { svg: string; href: string })[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all(
      EXAMPLES.map(async (ex) => {
        // trees read best as a top-down hierarchy; everything else keeps the ASCII layout
        const tree = ex.id.includes('tree');
        const { svg } = await convert(ex.ascii, {
          semantic: true,
          icons: true,
          theme: pageTheme,
          title: ex.title,
          ...(tree ? { mode: 'auto' as const, direction: 'TB' as const } : {}),
        });
        const href = `/app/${buildHash(ex.ascii, { ...DEFAULT_OPTIONS, theme: pageTheme, ...(tree ? { layout: 'auto' as const, direction: 'TB' as const } : {}) })}`;
        return { ...ex, svg, href };
      }),
    ).then((c) => live && setCards(c));
    return () => {
      live = false;
    };
  }, [pageTheme]);
  return (
    <section className="gallery" aria-labelledby="gallery-title">
      <h2 id="gallery-title">Classic system designs</h2>
      <p className="lede">Open any of these in the editor and change it.</p>
      <ul>
        {cards.map((c) => (
          <li key={c.id}>
            <a href={c.href} className="card">
              <div className="thumb" style={{ background: palette('clean', pageTheme).background }} dangerouslySetInnerHTML={{ __html: c.svg }} />
              <strong>{c.title}</strong>
              <span>{c.blurb}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Landing() {
  return (
    <>
      <Header current="home" />
      <main className="landing">
        <section className="hero">
          <h1>{APP_TAGLINE}</h1>
          <p className="lede">
            ChatGPT, Claude and Gemini sketch system designs as ASCII art. Paste it here and get a clean, editable diagram you can drop into
            docs and slides, or keep editing in Excalidraw, draw.io or Mermaid.
          </p>
          <div className="cta">
            <a className="button primary" href="/app/">
              Open the editor
            </a>
            <a className="button" href="/guide/">
              How to prompt for it
            </a>
          </div>
        </section>
        <Demo />
        <section className="features" aria-label="Features">
          <div>
            <h3>Reads what LLMs actually write</h3>
            <p>
              <code>[Brackets]</code>, Unicode and <code>+--+</code> boxes, junctions, dashed lines, <code>(labels)</code> on arrows, trees and
              slightly misaligned columns.
            </p>
          </div>
          <div>
            <h3>Exports that stay editable</h3>
            <p>SVG and PNG, plus Excalidraw, draw.io and Mermaid files that open in those tools as real shapes and arrows.</p>
          </div>
          <div>
            <h3>Private by design</h3>
            <p>Everything runs in your browser. Share links carry the diagram in the URL itself; nothing is uploaded.</p>
          </div>
        </section>
        <Gallery />
      </main>
      <Footer />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
