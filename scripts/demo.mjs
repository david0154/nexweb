// Local demo launcher. Runs the full NexWeb web app and API on one computer
// WITHOUT Docker, MySQL, Redis or OpenSearch:
//   - SQLite file database (prisma/demo.db) instead of MySQL
//   - in-memory search index with sample pages (packages/shared/demo-search.js)
//   - no Redis (queues return empty values)
// The real external provider is used, so web results still need internet.
//
// Usage:  npm run demo
// Then open http://127.0.0.1:3000
//
// This is for local testing only. Do not use DEMO_MODE in production.
// Note: it generates the SQLite Prisma client. Before a MySQL build, run
//   npm run prisma:generate

import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webPort = process.env.DEMO_WEB_PORT || '3000';
const apiPort = '4000';

const env = {
  ...process.env,
  DEMO_MODE: 'true',
  DATABASE_URL: 'file:./demo.db',
  ADMIN_API_KEY: process.env.ADMIN_API_KEY || 'nexweb-demo-admin-key-0123456789',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@nexweb.test',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'NexWebDemo#2026',
  COOKIE_SECURE: 'false',
  TRUST_PROXY: 'false',
  API_URL: `http://127.0.0.1:${apiPort}`,
  WEB_ORIGIN: `http://127.0.0.1:${webPort}`,
  DDG_ENABLED: process.env.DDG_ENABLED || 'true',
  EXTERNAL_MIN_RESULTS: process.env.EXTERNAL_MIN_RESULTS || '10',
  LOG_LEVEL: 'warn',
};

const isWin = process.platform === 'win32';

function runSync(args) {
  const res = spawnSync('npx', args, { cwd: root, env, shell: isWin, stdio: 'inherit' });
  if (res.status !== 0) process.exit(res.status || 1);
}

console.log('Preparing the local demo database (SQLite)...');
runSync(['prisma', 'generate', '--schema', 'prisma/schema.sqlite.prisma']);
runSync(['prisma', 'db', 'push', '--schema', 'prisma/schema.sqlite.prisma', '--skip-generate', '--accept-data-loss']);

const children = [];
function start(name, command, args, cwd) {
  // npx is a .cmd file on Windows, so only that command needs a shell.
  const child = spawn(command, args, { cwd, env, shell: isWin && command === 'npx', stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `[${name}]`;
  child.stdout.on('data', d => process.stdout.write(d.toString().split('\n').filter(Boolean).map(l => `${tag} ${l}`).join('\n') + '\n'));
  child.stderr.on('data', d => process.stderr.write(d.toString().split('\n').filter(Boolean).map(l => `${tag} ${l}`).join('\n') + '\n'));
  child.on('exit', code => console.log(`${tag} stopped (code ${code})`));
  children.push(child);
  return child;
}

start('api', process.execPath, ['services/api/index.js'], root);
start('web', 'npx', ['next', 'start', '-p', webPort, '-H', '127.0.0.1'], path.join(root, 'apps/search-web'));

console.log('');
console.log('NexWeb demo is starting:');
console.log(`  Search:            http://127.0.0.1:${webPort}`);
console.log(`  Admin dashboard:   http://127.0.0.1:${webPort}/admin`);
console.log(`  Webmaster portal:  http://127.0.0.1:${webPort}/webmaster`);
console.log(`  Admin sign-in:     ${env.ADMIN_EMAIL} / ${env.ADMIN_PASSWORD}`);
console.log('  Sample queries:    search, cricket, india, climate change, javascript, technology news, health, cheap watches');
console.log('');
console.log('Demo limits: the crawler and Redis queues are off. The index has sample pages.');
console.log('Press Ctrl+C to stop.');

function stop() {
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (isWin) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
