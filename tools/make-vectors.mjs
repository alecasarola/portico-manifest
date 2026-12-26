// Writes test-vectors/attestations/: a JWKS with a test key (the private key
// is thrown away) and one file per case: {attestation, url, now, expect}.
// node tools/make-vectors.mjs (after npm run build)
import fs from 'node:fs';
import { sign } from '../dist/index.js';

const dir = new URL('../test-vectors/attestations/', import.meta.url);
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('jwk', publicKey);
const kid = 'test-2026-12';
fs.writeFileSync(new URL('jwks.json', dir), JSON.stringify({ keys: [{ kty: 'OKP', crv: 'Ed25519', x: pub.x, kid, use: 'sig', alg: 'EdDSA' }] }, null, 2) + '\n');

const url = 'https://mario.example.it';
const base = {
  issuer: 'https://attest.example', kid, at: '2026-12-20T10:00:00Z', expires: '2027-03-20T10:00:00Z',
  subject: { url, version: '14', content_sha256: '9f2c'.padEnd(64, '0') },
  checks: ['https', 'no_secrets', 'vuln_deps', 'security_headers', 'cookie_consent', 'smoke_test'],
  report: 'https://attest.example/r/abc123',
};
const now = '2027-01-10T00:00:00Z';
const ok = { signature: 'valid', bound: true, expired: false, tooLong: false, checks: base.checks };
const write = (name, attestation, expect, u = url, n = now) =>
  fs.writeFileSync(new URL(`${name}.json`, dir), JSON.stringify({ attestation, url: u, now: n, expect }, null, 2) + '\n');

const valid = { ...base, sig: await sign(base, privateKey, kid) };
write('valid', valid, ok);
write('tampered', { ...valid, checks: [...base.checks, 'sast'] }, { ...ok, signature: 'invalid', checks: [...base.checks, 'sast'] });
const other = { ...base, kid: 'someone-else' };
write('unknown-kid', { ...other, sig: await sign(other, privateKey, 'someone-else') }, { ...ok, signature: 'key_not_found' });
write('other-url', valid, { ...ok, bound: false }, 'https://copia.example.com');
write('expired', valid, { ...ok, expired: true }, url, '2027-04-01T00:00:00Z');
const long = { ...base, expires: '2027-12-20T10:00:00Z' };
write('too-long', { ...long, sig: await sign(long, privateKey, kid) }, { ...ok, tooLong: true });
console.log('vectors written');
