import { z } from 'zod';

/**
 * Diagram IR: the single source of truth every renderer reads from.
 *
 * Coordinates are grid cells of the *normalized* input (after fence stripping,
 * tab expansion and dedent). A wide character (CJK, emoji) occupies two cells.
 */

export const CellSchema = z.object({
  row: z.number().int().min(0),
  col: z.number().int().min(0),
});

export const SpanSchema = CellSchema.extend({
  width: z.number().int().min(1),
  height: z.number().int().min(1),
});

export const NodeShapeSchema = z.enum(['rect', 'rounded', 'cylinder', 'queue', 'cloud', 'actor']);
export const EdgeStyleSchema = z.enum(['solid', 'dashed', 'double']);

export const NodeSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  shape: NodeShapeSchema,
  /** Semantic kind inferred from the label: 'database' | 'cache' | 'queue' | 'loadbalancer' | ... */
  kind: z.string().optional(),
  groupId: z.string().optional(),
  span: SpanSchema,
});

export const EdgeSchema = z.object({
  id: z.string().min(1),
  /** A node id or a group id. */
  from: z.string().min(1),
  /** A node id or a group id. */
  to: z.string().min(1),
  label: z.string().optional(),
  arrowStart: z.boolean(),
  arrowEnd: z.boolean(),
  style: EdgeStyleSchema,
  /** Grid cells the connector occupies, ordered from `from` to `to`. */
  path: z.array(CellSchema),
  /** Where the label text sat in the grid, so layouts can keep it beside its own line. */
  labelSpan: SpanSchema.optional(),
});

export const GroupSchema = z.object({
  id: z.string().min(1),
  label: z.string().optional(),
  span: SpanSchema,
});

export const TextSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  span: SpanSchema,
});

export const MetaSchema = z.object({
  /** 'parser' for the deterministic parser, 'ai' for the optional AI fallback. */
  source: z.enum(['parser', 'ai']),
  /** Hint for auto layout: tree diagrams read best top-down. */
  layoutHint: z.enum(['flow', 'tree']).optional(),
  /** Grid size of the normalized input. */
  gridWidth: z.number().int().min(0).optional(),
  gridHeight: z.number().int().min(0).optional(),
});

export const DiagramIRSchema = z.object({
  nodes: z.array(NodeSchema),
  edges: z.array(EdgeSchema),
  groups: z.array(GroupSchema),
  texts: z.array(TextSchema),
  warnings: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  meta: MetaSchema.optional(),
});

export type Cell = z.infer<typeof CellSchema>;
export type Span = z.infer<typeof SpanSchema>;
export type NodeShape = z.infer<typeof NodeShapeSchema>;
export type EdgeStyle = z.infer<typeof EdgeStyleSchema>;
export type DiagramNode = z.infer<typeof NodeSchema>;
export type DiagramEdge = z.infer<typeof EdgeSchema>;
export type DiagramGroup = z.infer<typeof GroupSchema>;
export type DiagramText = z.infer<typeof TextSchema>;
export type DiagramMeta = z.infer<typeof MetaSchema>;
export type DiagramIR = z.infer<typeof DiagramIRSchema>;

/** Checks references as well as shape: every edge endpoint and groupId must exist. */
export function validateIR(value: unknown): { ok: true; ir: DiagramIR } | { ok: false; errors: string[] } {
  const parsed = DiagramIRSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  const ir = parsed.data;
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const item of [...ir.nodes, ...ir.groups, ...ir.edges, ...ir.texts]) {
    if (ids.has(item.id)) errors.push(`duplicate id "${item.id}"`);
    ids.add(item.id);
  }
  const endpoints = new Set([...ir.nodes.map((n) => n.id), ...ir.groups.map((g) => g.id)]);
  const groupIds = new Set(ir.groups.map((g) => g.id));
  for (const e of ir.edges) {
    if (!endpoints.has(e.from)) errors.push(`edge ${e.id}: unknown from "${e.from}"`);
    if (!endpoints.has(e.to)) errors.push(`edge ${e.id}: unknown to "${e.to}"`);
  }
  for (const n of ir.nodes) {
    if (n.groupId && !groupIds.has(n.groupId)) errors.push(`node ${n.id}: unknown groupId "${n.groupId}"`);
  }
  return errors.length ? { ok: false, errors } : { ok: true, ir };
}
