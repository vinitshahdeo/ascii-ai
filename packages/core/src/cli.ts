#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { convert, exportText } from './convert.js';
import type { Direction, LayoutMode } from './layout/types.js';
import type { RenderStyle, Theme } from './render/theme.js';

const FORMATS = ['json', 'svg', 'excalidraw', 'drawio', 'mermaid'] as const;
type Format = (typeof FORMATS)[number];

const USAGE = `Usage: ascii-ai [input.txt | -] [--to json|svg|excalidraw|drawio|mermaid] [options]

Reads ASCII art (a file, or stdin when the path is "-" or missing) and prints the diagram.

Options:
  --to <format>     Output format (default: json)
  --layout <mode>   faithful (default) or auto
  --direction <d>   LR or TB, for auto layout and Mermaid
  --style <s>       clean (default) or sketch
  --theme <t>       light (default) or dark
  --semantic        Semantic shapes and icons (database → cylinder, ...)
  --diagnostics     Include parser diagnostics with --to json
  --no-merge        Keep repeated [Label] nodes separate
  --tab-size <n>    Tab width used when expanding tabs (default: 4)
  -h, --help        Show this help
`;

function fail(message: string, code = 1): never {
  process.stderr.write(`ascii-ai: ${message}\n`);
  process.exit(code);
}

async function main(argv: string[]) {
  let input: string | undefined;
  let to: Format = 'json';
  let diagnostics = false;
  let merge = true;
  let tabSize = 4;
  let mode: LayoutMode = 'faithful';
  let direction: Direction | undefined;
  let style: RenderStyle = 'clean';
  let theme: Theme = 'light';
  let semantic = false;
  const pick = <T extends string>(name: string, v: string | undefined, allowed: readonly T[]): T => {
    if (!v || !(allowed as readonly string[]).includes(v)) fail(`${name} must be one of ${allowed.join(', ')}`);
    return v as T;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '-h' || a === '--help') {
      process.stdout.write(USAGE);
      return;
    } else if (a === '--to') {
      const v = argv[++i];
      if (!v || !(FORMATS as readonly string[]).includes(v)) fail(`--to must be one of ${FORMATS.join(', ')}`);
      to = v as Format;
    } else if (a === '--layout') mode = pick('--layout', argv[++i], ['faithful', 'auto'] as const);
    else if (a === '--direction') direction = pick('--direction', argv[++i], ['LR', 'TB'] as const);
    else if (a === '--style') style = pick('--style', argv[++i], ['clean', 'sketch'] as const);
    else if (a === '--theme') theme = pick('--theme', argv[++i], ['light', 'dark'] as const);
    else if (a === '--semantic') semantic = true;
    else if (a === '--diagnostics') diagnostics = true;
    else if (a === '--no-merge') merge = false;
    else if (a === '--tab-size') {
      tabSize = Number(argv[++i]);
      if (!Number.isInteger(tabSize) || tabSize < 1) fail('--tab-size must be a positive integer');
    } else if (a.startsWith('-') && a !== '-') fail(`unknown option ${a}\n\n${USAGE}`);
    else if (input === undefined) input = a;
    else fail('only one input file is supported');
  }

  let text: string;
  try {
    text = input === undefined || input === '-' ? readFileSync(0, 'utf8') : readFileSync(input, 'utf8');
  } catch (e) {
    fail(`cannot read ${input ?? 'stdin'}: ${(e as Error).message}`);
  }

  const options = {
    tabSize,
    mergeDuplicateLabels: merge,
    mode,
    style,
    theme,
    semantic,
    icons: semantic,
    ...(direction ? { direction } : {}),
  };
  const { result, layout } = await convert(text, options);
  if (result.unsupported) process.stderr.write(`ascii-ai: ${result.unsupported.message}\n`);

  if (to === 'json') {
    const out = diagnostics ? { ...result.ir, diagnostics: result.diagnostics } : result.ir;
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  } else {
    process.stdout.write(exportText(to, result.ir, layout, options).replace(/\n?$/, '\n'));
  }
  if (result.unsupported) process.exitCode = 3;
}

main(process.argv.slice(2)).catch((e: unknown) => fail((e as Error).stack ?? String(e)));
