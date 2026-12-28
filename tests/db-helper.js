const fs = require('node:fs/promises');
const { PGlite } = require('@electric-sql/pglite');
const pool = require('../db/pool');
const { SCHEMA_PATH, SEED_PATH } = require('../db/setup');

let sharedPglite = null;
let schemaSqlCache = null;
let seedSqlCache = null;

function createPglitePoolAdapter(pgliteInstance) {
  async function executeQuery(text, params = []) {
    const trimmed = String(text).trim();
    const upper = trimmed.toUpperCase();

    if (
      params.length === 0 &&
      (upper === 'BEGIN' || upper === 'COMMIT' || upper === 'ROLLBACK' || trimmed.includes(';'))
    ) {
      await pgliteInstance.exec(trimmed);
      return { rows: [], rowCount: 0 };
    }

    const res = await pgliteInstance.query(text, params);
    return {
      rows: res.rows || [],
      rowCount: res.affectedRows ?? (res.rows ? res.rows.length : 0),
    };
  }

  return {
    query: executeQuery,
    async connect() {
      return {
        query: executeQuery,
        release() {},
      };
    },
    async end() {},
  };
}

async function resetTestDatabase() {
  if (!schemaSqlCache || !seedSqlCache) {
    [schemaSqlCache, seedSqlCache] = await Promise.all([
      fs.readFile(SCHEMA_PATH, 'utf8'),
      fs.readFile(SEED_PATH, 'utf8'),
    ]);
  }

  if (!sharedPglite) {
    sharedPglite = new PGlite();
    pool.setPoolAdapter(createPglitePoolAdapter(sharedPglite));
  }

  await sharedPglite.exec(schemaSqlCache);
  await sharedPglite.exec(seedSqlCache);
}

async function closeTestDatabase() {
  if (sharedPglite) {
    await sharedPglite.close();
    sharedPglite = null;
  }
}

module.exports = {
  resetTestDatabase,
  closeTestDatabase,
};
