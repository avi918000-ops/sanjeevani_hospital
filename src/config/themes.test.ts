import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThemeFromPreset,
  isLightHexColor,
  THEME_PRESETS,
} from './themes';

test('includes all 8 named presets plus custom support', () => {
  const ids = THEME_PRESETS.map((t) => t.id);
  assert.deepEqual(ids, [
    'navy-gold',
    'royal-blue',
    'premium-dark',
    'modern-light',
    'classic',
    'emerald-healthcare',
    'soft-blue',
    'soft-mint',
  ]);
});

test('builds light and dark theme configs accurately including Soft Blue and Soft Mint', () => {
  const navyLight = buildThemeFromPreset('navy-gold', 'light');
  assert.equal(navyLight.mode, 'light');
  assert.equal(navyLight.primaryColor, '#0B1F3A');

  const navyDark = buildThemeFromPreset('navy-gold', 'dark');
  assert.equal(navyDark.mode, 'dark');
  assert.equal(navyDark.backgroundColor, '#091324');

  const softBlueLight = buildThemeFromPreset('soft-blue', 'light');
  assert.equal(softBlueLight.mode, 'light');
  assert.equal(softBlueLight.backgroundColor, '#E7F0FA');
  assert.equal(isLightHexColor(softBlueLight.sidebarColor), true);

  const softBlueDark = buildThemeFromPreset('soft-blue', 'dark');
  assert.equal(softBlueDark.mode, 'dark');
  assert.equal(softBlueDark.backgroundColor, '#0C1425');
  assert.equal(isLightHexColor(softBlueDark.sidebarColor), false);

  const softMintLight = buildThemeFromPreset('soft-mint', 'light');
  assert.equal(softMintLight.mode, 'light');
  assert.equal(softMintLight.backgroundColor, '#E6F4EE');
  assert.equal(isLightHexColor(softMintLight.sidebarColor), true);

  const softMintDark = buildThemeFromPreset('soft-mint', 'dark');
  assert.equal(softMintDark.mode, 'dark');
  assert.equal(softMintDark.backgroundColor, '#081915');
  assert.equal(isLightHexColor(softMintDark.sidebarColor), false);
});

test('computes luminance accurately for sidebar text contrast', () => {
  assert.equal(isLightHexColor('#FFFFFF'), true);
  assert.equal(isLightHexColor('#0B1F3A'), false);
});
