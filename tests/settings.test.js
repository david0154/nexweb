import test from 'node:test';
import assert from 'node:assert';
import {
  ALLOWED_SETTING_KEYS, validateSetting, parseRecrawlDays, parseMinExternalResults, parseSafeSearchDefault,
} from '../packages/shared/settings.js';

test('only known settings can be changed', () => {
  assert.deepEqual(ALLOWED_SETTING_KEYS, ['crawler_enabled', 'external_min_results', 'safe_search_default', 'recrawl_days']);
  const unknown = validateSetting('database_url', 'mysql://evil');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, 'SETTING_NOT_ALLOWED');
});

test('setting values are validated before they are stored', () => {
  assert.equal(validateSetting('crawler_enabled', 'true').ok, true);
  assert.equal(validateSetting('crawler_enabled', 'false').ok, true);
  assert.equal(validateSetting('crawler_enabled', 'yes').code, 'INVALID_SETTING_VALUE');
  assert.equal(validateSetting('external_min_results', '0').ok, true);
  assert.equal(validateSetting('external_min_results', '50').ok, true);
  assert.equal(validateSetting('external_min_results', '51').code, 'INVALID_SETTING_VALUE');
  assert.equal(validateSetting('external_min_results', '-1').code, 'INVALID_SETTING_VALUE');
  assert.equal(validateSetting('external_min_results', '2.5').code, 'INVALID_SETTING_VALUE');
  assert.equal(validateSetting('safe_search_default', 'strict').ok, true);
  assert.equal(validateSetting('safe_search_default', 'relaxed').code, 'INVALID_SETTING_VALUE');
  assert.equal(validateSetting('recrawl_days', '1').ok, true);
  assert.equal(validateSetting('recrawl_days', '365').ok, true);
  assert.equal(validateSetting('recrawl_days', '0').code, 'INVALID_SETTING_VALUE');
  assert.equal(validateSetting('recrawl_days', '400').code, 'INVALID_SETTING_VALUE');
});

test('parsers apply stored values and fall back on bad data', () => {
  assert.equal(parseRecrawlDays('3', 7), 3);
  assert.equal(parseRecrawlDays('bad', 7), 7);
  assert.equal(parseRecrawlDays('0', 7), 7);
  assert.equal(parseMinExternalResults('0', 5), 0);
  assert.equal(parseMinExternalResults('12', 5), 12);
  assert.equal(parseMinExternalResults(undefined, 5), 5);
  assert.equal(parseSafeSearchDefault('strict', 'moderate'), 'strict');
  assert.equal(parseSafeSearchDefault('', 'moderate'), 'moderate');
});
