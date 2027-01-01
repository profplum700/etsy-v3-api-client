import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dependencyContract, publicBaseline } from './baseline.mjs';

test('SDK exports, selected signatures, MCP tools and distribution contract remain unchanged', async () => {
  const baseline = JSON.parse(await readFile('spec/public-baseline.json', 'utf8'));
  assert.deepEqual(await publicBaseline(), baseline);
});

test('minor and patch updates of a runtime dependency leave the baseline unchanged', () => {
  const before = dependencyContract({ zod: '^4.6.6', open: '11.0.4', core: 'workspace:^5.0.0' });
  assert.deepEqual(dependencyContract({ zod: '^4.7.0', open: '11.0.5', core: 'workspace:^5.1.0' }), before);
});

test('a major update, a changed range form, and an added or removed runtime dependency change the baseline', () => {
  const before = dependencyContract({ zod: '^4.6.6' });
  for (const after of [{ zod: '^5.0.0' }, { zod: '4.6.6' }, { zod: '>=4.6.6' }, { zod: '^4.7.0-beta.1' }, { zod: '^4.6.6', open: '^11.0.4' }, {}, undefined]) {
    assert.notDeepEqual(dependencyContract(after), before);
  }
});
