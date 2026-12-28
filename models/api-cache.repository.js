const pool = require('../db/pool');

async function getFresh(key, ttlMinutes = 10) {
  try {
    const result = await pool.query(
      `
        SELECT key, payload, fetched_at
        FROM api_cache
        WHERE key = $1
          AND fetched_at > now() - ($2::int * interval '1 minute')
      `,
      [key, ttlMinutes]
    );
    if (result.rows.length === 0) {
      return null;
    }
    return {
      payload: result.rows[0].payload,
      fetchedAt: new Date(result.rows[0].fetched_at).getTime(),
    };
  } catch (_err) {
    // Gracefully fall back to in-memory cache if DB cache table is unavailable
    return null;
  }
}

async function upsert(key, payload) {
  try {
    await pool.query(
      `
        INSERT INTO api_cache (key, payload, fetched_at)
        VALUES ($1, $2::jsonb, now())
        ON CONFLICT (key) DO UPDATE
          SET payload = EXCLUDED.payload,
              fetched_at = now()
      `,
      [key, JSON.stringify(payload)]
    );
  } catch (_err) {
    // Ignore persistence error so in-memory caching continues uninterrupted
  }
}

module.exports = {
  getFresh,
  upsert,
};
