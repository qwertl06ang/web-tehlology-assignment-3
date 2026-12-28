const fs = require('node:fs/promises');
const path = require('node:path');
const dotenv = require('dotenv');
const { getClient, closePool } = require('./pool');

dotenv.config({ quiet: true });

const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const SEED_PATH = path.join(__dirname, 'seed.sql');

async function applySqlFiles(executor) {
  const [schemaSql, seedSql] = await Promise.all([
    fs.readFile(SCHEMA_PATH, 'utf8'),
    fs.readFile(SEED_PATH, 'utf8'),
  ]);

  await executor(schemaSql);
  await executor(seedSql);
}

async function runSetup() {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await applySqlFiles((sql) => client.query(sql));
    await client.query('COMMIT');

    const counts = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM doctors) AS doctors_count,
        (SELECT COUNT(*)::int FROM patients) AS patients_count,
        (SELECT COUNT(*)::int FROM appointments) AS appointments_count
    `);
    const summary = counts.rows[0];
    console.log(
      `Database setup complete: ${summary.doctors_count} doctors, ${summary.patients_count} patients, ${summary.appointments_count} appointments seeded.`
    );
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runSetup()
    .catch((err) => {
      console.error('Database setup failed:', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}

module.exports = {
  SCHEMA_PATH,
  SEED_PATH,
  applySqlFiles,
  runSetup,
};
