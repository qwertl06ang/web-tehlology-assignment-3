const repository = require('../models/doctors.repository');
const openfdaClient = require('./openfda.client');
const { ValidationError, NotFoundError, ConflictError } = require('../lib/errors');
const {
  SPECIALTIES,
  SPECIALTY_DEFAULT_MEDICATIONS,
  WEEKDAYS,
  ALLOWED_SORT_FIELDS,
} = require('../lib/schemas');

const DEFAULT_HTML_PAGE_LIMIT = 6;
const DEFAULT_API_PAGE_LIMIT = 10;
const MAX_PAGE_LIMIT = 50;

function normalizeRoom(room) {
  return String(room).trim().toUpperCase();
}

function normalizeWorkingDays(days) {
  const selected = new Set(Array.isArray(days) ? days : [days]);
  return WEEKDAYS.filter((day) => selected.has(day));
}

function parsePositiveInt(rawValue) {
  const text = String(rawValue).trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const num = Number(text);
  if (!Number.isInteger(num) || num < 1) {
    return null;
  }
  return num;
}

function validateListQuery(
  rawQuery = {},
  { defaultPaginate = true, defaultLimit = DEFAULT_HTML_PAGE_LIMIT } = {}
) {
  const errors = {};

  const q = rawQuery.q !== undefined && rawQuery.q !== null ? String(rawQuery.q).trim() : '';
  const specialty =
    rawQuery.specialty !== undefined && rawQuery.specialty !== null
      ? String(rawQuery.specialty).trim()
      : '';
  const sort =
    rawQuery.sort !== undefined && rawQuery.sort !== null && String(rawQuery.sort).trim() !== ''
      ? String(rawQuery.sort).trim()
      : 'fullName';
  const order =
    rawQuery.order !== undefined && rawQuery.order !== null && String(rawQuery.order).trim() !== ''
      ? String(rawQuery.order).trim().toLowerCase()
      : 'asc';

  if (specialty !== '' && !SPECIALTIES.includes(specialty)) {
    errors.specialty = `Specialty must be one of: ${SPECIALTIES.join(', ')}`;
  }

  if (!ALLOWED_SORT_FIELDS.includes(sort)) {
    errors.sort = `Sort field must be one of: ${ALLOWED_SORT_FIELDS.join(', ')}`;
  }

  if (order !== 'asc' && order !== 'desc') {
    errors.order = 'Order must be either "asc" or "desc"';
  }

  const hasExplicitPagination = rawQuery.page !== undefined || rawQuery.limit !== undefined;
  const shouldPaginate = defaultPaginate || hasExplicitPagination;

  let page = 1;
  let limit = defaultLimit;

  if (rawQuery.page !== undefined && String(rawQuery.page).trim() !== '') {
    const parsedPage = parsePositiveInt(rawQuery.page);
    if (parsedPage === null) {
      errors.page = 'Page must be a positive integer';
    } else {
      page = parsedPage;
    }
  } else if (rawQuery.page !== undefined && String(rawQuery.page).trim() === '') {
    errors.page = 'Page must be a positive integer';
  }

  if (rawQuery.limit !== undefined && String(rawQuery.limit).trim() !== '') {
    const parsedLimit = parsePositiveInt(rawQuery.limit);
    if (parsedLimit === null || parsedLimit > MAX_PAGE_LIMIT) {
      errors.limit = `Limit must be an integer between 1 and ${MAX_PAGE_LIMIT}`;
    } else {
      limit = parsedLimit;
    }
  } else if (rawQuery.limit !== undefined && String(rawQuery.limit).trim() === '') {
    errors.limit = `Limit must be an integer between 1 and ${MAX_PAGE_LIMIT}`;
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Invalid filter, sort or pagination parameters', errors);
  }

  return {
    q,
    specialty,
    sort,
    order,
    shouldPaginate,
    page,
    limit,
  };
}

async function listDoctors(rawQuery = {}, options = {}) {
  const params = validateListQuery(rawQuery, options);

  const { rows, total } = await repository.findFiltered({
    q: params.q,
    specialty: params.specialty,
    sort: params.sort,
    order: params.order,
    page: params.page,
    limit: params.limit,
    paginate: params.shouldPaginate,
  });

  const totalPages = Math.max(1, Math.ceil(total / params.limit));

  return {
    items: rows,
    totalItems: total,
    page: params.page,
    limit: params.limit,
    totalPages,
    hasPrev: params.page > 1 && params.page <= totalPages + 1,
    hasNext: params.page < totalPages,
    filters: {
      q: params.q,
      specialty: params.specialty,
      sort: params.sort,
      order: params.order,
      limit: params.limit,
    },
  };
}

