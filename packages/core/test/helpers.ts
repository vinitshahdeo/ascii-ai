import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DiagramIR } from '../src/index.js';

export const FIXTURES_DIR = resolve(__dirname, '../../../fixtures');

export interface FixtureExpect {
  description: string;
  source: string;
  nodes: string[];
  /** "A -> B", "A <-> B", "A -- B", optionally " : label" and " {dashed|double}". */
  edges: string[];
  groups?: Record<string, string[]>;
  texts?: string[];
  unsupported?: 'sequence' | 'table' | 'er';
  layoutHint?: 'flow' | 'tree';
  warningsInclude?: string[];
  minConfidence?: number;
}

export interface Fixture {
  name: string;
  dir: string;
  input: string;
  expect: FixtureExpect;
}

export function loadFixtures(): Fixture[] {
  return readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(FIXTURES_DIR, d.name, 'input.txt')))
    .map((d) => {
      const dir = join(FIXTURES_DIR, d.name);
      return {
        name: d.name,
        dir,
        input: readFileSync(join(dir, 'input.txt'), 'utf8'),
        expect: JSON.parse(readFileSync(join(dir, 'expect.json'), 'utf8')) as FixtureExpect,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Renders the IR's edges in the same notation as expect.json. */
export function describeEdges(ir: DiagramIR): string[] {
  const name = (id: string) => ir.nodes.find((n) => n.id === id)?.label ?? ir.groups.find((g) => g.id === id)?.label ?? `?${id}`;
  return ir.edges
    .map((e) => {
      const arrow = e.arrowStart && e.arrowEnd ? '<->' : e.arrowEnd ? '->' : e.arrowStart ? '<-' : '--';
      let s = `${name(e.from)} ${arrow} ${name(e.to)}`;
      if (e.label) s += ` : ${e.label}`;
      if (e.style !== 'solid') s += ` {${e.style}}`;
      return s;
    })
    .sort();
}

export function describeGroups(ir: DiagramIR): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const g of ir.groups) {
    out[g.label ?? g.id] = ir.nodes.filter((n) => n.groupId === g.id).map((n) => n.label).sort();
  }
  return out;
}

/** Stable, readable JSON for snapshots: every path cell on one line. */
export function snapshotJSON(value: unknown): string {
  return (
    JSON.stringify(value, null, 2).replace(
      /\{\n\s+"row": (\d+),\n\s+"col": (\d+)\n\s+\}/g,
      '{ "row": $1, "col": $2 }',
    ) + '\n'
  );
}
