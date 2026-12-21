import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, resolveShape, validateIR } from '../src/index.js';
import { FIXTURES_DIR, describeEdges } from './helpers.js';

describe('parser behaviour', () => {
  it('returns an empty, zero-confidence IR for empty input', () => {
    const { ir } = parse('   \n\n');
    expect(ir.nodes).toEqual([]);
    expect(ir.confidence).toBe(0);
    expect(ir.warnings).toContain('The input is empty.');
  });

  it('never silently drops text: an unattachable (label) becomes free text with a warning and a diagnostic', () => {
    const { ir, diagnostics } = parse('[A] ──> [B]\n\n\n\n            (far away label)');
    expect(describeEdges(ir)).toEqual(['A -> B']);
    expect(ir.texts.map((t) => t.text)).toEqual(['(far away label)']);
    expect(ir.warnings.join()).toContain('far away label');
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ row: 4, col: 12, length: 16, line: 4, start: 12, end: 28 });
    expect(ir.confidence).toBeLessThan(1);
  });

  it('keeps a dangling arrow as text and lowers confidence', () => {
    const { ir, diagnostics } = parse('[A] ──────>');
    expect(ir.edges).toEqual([]);
    expect(ir.texts.map((t) => t.text)).toEqual(['──────>']);
    expect(ir.confidence).toBeLessThanOrEqual(0.85);
    expect(diagnostics.length).toBeGreaterThan(0);
  });

  it('does not read hyphens, v or | inside words as connectors', () => {
    const { ir } = parse('[Pub-Sub] --> [v2-api]\n\nre-try | dev | a-b');
    expect(describeEdges(ir)).toEqual(['Pub-Sub -> v2-api']);
    expect(ir.texts.map((t) => t.text)).toEqual(['re-try | dev | a-b']);
  });

  it('turns a sentence with a lone dash into text, not an edge', () => {
    const { ir } = parse('[A] --> [B]\n\nNote - this is async');
    expect(ir.edges).toHaveLength(1);
    expect(ir.texts.map((t) => t.text)).toEqual(['Note - this is async']);
  });

  it('merges repeated [Label] nodes by default, and keeps them apart with mergeDuplicateLabels: false', () => {
    const src = '[A] --> [B]\n[A] --> [C]';
    expect(parse(src).ir.nodes.map((n) => n.label)).toEqual(['A', 'B', 'C']);
    expect(parse(src, { mergeDuplicateLabels: false }).ir.nodes.map((n) => n.label)).toEqual(['A', 'B', 'A', 'C']);
  });

  it('reads undirected lines between boxes', () => {
    expect(describeEdges(parse('[A] ───── [B]').ir)).toEqual(['A -- B']);
  });

  it('reads arrows that point left', () => {
    expect(describeEdges(parse('[A] <── [B]').ir)).toEqual(['B -> A']);
    expect(describeEdges(parse('[A] <-- (sync) -- [B]').ir)).toEqual(['B -> A : sync']);
  });

  it('reads an edge that starts at a group border', () => {
    const src = ['┌───── VPC ─────┐', '│               │', '│  [Web Server] │───▶ [S3]', '│               │', '└───────────────┘'].join('\n');
    expect(describeEdges(parse(src).ir)).toEqual(['VPC -> S3']);
  });

  it('reads a vertical line split by a label', () => {
    const src = ['[Top]', '  │', 'query', '  │', '  ▼', '[Bottom]'].join('\n');
    expect(describeEdges(parse(src).ir)).toEqual(['Top -> Bottom : query']);
  });

  it('reads plain-text labels written on the line', () => {
    expect(describeEdges(parse('[A] ─── reads ───> [B]').ir)).toEqual(['A -> B : reads']);
  });

  it('treats text after an arrowhead as a node, not a label', () => {
    expect(describeEdges(parse('[A] ──> B ──> [C]').ir)).toEqual(['A -> B', 'B -> C']);
  });

  it('accepts [[double brackets]] as rounded nodes', () => {
    const { ir } = parse('[[Start]] --> [End]');
    expect(ir.nodes.map((n) => [n.label, n.shape])).toEqual([
      ['Start', 'rounded'],
      ['End', 'rect'],
    ]);
  });

  it('marks rounded Unicode boxes as rounded', () => {
    const { ir } = parse('╭─────╮\n│ Hub │\n╰─────╯');
    expect(ir.nodes[0]).toMatchObject({ label: 'Hub', shape: 'rounded' });
  });

  it('does not read a markdown link as a [bracket] node', () => {
    const { ir } = parse('[docs](https://example.com) --> [B]');
    expect(ir.nodes.map((n) => n.label)).not.toContain('docs');
  });

  it('attaches a label to a horizontal line across at most one blank row', () => {
    expect(describeEdges(parse('  (near)\n[A] ───> [B]').ir)).toEqual(['A -> B : near']);
    expect(describeEdges(parse('  (near)\n\n[A] ───> [B]').ir)).toEqual(['A -> B : near']);
    const far = parse('  (far)\n\n\n[A] ───> [B]').ir;
    expect(describeEdges(far)).toEqual(['A -> B']);
    expect(far.texts.map((t) => t.text)).toEqual(['(far)']);
  });

  it('maps semantic kinds to shapes only when asked', () => {
    const { ir } = parse('[Users] --> [Postgres DB]\n[Orders] --> [Kafka]');
    const db = ir.nodes.find((n) => n.label === 'Postgres DB')!;
    const users = ir.nodes.find((n) => n.label === 'Users')!;
    const kafka = ir.nodes.find((n) => n.label === 'Kafka')!;
    expect(resolveShape(db, false)).toBe('rect');
    expect(resolveShape(db, true)).toBe('cylinder');
    expect(resolveShape(users, true)).toBe('actor');
    expect(resolveShape(kafka, true)).toBe('queue');
  });

  it('is deterministic', () => {
    const src = readFileSync(join(FIXTURES_DIR, '15-claude-chat-app', 'input.txt'), 'utf8');
    expect(JSON.stringify(parse(src).ir)).toBe(JSON.stringify(parse(src).ir));
  });

  it('parses a 100-line diagram in well under 100 ms', () => {
    const block = readFileSync(join(FIXTURES_DIR, '14-chatgpt-url-shortener', 'input.txt'), 'utf8').split('\n');
    const lines: string[] = [];
    while (lines.length < 100) lines.push(...block);
    const src = lines.slice(0, 100).join('\n');
    parse(src); // warm up
    const t0 = performance.now();
    const { ir } = parse(src);
    const ms = performance.now() - t0;
    expect(ir.nodes.length).toBeGreaterThan(10);
    expect(validateIR(ir).ok).toBe(true);
    expect(ms).toBeLessThan(100);
  });
});

describe('validateIR', () => {
  it('rejects edges that point at unknown nodes', () => {
    const { ir } = parse('[A] --> [B]');
    const bad = { ...ir, edges: [{ ...ir.edges[0]!, to: 'nope' }] };
    const v = validateIR(bad);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.errors.join()).toContain('unknown to "nope"');
  });

  it('rejects malformed JSON shapes', () => {
    const v = validateIR({ nodes: [{ id: 'a' }] });
    expect(v.ok).toBe(false);
  });
});
