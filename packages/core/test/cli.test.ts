import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURES_DIR } from './helpers.js';

const CLI = resolve(__dirname, '../src/cli.ts');
const TSX = resolve(__dirname, '../node_modules/.bin/tsx');

function run(args: string[], input?: string) {
  return spawnSync(TSX, [CLI, ...args], { input, encoding: 'utf8' });
}

describe('cli', () => {
  it('prints the IR as JSON for a file', () => {
    const r = run([join(FIXTURES_DIR, '01-golden-websocket', 'input.txt'), '--to', 'json']);
    expect(r.status).toBe(0);
    const ir = JSON.parse(r.stdout);
    expect(ir.nodes).toHaveLength(4);
    expect(ir.edges).toHaveLength(4);
  });

  it('reads stdin', () => {
    const r = run(['-'], '[A] --> [B]');
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).edges).toHaveLength(1);
  });

  it('includes diagnostics on request', () => {
    const r = run(['--diagnostics'], '[A] --> [B]\n\n\n\n   (lost)');
    expect(JSON.parse(r.stdout).diagnostics).toHaveLength(1);
  });

  it('exits 3 and explains when the diagram type is unsupported', () => {
    const r = run([join(FIXTURES_DIR, '26-table-unsupported', 'input.txt')]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('not supported');
  });

  it('rejects unknown formats', () => {
    const r = run(['--to', 'pdf'], '[A]');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('--to must be one of');
  });
});
