const pool = require('../db/pool');
const { ValidationError } = require('../lib/errors');

// Strict column whitelist for ORDER BY (parameter placeholders cannot bind SQL identifiers)
const SORT_COLUMN_WHITELIST = Object.freeze({
  fullName: 'd.full_name',
  experienceYears: 'd.experience_years',
  slotMinutes: 'd.slot_minutes',
  room: 'd.room',
  createdAt: 'd.created_at',
});

const DOCTOR_COLUMNS = `
  d.id,
  d.full_name,
  d.specialty,
  d.experience_years,
  d.room,
  d.working_days,
  d.slot_minutes,
  d.daily_capacity,
  d.booked_count,
  d.recommended_medication,
  d.created_at,
  d.updated_at
`;

function toIsoString(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? String(val) : parsed.toISOString();
}

function mapDoctorRow(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    specialty: row.specialty,
    experienceYears: Number(row.experience_years),
    room: row.room,
    workingDays: Array.isArray(row.working_days) ? row.working_days : [],
    slotMinutes: Number(row.slot_minutes),
    dailyCapacity: Number(row.daily_capacity),
    bookedCount: Number(row.booked_count),
    recommendedMedication: row.recommended_medication || null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function mapJoinedAppointmentRow(row) {
  return {
    id: row.appointment_id,
    doctorId: row.id,
    patientId: row.patient_id,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    patientPhone: row.patient_phone,
    startsAt: toIsoString(row.starts_at),
    endsAt: toIsoString(row.ends_at),
    status: row.appointment_status,
    reason: row.reason,
    prescribedDrug: row.prescribed_drug || null,
    feeKzt: Number(row.fee_kzt),
    createdAt: toIsoString(row.appointment_created_at),
  };
}

function escapeLikePattern(raw) {
  return String(raw).replace(/[\\%_]/g, '\\$&');
}

async function findFiltered({
  q = '',
  specialty = '',
  sort = 'fullName',
  order = 'asc',
  page = 1,
  limit = 10,
  paginate = true,
} = {}) {
  if (!Object.hasOwn(SORT_COLUMN_WHITELIST, sort)) {
    throw new ValidationError(`Invalid sort field "${sort}"`, {
      sort: `Sort field must be one of: ${Object.keys(SORT_COLUMN_WHITELIST).join(', ')}`,
    });
  }

  const normalizedOrder = String(order).toLowerCase();
  if (normalizedOrder !== 'asc' && normalizedOrder !== 'desc') {
    throw new ValidationError('Order must be "asc" or "desc"', {
      order: 'Order must be either "asc" or "desc"',
    });
  }

  const sortColumn = SORT_COLUMN_WHITELIST[sort];
  const sortDirection = normalizedOrder === 'desc' ? 'DESC' : 'ASC';

  const conditions = [];
  const values = [];

  if (specialty) {
    values.push(specialty);
    conditions.push(`d.specialty = $${values.length}`);
  }

  if (q) {
    values.push(`%${escapeLikePattern(q)}%`);
    const idx = values.length;
    conditions.push(
      `(d.full_name ILIKE $${idx} ESCAPE '\\' OR d.room ILIKE $${idx} ESCAPE '\\' OR d.specialty ILIKE $${idx} ESCAPE '\\')`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM doctors d ${whereClause}`,
    values
  );
  const total = countResult.rows[0]?.total ?? 0;

  let dataSql = `
    SELECT ${DOCTOR_COLUMNS}
    FROM doctors d
    ${whereClause}
    ORDER BY ${sortColumn} ${sortDirection}, d.id ASC
  `;
  const dataValues = [...values];

  if (paginate) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Number(limit) || 10);
    const offset = (safePage - 1) * safeLimit;
    dataValues.push(safeLimit, offset);
    dataSql += ` LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}`;
  }

  const dataResult = await pool.query(dataSql, dataValues);
  return {
    rows: dataResult.rows.map(mapDoctorRow),
    total,
  };
}

async function findAll() {
  const result = await findFiltered({
    sort: 'fullName',
    order: 'asc',
    paginate: false,
  });
  return result.rows;
}

async function findById(id) {
  const result = await pool.query(
    `SELECT ${DOCTOR_COLUMNS} FROM doctors d WHERE d.id = $1`,
    [id]
  );
  if (result.rows.length === 0) {
    return null;
  }
  return mapDoctorRow(result.rows[0]);
}

/**
 * Single LEFT JOIN query returning one doctor and all related appointments + patient details.
 * Avoids the N+1 query problem required by R5 (GET /api/doctors/:id).
 */
async function findByIdWithAppointments(id) {
  const result = await pool.query(
    `
      SELECT
        ${DOCTOR_COLUMNS},
        a.id AS appointment_id,
        a.patient_id,
        p.full_name AS patient_name,
        p.email AS patient_email,
        p.phone AS patient_phone,
        a.starts_at,
        a.ends_at,
        a.status AS appointment_status,
        a.reason,
        a.prescribed_drug,
        a.fee_kzt,
        a.created_at AS appointment_created_at
      FROM doctors d
      LEFT JOIN appointments a ON a.doctor_id = d.id
      LEFT JOIN patients p ON p.id = a.patient_id
      WHERE d.id = $1
      ORDER BY a.starts_at ASC, a.id ASC
    `,
    [id]
  );

  if (result.rows.length === 0) {
    return null;
  }

  const doctor = mapDoctorRow(result.rows[0]);
  const appointments = [];

  for (const row of result.rows) {
    if (row.appointment_id !== null) {
      appointments.push(mapJoinedAppointmentRow(row));
    }
  }

  return {
    ...doctor,
    appointments,
  };
}

async function findByRoom(room, excludeId = null) {
  if (excludeId) {
    const result = await pool.query(
      `SELECT ${DOCTOR_COLUMNS} FROM doctors d WHERE d.room = $1 AND d.id <> $2 LIMIT 1`,
      [room, excludeId]
    );
    return result.rows[0] ? mapDoctorRow(result.rows[0]) : null;
  }
  const result = await pool.query(
    `SELECT ${DOCTOR_COLUMNS} FROM doctors d WHERE d.room = $1 LIMIT 1`,
    [room]
  );
  return result.rows[0] ? mapDoctorRow(result.rows[0]) : null;
}

async function create(doctor) {
  const result = await pool.query(
    `
      INSERT INTO doctors (
        full_name,
        specialty,
        experience_years,
        room,
        working_days,
        slot_minutes,
        daily_capacity,
        recommended_medication
      )
      VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, 8), $8)
      RETURNING *
    `,
    [
      doctor.fullName,
      doctor.specialty,
      doctor.experienceYears,
      doctor.room,
      doctor.workingDays,
      doctor.slotMinutes,
      doctor.dailyCapacity ?? 8,
      doctor.recommendedMedication ?? null,
    ]
  );
  return mapDoctorRow(result.rows[0]);
}

async function update(id, updatedDoctor) {
  const result = await pool.query(
    `
      UPDATE doctors
      SET
        full_name = $2,
        specialty = $3,
        experience_years = $4,
        room = $5,
        working_days = $6,
        slot_minutes = $7,
        daily_capacity = COALESCE($8, daily_capacity),
        recommended_medication = COALESCE($9, recommended_medication),
        updated_at = now()
      WHERE id = $1
      RETURNING *
    `,
    [
      id,
      updatedDoctor.fullName,
      updatedDoctor.specialty,
      updatedDoctor.experienceYears,
      updatedDoctor.room,
      updatedDoctor.workingDays,
      updatedDoctor.slotMinutes,
      updatedDoctor.dailyCapacity ?? null,
      updatedDoctor.recommendedMedication ?? null,
    ]
  );

  if (result.rows.length === 0) {
    return null;
  }
  return mapDoctorRow(result.rows[0]);
}

async function remove(id) {
  const result = await pool.query('DELETE FROM doctors WHERE id = $1 RETURNING id', [id]);
  return result.rows.length > 0;
}

module.exports = {
  SORT_COLUMN_WHITELIST,
  findFiltered,
  findAll,
  findById,
  findByIdWithAppointments,
  findByRoom,
  create,
  update,
  remove,
};
