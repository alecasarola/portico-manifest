// Writes test-vectors/canonical/: canonical JSON, JWS signing input and content hash,
// for implementations in other languages. node tools/make-canonical.mjs (after npm run build)
import fs from 'node:fs';
import { canonicalize, contentHash } from '../dist/index.js';

const dir = new URL('../test-vectors/canonical/', import.meta.url);
const b64 = (s) => Buffer.from(s).toString('base64url');
const header = b64(JSON.stringify({ alg: 'EdDSA', kid: 'test-2026-12' }));
const write = (name, v) => fs.writeFileSync(new URL(`${name}.json`, dir), JSON.stringify(v, null, 2) + '\n');

const attestation = {
  subject: { version: '14', url: 'https://mario.example.it', content_sha256: '9f2c'.padEnd(64, '0') },
  issuer: 'https://attest.example', kid: 'test-2026-12', at: '2026-12-20T10:00:00Z', expires: '2027-03-20T10:00:00Z',
  checks: ['https', 'smoke_test'], 'x-note': 'caffè «buono»\u0001\n', report: 'https://attest.example/r/abc',
};
for (const [name, input] of [
  ['attestation', attestation],
  ['numbers', { n: [333333333.33333329, 1e30, 4.5, 2e-3, 1e-27, -0, 100, 0.1] }],
  ['unicode-keys', { '\u20ac': 1, '\r': 2, '\ufb33': 3, '1': 4, '\ud83d\ude00': 5, '\u0080': 6, '\u00f6': 7 }],
]) {
  const canonical = canonicalize(input);
  write(name, { input, canonical, header, signing_input: `${header}.${b64(canonical)}` });
}
const files = [{ path: 'main.dart.js', sha256: 'b'.repeat(64) }, { path: 'assets/logo.png', sha256: 'c'.repeat(64) }, { path: 'index.html', sha256: 'a'.repeat(64) }];
write('content-hash', { files, lines: [...files].sort((a, b) => (a.path < b.path ? -1 : 1)).map((f) => `${f.path}\t${f.sha256}\n`).join(''), content_sha256: await contentHash(files) });
console.log('canonical vectors written');
