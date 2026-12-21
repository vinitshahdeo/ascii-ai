import { describe, expect, it } from 'vitest';
import { displayWidth, graphemeWidth, normalize } from '../src/index.js';

describe('display width', () => {
  it.each([
    ['a', 1],
    ['─', 1],
    ['│', 1],
    ['▶', 1],
    ['→', 1],
    ['中', 2],
    ['한', 2],
    ['Ａ', 2],
    ['🚀', 2],
    ['🗄️', 2],
    ['👩‍💻', 2],
    ['🇮🇳', 2],
    ['é', 1],
  ])('%s is %i column(s)', (ch, w) => {
    expect(graphemeWidth(ch)).toBe(w);
  });

  it('sums a string', () => {
    expect(displayWidth('用户端 API')).toBe(10);
  });
});

describe('normalize', () => {
  it('strips a markdown fence and keeps only the block', () => {
    const { grid, warnings } = normalize('Intro\n```text\n[A] --> [B]\n```\nOutro');
    expect(grid.text).toBe('[A] --> [B]');
    expect(warnings).toHaveLength(1);
  });

  it('picks the most diagram-like of several fenced blocks', () => {
    const { grid } = normalize('```\nnpm install\n```\n\n```\n[A] ──> [B]\n  │\n  ▼\n[C]\n```');
    expect(grid.text.split('\n')[0]).toBe('[A] ──> [B]');
  });

  it('handles an unterminated fence (streaming output)', () => {
    expect(normalize('```\n[A] --> [B]').grid.text).toBe('[A] --> [B]');
  });

  it('expands tabs to the next tab stop', () => {
    expect(normalize('a\tb', { tabSize: 4 }).grid.text).toBe('a   b');
    expect(normalize('ab\tc', { tabSize: 4 }).grid.text).toBe('ab  c');
  });

  it('replaces NBSP and other odd spaces, and drops zero-width characters', () => {
    expect(normalize('[A]\u00a0-->\u2003[B\u200b]').grid.text).toBe('[A] --> [B]');
  });

  it('removes common indentation and blank edge lines', () => {
    expect(normalize('\n\n    [A]\n      │\n    [B]\n\n').grid.text).toBe('[A]\n  │\n[B]');
  });

  it('gives wide characters two cells so columns line up', () => {
    const { grid } = normalize('│用户│\n│ab  │');
    expect(grid.cells[0]!.length).toBe(6);
    expect(grid.cells[0]![5]).toBe('│');
    expect(grid.cells[1]![5]).toBe('│');
    expect(grid.cells[0]![2]).toBe(''); // right half of 用
  });

  it('maps every cell back to the original text', () => {
    const input = '```\n\t[Ab]\n```';
    const { grid } = normalize(input, { tabSize: 4 });
    // after dedent, cell 0 is "[" which is at offset 1 of line 1 (after the tab)
    expect(grid.src[0]!.line).toBe(1);
    expect(grid.src[0]!.start[0]).toBe(1);
    expect(grid.src[0]!.end[3]).toBe(5);
  });

  it('accepts CRLF line endings', () => {
    expect(normalize('[A]\r\n │\r\n[B]').grid.height).toBe(3);
  });
});
