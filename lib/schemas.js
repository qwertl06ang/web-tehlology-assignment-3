const STUDENT_INFO = {
  name: 'Aliakbar Adilzhan',
  studentId: '254165',
  group: 'SE-2521',
  variant: '14',
  domain: 'Clinic Appointments',
  resourceName: 'Doctors',
};

const SPECIALTY_LABELS = {
  cardiology: 'Cardiology',
  dermatology: 'Dermatology',
  general_practice: 'General Practice',
  neurology: 'Neurology',
  orthopedics: 'Orthopedics',
  pediatrics: 'Pediatrics',
};

const SPECIALTY_DEFAULT_MEDICATIONS = {
  cardiology: 'aspirin',
  dermatology: 'hydrocortisone',
  general_practice: 'acetaminophen',
  neurology: 'naproxen',
  orthopedics: 'ibuprofen',
  pediatrics: 'amoxicillin',
};

const SPECIALTIES = Object.keys(SPECIALTY_LABELS);

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const APPOINTMENT_STATUSES = ['scheduled', 'completed', 'cancelled'];

const ALLOWED_SORT_FIELDS = [
  'fullName',
  'experienceYears',
  'slotMinutes',
  'room',
  'createdAt',
];

const SORT_FIELD_LABELS = {
  fullName: 'Full name',
  experienceYears: 'Experience (years)',
  slotMinutes: 'Slot duration (min)',
  room: 'Room number',
  createdAt: 'Created date',
};

const doctorSchema = {
  fullName: {
    label: 'Full name',
    type: 'string',
    required: true,
    min: 2,
    max: 120,
  },
  specialty: {
    label: 'Specialty',
    type: 'enum',
    required: true,
    values: SPECIALTIES,
  },
  experienceYears: {
    label: 'Experience (years)',
    type: 'integer',
    required: true,
    min: 0,
    max: 60,
  },
  room: {
    label: 'Room number',
    type: 'string',
    required: true,
    min: 1,
    max: 20,
    pattern: /^[A-Za-z0-9-]+$/,
    patternMessage: 'Room number must contain only letters, digits or hyphens',
  },
  workingDays: {
    label: 'Working days',
    type: 'array',
    required: true,
    min: 1,
    max: 6,
    values: WEEKDAYS,
  },
  slotMinutes: {
    label: 'Slot duration (minutes)',
    type: 'integer',
    required: true,
    min: 10,
    max: 60,
  },
  dailyCapacity: {
    label: 'Daily appointment capacity',
    type: 'integer',
    required: false,
    min: 1,
    max: 30,
  },
  recommendedMedication: {
    label: 'Recommended medication',
    type: 'string',
    required: false,
    min: 2,
    max: 80,
    pattern: /^[A-Za-z0-9][A-Za-z0-9\s-]*$/,
    patternMessage: 'Medication name may only contain letters, digits, spaces, and hyphens',
  },
};

const appointmentSchema = {
  patientId: {
    label: 'Patient ID',
    type: 'string',
    required: false,
    min: 1,
    max: 64,
  },
  patientName: {
    label: 'Patient full name',
    type: 'string',
    required: false,
    min: 2,
    max: 120,
  },
  patientEmail: {
    label: 'Patient email',
    type: 'string',
    required: false,
    min: 5,
    max: 160,
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    patternMessage: 'Patient email must be a valid email address',
  },
  patientPhone: {
    label: 'Patient phone',
    type: 'string',
    required: false,
    min: 5,
    max: 30,
  },
  patientBirthDate: {
    label: 'Patient birth date',
    type: 'date',
    required: false,
    min: '1900-01-01',
  },
  startsAt: {
    label: 'Appointment start time',
    type: 'date',
    required: true,
  },
  endsAt: {
    label: 'Appointment end time',
    type: 'date',
    required: false,
  },
  status: {
    label: 'Status',
    type: 'enum',
    required: false,
    values: APPOINTMENT_STATUSES,
  },
  reason: {
    label: 'Consultation reason',
    type: 'string',
    required: true,
    min: 3,
    max: 300,
  },
  prescribedDrug: {
    label: 'Prescribed drug',
    type: 'string',
    required: false,
    min: 2,
    max: 80,
    pattern: /^[A-Za-z0-9][A-Za-z0-9\s-]*$/,
    patternMessage: 'Prescribed drug may only contain letters, digits, spaces, and hyphens',
  },
  feeKzt: {
    label: 'Consultation fee (KZT)',
    type: 'number',
    required: false,
    min: 0,
    max: 1000000,
  },
};

const calculatorSchema = {
  weight: {
    label: 'Weight',
    type: 'number',
    required: true,
    min: 1,
    max: 500,
  },
  height: {
    label: 'Height',
    type: 'number',
    required: true,
    min: 50,
    max: 250,
  },
  age: {
    label: 'Age',
    type: 'integer',
    required: true,
    min: 0,
    max: 120,
  },
};

module.exports = {
  STUDENT_INFO,
  SPECIALTY_LABELS,
  SPECIALTY_DEFAULT_MEDICATIONS,
  SPECIALTIES,
  WEEKDAYS,
  APPOINTMENT_STATUSES,
  ALLOWED_SORT_FIELDS,
  SORT_FIELD_LABELS,
  doctorSchema,
  appointmentSchema,
  calculatorSchema,
};