async function listDoctorsForApi(rawQuery = {}) {
  const result = await listDoctors(rawQuery, {
    defaultPaginate: true,
    defaultLimit: DEFAULT_API_PAGE_LIMIT,
  });

  return {
    data: result.items,
    meta: {
      page: result.page,
      limit: result.limit,
      total: result.totalItems,
    },
  };
}

async function getDoctorById(id) {
  const doctor = await repository.findById(id);
  if (!doctor) {
    throw new NotFoundError(`Doctor with ID "${id}" was not found.`);
  }
  return doctor;
}

function selectMedicationForEnrichment(doctorWithAppointments, explicitDrug = '') {
  if (explicitDrug && String(explicitDrug).trim() !== '') {
    return String(explicitDrug).trim();
  }
  if (doctorWithAppointments.recommendedMedication) {
    return doctorWithAppointments.recommendedMedication;
  }
  const appointmentWithDrug = (doctorWithAppointments.appointments || []).find(
    (appt) => appt.prescribedDrug
  );
  if (appointmentWithDrug) {
    return appointmentWithDrug.prescribedDrug;
  }
  return SPECIALTY_DEFAULT_MEDICATIONS[doctorWithAppointments.specialty] || 'aspirin';
}

async function getDoctorWithDetails(id, { includeExternal = false, drug = '' } = {}) {
  const doctor = await repository.findByIdWithAppointments(id);
  if (!doctor) {
    throw new NotFoundError(`Doctor with ID "${id}" was not found.`);
  }

  if (includeExternal || (drug && String(drug).trim() !== '')) {
    const targetDrug = selectMedicationForEnrichment(doctor, drug);
    const externalDrugInfo = await openfdaClient.lookupDrugLabel(targetDrug);
    return {
      ...doctor,
      externalDrugInfo,
    };
  }

  return doctor;
}

/**
 * Business rule (R8 from A2, reinforced by UNIQUE (room) in PostgreSQL):
 * Two doctors cannot occupy the same clinic room number at the same time.
 */
async function ensureUniqueRoom(normalizedRoom, excludeId = null) {
  const conflict = await repository.findByRoom(normalizedRoom, excludeId);
  if (conflict) {
    const message = `Consultation room "${normalizedRoom}" is already assigned to ${conflict.fullName}.`;
    throw new ConflictError(message, { room: message });
  }
}

async function createDoctor(validatedData) {
  const normalizedRoom = normalizeRoom(validatedData.room);
  await ensureUniqueRoom(normalizedRoom);

  const record = {
    fullName: validatedData.fullName.trim(),
    specialty: validatedData.specialty,
    experienceYears: validatedData.experienceYears,
    room: normalizedRoom,
    workingDays: normalizeWorkingDays(validatedData.workingDays),
    slotMinutes: validatedData.slotMinutes,
    dailyCapacity: validatedData.dailyCapacity ?? 8,
    recommendedMedication: validatedData.recommendedMedication
      ? validatedData.recommendedMedication.trim().toLowerCase()
      : SPECIALTY_DEFAULT_MEDICATIONS[validatedData.specialty] || null,
  };

  return repository.create(record);
}

async function updateDoctor(id, validatedData) {
  const existing = await repository.findById(id);
  if (!existing) {
    throw new NotFoundError(`Doctor with ID "${id}" was not found.`);
  }

  const normalizedRoom = normalizeRoom(validatedData.room);
  await ensureUniqueRoom(normalizedRoom, id);

  const updatedPayload = {
    fullName: validatedData.fullName.trim(),
    specialty: validatedData.specialty,
    experienceYears: validatedData.experienceYears,
    room: normalizedRoom,
    workingDays: normalizeWorkingDays(validatedData.workingDays),
    slotMinutes: validatedData.slotMinutes,
    dailyCapacity: validatedData.dailyCapacity ?? existing.dailyCapacity,
    recommendedMedication: validatedData.recommendedMedication
      ? validatedData.recommendedMedication.trim().toLowerCase()
      : existing.recommendedMedication,
  };

  return repository.update(id, updatedPayload);
}

async function deleteDoctor(id) {
  const removed = await repository.remove(id);
  if (!removed) {
    throw new NotFoundError(`Doctor with ID "${id}" was not found.`);
  }
  return true;
}

module.exports = {
  listDoctors,
  listDoctorsForApi,
  getDoctorById,
  getDoctorWithDetails,
  createDoctor,
  updateDoctor,
  deleteDoctor,
};
