import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewerBuild, parseBuildId } from '../lib/build-version.ts';

test('isNewerBuild only fires when both ids are known and differ', () => {
  assert.equal(isNewerBuild('20260101-aaa', '20260102-bbb'), true);
  assert.equal(isNewerBuild('20260101-aaa', '20260101-aaa'), false);
  assert.equal(isNewerBuild('', '20260102-bbb'), false);   // dev build: no id baked in
  assert.equal(isNewerBuild('20260101-aaa', null), false); // lookup failed
  assert.equal(isNewerBuild('20260101-aaa', undefined), false);
});

test('parseBuildId accepts only a short non-empty string id', () => {
  assert.equal(parseBuildId({ id: 'abc' }), 'abc');
  assert.equal(parseBuildId({ id: '' }), null);
  assert.equal(parseBuildId({ id: 5 }), null);
  assert.equal(parseBuildId(null), null);
  assert.equal(parseBuildId({ id: 'x'.repeat(200) }), null);
});
