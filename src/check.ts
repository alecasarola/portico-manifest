/** The lists of values of the Portico Manifest 1.x. */
export const ENUMS = {
  priceModel: ['free', 'freemium', 'subscription', 'one_time', 'usage', 'quote'],
  moduleType: ['info', 'booking', 'quote', 'order', 'contact', 'catalog', 'account', 'other'],
  checks: ['https', 'no_secrets', 'vuln_deps', 'sast', 'security_headers', 'cookie_consent', 'smoke_test', 'accessibility'],
  every: ['day', 'week', 'month', 'year'],
} as const;

export interface CheckError {
  path: string;
  message: string;
}

export interface CheckResult {
  ok: boolean;
  errors: CheckError[];
  /** Values this validator does not know, in a later 1.x manifest: read, not counted as errors. */
  warnings: CheckError[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max = 500): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/** Whether [v] is an absolute http(s) URL. */
export function isUrl(v: unknown): v is string {
  if (!isStr(v, 2000)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Checks [manifest] against the Portico Manifest 1.0: every problem with
 * the path of its field (`price.from.amount`, `modules[1].url`). Never
 * throws.
 */
export function check(manifest: unknown): CheckResult {
  const errors: CheckError[] = [];
  const warnings: CheckError[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  const m = manifest;
  if (!isObj(m)) {
    err('', 'the manifest must be a JSON object');
    return { ok: false, errors, warnings };
  }

  if (!(typeof m.spec === 'string' && /^1\.\d+$/.test(m.spec))) err('spec', 'must be "1.0" (or a later 1.x)');
  // A later 1.x may add listed values: a 1.0 reader warns instead of failing.
  // The latest known version is 1.1 (LATEST_MINOR).
  const newer = typeof m.spec === 'string' && /^1\.\d+$/.test(m.spec) && Number(m.spec.slice(2)) > LATEST_MINOR;
  const listed = (path: string, v: unknown, list: readonly string[]) => {
    if (list.includes(v as string)) return;
    if (newer && typeof v === 'string' && /^[a-z][a-z0-9_]{0,40}$/.test(v)) warnings.push({ path, message: `not a value this validator knows: ${v}` });
    else err(path, `one of ${list.join(', ')}`);
  };
  if (m.updated !== undefined && !(typeof m.updated === 'string' && DATE.test(m.updated))) err('updated', 'must be an RFC 3339 date-time');

  if (!isObj(m.app)) {
    err('app', 'must be an object with name and url');
  } else {
    if (!isStr(m.app.name, 120)) err('app.name', 'required, 1-120 characters');
    if (!isUrl(m.app.url)) err('app.url', 'required, an absolute http(s) URL');
    if (m.app.lang !== undefined && !(Array.isArray(m.app.lang) && m.app.lang.every((l) => typeof l === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l)))) {
      err('app.lang', 'a list of language tags, e.g. ["it", "en"]');
    }
  }

  if (m.for !== undefined) {
    if (!isObj(m.for)) err('for', 'must be an object');
    else {
      if (m.for.who !== undefined && !isStr(m.for.who, 200)) err('for.who', '1-200 characters');
      if (m.for.sector !== undefined && !(typeof m.for.sector === 'string' && /^[a-z][a-z0-9_-]{1,40}$/.test(m.for.sector))) {
        err('for.sector', 'a lowercase slug, e.g. "restaurants"');
      }
      if (m.for.region !== undefined && !(Array.isArray(m.for.region) && m.for.region.every((r) => typeof r === 'string' && /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(r)))) {
        err('for.region', 'a list of ISO 3166 codes, e.g. ["IT"]');
      }
    }
  }

  if (m.price !== undefined) {
    if (!isObj(m.price)) err('price', 'must be an object');
    else {
      listed('price.model', m.price.model, ENUMS.priceModel);
      if (m.price.from !== undefined) {
        const f = m.price.from;
        if (!isObj(f)) err('price.from', 'must be an object');
        else {
          if (typeof f.amount !== 'number' || !(f.amount >= 0)) err('price.from.amount', 'a number, 0 or more');
          if (!(typeof f.currency === 'string' && /^[A-Z]{3}$/.test(f.currency))) err('price.from.currency', 'an ISO 4217 code, e.g. "EUR"');
          if (f.every !== undefined) listed('price.from.every', f.every, ENUMS.every);
        }
      }
      if (m.price.trial_days !== undefined && !(Number.isInteger(m.price.trial_days) && (m.price.trial_days as number) >= 0)) {
        err('price.trial_days', 'a whole number, 0 or more');
      }
    }
  }

  if (m.brand !== undefined) {
    if (!isObj(m.brand)) err('brand', 'must be an object');
    else {
      if (m.brand.activate !== undefined && !isUrl(m.brand.activate)) err('brand.activate', 'an absolute http(s) URL');
      if (m.brand.white_label !== undefined && typeof m.brand.white_label !== 'boolean') err('brand.white_label', 'true or false');
      if (m.brand.publisher !== undefined) {
        const p = m.brand.publisher;
        if (!isObj(p) || !isStr(p.name, 120) || (p.url !== undefined && !isUrl(p.url))) err('brand.publisher', 'an object with name and an optional url');
      }
    }
  }

  if (!Array.isArray(m.modules) || m.modules.length === 0) {
    err('modules', 'required, a list with at least one module');
  } else {
    const ids = new Set<string>();
    m.modules.forEach((x, i) => {
      const at = `modules[${i}]`;
      if (!isObj(x)) return err(at, 'must be an object');
      if (!(typeof x.id === 'string' && /^[a-z0-9][a-z0-9_-]{0,40}$/.test(x.id)) || ids.has(x.id)) err(`${at}.id`, 'a unique lowercase id');
      else ids.add(x.id);
      listed(`${at}.type`, x.type, ENUMS.moduleType);
      if (!isUrl(x.url)) err(`${at}.url`, 'an absolute http(s) URL (not a path)');
      if (x.desc !== undefined && !isStr(x.desc, 120)) err(`${at}.desc`, '1-120 characters');
      if (x.action !== undefined) checkAction(x.action, `${at}.action`, isObj(m.app) ? m.app.url : undefined, err);
    });
  }

  if (m.attestations !== undefined) {
    if (!Array.isArray(m.attestations)) err('attestations', 'must be a list');
    else m.attestations.forEach((a, i) => checkAttestation(a, `attestations[${i}]`, err, listed));
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** The latest 1.x this validator knows: 1.1. */
export const LATEST_MINOR = 1;

/**
 * The origin of [v] as written (SPEC §4.1): lower-case scheme and host, the
 * port without the default; null for text that is not plain ASCII without
 * white space, or has user info. Never normalises addresses, so that every
 * implementation agrees.
 */
export function originOf(v: unknown): string | null {
  if (typeof v !== 'string' || !/^[\x21-\x7e]+$/.test(v)) return null;
  const m = /^(https?):\/\/([^/?#:@]+)(?::(\d+))?(?:[/?#]|$)/i.exec(v);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  const digits = m[3]?.replace(/^0+(?=\d)/, '');
  const port = digits === undefined || digits === (scheme === 'https' ? '443' : '80') ? '' : `:${digits}`;
  return `${scheme}://${m[2].toLowerCase()}${port}`;
}

/** The formats an action input may name (1.1). */
const FORMATS = ['email', 'tel'];

/**
 * A module's action (1.1, §4.1): an https endpoint with the origin of
 * `app.url`, POST, the user's consent, and a small JSON Schema of strings.
 */
function checkAction(a: unknown, at: string, appUrl: unknown, err: (path: string, message: string) => void) {
  if (!isObj(a)) return err(at, 'an object with endpoint, method, input and consent');
  const e = originOf(a.endpoint);
  const sameOrigin = isUrl(a.endpoint) && e !== null && e.startsWith('https://') && e === originOf(appUrl);
  if (!sameOrigin) err(`${at}.endpoint`, 'an https URL with the origin of app.url');
  if (a.method !== 'POST') err(`${at}.method`, '"POST"');
  if (a.consent !== 'required') err(`${at}.consent`, '"required"');
  if (a.docs !== undefined && !isUrl(a.docs)) err(`${at}.docs`, 'an absolute http(s) URL');
  const i = a.input;
  if (!isObj(i) || i.type !== 'object' || !isObj(i.properties)) return err(`${at}.input`, 'a JSON Schema with type "object" and properties');
  const names = Object.keys(i.properties);
  if (names.length < 1 || names.length > 20) err(`${at}.input.properties`, '1 to 20 properties');
  for (const n of names) {
    const p = i.properties[n];
    const ok = /^[a-z][a-z0-9_]{0,40}$/.test(n) && isObj(p) && p.type === 'string' &&
      Number.isInteger(p.maxLength) && (p.maxLength as number) >= 1 && (p.maxLength as number) <= 5000 &&
      (p.format === undefined || FORMATS.includes(p.format as string)) &&
      (p.description === undefined || isStr(p.description, 200));
    if (!ok) err(`${at}.input.properties.${n}`, 'a string with maxLength 1-5000, an optional format (email, tel) and description');
  }
  if (i.required !== undefined && !(Array.isArray(i.required) && i.required.every((r) => typeof r === 'string' && names.includes(r)))) {
    err(`${at}.input.required`, 'a list of property names');
  }
}

function checkAttestation(a: unknown, at: string, err: (path: string, message: string) => void, listed: (path: string, v: unknown, list: readonly string[]) => void) {
  if (!isObj(a)) return err(at, 'must be an object');
  if (!isUrl(a.issuer) || !String(a.issuer).startsWith('https://')) err(`${at}.issuer`, 'an https URL');
  if (!isStr(a.kid, 100)) err(`${at}.kid`, 'required');
  if (!(typeof a.at === 'string' && DATE.test(a.at))) err(`${at}.at`, 'an RFC 3339 date-time');
  if (!(typeof a.expires === 'string' && DATE.test(a.expires))) err(`${at}.expires`, 'an RFC 3339 date-time');
  const s = a.subject;
  if (!isObj(s)) err(`${at}.subject`, 'an object with url, version and content_sha256');
  else {
    if (!isUrl(s.url)) err(`${at}.subject.url`, 'an absolute http(s) URL');
    if (!isStr(s.version, 64)) err(`${at}.subject.version`, 'required');
    if (!(typeof s.content_sha256 === 'string' && /^[0-9a-f]{64}$/.test(s.content_sha256))) err(`${at}.subject.content_sha256`, '64 lowercase hex characters');
  }
  if (!Array.isArray(a.checks)) err(`${at}.checks`, 'a list');
  else a.checks.forEach((c, j) => {
    listed(`${at}.checks[${j}]`, c, ENUMS.checks);
  });
  if (a.report !== undefined && !isUrl(a.report)) err(`${at}.report`, 'an absolute http(s) URL');
  if (!(typeof a.sig === 'string' && /^[A-Za-z0-9_-]+\.\.[A-Za-z0-9_-]+$/.test(a.sig))) err(`${at}.sig`, 'a detached compact JWS ("header..signature")');
}
