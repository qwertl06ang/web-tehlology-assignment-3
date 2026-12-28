const appointmentsRepository = require('../models/appointments.repository');
const { ValidationError, NotFoundError } = require('../lib/errors');
const { APPOINTMENT_STATUSES } = require('../lib/schemas');

const ISO_DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseBoundaryTimestamp(rawValue, fieldName, isEndOfDay = false) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return null;
  }

  const text = String(rawValue).trim();
  const dateOnlyMatch = ISO_DATE_ONLY.exec(text);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      throw new ValidationError(`Invalid ${fieldName} calendar date`, {
        [fieldName]: `${fieldName} must be a valid ISO date (YYYY-MM-DD or ISO-8601 timestamp)`,
      });
    }
    return isEndOfDay ? `${text}T23:59:59.999Z` : `${text}T00:00:00.000Z`;
  }

  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) {
    throw new ValidationError(`Invalid ${fieldName} date format`, {
      [fieldName]: `${fieldName} must be a valid ISO date (YYYY-MM-DD or ISO-8601 timestamp)`,
    });
  }
  return new Date(parsed).toISOString();
}

async function listDoctorAppointments(doctorId, rawQuery = {}) {
  const status =
    rawQuery.status !== undefined && rawQuery.status !== null ? String(rawQuery.status).trim() : '';

  if (status !== '' && !APPOINTMENT_STATUSES.includes(status)) {
    throw new ValidationError('Invalid appointment status filter', {
      status: `Status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`,
    });
  }

  const appointments = await appointmentsRepository.findByDoctorId(doctorId, { status });
  if (appointments === null) {
    throw new NotFoundError(`Doctor with ID "${doctorId}" was not found.`);
  }

  return appointments;
}

async function bookAppointment(doctorId, validatedData) {
  const hasPatientId = Boolean(validatedData.patientId);
  const hasInlinePatient =
    Boolean(validatedData.patientName) &&
    Boolean(validatedData.patientEmail) &&
    Boolean(validatedData.patientPhone) &&
    Boolean(validatedData.patientBirthDate);

  if (!hasPatientId && !hasInlinePatient) {
    throw new ValidationError(
      'Provide either an existing patientId or complete inline patient details (patientName, patientEmail, patientPhone, patientBirthDate).',
      {
        patientId:
          'patientId is required when inline patient details (patientName, patientEmail, patientPhone, patientBirthDate) are not provided.',
      }
    );
  }

  const payload = {
    patientId: validatedData.patientId || null,
    patient: hasInlinePatient
      ? {
          fullName: validatedData.patientName,
          email: validatedData.patientEmail,
          phone: validatedData.patientPhone,
          birthDate: validatedData.patientBirthDate,
        }
      : null,
    startsAt: validatedData.startsAt,
    endsAt: validatedData.endsAt || null,
    status: validatedData.status || 'scheduled',
    reason: validatedData.reason,
    prescribedDrug: validatedData.prescribedDrug
      ? validatedData.prescribedDrug.trim().toLowerCase()
      : null,
    feeKzt: validatedData.feeKzt ?? 15000,
  };

  return appointmentsRepository.createInTransaction(doctorId, payload);
}

async function getWorkloadReport(rawQuery = {}) {
  const from = parseBoundaryTimestamp(rawQuery.from, 'from', false);
  const to = parseBoundaryTimestamp(rawQuery.to, 'to', true);

  if (from && to && new Date(from).getTime() > new Date(to).getTime()) {
    throw new ValidationError('Invalid report date range: "from" must not be later than "to".', {
      from: '"from" date must be earlier than or equal to "to" date.',
    });
  }

  const rows = await appointmentsRepository.getDoctorWorkloadReport({ from, to });
  return {
    report: 'doctor-workload',
    filters: {
      from,
      to,
    },
    data: rows,
  };
}

module.exports = {
  listDoctorAppointments,
  bookAppointment,
  getWorkloadReport,
};
