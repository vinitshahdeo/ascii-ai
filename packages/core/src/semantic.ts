import type { DiagramNode, NodeShape } from './ir.js';

/**
 * Keyword rules that infer a node's semantic kind from its label.
 * Order matters: the first match wins.
 */
const RULES: ReadonlyArray<readonly [kind: string, pattern: RegExp]> = [
  ['gateway', /\b(api[\s-]?gateway|gateway|api gw|apigw|kong|envoy)\b/i],
  ['loadbalancer', /\b(load[\s-]?balancers?|lb|alb|elb|nlb|haproxy|l4|l7)\b/i],
  ['cdn', /\b(cdn|cloudfront|akamai|fastly|edge cache)\b/i],
  ['cache', /\b(redis|memcached?|cache|caching|valkey)\b/i],
  ['queue', /\b(kafka|queues?|sqs|sns|rabbit\s?mq|rabbitmq|kinesis|pub\s?\/?\s?sub|nats|event\s?bus|message\s?bus|message\s?broker|broker|mq|stream)\b/i],
  ['database', /\b(db|dbs|database|databases|postgres(ql)?|pg|mysql|mariadb|mongo(db)?|dynamo(db)?|cassandra|scylla(db)?|sql|nosql|rds|aurora|sqlite|cockroach(db)?|spanner|bigtable|oracle|clickhouse|timescale(db)?|data\s?warehouse|warehouse|snowflake|bigquery|redshift|hbase|replica|shard|shards)\b/i],
  ['storage', /\b(s3|blob|blobs|object\s?stor(e|age)|storage|bucket|gcs|file\s?stor(e|age)|hdfs|disk)\b/i],
  ['search', /\b(elastic\s?search|opensearch|solr|search\s?index|search)\b/i],
  ['auth', /\b(auth|authn|authz|oauth2?|identity|idp|sso|iam|cognito|keycloak|login|okta)\b/i],
  ['dns', /\b(dns|route\s?53)\b/i],
  ['internet', /\b(internet|www|public\s?network)\b/i],
  ['client', /\b(clients?|users?|browsers?|mobile|ios|android|web\s?app|client\s?app|frontend|front-end|customers?|end\s?users?|devices?|spa)\b/i],
  ['worker', /\b(workers?|consumers?|jobs?|cron|scheduler|batch)\b/i],
  ['monitoring', /\b(monitoring|metrics|prometheus|grafana|logs?|logging|tracing|observability)\b/i],
  ['service', /\b(service|services|svc|server|servers|backend|api|microservices?)\b/i],
];

/** Tree diagrams are often file listings: `users.ts` is not a client. */
const FILE_NAME = /(^|\s)[\w.-]+(\.[a-z0-9]{1,6}|\/)$/i;

/** A client-ish word in a backend name ("User Service") does not make it a client. */
const BACKEND_WORD = /\b(service|svc|server|api|db|database|store|table|cache)\b/i;

function matchKind(text: string): string | undefined {
  if (!text || FILE_NAME.test(text)) return undefined;
  for (const [kind, re] of RULES) {
    if (!re.test(text)) continue;
    if (kind === 'client' && BACKEND_WORD.test(text)) continue;
    return kind;
  }
  return undefined;
}

/** Infers a semantic kind from the label's first line (its name), then from the whole label. */
export function inferKind(label: string): string | undefined {
  const [first = '', ...rest] = label.split('\n');
  return matchKind(first.trim()) ?? (rest.length ? matchKind(label.replace(/\s+/g, ' ').trim()) : undefined);
}

const KIND_SHAPES: Record<string, NodeShape> = {
  database: 'cylinder',
  queue: 'queue',
  internet: 'cloud',
  cdn: 'cloud',
};

const PERSON = /\b(users?|customers?|person|people|admin|end\s?users?|actor)\b/i;

/** The shape to draw when semantic shapes are turned on. */
export function semanticShape(node: Pick<DiagramNode, 'shape' | 'kind' | 'label'>): NodeShape {
  if (node.kind === 'client' && PERSON.test(node.label)) return 'actor';
  return (node.kind && KIND_SHAPES[node.kind]) || node.shape;
}

export function resolveShape(node: Pick<DiagramNode, 'shape' | 'kind' | 'label'>, semantic: boolean): NodeShape {
  return semantic ? semanticShape(node) : node.shape;
}
