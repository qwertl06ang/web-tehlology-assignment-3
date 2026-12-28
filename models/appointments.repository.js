const pool = require('../db/pool');
const { NotFoundError, ConflictError } = require('../lib/errors');

function toIsoString(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? String(val) : parsed.toISOString();
}

function mapAppointmentRow(row) {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    patientId: row.patient_id,
    patientName: row.patient_name || undefined,
    patientEmail: row.patient_email || undefined,
    startsAt: toIsoString(row.starts_at),
    endsAt: toIsoString(row.ends_at),
    status: row.status,
    reason: row.reason,
    prescribedDrug: row.prescribed_drug || null,
    feeKzt: Number(row.fee_kzt),
    createdAt: toIsoString(row.created_at),
  };
}

async function findByDoctorId(doctorId, { status = '' } = {}) {
  const doctorCheck = await pool.query('SELECT id FROM doctors WHERE id = $1', [doctorId]);
  if (doctorCheck.rows.length === 0) {
    return null;
  }

  const values = [doctorId];
  let statusFilterSql = '';
  if (status) {
    values.push(status);
    statusFilterSql = `AND a.status = $${values.length}`;
  }

  const result = await pool.query(
    `
      SELECT
        a.id,
        a.doctor_id,
        a.patient_id,
        p.full_name AS patient_name,
        p.email AS patient_email,
        a.starts_at,
        a.ends_at,
        a.status,
        a.reason,
        a.prescribed_drug,
        a.fee_kzt,
        a.created_at
      FROM appointments a
      INNER JOIN patients p ON p.id = a.patient_id
      WHERE a.doctor_id = $1
      ${statusFilterSql}
      ORDER BY a.starts_at ASC, a.id ASC
    `,
    values
  );

  return result.rows.map(mapAppointmentRow);
}

/**
 * R6 Transaction: Atomically books an appointment across two tables (`doctors` and `appointments`,
 * and optionally `patients` when registering a new patient inline) inside BEGIN / COMMIT / ROLLBACK.
 *
 * 1. Locks the parent doctor row with SELECT ... FOR UPDATE.
 * 2. Updates `doctors.booked_count = booked_count + 1` (Table 1 modification).
 * 3. Verifies daily capacity and non-overlapping time window, then inserts into `appointments` (Table 2 modification).
 * 4. If capacity is reached, time overlaps, or a constraint fails (e.g. ends_at <= starts_at, bad FK, duplicate starts_at),
 *    ROLLBACK undoes the `doctors.booked_count` update so nothing is saved.
 */
