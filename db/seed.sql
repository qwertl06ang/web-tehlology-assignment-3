-- Assignment 3: Seed Data for Variant 14 (Clinic Appointments)
-- Student: Aliakbar Adilzhan (Student ID: 254165, Group: SE-2521)
-- Inserts 10 doctors, 6 patients, and 8 appointments.

INSERT INTO doctors (
  id,
  full_name,
  specialty,
  experience_years,
  room,
  working_days,
  slot_minutes,
  daily_capacity,
  booked_count,
  recommended_medication,
  created_at,
  updated_at
) VALUES
  (
    '14a0c101-7b31-4c9a-9f11-254165000001',
    'Dr. Aliakbar Adilzhan (Student ID: 254165)',
    'cardiology',
    12,
    '101A',
    ARRAY['Mon', 'Wed', 'Fri'],
    30,
    8,
    2,
    'aspirin',
    '2026-12-15T08:30:00.000Z',
    '2026-12-15T08:30:00.000Z'
  ),
  (
    '14a0c102-7b31-4c9a-9f11-254165000002',
    'Dr. Aigerim Nurlanova',
    'pediatrics',
    9,
    '102B',
    ARRAY['Mon', 'Tue', 'Thu', 'Fri'],
    20,
    10,
    2,
    'amoxicillin',
    '2026-12-15T09:00:00.000Z',
    '2026-12-15T09:00:00.000Z'
  ),
  (
    '14a0c103-7b31-4c9a-9f11-254165000003',
    'Dr. Timur Kassymov',
    'neurology',
    18,
    '201',
    ARRAY['Tue', 'Thu', 'Sat'],
    45,
    6,
    1,
    'naproxen',
    '2026-12-15T09:15:00.000Z',
    '2026-12-15T09:15:00.000Z'
  ),
  (
    '14a0c104-7b31-4c9a-9f11-254165000004',
    'Dr. Dana Suleimenova',
    'dermatology',
    7,
    '204',
    ARRAY['Mon', 'Tue', 'Wed', 'Fri'],
    25,
    8,
    1,
    'hydrocortisone',
    '2026-12-15T09:45:00.000Z',
    '2026-12-15T09:45:00.000Z'
  ),
  (
    '14a0c105-7b31-4c9a-9f11-254165000005',
    'Dr. Yerlan Bekmukhanov',
    'orthopedics',
    22,
    '208',
    ARRAY['Mon', 'Wed', 'Thu'],
    30,
    8,
    1,
    'ibuprofen',
    '2026-12-16T08:00:00.000Z',
    '2026-12-16T08:00:00.000Z'
  ),
  (
    '14a0c106-7b31-4c9a-9f11-254165000006',
    'Dr. Madina Tolegenova',
    'general_practice',
    5,
    '105',
    ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    15,
    12,
    1,
    'acetaminophen',
    '2026-12-16T10:20:00.000Z',
    '2026-12-16T10:20:00.000Z'
  ),
  (
    '14a0c107-7b31-4c9a-9f11-254165000007',
    'Dr. Arman Zhaksylykov',
    'cardiology',
    15,
    '301',
    ARRAY['Tue', 'Wed', 'Fri', 'Sat'],
    30,
    8,
    0,
    'atorvastatin',
    '2026-12-17T07:50:00.000Z',
    '2026-12-17T07:50:00.000Z'
  ),
  (
    '14a0c108-7b31-4c9a-9f11-254165000008',
    'Dr. Kamila Ospanova',
    'pediatrics',
    11,
    '305A',
    ARRAY['Mon', 'Wed', 'Fri', 'Sat'],
    20,
    10,
    0,
    'loratadine',
    '2026-12-17T11:10:00.000Z',
    '2026-12-17T11:10:00.000Z'
  ),
  (
    '14a0c109-7b31-4c9a-9f11-254165000009',
    'Dr. Ruslan Akhmetov',
    'general_practice',
    14,
    '110',
    ARRAY['Tue', 'Thu', 'Fri', 'Sat'],
    20,
    10,
    0,
    'ibuprofen',
    '2026-12-18T08:40:00.000Z',
    '2026-12-18T08:40:00.000Z'
  ),
  (
    '14a0c110-7b31-4c9a-9f11-254165000010',
    'Dr. Saule Abdrakhmanova',
    'neurology',
    26,
    '402',
    ARRAY['Mon', 'Tue', 'Thu'],
    40,
    6,
    0,
    'aspirin',
    '2026-12-18T13:05:00.000Z',
    '2026-12-18T13:05:00.000Z'
  );

