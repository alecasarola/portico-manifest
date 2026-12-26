import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { score, SCORE_TABLE } from '../dist/index.js';

const dir = new URL('../test-vectors/score/', import.meta.url);
const load = (f) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
const run = (i) => score({ ...i, manifest: i.manifest ?? undefined, now: new Date(i.now) });

for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  test(`vector ${f}`, () => {
    const v = load(f);
    const r = run(v.input);
    assert.deepEqual(Object.fromEntries(r.items.map((x) => [x.id, x.points])), v.expect.items, v.note);
    assert.equal(r.total, v.expect.total);
  });
}

test('the table adds up to 100, attestations at most 25', () => {
  assert.equal(SCORE_TABLE.reduce((s, x) => s + x.max, 0), 100);
  assert.equal(SCORE_TABLE.filter((x) => x.area === 'attestations').reduce((s, x) => s + x.max, 0), 25);
});

test('every missed item says how to fix it; without a manifest at most 30', () => {
  const r = run(load('canvas.json').input);
  for (const x of r.items.filter((i) => !i.ok)) assert.ok(x.fix && x.fix.length > 10, x.id);
  assert.ok(run(load('no-manifest.json').input).total <= 30);
});
