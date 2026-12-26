import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { verify } from '../dist/index.js';

const dir = new URL('../test-vectors/attestations/', import.meta.url);
const jwks = JSON.parse(fs.readFileSync(new URL('jwks.json', dir), 'utf8'));
const cases = fs.readdirSync(dir).filter((f) => f !== 'jwks.json' && f.endsWith('.json'));

test('there are vectors for every case', () => {
  assert.deepEqual(cases.sort(), ['expired.json', 'other-url.json', 'tampered.json', 'too-long.json', 'unknown-kid.json', 'valid.json']);
});

for (const f of cases) {
  test(`vector ${f}`, async () => {
    const v = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    const r = await verify(v.attestation, { url: v.url, jwks, now: new Date(v.now) });
    assert.deepEqual(r, v.expect);
  });
}

test('a broken attestation or JWKS never throws', async () => {
  for (const [a, k] of [[null, jwks], [{ sig: 'x' }, jwks], [JSON.parse(fs.readFileSync(new URL('valid.json', dir), 'utf8')).attestation, { keys: 'no' }]]) {
    const r = await verify(a, { url: 'https://x.example', jwks: k, now: new Date() });
    assert.notEqual(r.signature, 'valid');
  }
});
