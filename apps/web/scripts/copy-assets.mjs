// Copies Excalidraw's fonts into public/ so the editor never fetches them from a CDN.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
// the package does not export package.json, so walk up from its entry file
let pkg = dirname(require.resolve('@excalidraw/excalidraw'));
while (!existsSync(join(pkg, 'package.json'))) pkg = dirname(pkg);
const from = join(pkg, 'dist', 'prod', 'fonts');
const to = resolve(import.meta.dirname, '..', 'public', 'fonts');
if (!existsSync(from)) throw new Error(`Excalidraw fonts not found at ${from}`);
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log(`copied Excalidraw fonts to ${to}`);
