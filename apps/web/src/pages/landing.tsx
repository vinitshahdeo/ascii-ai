import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { convert, palette } from '@ascii-ai/core';
import { APP_TAGLINE } from '../brand';
import { Footer, Header } from '../components/Header';
import { Icon } from '../components/Icon';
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
      <div className="demo-bar">
        <span className="demo-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="demo-title">websocket-gateway.txt</span>
        <Segmented
          label="Demo style"
          value={style}
          onChange={setStyle}
          options={[
            { value: 'clean', label: 'Clean' },
            { value: 'sketch', label: 'Sketch' },
          ]}
        />
      </div>
      <figure className="demo-before">
        <figcaption>
          <span className="tag">Before</span> what the chat gave you
        </figcaption>
        <pre aria-label="ASCII diagram">{GOLDEN}</pre>
      </figure>
      <div className="demo-divider" aria-hidden="true">
        <span>
          <Icon name="arrowDown" size={14} />
        </span>
      </div>
      <figure className="demo-after">
        <figcaption>
          <span className="tag tag--accent">After</span> a real diagram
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

// trees read best as a top-down hierarchy; everything else keeps the ASCII layout
const isTree = (id: string) => id.includes('tree');

function Gallery() {
  const [pageTheme] = usePageTheme();
  // the cards show straight away; their drawings follow
  const [svgs, setSvgs] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    Promise.all(
      EXAMPLES.map(async (ex) => {
        const { svg } = await convert(ex.ascii, {
          semantic: true,
          icons: true,
          theme: pageTheme,
          title: ex.title,
          ...(isTree(ex.id) ? { mode: 'auto' as const, direction: 'TB' as const } : {}),
        });
        return [ex.id, svg] as const;
      }),
    ).then((entries) => live && setSvgs(Object.fromEntries(entries)));
    return () => {
      live = false;
    };
  }, [pageTheme]);
  const href = (ex: (typeof EXAMPLES)[number]) =>
    `/app/${buildHash(ex.ascii, { ...DEFAULT_OPTIONS, theme: pageTheme, ...(isTree(ex.id) ? { layout: 'auto' as const, direction: 'TB' as const } : {}) })}`;
  return (
    <section className="gallery" aria-labelledby="gallery-title">
      <div className="section-head">
        <h2 id="gallery-title">System design examples</h2>
        <p className="lede">Open any of these in the editor and change it.</p>
      </div>
      <ul>
        {EXAMPLES.map((c) => (
          <li key={c.id}>
            <a href={href(c)} className="card">
              <div className="thumb" style={{ background: palette('clean', pageTheme).background }} dangerouslySetInnerHTML={{ __html: svgs[c.id] ?? '' }} />
              <div className="card-body">
                <strong>{c.title}</strong>
                <span>{c.blurb}</span>
              </div>
              <Icon name="arrowRight" className="card-arrow" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Landing() {
  const split = APP_TAGLINE.indexOf('. ');
  return (
    <>
      <Header current="home" />
      <main className="landing">
        <section className="hero">
          <div className="hero-grid" aria-hidden="true" />
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            For ChatGPT, Claude and Gemini output
          </p>
          <h1>
            {split > 0 ? (
              <>
                {APP_TAGLINE.slice(0, split + 1)} <span className="hero-accent">{APP_TAGLINE.slice(split + 2)}</span>
              </>
            ) : (
              APP_TAGLINE
            )}
          </h1>
          <p className="lede">
            Ask ChatGPT, Claude or Gemini for a system design and you often get ASCII art back. Paste it here to get a diagram you can put in
            docs and slides, or keep editing in Excalidraw, draw.io or Mermaid.
          </p>
          <div className="cta">
            <a className="button primary large" href="/app/">
              Open the editor
              <Icon name="arrowRight" />
            </a>
            <a className="button large" href="/guide/">
              How to prompt for it
            </a>
          </div>
        </section>
        <Demo />
        <section className="features" aria-label="Features">
          <div className="feature">
            <span className="feature-icon">
              <Icon name="terminal" size={18} />
            </span>
            <h3>Handles messy ASCII</h3>
            <p>
              <code>[Brackets]</code>, Unicode and <code>+--+</code> boxes, junctions, dashed lines, <code>(labels)</code> on arrows, trees and
              slightly misaligned columns.
            </p>
          </div>
          <div className="feature">
            <span className="feature-icon">
              <Icon name="layers" size={18} />
            </span>
            <h3>Editable exports</h3>
            <p>SVG and PNG, plus Excalidraw, draw.io and Mermaid files that open in those tools as real shapes and arrows.</p>
          </div>
          <div className="feature">
            <span className="feature-icon">
              <Icon name="lock" size={18} />
            </span>
            <h3>Nothing is uploaded</h3>
            <p>The conversion runs in your browser. A share link keeps the diagram in the part of the URL after the #, which browsers don't send to the server.</p>
          </div>
        </section>
        <Gallery />
      </main>
      <Footer />
    </>
  );
}

if (!import.meta.env.SSR)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Landing />
    </StrictMode>,
  );
