import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import { validate, sign, LIMITS } from '../dist/index.js';

const run = promisify(execFile);
const cli = new URL('../dist/cli.js', import.meta.url).pathname;

// One server, one site per path prefix: /good, /big, /slow, /nokeys.
let base, sbase, server, jwks;
// The sites claim https://; this fetch sends them to the local http server.
const local = (u, init) => fetch(String(u).replace(sbase, base), init);
const html = '<!doctype html><html lang="it"><head><title>Da Mario</title><meta name="description" content="Prenota un tavolo a Bari.">' +
  '<script type="application/ld+json">{"@type":"Restaurant"}</script></head><body><h1>Da Mario</h1><p>' + 'Cucina pugliese, aperti a pranzo e a cena. '.repeat(4) + '</p></body></html>';

async function manifest(site, { keys = site } = {}) {
  const url = `${sbase}/${site}`;
  const att = {
    issuer: `${sbase}/${keys}`, kid: 'k1', at: '2026-12-20T10:00:00Z', expires: '2027-03-01T10:00:00Z',
    subject: { url, version: '3', content_sha256: 'c'.repeat(64) }, checks: ['https', 'no_secrets', 'vuln_deps', 'smoke_test'],
  };
  return {
    spec: '1.0', updated: '2027-01-05T10:00:00Z',
    app: { name: 'Da Mario', url }, for: { who: 'ristoranti', sector: 'restaurants' }, price: { model: 'quote' },
    modules: [{ id: 'book', type: 'booking', url: `${url}/prenota`, desc: 'tavoli fino a 8' }],
    attestations: [{ ...att, sig: await sign(att, key.privateKey, 'k1') }],
  };
}
let key;

test.before(async () => {
  key = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const x = (await crypto.subtle.exportKey('jwk', key.publicKey)).x;
  jwks = { keys: [{ kty: 'OKP', crv: 'Ed25519', x, kid: 'k1' }] };
  server = http.createServer(async (req, res) => {
    const [, site, ...rest] = req.url.split('/');
    const path = '/' + rest.join('/');
    if (site === 'slow' && path === '/.well-known/portico.json') return; // never answers
    if (site === 'nokeys' && path === '/.well-known/portico-keys.json') return;
    if (site === 'big' && path === '/.well-known/portico.json') return res.end('{"a":"' + 'x'.repeat(LIMITS.manifestBytes + 10) + '"}');
    if (path === '/.well-known/portico.json') return res.end(JSON.stringify(await manifest(site)));
    if (path === '/.well-known/portico-keys.json') return res.end(JSON.stringify(jwks));
    if (path === '/robots.txt') return res.end('User-agent: *\nAllow: /\nSitemap: ' + `${base}/${site}/sitemap.xml\n`);
    if (path === '/old') { res.writeHead(301, { location: `${base}/${site}/` }); return res.end(); }
    if (path === '/' || path === '/prenota') return res.end(html);
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  sbase = base.replace('http:', 'https:');
});
test.after(() => server.closeAllConnections() || server.close());

const now = new Date('2027-01-10T00:00:00Z');
const pts = (r) => Object.fromEntries(r.items.map((i) => [i.id, i.points]));

test('a complete site scores 100', async () => {
  const r = await validate(`${sbase}/good`, { now, fetch: local });
  assert.deepEqual(r.notes, []);
  assert.equal(r.total, 100, JSON.stringify(r.items.filter((i) => !i.ok)));
  assert.equal(pts((await validate(`${base}/good`, { now }))).find_https, 0);
});

test('a manifest over the limit is "too large", not an exception', async () => {
  const r = await validate(`${sbase}/big`, { now, fetch: local });
  assert.ok(r.notes.some((n) => /manifest.*too large/.test(n)), r.notes.join());
  assert.equal(pts(r).manifest_valid, 0);
  assert.ok(r.total <= 30);
});

test('a manifest that never answers times out', async () => {
  const t = Date.now();
  const r = await validate(`${sbase}/slow`, { now, timeoutMs: 400, fetch: local });
  assert.ok(Date.now() - t < 3000);
  assert.ok(r.notes.some((n) => /manifest.*timeout/.test(n)), r.notes.join());
  assert.equal(LIMITS.timeoutMs, 10000);
});

test('a key set that never answers: key not found, no points for the signature', async () => {
  const r = await validate(`${sbase}/nokeys`, { now, timeoutMs: 400, fetch: local });
  assert.equal(pts(r).att_signature, 0);
  assert.ok(r.notes.some((n) => /keys.*timeout/.test(n)), r.notes.join());
  assert.equal(pts(r).manifest_valid, 10);
});

test('the CLI: readable line and --json', async () => {
  const { stdout } = await run('node', [cli, `${base}/good`]);
  assert.match(stdout, /AI-Ready: \d+\/100/);
  assert.match(stdout, /find_https/);
  const j = JSON.parse((await run('node', [cli, `${base}/good`, '--json'])).stdout);
  assert.equal(typeof j.total, 'number');
});

test('the CLI on a file checks the manifest only; exit 1 when invalid', async () => {
  const ok = await run('node', [cli, new URL('../examples/restaurant.json', import.meta.url).pathname]);
  assert.match(ok.stdout, /valid/i);
  const bad = '/tmp/portico-bad.json';
  fs.writeFileSync(bad, JSON.stringify({ spec: '1.0', app: { name: 'x' }, modules: [] }));
  await assert.rejects(run('node', [cli, bad]), (e) => e.code === 1 && /app\.url/.test(e.stdout));
});
