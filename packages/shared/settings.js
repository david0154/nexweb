// Admin-changeable system settings. Values are stored as strings in SystemSetting.
export const ALLOWED_SETTING_KEYS = ['crawler_enabled', 'external_min_results', 'safe_search_default', 'recrawl_days'];

const RULES = {
  crawler_enabled: { test: v => v === 'true' || v === 'false', hint: 'true or false' },
  external_min_results: { test: v => /^\d{1,2}$/.test(v) && Number(v) <= 50, hint: 'an integer from 0 to 50' },
  safe_search_default: { test: v => ['off', 'moderate', 'strict'].includes(v), hint: 'off, moderate or strict' },
  recrawl_days: { test: v => /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 365, hint: 'an integer from 1 to 365' },
};

export function validateSetting(key, value) {
  if (!ALLOWED_SETTING_KEYS.includes(key)) return { ok: false, code: 'SETTING_NOT_ALLOWED', error: `Setting "${key}" cannot be changed` };
  const rule = RULES[key];
  if (!rule.test(String(value))) return { ok: false, code: 'INVALID_SETTING_VALUE', error: `Invalid value for ${key}: use ${rule.hint}` };
  return { ok: true };
}

export function parseMinExternalResults(value, fallback = 10) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 50 ? n : fallback;
}

export function parseSafeSearchDefault(value, fallback = 'moderate') {
  return ['off', 'moderate', 'strict'].includes(value) ? value : fallback;
}

export function parseRecrawlDays(value, fallback = 7) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : fallback;
}
