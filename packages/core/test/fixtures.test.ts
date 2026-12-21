import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, validateIR } from '../src/index.js';
import { describeEdges, describeGroups, loadFixtures, snapshotJSON } from './helpers.js';

const fixtures = loadFixtures();

describe('fixtures', () => {
  it('has at least 25 fixtures', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(25);
  });

  for (const fx of fixtures) {
    describe(fx.name, () => {
      const { ir, unsupported } = parse(fx.input);
      const e = fx.expect;

      it('produces a valid IR', () => {
        const v = validateIR(ir);
        expect(v.ok ? [] : v.errors).toEqual([]);
      });

      it('finds the expected nodes', () => {
        expect(ir.nodes.map((n) => n.label).sort()).toEqual([...e.nodes].sort());
      });

      it('finds the expected edges', () => {
        expect(describeEdges(ir)).toEqual([...e.edges].sort());
      });

      it('finds the expected groups', () => {
        const want = Object.fromEntries(Object.entries(e.groups ?? {}).map(([k, v]) => [k, [...v].sort()]));
        expect(describeGroups(ir)).toEqual(want);
      });

      it('keeps leftover text as text', () => {
        expect(ir.texts.map((t) => t.text)).toEqual(e.texts ?? []);
      });

      it('reports unsupported diagram types', () => {
        expect(unsupported?.kind).toBe(e.unsupported);
      });

      if (e.layoutHint) {
        it('sets the layout hint', () => expect(ir.meta?.layoutHint).toBe(e.layoutHint));
      }

      for (const w of e.warningsInclude ?? []) {
        it(`warns: ${w}`, () => expect(ir.warnings.join('\n')).toContain(w));
      }

      it('reports a fitting confidence', () => {
        if (e.unsupported) expect(ir.confidence).toBe(0);
        else if (e.minConfidence !== undefined) expect(ir.confidence).toBeGreaterThanOrEqual(e.minConfidence);
        else if (!e.texts?.length) expect(ir.confidence).toBeGreaterThanOrEqual(0.9);
      });

      it('matches the IR snapshot', async () => {
        await expect(snapshotJSON(ir)).toMatchFileSnapshot(join(fx.dir, 'ir.snap.json'));
      });
    });
  }
});
