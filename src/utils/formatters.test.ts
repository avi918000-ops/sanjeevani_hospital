import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from './formatters';

test('formats currency in INR with Indian numbering', () => {
  assert.equal(formatINR(0), '₹0');
  assert.equal(formatINR(null), '₹0');
  assert.equal(formatINR(125000), '₹1,25,000');
});

test('formats dates in DD/MM/YYYY', () => {
  const sample = new Date(2026, 2, 5, 14, 7); // 05/03/2026 14:07
  assert.equal(formatDateDDMMYYYY(sample), '05/03/2026');
  assert.equal(formatDateTimeDDMMYYYY(sample), '05/03/2026 14:07');
  assert.equal(getTodayIsoDate(sample), '2026-03-05');
});
