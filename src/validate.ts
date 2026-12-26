import { check, type CheckError } from './check.js';
import { verify, type Verification } from './attest.js';
import { get, LIMITS } from './fetch.js';
import { score, type ScoreResult } from './score.js';

export interface ValidateResult extends ScoreResult {
  url: string;
  /** What could not be fetched or read, e.g. "manifest: timeout". */
  notes: string[];
  /** The manifest's field errors (check()). */
  errors: CheckError[];
}

export interface ValidateOptions {
  fetch?: typeof fetch;
  now?: Date;
  /** Per request; default LIMITS.timeoutMs. */
  timeoutMs?: number;
}

/**
 * Fetches the manifest, the home page, robots.txt, the sitemap, the module
 * URLs and the attestors' keys of the app at [url], and scores it. Never
 * throws: what fails goes in notes.
 */
export async function validate(url: string, opts: ValidateOptions = {}): Promise<ValidateResult> {
  const notes: string[] = [];
  const all = new AbortController();
  const deadline = setTimeout(() => all.abort(), LIMITS.totalMs);
  try {
    return await run(url, opts, notes, all.signal);
  } finally {
    clearTimeout(deadline);
  }
}

async function run(url: string, opts: ValidateOptions, notes: string[], signal: AbortSignal): Promise<ValidateResult> {
  const o = { fetch: opts.fetch, timeoutMs: opts.timeoutMs, signal };
  let u: URL;
  try {
    u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
  } catch {
    const r = score({ url, sitemap: false, https: false, moduleStatus: {}, now: opts.now ?? new Date() });
    return { ...r, url, notes: ['url: not an http(s) address'], errors: [] };
  }
  // The well-known address is at the root of the origin (RFC 8615): path, query and fragment are dropped.
  const site = u.origin;
  const at = (p: string) => `${site}${p}`;

  const [mf, page, robots, sitemap] = await Promise.all([
    get(at('/.well-known/portico.json'), { ...o, maxBytes: LIMITS.manifestBytes }),
    get(site + '/', { ...o, maxBytes: LIMITS.pageBytes }),
    get(at('/robots.txt'), { ...o, maxBytes: LIMITS.manifestBytes }),
    get(at('/sitemap.xml'), { ...o, maxBytes: LIMITS.pageBytes, bodyless: true }),
  ]);

  let manifest: unknown;
  if (mf.ok) {
    try {
      manifest = JSON.parse(mf.text);
    } catch {
      notes.push('manifest: not JSON');
    }
  } else notes.push(`manifest: ${mf.error}`);
  if (!page.ok) notes.push(`page: ${page.error}`);

  const m = (typeof manifest === 'object' && manifest !== null ? manifest : {}) as Record<string, any>;
  const moduleStatus: Record<string, number> = {};
  const modules = Array.isArray(m.modules) ? m.modules.slice(0, LIMITS.modules) : [];
  await Promise.all(modules.map(async (x: any) => {
    if (typeof x?.url !== 'string') return;
    const r = await get(x.url, { ...o, maxBytes: LIMITS.pageBytes, bodyless: true });
    moduleStatus[x.url] = r.ok ? r.status : r.status ?? 0;
  }));

  const keys = new Map<string, Promise<unknown>>();
  const list: any[] = Array.isArray(m.attestations) ? m.attestations : [];
  if (list.length > LIMITS.attestations) notes.push(`attestations: only the first ${LIMITS.attestations} are looked at`);
  const issuerOf = (a: any) => {
    try {
      const u = new URL(String(a?.issuer));
      return u.protocol === 'https:' ? `${u.origin}${u.pathname.replace(/\/+$/, '')}` : '';
    } catch {
      return '';
    }
  };
  for (const a of list.slice(0, LIMITS.attestations)) {
    const issuer = issuerOf(a);
    if (!keys.has(issuer) && keys.size >= LIMITS.issuers) {
      notes.push(`keys of ${issuer}: skipped, over ${LIMITS.issuers} issuers`);
      keys.set(issuer, Promise.resolve(null));
    }
    if (!keys.has(issuer)) {
      keys.set(issuer, (async () => {
        if (!issuer) return null;
        const k = await get(`${issuer}/.well-known/portico-keys.json`, { ...o, maxBytes: LIMITS.keysBytes });
        if (!k.ok) {
          notes.push(`keys of ${issuer}: ${k.error}`);
          return null;
        }
        try {
          return JSON.parse(k.text);
        } catch {
          notes.push(`keys of ${issuer}: not JSON`);
          return null;
        }
      })());
    }
  }
  const attestations: Verification[] = await Promise.all(
    list.slice(0, LIMITS.attestations).map(async (a) => verify(a, { url: site, jwks: await keys.get(issuerOf(a)), now: opts.now })),
  );

  const sitemapLine = robots.ok && /^\s*sitemap\s*:/im.test(robots.text);
  const r = score({
    url: site,
    manifest,
    html: page.ok ? page.text : undefined,
    robots: robots.ok ? robots.text : undefined,
    sitemap: sitemap.ok || sitemapLine,
    https: u.protocol === 'https:' && page.ok,
    moduleStatus,
    attestations,
    now: opts.now ?? new Date(),
  });
  return { ...r, url: site, notes, errors: manifest === undefined ? [] : check(manifest).errors };
}
