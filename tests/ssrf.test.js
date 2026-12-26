import test from 'node:test';
import assert from 'node:assert';
import { isPublic, normalize, safeFetch } from '../packages/shared/index.js';
test('blocks internal addresses', async () => {
  for (const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','192.168.1.1','::1','::ffff:127.0.0.1','fd00::1']) assert.equal(isPublic(ip), false, ip);
  await assert.rejects(safeFetch('http://127.0.0.1/'));
});
test('normalizes URLs', () => {
  assert.equal(normalize('HTTP://Example.com/a?utm_source=x&b=1#c'), 'http://example.com/a?b=1');
  assert.equal(normalize('file:///etc/passwd'), null);
});
