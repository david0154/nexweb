import test from 'node:test';
import assert from 'node:assert';
import { dedupeExternal, isProviderEnabled, defaultProviderSettings, PROVIDERS } from '../services/provider-service/index.js';

test('DuckDuckGo is an external provider, on by default for early coverage', () => {
  const ddg = PROVIDERS.find(p => p.name === 'duckduckgo');
  assert.ok(ddg);
  assert.equal(ddg.envFlag, 'DDG_ENABLED');
  const prev = process.env.DDG_ENABLED;
  delete process.env.DDG_ENABLED;
  assert.equal(defaultProviderSettings().duckduckgo, true);
  assert.equal(isProviderEnabled(ddg), true);
  process.env.DDG_ENABLED = 'false';
  assert.equal(defaultProviderSettings().duckduckgo, false);
  assert.equal(isProviderEnabled(ddg), false);
  // A dashboard override wins over the environment default.
  assert.equal(isProviderEnabled(ddg, { duckduckgo: true }), true);
  if (prev === undefined) delete process.env.DDG_ENABLED; else process.env.DDG_ENABLED = prev;
});

test('external results are deduplicated against internal results and each other', () => {
  const internal = ['https://example.com/guide/', 'https://nexweb.example/page?utm_source=x&b=2'];
  const external = [
    { url: 'https://example.com/guide', title: 'dup normalized' },
    { url: 'https://nexweb.example/page?b=2', title: 'dup after tracking removal' },
    { url: 'https://other.example/a', title: 'unique' },
    { url: 'https://other.example/a/', title: 'same URL again' },
    { url: 'file:///etc/passwd', title: 'bad scheme' },
  ];
  const fresh = dedupeExternal(internal, external);
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].url, 'https://other.example/a');
});
