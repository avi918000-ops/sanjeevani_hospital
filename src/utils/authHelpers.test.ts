import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapFirebaseAuthError,
  normalizeUsername,
  usernameToInternalEmail,
  validatePassword,
  validateUsername,
} from './authHelpers';

test('normalizes username and converts internally to @nimact-hospital.app', () => {
  assert.equal(normalizeUsername('  Dr_Ananya  '), 'dr_ananya');
  assert.equal(
    usernameToInternalEmail('Dr.Vikram_01'),
    'dr.vikram_01@nimact-hospital.app',
  );
});

test('validates username rules cleanly', () => {
  assert.equal(validateUsername('admin_01'), null);
  assert.notEqual(validateUsername('ab'), null);
  assert.notEqual(validateUsername('invalid user!'), null);
});

test('enforces minimum 8-character password', () => {
  assert.notEqual(validatePassword('1234567'), null);
  assert.equal(validatePassword('12345678'), null);
});

test('detects disabled Email/Password provider error cleanly', () => {
  const mapped = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' });
  assert.equal(mapped.isProviderDisabled, true);
  assert.match(mapped.message, /Email\/Password/i);
});
