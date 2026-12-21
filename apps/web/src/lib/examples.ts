/** Gallery examples, read straight from the shared fixtures folder. */
const inputs = import.meta.glob('../../../../fixtures/*/input.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const GALLERY: { fixture: string; title: string; blurb: string }[] = [
  { fixture: '01-golden-websocket', title: 'WebSocket gateway', blurb: 'Persistent connections, with pub/sub back to the gateway' },
  { fixture: '15-claude-chat-app', title: 'Chat app', blurb: 'Live delivery over WebSocket, push when offline' },
  { fixture: '14-chatgpt-url-shortener', title: 'URL shortener', blurb: 'Separate write and read paths, with cache-aside' },
  { fixture: '16-gemini-news-feed', title: 'News feed', blurb: 'Fan-out on write into a feed cache' },
  { fixture: '18-ride-sharing', title: 'Ride sharing', blurb: 'Driver locations, matching and ride offers' },
  { fixture: '17-rate-limiter', title: 'Rate limiter', blurb: 'Quota checks against Redis' },
  { fixture: '19-video-streaming-fanout', title: 'Video streaming', blurb: 'Upload, transcode to HLS, deliver through a CDN' },
  { fixture: '35-distributed-cdn', title: 'Distributed CDN', blurb: 'Geo-routed edge caches with an origin shield' },
  { fixture: '36-agent-orchestrator', title: 'Agent orchestrator', blurb: 'Fan-out to agents behind one LLM gateway' },
  { fixture: '05-nested-groups', title: 'Region and VPC', blurb: 'A load-balanced app with RDS and S3' },
  { fixture: '07-fanout-from-box', title: 'Microservices', blurb: 'An API gateway and a database per service' },
  { fixture: '11-tree-unicode', title: 'Project tree', blurb: 'A file tree becomes a hierarchy' },
];

export interface Example {
  id: string;
  title: string;
  blurb: string;
  ascii: string;
}

export const EXAMPLES: Example[] = GALLERY.flatMap(({ fixture, title, blurb }) => {
  const entry = Object.entries(inputs).find(([path]) => path.includes(`/${fixture}/`));
  return entry ? [{ id: fixture, title, blurb, ascii: entry[1].replace(/\n$/, '') }] : [];
});

export const GOLDEN = EXAMPLES[0]!.ascii;
