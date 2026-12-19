import assert from 'node:assert/strict';
import test from 'node:test';
import { appVersionLabel } from '../lib/app-version.ts';

test('appVersionLabel shows the version when it is set', () => {
  assert.equal(appVersionLabel('1.0.15'), 'PTMS Admin 1.0.15');
});

test('appVersionLabel shows nothing when empty or missing (plain website)', () => {
  assert.equal(appVersionLabel(''), '');
  assert.equal(appVersionLabel('  '), '');
  assert.equal(appVersionLabel(undefined), '');
});