async function createInTransaction(doctorId, payload) {
  const client = await pool.getClient();

  try {
    await client.query('BEGIN');

    // 1. Lock parent doctor row to prevent concurrent overbooking or race conditions
    const doctorResult = await client.query(
      `
        SELECT id, full_name, slot_minutes, daily_capacity, booked_count
        FROM doctors
        WHERE id = $1
        FOR UPDATE
      `,
      [doctorId]
    );

    if (doctorResult.rows.length === 0) {
      throw new NotFoundError(`Doctor with ID "${doctorId}" was not found.`);
    }

    const doctor = doctorResult.rows[0];

    // Resolve patient_id (either existing patientId or new/existing patient object)
    let patientId = payload.patientId || null;
    if (!patientId && payload.patient) {
      const patientUpsert = await client.query(
        `
          INSERT INTO patients (full_name, email, phone, birth_date)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (email) DO UPDATE
            SET full_name = EXCLUDED.full_name,
                phone = EXCLUDED.phone
          RETURNING id
        `,
        [
          payload.patient.fullName,
          payload.patient.email.toLowerCase(),
          payload.patient.phone,
          payload.patient.birthDate,
        ]
      );
      patientId = patientUpsert.rows[0].id;
    }

    // 2. First table modification: increment booked_count on doctors
    const updatedDoctorResult = await client.query(
      `
        UPDATE doctors
        SET booked_count = booked_count + 1,
            updated_at = now()
        WHERE id = $1
        RETURNING booked_count, daily_capacity
      `,
      [doctorId]
    );

    const startsAtDate = new Date(payload.startsAt);
    const endsAtIso =
      payload.endsAt ||
      new Date(startsAtDate.getTime() + Number(doctor.slot_minutes) * 60 * 1000).toISOString();

    // 3a. Enforce daily capacity limit for non-cancelled appointments on the target UTC date
    const dailyCountResult = await client.query(
      `
        SELECT COUNT(*)::int AS day_count
        FROM appointments
        WHERE doctor_id = $1
          AND status <> 'cancelled'
          AND (starts_at AT TIME ZONE 'UTC')::date = ($2::timestamptz AT TIME ZONE 'UTC')::date
      `,
      [doctorId, startsAtDate.toISOString()]
    );

    const activeDayCount = dailyCountResult.rows[0]?.day_count ?? 0;
    if (activeDayCount >= Number(doctor.daily_capacity)) {
      throw new ConflictError(
        `Doctor "${doctor.full_name}" has reached the daily capacity of ${doctor.daily_capacity} appointments on this date.`,
        { startsAt: 'Daily appointment capacity reached for this doctor.' }
      );
    }

    // 3b. Enforce non-overlapping time slot for non-cancelled appointments
    const overlapResult = await client.query(
      `
        SELECT id, starts_at, ends_at
        FROM appointments
        WHERE doctor_id = $1
          AND status <> 'cancelled'
          AND starts_at < $3::timestamptz
          AND ends_at > $2::timestamptz
        LIMIT 1
      `,
      [doctorId, startsAtDate.toISOString(), endsAtIso]
    );

    if (overlapResult.rows.length > 0) {
      throw new ConflictError(
        `Requested slot overlaps with an existing appointment for ${doctor.full_name}.`,
        { startsAt: 'Time range overlaps with an existing appointment.' }
      );
    }

    // 4. Second table modification: insert row into appointments
    const insertResult = await client.query(
      `
        INSERT INTO appointments (
          doctor_id,
          patient_id,
          starts_at,
          ends_at,
          status,
          reason,
          prescribed_drug,
          fee_kzt
        )
        VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5, $6, $7, $8)
        RETURNING *
      `,
      [
        doctorId,
        patientId,
        startsAtDate.toISOString(),
        endsAtIso,
        payload.status || 'scheduled',
        payload.reason,
        payload.prescribedDrug || null,
        payload.feeKzt ?? 15000,
      ]
    );

    const patientInfo = await client.query(
      'SELECT full_name, email FROM patients WHERE id = $1',
      [patientId]
    );

    await client.query('COMMIT');

    const createdRow = insertResult.rows[0];
    return {
      ...mapAppointmentRow({
        ...createdRow,
        patient_name: patientInfo.rows[0]?.full_name,
        patient_email: patientInfo.rows[0]?.email,
      }),
      doctorBookedCount: Number(updatedDoctorResult.rows[0].booked_count),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * R7 Report Query: Aggregates appointments, unique patients, and consultation revenue per doctor
 * using LEFT JOIN, GROUP BY, COUNT, SUM, and AVG with optional parameterized date range ($1, $2).
 */
async function getDoctorWorkloadReport({ from = null, to = null } = {}) {
  const result = await pool.query(
    `
      SELECT
        d.id AS doctor_id,
        d.full_name,
        d.specialty,
        d.room,
        COUNT(a.id)::int AS total_appointments,
        COUNT(a.id) FILTER (WHERE a.status = 'completed')::int AS completed_appointments,
        COUNT(a.id) FILTER (WHERE a.status = 'scheduled')::int AS scheduled_appointments,
        COUNT(DISTINCT a.patient_id)::int AS unique_patients,
        COALESCE(SUM(a.fee_kzt) FILTER (WHERE a.status <> 'cancelled'), 0)::numeric(12, 2) AS total_revenue_kzt,
        ROUND(COALESCE(AVG(a.fee_kzt) FILTER (WHERE a.status <> 'cancelled'), 0), 2) AS avg_fee_kzt
      FROM doctors d
      LEFT JOIN appointments a
        ON a.doctor_id = d.id
        AND ($1::timestamptz IS NULL OR a.starts_at >= $1::timestamptz)
        AND ($2::timestamptz IS NULL OR a.starts_at <= $2::timestamptz)
      GROUP BY d.id, d.full_name, d.specialty, d.room
      ORDER BY total_appointments DESC, total_revenue_kzt DESC, d.full_name ASC
    `,
    [from, to]
  );

  return result.rows.map((row) => ({
    doctorId: row.doctor_id,
    fullName: row.full_name,
    specialty: row.specialty,
    room: row.room,
    totalAppointments: Number(row.total_appointments),
    completedAppointments: Number(row.completed_appointments),
    scheduledAppointments: Number(row.scheduled_appointments),
    uniquePatients: Number(row.unique_patients),
    totalRevenueKzt: Number(row.total_revenue_kzt),
    avgFeeKzt: Number(row.avg_fee_kzt),
  }));
}

module.exports = {
  mapAppointmentRow,
  findByDoctorId,
  createInTransaction,
  getDoctorWorkloadReport,
};
