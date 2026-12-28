const dotenv = require('dotenv');
const { Pool } = require('pg');

dotenv.config({ quiet: true });

let activePool = null;
let injectedAdapter = null;

function createPgPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is not set. Configure it in .env before accessing PostgreSQL.'
    );
  }

  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  pool.on('error', (err) => {
    if (process.env.LOG_SILENT !== '1') {
      console.error('[PostgreSQL Pool Error]', err.message);
    }
  });

  return pool;
}

function getPool() {
  if (injectedAdapter) {
    return injectedAdapter;
  }
  if (!activePool) {
    activePool = createPgPool();
  }
  return activePool;
}

async function query(text, params = []) {
  return getPool().query(text, params);
}

async function getClient() {
  return getPool().connect();
}

async function closePool() {
  if (injectedAdapter) {
    if (typeof injectedAdapter.end === 'function') {
      await injectedAdapter.end();
    }
    injectedAdapter = null;
    return;
  }
  if (activePool) {
    const poolToClose = activePool;
    activePool = null;
    await poolToClose.end();
  }
}

function setPoolAdapter(adapter) {
  injectedAdapter = adapter;
}

module.exports = {
  getPool,
  query,
  getClient,
  closePool,
  setPoolAdapter,
};
