// Versioned reindex migration helper.
// Usage: node scripts/reindex.mjs v2
// 1. Creates "<alias>-v2" indexes with the current mappings.
// 2. Copies all documents from the live alias into the new version.
// 3. Atomically moves every alias to the new version.
import { os, NAMES, MAPPINGS } from '../packages/shared/index.js';

const version = process.argv[2];
if (!version || !/^[a-z0-9_]+$/i.test(version)) {
  console.error('Usage: node scripts/reindex.mjs <version>   (for example: v2)');
  process.exit(1);
}

async function currentIndex(alias) {
  try {
    const { body } = await os.indices.getAlias({ name: alias });
    return Object.keys(body)[0] || null;
  } catch (e) {
    if (e?.meta?.statusCode === 404) return null;
    throw e;
  }
}

for (const [logical, alias] of Object.entries(NAMES)) {
  const from = await currentIndex(alias);
  const to = `${alias}-${version}`;
  const settings = { number_of_shards: +(process.env.OS_SHARDS || 1), number_of_replicas: +(process.env.OS_REPLICAS || 0) };
  const exists = (await os.indices.exists({ index: to })).body;
  if (!exists) {
    await os.indices.create({ index: to, body: { settings, mappings: MAPPINGS[logical] } });
  }
  if (from && from !== to) {
    console.log(`Reindexing ${from} -> ${to}`);
    await os.reindex({ refresh: true, body: { source: { index: from }, dest: { index: to } } });
    await os.indices.updateAliases({ body: { actions: [{ remove: { index: from, alias } }, { add: { index: to, alias } }] } });
  } else if (!from) {
    await os.indices.updateAliases({ body: { actions: [{ add: { index: to, alias } }] } });
  }
  console.log(`${alias} -> ${to}`);
}
console.log('Reindex complete. Old versioned indexes are kept for rollback.');
