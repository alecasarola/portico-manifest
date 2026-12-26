import { canonicalize } from './canonical.js';

export interface Attestation {
  issuer: string;
  kid: string;
  at: string;
  expires: string;
  subject: { url: string; version: string; content_sha256: string };
  checks: string[];
  report?: string;
  sig?: string;
}

export interface Jwks {
  keys: { kty: string; crv: string; x: string; kid?: string }[];
}

export interface Verification {
  /** valid: the issuer's key signed exactly this; key_not_found: no key with that kid. */
  signature: 'valid' | 'invalid' | 'key_not_found';
  /** The attestation is about this URL (the one the manifest came from). */
  bound: boolean;
  expired: boolean;
  /** `expires` more than 90 days after `at`. */
  tooLong: boolean;
  checks: string[];
}

/** The longest an attestation may last. */
export const MAX_DAYS = 90;

const enc = new TextEncoder();
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** What is signed: the JWS signing input over the attestation without `sig`. */
function signingInput(att: Attestation, header: string): Uint8Array<ArrayBuffer> {
  const { sig: _sig, ...rest } = att;
  return enc.encode(`${header}.${b64u(enc.encode(canonicalize(rest)))}`);
}

/** The same site: same scheme, host and port (the URL origin). One manifest per origin. */
export function sameUrl(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

/** Signs [att] with an Ed25519 [privateKey] (CryptoKey): the detached compact JWS. */
export async function sign(att: Attestation, privateKey: CryptoKey, kid: string): Promise<string> {
  const header = b64u(enc.encode(JSON.stringify({ alg: 'EdDSA', kid })));
  const s = new Uint8Array(await globalThis.crypto.subtle.sign('Ed25519', privateKey, signingInput({ ...att, kid }, header)));
  return `${header}..${b64u(s)}`;
}

/**
 * Checks [att] against the issuer's keys [jwks], for the manifest served at
 * [url]. Never throws: a broken attestation or key set reads as invalid.
 */
export async function verify(att: unknown, opts: { url: string; jwks: unknown; now?: Date }): Promise<Verification> {
  const now = opts.now ?? new Date();
  const a = (typeof att === 'object' && att !== null ? att : {}) as Partial<Attestation>;
  const at = Date.parse(String(a.at)), exp = Date.parse(String(a.expires));
  const out: Verification = {
    signature: 'invalid',
    bound: typeof a.subject?.url === 'string' && sameUrl(a.subject.url, opts.url),
    expired: !(exp > now.getTime()),
    tooLong: !(exp - at <= MAX_DAYS * 86400000),
    checks: Array.isArray(a.checks) ? a.checks.filter((c): c is string => typeof c === 'string') : [],
  };
  try {
    const [header, empty, sig] = String(a.sig).split('.');
    if (!header || empty !== '' || !sig) return out;
    const h = JSON.parse(new TextDecoder().decode(unb64u(header)));
    // Exactly alg and kid in the header: no crit, no b64, nothing that changes what is signed.
    if (h.alg !== 'EdDSA' || h.kid !== a.kid || Object.keys(h).some((k) => k !== 'alg' && k !== 'kid')) return out;
    const keys = (opts.jwks as Jwks)?.keys;
    const jwk = Array.isArray(keys) ? keys.find((k) => k && k.kid === a.kid && k.kty === 'OKP' && k.crv === 'Ed25519') : undefined;
    if (!jwk) return { ...out, signature: 'key_not_found' };
    const key = await globalThis.crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: jwk.x }, { name: 'Ed25519' }, false, ['verify']);
    const ok = await globalThis.crypto.subtle.verify('Ed25519', key, unb64u(sig), signingInput(a as Attestation, header));
    return { ...out, signature: ok ? 'valid' : 'invalid' };
  } catch {
    return out;
  }
}
