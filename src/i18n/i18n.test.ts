import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRtlLanguage,
  LOCALE_DICTIONARIES,
  resolveTranslationDictionary,
  SUPPORTED_LANGUAGES,
  translateKey,
} from './index';
import { en } from './locales/en';

test('supports exactly 20 languages with matching locale dictionaries', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 20);
  for (const lang of SUPPORTED_LANGUAGES) {
    assert.ok(LOCALE_DICTIONARIES[lang.code], `Missing locale dict for ${lang.code}`);
    const resolved = resolveTranslationDictionary(lang.code);
    assert.ok(resolved.publicHome.loginButton.length > 0);
    assert.ok(resolved.modules.dashboard.length > 0);
    assert.ok(resolved.aiAssistant.assistantName.length > 0);
    assert.ok(resolved.aiAssistant.disclaimer.length > 0);
    assert.ok(resolved.aiAssistant.voiceUnsupported.length > 0);
  }
});

test('marks Urdu and Arabic as RTL and all other languages as LTR', () => {
  assert.equal(isRtlLanguage('ur'), true);
  assert.equal(isRtlLanguage('ar'), true);
  for (const lang of SUPPORTED_LANGUAGES) {
    if (lang.code === 'ur' || lang.code === 'ar') {
      assert.equal(lang.dir, 'rtl');
    } else {
      assert.equal(isRtlLanguage(lang.code), false);
      assert.equal(lang.dir, 'ltr');
    }
  }
});

test('falls back to English master dictionary for missing keys', () => {
  const dict = resolveTranslationDictionary('hi');
  const cloned = {
    ...dict,
    publicHome: { ...dict.publicHome, newBadge: '' },
  };
  assert.equal(translateKey(cloned, 'publicHome.newBadge'), en.publicHome.newBadge);
});
