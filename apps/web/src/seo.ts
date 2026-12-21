import { APP_NAME, APP_TAGLINE } from './brand.ts';

export interface PageMeta {
  /** Search result and browser tab title, ideally under 60 characters. */
  title: string;
  /** Search result snippet, ideally under 160 characters. */
  description: string;
}

/** One entry per HTML page; the key is its canonical path. Also drives sitemap.xml. */
export const PAGES: Record<string, PageMeta> = {
  '/': {
    title: `ASCII to diagram converter for ChatGPT and Claude · ${APP_NAME}`,
    description:
      'Convert ASCII diagrams from ChatGPT, Claude or Gemini into clean, editable ones. Export to SVG, PNG, Excalidraw, draw.io or Mermaid, right in your browser.',
  },
  '/app/': {
    title: `ASCII diagram editor: export to Excalidraw, SVG · ${APP_NAME}`,
    description:
      'Paste an ASCII diagram and see it drawn as you type. Edit it on a canvas, then export to SVG, PNG, Excalidraw, draw.io, Mermaid or JSON. No sign-up.',
  },
  '/guide/': {
    title: `ASCII diagram syntax and AI prompt guide · ${APP_NAME}`,
    description:
      'How to draw boxes, arrows, labels, groups and trees in ASCII, plus a prompt that gets ChatGPT, Claude and Gemini to draw diagrams that convert cleanly.',
  },
};

export const OG_IMAGE = {
  path: '/og.png',
  width: 1200,
  height: 630,
  alt: `${APP_NAME}: ${APP_TAGLINE}`,
};
