import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import process from 'node:process';

const script = `
  const { searchWeb } = await import('./services/search-service/index.js');
  const checks = [
    ['youtube', 'youtube.com'],
    ['facebook', 'facebook.com'],
    ['github', 'github.com'],
  ];
  const out = [];
  for (const [query, domain] of checks) {
    const data = await searchWeb({ q: query, safe: 'off' });
    out.push({ query, domain, total: data.total, domains: data.results.map(r => r.domain) });
  }
  console.log(JSON.stringify(out));
`;

function runDemoSearch() {
  const raw = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(),
    env: { ...process.env, DEMO_MODE: 'true' },
    encoding: 'utf8',
  });
  return JSON.parse(raw.trim().split('\n').at(-1));
}

test('bare website names prioritize their matching .com domain', () => {
  for (const result of runDemoSearch()) {
    assert.ok(result.total > 0, `${result.query} should return results`);
    assert.equal(result.domains[0], result.domain, `${result.query} should rank ${result.domain} first`);
  }
});
