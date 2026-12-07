import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dayOfInstant, reportDayLabel, reportTime, rowsOnDay } from '../lib/ops-report.ts';

const page = readFileSync('app/sites/[siteId]/report/page.tsx', 'utf8');

test('a row belongs to the day it fell on in the ORGANIZATION timezone, not UTC', () => {
  const iso = '2026-12-04T17:30:00.000Z'; // 01:30 on Dec 5 in Manila
  assert.equal(dayOfInstant(iso, 'Asia/Manila'), '2026-12-05');
  assert.equal(dayOfInstant(iso, 'UTC'), '2026-12-04');
  assert.equal(dayOfInstant(iso, 'Not/AZone'), '2026-12-04');
});

test('rowsOnDay keeps one day only and lists oldest first', () => {
  const rows = [
    { t: '2026-12-05T05:00:00.000Z' },
    { t: '2026-12-04T05:00:00.000Z' },
    { t: '2026-12-05T01:00:00.000Z' },
  ];
  const out = rowsOnDay(rows, '2026-12-05', 'Asia/Manila', (r) => r.t);
  assert.deepEqual(out.map((r) => r.t), ['2026-12-05T01:00:00.000Z', '2026-12-05T05:00:00.000Z']);
});

test('time and day labels', () => {
  assert.match(reportTime('2026-12-05T01:30:00.000Z', 'Asia/Manila'), /9:30/);
  assert.match(reportDayLabel('2026-12-05'), /December/);
  assert.match(reportDayLabel('2026-12-05'), /2026/);
});

test('the report page has every requested part, a small selfie per checkpoint and a Print button', () => {
  for (const part of ['Successful checkpoints', 'Missed checkpoints', 'title="SOS"', 'Daily Occurrence Book', 'Incidents', 'Visitors', 'Voluntary observation']) {
    assert.ok(page.includes(part), part);
  }
  assert.match(page, /scan\.photo_view_url/);
  assert.match(page, /size-14/);
  assert.match(page, /window\.print\(\)/);
});

test('SOS and incidents are role-gated and never block the other parts', () => {
  assert.match(page, /canViewSos\(role\)/);
  assert.match(page, /canViewIncidents\(role\)/);
  assert.match(page, /kind: 'skipped'/);
});

test('late taps are still listed as successful, highlighted, and listed again in their own section', () => {
  assert.match(page, /scan\.is_late \? 'bg-/);
  assert.match(page, /Late checkpoints \(tapped, but late\)/);
  assert.match(page, /lateList = scanList\.filter\(\(s\) => s\.is_late\)/);
});
