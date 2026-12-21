import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin, type UserConfig } from 'vite';

type Prerender = (path: string) => string | undefined;

/**
 * Puts the content pages' HTML into the built files, so crawlers that don't run JavaScript can read them.
 * In the browser, React replaces it on load.
 */
export function prerender(root: string, shared: Pick<UserConfig, 'resolve' | 'define'>): Plugin {
  let loaded: Promise<Prerender> | undefined;
  const load = async (): Promise<Prerender> => {
    const outDir = resolve(root, 'node_modules/.prerender');
    await build({
      ...shared,
      root,
      configFile: false,
      publicDir: false,
      logLevel: 'warn',
      ssr: { noExternal: true },
      build: { ssr: 'src/prerender.tsx', outDir, emptyOutDir: true, target: 'es2022', rollupOptions: { output: { entryFileNames: 'prerender.mjs' } } },
    });
    // the query avoids Node's module cache when building twice in one process
    const mod = (await import(`${pathToFileURL(resolve(outDir, 'prerender.mjs')).href}?t=${Date.now()}`)) as { prerender: Prerender };
    return mod.prerender;
  };
  return {
    name: 'prerender',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      async handler(html, ctx) {
        const render = await (loaded ??= load());
        const content = render(ctx.path.replace(/index\.html$/, ''));
        if (!content) return html;
        const empty = '<div id="root"></div>';
        if (!html.includes(empty)) throw new Error(`prerender: ${empty} not found in ${ctx.path}`);
        return html.replace(empty, () => `<div id="root"><div data-prerendered>${content}</div></div>`);
      },
    },
  };
}
