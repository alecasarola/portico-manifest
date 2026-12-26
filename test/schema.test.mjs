import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENUMS } from '../dist/index.js';

const schema = JSON.parse(fs.readFileSync(new URL('../schema/portico.schema.json', import.meta.url), 'utf8'));

test('the schema has the same required fields and lists as the validator', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.deepEqual(schema.required, ['spec', 'app', 'modules']);
  assert.deepEqual(schema.properties.app.required, ['name', 'url']);
  assert.deepEqual(schema.properties.price.properties.model.enum, ENUMS.priceModel);
  assert.deepEqual(schema.$defs.module.properties.type.enum, ENUMS.moduleType);
  assert.deepEqual(schema.$defs.attestation.properties.checks.items.enum, ENUMS.checks);
});
