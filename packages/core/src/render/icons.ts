import {
  Activity,
  Archive,
  Cloud,
  Cog,
  Database,
  Globe,
  HardDrive,
  Layers,
  Lock,
  Monitor,
  Network,
  Search,
  Server,
  Signpost,
  Smartphone,
  User,
  Waypoints,
  Zap,
} from 'lucide';

/** Lucide icon data: a list of [tag, attributes] pairs drawn on a 24×24 grid. */
type IconNode = ReadonlyArray<readonly [string, Readonly<Record<string, string | number | undefined>>]>;

const BY_KIND: Record<string, IconNode> = {
  database: Database as IconNode,
  cache: Zap as IconNode,
  queue: Layers as IconNode,
  loadbalancer: Network as IconNode,
  gateway: Waypoints as IconNode,
  cdn: Globe as IconNode,
  storage: HardDrive as IconNode,
  auth: Lock as IconNode,
  search: Search as IconNode,
  dns: Signpost as IconNode,
  internet: Cloud as IconNode,
  client: Monitor as IconNode,
  worker: Cog as IconNode,
  monitoring: Activity as IconNode,
  service: Server as IconNode,
};

/** Picks an icon for a node; a few labels refine the kind's default. */
export function iconFor(kind: string | undefined, label: string): IconNode | undefined {
  if (!kind) return undefined;
  if (kind === 'client') {
    if (/\b(mobile|ios|android|phone)\b/i.test(label)) return Smartphone as IconNode;
    if (/\b(users?|customers?|person|people|admin)\b/i.test(label)) return User as IconNode;
  }
  if (kind === 'storage' && /\b(s3|bucket|blob|archive)\b/i.test(label)) return Archive as IconNode;
  return BY_KIND[kind];
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** SVG markup for an icon of `size` pixels with its top-left corner at (x, y). */
export function iconSvg(icon: IconNode, x: number, y: number, size: number, color: string, strokeWidth = 2): string {
  const scale = size / 24;
  const children = icon
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .filter(([k, v]) => v !== undefined && k !== 'key')
        .map(([k, v]) => `${k}="${esc(String(v))}"`)
        .join(' ');
      return `<${tag} ${a}/>`;
    })
    .join('');
  return `<g transform="translate(${r(x)} ${r(y)}) scale(${r(scale, 1000)})" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}</g>`;
}

const r = (v: number, k = 10) => Math.round(v * k) / k;