INSERT INTO patients (
  id,
  full_name,
  email,
  phone,
  birth_date,
  created_at
) VALUES
  (
    '14b0c201-7b31-4c9a-9f11-254165000101',
    'Adilzhan Aliakbar (SE-2521, ID: 254165)',
    'adilzhan.aliakbar.254165@aitu.edu.kz',
    '+7-701-254-1650',
    '2006-04-14',
    '2026-12-15T10:00:00.000Z'
  ),
  (
    '14b0c202-7b31-4c9a-9f11-254165000102',
    'Alina Mukhamedzhanova',
    'alina.mukhamed@example.kz',
    '+7-702-415-8821',
    '1998-09-23',
    '2026-12-15T10:15:00.000Z'
  ),
  (
    '14b0c203-7b31-4c9a-9f11-254165000103',
    'Nursultan Bekturov',
    'nursultan.bekturov@example.kz',
    '+7-705-912-3409',
    '1987-02-11',
    '2026-12-16T11:00:00.000Z'
  ),
  (
    '14b0c204-7b31-4c9a-9f11-254165000104',
    'Amina Sadykova',
    'amina.sadykova@example.kz',
    '+7-707-334-1277',
    '2016-07-05',
    '2026-12-16T11:30:00.000Z'
  ),
  (
    '14b0c205-7b31-4c9a-9f11-254165000105',
    'Dias Kenzhebayev',
    'dias.kenzhebayev@example.kz',
    '+7-777-640-5590',
    '1992-11-30',
    '2026-12-17T09:20:00.000Z'
  ),
  (
    '14b0c206-7b31-4c9a-9f11-254165000106',
    'Zarina Omarova',
    'zarina.omarova@example.kz',
    '+7-708-521-7744',
    '2001-05-19',
    '2026-12-18T12:10:00.000Z'
  );

INSERT INTO appointments (
  id,
  doctor_id,
  patient_id,
  starts_at,
  ends_at,
  status,
  reason,
  prescribed_drug,
  fee_kzt,
  created_at
) VALUES
  (
    '14c0c301-7b31-4c9a-9f11-254165000201',
    '14a0c101-7b31-4c9a-9f11-254165000001',
    '14b0c201-7b31-4c9a-9f11-254165000101',
    '2026-12-21T09:00:00.000Z',
    '2026-12-21T09:30:00.000Z',
    'completed',
    'Annual preventive cardiology ECG checkup',
    'aspirin',
    18000.00,
    '2026-12-18T14:00:00.000Z'
  ),
  (
    '14c0c302-7b31-4c9a-9f11-254165000202',
    '14a0c101-7b31-4c9a-9f11-254165000001',
    '14b0c203-7b31-4c9a-9f11-254165000103',
    '2026-12-23T10:00:00.000Z',
    '2026-12-23T10:30:00.000Z',
    'scheduled',
    'Blood pressure monitoring and lipid profile follow-up',
    'atorvastatin',
    20000.00,
    '2026-12-19T09:00:00.000Z'
  ),
  (
    '14c0c303-7b31-4c9a-9f11-254165000203',
    '14a0c102-7b31-4c9a-9f11-254165000002',
    '14b0c204-7b31-4c9a-9f11-254165000104',
    '2026-12-22T08:00:00.000Z',
    '2026-12-22T08:20:00.000Z',
    'completed',
    'Pediatric ear infection consultation',
    'amoxicillin',
    14000.00,
    '2026-12-19T10:15:00.000Z'
  ),
  (
    '14c0c304-7b31-4c9a-9f11-254165000204',
    '14a0c102-7b31-4c9a-9f11-254165000002',
    '14b0c202-7b31-4c9a-9f11-254165000102',
    '2026-12-24T09:20:00.000Z',
    '2026-12-24T09:40:00.000Z',
    'scheduled',
    'Seasonal allergy symptom assessment',
    'loratadine',
    14000.00,
    '2026-12-20T08:30:00.000Z'
  ),
  (
    '14c0c305-7b31-4c9a-9f11-254165000205',
    '14a0c103-7b31-4c9a-9f11-254165000003',
    '14b0c201-7b31-4c9a-9f11-254165000101',
    '2026-12-24T11:00:00.000Z',
    '2026-12-24T11:45:00.000Z',
    'scheduled',
    'Tension headache and sleep hygiene consultation',
    'naproxen',
    22000.00,
    '2026-12-20T11:00:00.000Z'
  ),
  (
    '14c0c306-7b31-4c9a-9f11-254165000206',
    '14a0c104-7b31-4c9a-9f11-254165000004',
    '14b0c206-7b31-4c9a-9f11-254165000106',
    '2026-12-25T13:00:00.000Z',
    '2026-12-25T13:25:00.000Z',
    'completed',
    'Winter dry skin dermatitis consultation',
    'hydrocortisone',
    15000.00,
    '2026-12-21T09:10:00.000Z'
  ),
  (
    '14c0c307-7b31-4c9a-9f11-254165000207',
    '14a0c105-7b31-4c9a-9f11-254165000005',
    '14b0c205-7b31-4c9a-9f11-254165000105',
    '2026-12-26T10:00:00.000Z',
    '2026-12-26T10:30:00.000Z',
    'scheduled',
    'Knee joint sprain post-workout evaluation',
    'ibuprofen',
    19000.00,
    '2026-12-21T12:45:00.000Z'
  ),
  (
    '14c0c308-7b31-4c9a-9f11-254165000208',
    '14a0c106-7b31-4c9a-9f11-254165000006',
    '14b0c202-7b31-4c9a-9f11-254165000102',
    '2026-12-27T09:00:00.000Z',
    '2026-12-27T09:15:00.000Z',
    'cancelled',
    'General viral fever checkup (rescheduled by patient)',
    'acetaminophen',
    12000.00,
    '2026-12-22T08:05:00.000Z'
  );
