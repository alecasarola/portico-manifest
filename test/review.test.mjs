// Findings of the final review, one test each.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validate, score, check, verify, sign, canonicalize, contentHash, LIMITS } from '../dist/index.js';

const now = new Date('2027-01-10T00:00:00Z');
const ex = () => JSON.parse(fs.readFileSync(new URL('../examples/restaurant.json', import.meta.url), 'utf8'));
const pts = (r) => Object.fromEntries(r.items.map((i) => [i.id, i.points]));
const ok = { signature: 'valid', bound: true, expired: false, tooLong: false, checks: ['https', 'no_secrets', 'vuln_deps', 'smoke_test'] };
const page = '<!doctype html><html lang="it"><head><title>x</title></head><body>' + 'testo vero '.repeat(10) + '</body></html>';

test('C1: many attestations with slow issuers do not multiply the wait', async () => {
  const m = ex();
  m.attestations = Array.from({ length: 50 }, (_, i) => ({ issuer: `https://slow${i}.example`, kid: 'k' }));
  const fake = async (u, init) => {
    const s = String(u);
    if (s.includes('slow')) return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('abort'))));
    if (s.endsWith('/.well-known/portico.json')) return new Response(JSON.stringify(m));
    return new Response('', { status: 404 });
  };
  const t = Date.now();
  await validate('https://mario.example.it', { fetch: fake, now, timeoutMs: 150 });
  assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`);
  assert.ok(LIMITS.attestations <= 10 && LIMITS.issuers <= 5 && LIMITS.totalMs <= 30000);
});

test('I1: query, fragment and path are dropped: well-known lives at the origin', async () => {
  const seen = [];
  const fake = async (u) => { seen.push(String(u)); return new Response('', { status: 404 }); };
  const r = await validate('https://Mario.example.it/menu/index.html?utm=1#top', { fetch: fake, now });
  assert.ok(seen.includes('https://mario.example.it/.well-known/portico.json'), seen.join('\n'));
  assert.ok(seen.includes('https://mario.example.it/robots.txt'));
  assert.equal(r.url, 'https://mario.example.it');
});

test('I2: only the modules checked count for content_modules', () => {
  const m = ex();
  m.modules = Array.from({ length: 25 }, (_, i) => ({ id: `m${i}`, type: 'info', url: `https://mario.example.it/p${i}`, desc: 'x' }));
  const status = Object.fromEntries(m.modules.slice(0, LIMITS.modules).map((x) => [x.url, 200]));
  assert.equal(pts(score({ url: 'https://mario.example.it', manifest: m, sitemap: false, https: true, moduleStatus: status, now })).content_modules, 5);
});

test('I3: binding is by origin, and app.url must be that origin too', async () => {
  const m = ex();
  m.attestations = [{}];
  const base = { url: 'https://mario.example.it', manifest: m, sitemap: false, https: true, moduleStatus: {}, attestations: [ok], now };
  assert.equal(pts(score(base)).att_signature, 10);
  const other = structuredClone(m);
  other.app.url = 'https://altro.example.com';
  assert.equal(pts(score({ ...base, manifest: other })).att_signature, 0);
  // subject.url with the manifest's own address, or a trailing path, binds to the site.
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const a = { issuer: 'https://a.example', kid: 'k', at: '2027-01-01T00:00:00Z', expires: '2027-02-01T00:00:00Z',
    subject: { url: 'https://mario.example.it/', version: '1', content_sha256: 'a'.repeat(64) }, checks: [] };
  const v = await verify({ ...a, sig: await sign(a, privateKey, 'k') }, { url: 'https://mario.example.it/.well-known/portico.json', jwks: { keys: [] }, now });
  assert.equal(v.bound, true);
});

test('I4: a 1.x manifest with new listed values is read, with warnings', () => {
  const m = ex();
  m.spec = '1.2';
  m.price.model = 'pay_what_you_want';
  m.modules[0].type = 'chat';
  const r = check(m);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.warnings.map((w) => w.path), ['price.model', 'modules[0].type']);
  assert.equal(check({ ...ex(), spec: '2.0' }).ok, false);
  // 1.1 is known now: a value it does not list is an error in a 1.1 manifest.
  const known = check({ ...m, spec: '1.1' });
  assert.equal(known.ok, false);
  assert.deepEqual(known.errors.map((e) => e.path), ['price.model', 'modules[0].type']);
  const s = pts(score({ url: 'https://mario.example.it', manifest: { ...m, updated: '2027-01-05T00:00:00Z' }, sitemap: false, https: true, moduleStatus: {}, now }));
  assert.equal(s.manifest_valid + s.manifest_fresh + s.content_price, 20);
});

test('I5: the title does not count as page text; attribute order does not matter', () => {
  const canvas = '<html lang="en"><head><title>' + 'A very long title for a canvas app '.repeat(4) + '</title></head><body><flt-glass-pane></flt-glass-pane></body></html>';
  const run = (html) => pts(score({ url: 'https://x.example', html, sitemap: false, https: true, moduleStatus: {}, now }));
  assert.equal(run(canvas).page_text, 0);
  const meta = '<html data-x="1" lang="it"><head><title id="t">Da Mario</title><meta content="Prenota a Bari" name="description"></head><body>' + 'testo vero '.repeat(10) + '</body></html>';
  assert.equal(run(meta).page_meta, 5);
  assert.equal(run(page).page_text, 5);
});

test('I6: header parameters beyond alg and kid are refused', async () => {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const x = (await crypto.subtle.exportKey('jwk', publicKey)).x;
  const a = { issuer: 'https://a.example', kid: 'k', at: '2027-01-01T00:00:00Z', expires: '2027-02-01T00:00:00Z',
    subject: { url: 'https://x.example', version: '1', content_sha256: 'a'.repeat(64) }, checks: [] };
  const b64 = (s) => Buffer.from(s).toString('base64url');
  const header = b64(JSON.stringify({ alg: 'EdDSA', kid: 'k', crit: ['b64'], b64: false }));
  const input = new TextEncoder().encode(`${header}.${b64(canonicalize(a))}`);
  const sig = Buffer.from(await crypto.subtle.sign('Ed25519', privateKey, input)).toString('base64url');
  const v = await verify({ ...a, sig: `${header}..${sig}` }, { url: 'https://x.example', jwks: { keys: [{ kty: 'OKP', crv: 'Ed25519', x, kid: 'k' }] }, now });
  assert.equal(v.signature, 'invalid');
});

test('I6: shared vectors for canonical JSON, signing input and content hash', async () => {
  const dir = new URL('../test-vectors/canonical/', import.meta.url);
  const files = fs.readdirSync(dir);
  assert.ok(files.length >= 3);
  for (const f of files) {
    const v = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    if (v.files) assert.equal(await contentHash(v.files), v.content_sha256, f);
    else {
      assert.equal(canonicalize(v.input), v.canonical, f);
      if (v.header) assert.equal(`${v.header}.${Buffer.from(v.canonical).toString('base64url')}`, v.signing_input, f);
    }
  }
});
