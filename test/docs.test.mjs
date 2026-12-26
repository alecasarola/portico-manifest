import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SCORE_TABLE, ENUMS, AI_AGENTS, LIMITS } from '../dist/index.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const spec = read('SPEC.md');
const schema = JSON.parse(read('schema/portico.schema.json'));

function keys(node, out = new Set()) {
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node.properties ?? {})) { out.add(k); keys(v, out); }
    for (const v of Object.values(node.$defs ?? {})) keys(v, out);
    if (node.items) keys(node.items, out);
  }
  return out;
}

test('every schema key and every listed value is in SPEC.md', () => {
  // Written alone (`kid`) or as the end of a path (`for.sector`).
  for (const k of keys(schema)) assert.match(spec, new RegExp('[`.]' + k + '`'), k);
  for (const list of Object.values(ENUMS)) for (const v of list) assert.ok(spec.includes(`\`${v}\``), v);
});

test('the score table of SPEC.md is the validator\'s', () => {
  for (const t of SCORE_TABLE) assert.match(spec, new RegExp(`\\|\\s*\`${t.id}\`\\s*\\|[^\\n]*\\|\\s*${t.max}\\s*\\|`), t.id);
  for (const a of AI_AGENTS) assert.ok(spec.includes(a), a);
  assert.ok(spec.includes(String(LIMITS.manifestBytes / 1024) + ' KB'));
});

// "TLS certificate" is a technical term; "certified" is a promise.
test('no promises the format cannot keep', () => {
  for (const f of ['SPEC.md', 'README.md']) {
    const text = read(f).replace(/<!-- words -->[\s\S]*?<!-- \/words -->/g, '');
    assert.doesNotMatch(text, /certified|certificat[oi]|compliant|\bsecure\b|conform|sicur/i, f);
  }
});

test('the README has the trademark note and an Italian summary', () => {
  const r = read('README.md');
  assert.match(r, /## Trademark/);
  assert.match(r, /## In italiano/);
  assert.match(r, /npx portico-validate/);
});
