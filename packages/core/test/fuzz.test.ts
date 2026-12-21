import { describe, expect, it } from 'vitest';
import { parse, validateIR } from '../src/index.js';

/** Small deterministic PRNG so failures reproduce. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const ALPHABET = [...'  ─│┌┐└┘├┤┬┴┼╭╮╰╯═║-|+<>^v▶◀▲▼→()[]AbcDe12 .:/=\t用🚀'];

describe('fuzz: random input never throws and always yields a valid IR', () => {
  it('survives 3000 random grids', () => {
    const rand = rng(42);
    for (let i = 0; i < 3000; i++) {
      const rows = 1 + Math.floor(rand() * 12);
      const cols = 1 + Math.floor(rand() * 40);
      const lines: string[] = [];
      for (let r = 0; r < rows; r++) {
        let line = '';
        for (let c = 0; c < cols; c++) line += ALPHABET[Math.floor(rand() * ALPHABET.length)];
        lines.push(line);
      }
      const input = lines.join('\n');
      let result;
      try {
        result = parse(input);
      } catch (e) {
        throw new Error(`parse threw on input #${i}:\n${input}\n${(e as Error).stack}`);
      }
      const v = validateIR(result.ir);
      if (!v.ok) throw new Error(`invalid IR on input #${i}:\n${input}\n${v.errors.join('\n')}`);
      expect(result.ir.confidence).toBeGreaterThanOrEqual(0);
    }
  });
});
