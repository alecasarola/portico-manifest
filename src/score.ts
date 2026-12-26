import { check } from './check.js';
import type { Verification } from './attest.js';
import { LIMITS } from './fetch.js';

export type Area = 'manifest' | 'content' | 'page' | 'findability' | 'attestations' | 'freshness';

/** The AI-Ready table of the specification (SPEC.md §6): 100 points. */
export const SCORE_TABLE: { id: string; area: Area; max: number; fix: string }[] = [
  { id: 'manifest_valid', area: 'manifest', max: 10, fix: 'Serve a valid manifest at /.well-known/portico.json (run portico-validate on the file to see each field to fix).' },
  { id: 'manifest_fresh', area: 'manifest', max: 5, fix: 'Set "spec": "1.0" and an "updated" date within the last 90 days.' },
  { id: 'manifest_url', area: 'manifest', max: 5, fix: 'Make app.url the address the manifest is served from.' },
  { id: 'content_for', area: 'content', max: 5, fix: 'Say who the app is for: for.who and for.sector.' },
  { id: 'content_price', area: 'content', max: 5, fix: 'Add price.model (free, freemium, subscription, one_time, usage or quote).' },
  { id: 'content_desc', area: 'content', max: 5, fix: 'Give every module a desc of up to 120 characters: what it does, for whom, the limits.' },
  { id: 'content_modules', area: 'content', max: 5, fix: 'Every module URL must answer (2xx or 3xx).' },
  { id: 'page_text', area: 'page', max: 5, fix: 'Put real text in the HTML of the home page: an assistant cannot read a page drawn on canvas or built only by JavaScript.' },
  { id: 'page_meta', area: 'page', max: 5, fix: 'Add a <title>, a meta description and the lang attribute on <html>.' },
  { id: 'page_structured', area: 'page', max: 5, fix: 'Add basic schema.org data in JSON-LD (Organization, LocalBusiness or similar).' },
  { id: 'find_https', area: 'findability', max: 5, fix: 'Serve the site over HTTPS with a valid certificate.' },
  { id: 'find_robots', area: 'findability', max: 5, fix: 'Do not block the known AI assistants (GPTBot, ClaudeBot, Google-Extended, PerplexityBot…) in robots.txt.' },
  { id: 'find_sitemap', area: 'findability', max: 5, fix: 'Publish a sitemap (/sitemap.xml or a Sitemap line in robots.txt).' },
  { id: 'att_signature', area: 'attestations', max: 10, fix: 'Add an attestation signed by an attestor whose key is published at <issuer>/.well-known/portico-keys.json, about this URL.' },
  { id: 'att_bound', area: 'attestations', max: 5, fix: 'The attestation must be about this app: subject.url must be the address of the manifest.' },
  { id: 'att_fresh', area: 'attestations', max: 5, fix: 'Get an attestation that has not expired: an expired one is worth no points.' },
  { id: 'att_checks', area: 'attestations', max: 5, fix: 'Run at least 4 checks before publishing and include them in the attestation.' },
  { id: 'fresh_recent', area: 'freshness', max: 5, fix: 'Update the manifest (updated) or get a new attestation: nothing in the last 30 days.' },
];

/** User agents of AI assistants that robots.txt must not shut out. */
export const AI_AGENTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Google-Extended', 'PerplexityBot'];

export interface ScoreInput {
  /** The address the manifest was looked for at. */
  url: string;
  manifest?: unknown;
  /** The home page HTML. */
  html?: string;
  robots?: string;
  sitemap: boolean;
  https: boolean;
  /** HTTP status per module URL. */
  moduleStatus: Record<string, number>;
  /** verify() of each manifest attestation, same order. */
  attestations?: Verification[];
  now: Date;
}

export interface ScoreItem {
  id: string;
  area: Area;
  points: number;
  max: number;
  ok: boolean;
  fix?: string;
}

export interface ScoreResult {
  total: number;
  items: ScoreItem[];
}

type Obj = Record<string, any>;
const DAY = 86400000;
const origin = (u: unknown) => {
  try {
    return new URL(String(u)).origin.toLowerCase();
  } catch {
    return '';
  }
};
const within = (date: unknown, days: number, now: Date) => {
  const t = Date.parse(String(date));
  return Number.isFinite(t) && now.getTime() - t <= days * DAY && t - now.getTime() <= DAY;
};

