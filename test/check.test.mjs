import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { check } from '../dist/index.js';

const ex = (n) => JSON.parse(fs.readFileSync(new URL(`../examples/${n}.json`, import.meta.url), 'utf8'));
const paths = (m) => check(m).errors.map((e) => e.path);

test('the examples are valid', () => {
  for (const n of ['restaurant', 'studio', 'internal', 'craftsman']) assert.deepEqual(check(ex(n)), { ok: true, errors: [], warnings: [] }, n);
});

test('the required fields, each with its path', () => {
  const m = ex('restaurant');
  delete m.spec;
  delete m.app.url;
  assert.deepEqual(paths(m), ['spec', 'app.url']);
  assert.deepEqual(paths({ ...ex('internal'), modules: [] }), ['modules']);
  assert.equal(check(null).ok, false);
  assert.deepEqual(paths('x'), ['']);
});

test('wrong types and values point at the field, never throw', () => {
  const m = ex('restaurant');
  m.modules = { book: true };
  assert.deepEqual(paths(m), ['modules']);
  const p = ex('restaurant');
  p.price.from.amount = '29';
  p.price.model = 'canone';
  assert.deepEqual(paths(p), ['price.model', 'price.from.amount']);
  const u = ex('restaurant');
  u.modules[1].url = '/prenota';
  u.modules[2].type = 'preventivo';
  assert.deepEqual(paths(u), ['modules[1].url', 'modules[2].type']);
});

test('attestations: the shape, the known checks', () => {
  const m = ex('restaurant');
  m.attestations = [{
    issuer: 'https://attest.example', kid: 'k1', at: '2026-12-20T10:00:00Z', expires: '2027-01-20T10:00:00Z',
    subject: { url: 'https://mario.example.it', version: '14', content_sha256: 'a'.repeat(64) },
    checks: ['https', 'sicura'], sig: 'x..y',
  }];
  assert.deepEqual(paths(m), ['attestations[0].checks[1]']);
  m.attestations[0].checks = ['https'];
  m.attestations[0].subject.content_sha256 = 'zz';
  delete m.attestations[0].sig;
  assert.deepEqual(paths(m), ['attestations[0].subject.content_sha256', 'attestations[0].sig']);
});

test('1.1 actions: the shared vectors (test-vectors/check)', () => {
  const dir = new URL('../test-vectors/check/', import.meta.url);
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
  assert.ok(names.length >= 9);
  for (const n of names) {
    const v = JSON.parse(fs.readFileSync(new URL(n, dir), 'utf8'));
    const r = check(v.manifest);
    assert.equal(r.ok, v.ok, n);
    assert.deepEqual(r.errors.map((e) => e.path), v.errors, n);
  }
});

test('1.1 actions: a 1.0 manifest with an action still reads (an unknown field)', () => {
  const v = JSON.parse(fs.readFileSync(new URL('../test-vectors/check/action-valid.json', import.meta.url), 'utf8'));
  assert.equal(check({ ...v.manifest, spec: '1.0' }).ok, true);
});
