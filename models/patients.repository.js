const pool = require('../db/pool');

function toIsoDate(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toIsoTimestamp(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? String(val) : parsed.toISOString();
}

function mapPatientRow(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    birthDate: toIsoDate(row.birth_date),
    createdAt: toIsoTimestamp(row.created_at),
  };
}

async function findAll() {
  const result = await pool.query(
    `
      SELECT id, full_name, email, phone, birth_date, created_at
      FROM patients
      ORDER BY full_name ASC, id ASC
    `
  );
  return result.rows.map(mapPatientRow);
}

async function findById(id) {
  const result = await pool.query(
    `
      SELECT id, full_name, email, phone, birth_date, created_at
      FROM patients
      WHERE id = $1
    `,
    [id]
  );
  return result.rows[0] ? mapPatientRow(result.rows[0]) : null;
}

async function create(patient) {
  const result = await pool.query(
    `
      INSERT INTO patients (full_name, email, phone, birth_date)
      VALUES ($1, $2, $3, $4)
      RETURNING id, full_name, email, phone, birth_date, created_at
    `,
    [patient.fullName, patient.email.toLowerCase(), patient.phone, patient.birthDate]
  );
  return mapPatientRow(result.rows[0]);
}

module.exports = {
  mapPatientRow,
  findAll,
  findById,
  create,
};
