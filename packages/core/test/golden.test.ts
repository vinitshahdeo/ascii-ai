import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, type DiagramEdge, type DiagramIR } from '../src/index.js';
import { FIXTURES_DIR } from './helpers.js';

const INPUT = readFileSync(join(FIXTURES_DIR, '01-golden-websocket', 'input.txt'), 'utf8');

function edgeBetween(ir: DiagramIR, from: string, to: string): DiagramEdge {
  const id = (label: string) => ir.nodes.find((n) => n.label === label)!.id;
  const e = ir.edges.find((x) => x.from === id(from) && x.to === id(to));
  if (!e) throw new Error(`no edge ${from} -> ${to}`);
  return e;
}

describe('golden test: the WebSocket example from the spec', () => {
  const { ir, diagnostics } = parse(INPUT);

  it('finds exactly the four nodes, in reading order', () => {
    expect(ir.nodes.map((n) => n.label)).toEqual([
      'Client App',
      'L4 Load Balancer',
      'WebSocket Gateway Node',
      'Stateless Backend Services',
    ]);
  });

  it('does not turn (Persistent WebSocket) or any other label into a node or a box', () => {
    for (const n of ir.nodes) expect(n.label).not.toMatch(/[()]/);
    expect(ir.groups).toEqual([]);
  });

  it('finds exactly four edges', () => {
    expect(ir.edges).toHaveLength(4);
  });

  it('Client App → L4 Load Balancer, labelled "Persistent WebSocket", with its arrowhead', () => {
    const e = edgeBetween(ir, 'Client App', 'L4 Load Balancer');
    expect(e.label).toBe('Persistent WebSocket');
    expect(e.arrowEnd).toBe(true);
    expect(e.arrowStart).toBe(false);
    expect(e.style).toBe('solid');
    // one edge spanning both segments, not two
    const cols = e.path.map((c) => c.col);
    expect(Math.min(...cols)).toBe(13);
    expect(Math.max(...cols)).toBe(39);
    expect(new Set(e.path.map((c) => c.row))).toEqual(new Set([0]));
  });

  it('L4 Load Balancer → WebSocket Gateway Node, no label', () => {
    const e = edgeBetween(ir, 'L4 Load Balancer', 'WebSocket Gateway Node');
    expect(e.label).toBeUndefined();
    expect(e.arrowEnd).toBe(true);
    expect(e.arrowStart).toBe(false);
  });

  it('WebSocket Gateway Node → Stateless Backend Services, labelled "HTTP/gRPC"', () => {
    const e = edgeBetween(ir, 'WebSocket Gateway Node', 'Stateless Backend Services');
    expect(e.label).toBe('HTTP/gRPC');
    expect(e.arrowEnd).toBe(true);
    expect(e.arrowStart).toBe(false);
  });

  it('Stateless Backend Services → WebSocket Gateway Node, labelled "Redis Pub/Sub / Kafka"', () => {
    const e = edgeBetween(ir, 'Stateless Backend Services', 'WebSocket Gateway Node');
    expect(e.label).toBe('Redis Pub/Sub / Kafka');
    expect(e.arrowEnd).toBe(true);
    expect(e.arrowStart).toBe(false);
  });

  it('keeps the two vertical edges as separate, parallel paths that do not overlap', () => {
    const down = edgeBetween(ir, 'WebSocket Gateway Node', 'Stateless Backend Services');
    const up = edgeBetween(ir, 'Stateless Backend Services', 'WebSocket Gateway Node');
    const downCols = new Set(down.path.map((c) => c.col));
    const upCols = new Set(up.path.map((c) => c.col));
    expect(downCols.size).toBe(1);
    expect(upCols.size).toBe(1);
    expect([...downCols][0]).not.toBe([...upCols][0]);
    // both run over the same rows (parallel), ordered from source to target
    expect(down.path.map((c) => c.row)).toEqual([1, 2, 3]);
    expect(up.path.map((c) => c.row)).toEqual([3, 2, 1]);
    const key = (c: { row: number; col: number }) => `${c.row},${c.col}`;
    const shared = down.path.map(key).filter((k) => up.path.map(key).includes(k));
    expect(shared).toEqual([]);
  });

  it('attaches each side label to the line on its own side', () => {
    const down = edgeBetween(ir, 'WebSocket Gateway Node', 'Stateless Backend Services');
    const up = edgeBetween(ir, 'Stateless Backend Services', 'WebSocket Gateway Node');
    expect(down.path[0]!.col).toBeLessThan(up.path[0]!.col); // HTTP/gRPC sits left, on the left line
  });

  it('leaves no loose text, warnings or diagnostics, with full confidence', () => {
    expect(ir.texts).toEqual([]);
    expect(ir.warnings).toEqual([]);
    expect(diagnostics).toEqual([]);
    expect(ir.confidence).toBe(1);
  });

  it('infers semantic kinds', () => {
    expect(Object.fromEntries(ir.nodes.map((n) => [n.label, n.kind]))).toEqual({
      'Client App': 'client',
      'L4 Load Balancer': 'loadbalancer',
      'WebSocket Gateway Node': 'gateway',
      'Stateless Backend Services': 'service',
    });
  });
});
