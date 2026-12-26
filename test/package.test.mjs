import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the licence is Apache 2.0, with a NOTICE', () => {
  assert.match(read('LICENSE'), /Apache License\s+Version 2\.0/);
  assert.match(read('NOTICE'), /Portico Manifest/);
});

test('the README says the licence does not grant the trademark', () => {
  assert.match(read('README.md'), /trademark/i);
});

test('no runtime dependencies', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.bin['portico-validate'], 'dist/cli.js');
  assert.equal(pkg.license, 'Apache-2.0');
});
