import type { HtmlTagDescriptor, Plugin } from 'vite';
import { APP_NAME } from '../src/brand.ts';
import { OG_IMAGE, PAGES } from '../src/seo.ts';

/**
 * The public origin, from SITE_URL, or from the production domain Vercel provides.
 * Undefined when neither is set.
 */
export function siteOrigin(env: Record<string, string | undefined>): string | undefined {
  const raw = (env.SITE_URL || env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (!raw) return undefined;
  const url = new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`);
  if (url.pathname !== '/' || url.search || url.hash) throw new Error(`SITE_URL must be an origin without a path, got "${raw}"`);
  return url.origin;
}

function structuredData(origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: APP_NAME,
    url: `${origin}/`,
    description: PAGES['/']!.description,
    image: `${origin}${OG_IMAGE.path}`,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
}

/** Adds each page's title, description, canonical, Open Graph and Twitter tags; emits robots.txt and sitemap.xml. */
export function seo(origin: string | undefined): Plugin {
  const meta = (attrs: Record<string, string>): HtmlTagDescriptor => ({ tag: 'meta', attrs, injectTo: 'head' });
  return {
    name: 'seo',
    transformIndexHtml(_html, ctx) {
      const path = ctx.path.replace(/index\.html$/, '');
      const page = PAGES[path];
      if (!page) throw new Error(`No SEO metadata for ${path}: add it to src/seo.ts`);
      const tags: HtmlTagDescriptor[] = [
        { tag: 'title', children: page.title, injectTo: 'head' },
        meta({ name: 'description', content: page.description }),
        meta({ name: 'robots', content: 'index, follow, max-image-preview:large' }),
        meta({ property: 'og:type', content: 'website' }),
        meta({ property: 'og:site_name', content: APP_NAME }),
        meta({ property: 'og:title', content: page.title }),
        meta({ property: 'og:description', content: page.description }),
        // link previews need an absolute image URL
        meta({ property: 'og:image', content: `${origin ?? ''}${OG_IMAGE.path}` }),
        meta({ property: 'og:image:type', content: 'image/png' }),
        meta({ property: 'og:image:width', content: String(OG_IMAGE.width) }),
        meta({ property: 'og:image:height', content: String(OG_IMAGE.height) }),
        meta({ property: 'og:image:alt', content: OG_IMAGE.alt }),
        // title, description and image fall back to the Open Graph tags
        meta({ name: 'twitter:card', content: 'summary_large_image' }),
      ];
      if (origin) {
        tags.push(
          { tag: 'link', attrs: { rel: 'canonical', href: `${origin}${path}` }, injectTo: 'head' },
          meta({ property: 'og:url', content: `${origin}${path}` }),
        );
        if (path === '/')
          tags.push({
            tag: 'script',
            attrs: { type: 'application/ld+json' },
            children: JSON.stringify(structuredData(origin)).replace(/</g, '\\u003c'),
            injectTo: 'head',
          });
      }
      return tags;
    },
    generateBundle() {
      const robots = ['User-agent: *', 'Allow: /'];
      if (origin) {
        const urls = Object.keys(PAGES).map((path) => `  <url><loc>${origin}${path}</loc></url>`);
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
        });
        robots.push('', `Sitemap: ${origin}/sitemap.xml`);
      } else {
        this.warn('SITE_URL is not set: skipping the canonical links, structured data and sitemap.xml, and link previews may not show an image.');
      }
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `${robots.join('\n')}\n` });
    },
  };
}