/** The visible text of [html]: no scripts, styles, tags or entities. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whether [robots] shuts out any of the AI_AGENTS from the whole site. */
export function blocksAi(robots: string | undefined): boolean {
  if (!robots) return false;
  const groups: { agents: string[]; disallowAll: boolean; allowAll: boolean }[] = [];
  let cur: (typeof groups)[number] | undefined;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], disallowAll: false, allowAll: false }));
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === 'disallow' && val === '/') cur.disallowAll = true;
    if (key === 'allow' && val === '/') cur.allowAll = true;
  }
  return AI_AGENTS.some((a) => {
    const g = groups.find((x) => x.agents.includes(a.toLowerCase())) ?? groups.find((x) => x.agents.includes('*'));
    return !!g && g.disallowAll && !g.allowAll;
  });
}

/** The AI-Ready score: the SCORE_TABLE applied to data already fetched. */
export function score(input: ScoreInput): ScoreResult {
  const m: Obj | undefined = typeof input.manifest === 'object' && input.manifest !== null && !Array.isArray(input.manifest) ? (input.manifest as Obj) : undefined;
  const now = input.now;
  const modules: Obj[] = Array.isArray(m?.modules) ? m!.modules.filter((x: unknown) => typeof x === 'object' && x !== null) : [];
  // Only the first LIMITS.modules are fetched, so only those are judged.
  const checked = modules.slice(0, LIMITS.modules);
  const html = input.html ?? '';
  const head = /<head\b[\s\S]*?<\/head>/i.exec(html)?.[0] ?? '';
  const body = html.replace(/<head\b[\s\S]*?<\/head>/i, ' ');
  const description = [...head.matchAll(/<meta\b[^>]*>/gi)].some(([t]) => /\bname\s*=\s*["']?description\b/i.test(t) && /\bcontent\s*=\s*("\s*[^"\s][^"]*"|'\s*[^'\s][^']*')/i.test(t));
  const sameSite = !!m && origin(m.app?.url) !== '' && origin(m.app?.url) === origin(input.url);

  // Attestations that count: a valid signature by a published key, about this app, not lasting over 90 days, not expired.
  const raw: Obj[] = Array.isArray(m?.attestations) ? m!.attestations : [];
  const good = (input.attestations ?? [])
    .map((v, i) => ({ v, a: raw[i] ?? {} }))
    .filter(({ v }) => sameSite && v.signature === 'valid' && v.bound && !v.tooLong && !v.expired);

  const pass: Record<string, boolean> = {
    manifest_valid: !!m && check(m).ok,
    manifest_fresh: !!m && typeof m.spec === 'string' && /^1\.\d+$/.test(m.spec) && within(m.updated, 90, now),
    manifest_url: sameSite,
    content_for: !!m && typeof m.for?.who === 'string' && m.for.who.trim() !== '' && typeof m.for?.sector === 'string' && m.for.sector !== '',
    content_price: !!m && typeof m.price?.model === 'string' && check({ spec: typeof m.spec === 'string' ? m.spec : '1.0', app: { name: 'x', url: 'https://x.example' }, modules: [{ id: 'x', type: 'info', url: 'https://x.example' }], price: m.price }).ok,
    content_desc: modules.length > 0 && modules.every((x) => typeof x.desc === 'string' && x.desc.trim() !== ''),
    content_modules: checked.length > 0 && checked.every((x) => {
      const s = input.moduleStatus[String(x.url)];
      return typeof s === 'number' && s >= 200 && s < 400;
    }),
    page_text: visibleText(body).length >= 80,
    page_meta: /<title\b[^>]*>\s*[^<\s][^<]*<\/title>/i.test(head) && description && /<html\b[^>]*\blang\s*=\s*["']?[a-z]/i.test(html),
    page_structured: /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?"@type"[\s\S]*?<\/script>/i.test(html),
    find_https: input.https,
    find_robots: !blocksAi(input.robots),
    find_sitemap: input.sitemap,
    att_signature: good.length > 0,
    att_bound: good.length > 0,
    att_fresh: good.length > 0,
    att_checks: good.some(({ v }) => new Set(v.checks).size >= 4),
    fresh_recent: (!!m && within(m.updated, 30, now)) || good.some(({ a }) => within(a.at, 30, now)),
  };

  const items = SCORE_TABLE.map((t) => {
    const ok = pass[t.id] === true;
    return { id: t.id, area: t.area, points: ok ? t.max : 0, max: t.max, ok, ...(ok ? {} : { fix: t.fix }) };
  });
  return { total: items.reduce((s, x) => s + x.points, 0), items };
}
