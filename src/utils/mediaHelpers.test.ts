import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeBranding } from '../config/branding';
import {
  formatIsoDateToDDMMYYYY,
  isNoticeNew,
  sanitizeExternalUrl,
} from './mediaHelpers';

test('isNoticeNew flags notices within 7 days and expires older ones', () => {
  const ref = new Date(2026, 11, 12); // 2026-12-12
  assert.equal(isNoticeNew('2026-12-12', ref), true);
  assert.equal(isNoticeNew('2026-12-05', ref), true); // exactly 7 days
  assert.equal(isNoticeNew('2026-12-04', ref), false); // 8 days old
  assert.equal(isNoticeNew('invalid-date', ref), false);
});

test('formatIsoDateToDDMMYYYY formats YYYY-MM-DD strictly as DD/MM/YYYY', () => {
  assert.equal(formatIsoDateToDDMMYYYY('2026-12-09'), '09/12/2026');
});

test('sanitizeExternalUrl blocks javascript: URIs and normalizes https URLs', () => {
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeExternalUrl(''), null);
  assert.equal(sanitizeExternalUrl('https://hospital.example/notice.pdf'), 'https://hospital.example/notice.pdf');
  assert.equal(sanitizeExternalUrl('hospital.example/portal'), 'https://hospital.example/portal');
});

test('normalizeBranding always keeps English enabled', () => {
  const normalized = normalizeBranding({
    enabledLanguages: ['hi', 'ur'],
  });
  assert.equal(normalized.enabledLanguages.includes('en'), true);
  assert.equal(normalized.enabledLanguages.includes('hi'), true);
});
