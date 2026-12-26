import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalize, contentHash } from '../dist/index.js';

test('RFC 8785 §3.2.2: numbers, strings, literals', () => {
  const v = JSON.parse('{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/","literals":[null,true,false]}');
  assert.equal(canonicalize(v),
    '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}');
});

test('RFC 8785 §3.2.3: keys sorted by UTF-16 code units', () => {
  const v = { '\u20ac': 'Euro Sign', '\r': 'Carriage Return', '\ufb33': 'Hebrew Letter Dalet With Dagesh', '1': 'One',
    '\ud83d\ude00': 'Emoji: Grinning Face', '\u0080': 'Control', '\u00f6': 'Latin Small Letter O With Diaeresis' };
  // Read the order from the string: JSON.parse would move "1" first.
  const order = [...canonicalize(v).matchAll(/"([^"]*)":"[^"]*"/g)].map((m) => JSON.parse(`"${m[1]}"`));
  assert.deepEqual(order, ['\r', '1', '\u0080', '\u00f6', '\u20ac', '\ud83d\ude00', '\ufb33']);
});

test('nested objects, no spaces; not JSON values are refused', () => {
  assert.equal(canonicalize({ b: [1, { d: 1, c: 2 }], a: 'x' }), '{"a":"x","b":[1,{"c":2,"d":1}]}');
  assert.throws(() => canonicalize({ a: NaN }));
  assert.throws(() => canonicalize({ a: () => 1 }));
});

test('the content hash: lines "path<TAB>sha256" sorted by path', async () => {
  const a = await contentHash([{ path: 'main.js', sha256: 'b'.repeat(64) }, { path: 'index.html', sha256: 'a'.repeat(64) }]);
  const b = await contentHash([{ path: 'index.html', sha256: 'a'.repeat(64) }, { path: 'main.js', sha256: 'b'.repeat(64) }]);
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, await contentHash([{ path: 'index.html', sha256: 'a'.repeat(64) }]));
});
