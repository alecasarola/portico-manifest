#!/usr/bin/env node
import fs from 'node:fs';
import { check } from './check.js';
import { validate } from './validate.js';

const args = process.argv.slice(2);
const json = args.includes('--json');
const target = args.find((a) => !a.startsWith('--'));

if (!target) {
  console.log('usage: portico-validate <url|file> [--json]');
  process.exit(2);
}

if (!/^https?:\/\//i.test(target)) {
  // A file: check the manifest only.
  let m: unknown;
  try {
    m = JSON.parse(fs.readFileSync(target, 'utf8'));
  } catch (e) {
    console.log(`${target}: cannot read it as JSON (${(e as Error).message})`);
    process.exit(1);
  }
  const r = check(m);
  if (json) console.log(JSON.stringify(r, null, 2));
  else if (r.ok) console.log(`${target}: valid Portico Manifest 1.0`);
  else {
    console.log(`${target}: ${r.errors.length} problem(s)`);
    for (const e of r.errors) console.log(`  ${e.path || '(root)'}: ${e.message}`);
  }
  process.exit(r.ok ? 0 : 1);
}

const r = await validate(target);
if (json) {
  console.log(JSON.stringify(r, null, 2));
} else {
  console.log(`AI-Ready: ${r.total}/100  ${r.url}\n`);
  const areas = [...new Set(r.items.map((i) => i.area))];
  for (const a of areas) {
    const xs = r.items.filter((i) => i.area === a);
    console.log(`  ${a.padEnd(13)} ${xs.reduce((s, i) => s + i.points, 0)}/${xs.reduce((s, i) => s + i.max, 0)}`);
  }
  const todo = r.items.filter((i) => !i.ok);
  if (todo.length) {
    console.log('\nTo improve:');
    for (const i of todo) console.log(`  [${i.id}] +${i.max}  ${i.fix}`);
  }
  if (r.errors.length) {
    console.log('\nManifest fields:');
    for (const e of r.errors) console.log(`  ${e.path || '(root)'}: ${e.message}`);
  }
  if (r.notes.length) console.log(`\nNotes: ${r.notes.join('; ')}`);
}
