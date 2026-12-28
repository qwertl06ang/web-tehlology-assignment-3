-- Assignment 3: PostgreSQL Schema for Variant 14 (Clinic Appointments)
-- Student: Aliakbar Adilzhan (Student ID: 254165, Group: SE-2521)

DROP TABLE IF EXISTS api_cache CASCADE;
DROP TABLE IF EXISTS appointments CASCADE;
DROP TABLE IF EXISTS patients CASCADE;
DROP TABLE IF EXISTS doctors CASCADE;

-- 1. Main resource table: doctors
CREATE TABLE doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name varchar(120) NOT NULL,
  specialty varchar(40) NOT NULL,
  experience_years integer NOT NULL,
  room varchar(20) NOT NULL,
  working_days text[] NOT NULL,
  slot_minutes integer NOT NULL,
  daily_capacity integer NOT NULL DEFAULT 8,
  booked_count integer NOT NULL DEFAULT 0,
  recommended_medication varchar(120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_doctors_room UNIQUE (room),
  CONSTRAINT chk_doctors_full_name_len CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  CONSTRAINT chk_doctors_specialty CHECK (
    specialty IN (
      'cardiology',
      'dermatology',
      'general_practice',
      'neurology',
      'orthopedics',
      'pediatrics'
    )
  ),
  CONSTRAINT chk_doctors_experience CHECK (experience_years BETWEEN 0 AND 60),
  CONSTRAINT chk_doctors_room_format CHECK (room ~ '^[A-Z0-9-]+$'),
  CONSTRAINT chk_doctors_working_days CHECK (
    cardinality(working_days) BETWEEN 1 AND 6
    AND working_days <@ ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']::text[]
  ),
  CONSTRAINT chk_doctors_slot_minutes CHECK (slot_minutes BETWEEN 10 AND 60),
  CONSTRAINT chk_doctors_daily_capacity CHECK (daily_capacity BETWEEN 1 AND 30),
  CONSTRAINT chk_doctors_booked_count CHECK (booked_count >= 0)
);

-- 2. Related entity table: patients
CREATE TABLE patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name varchar(120) NOT NULL,
  email varchar(160) NOT NULL,
  phone varchar(30) NOT NULL,
  birth_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_patients_email UNIQUE (email),
  CONSTRAINT chk_patients_full_name_len CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  CONSTRAINT chk_patients_email_format CHECK (position('@' in email) > 1),
  CONSTRAINT chk_patients_birth_date CHECK (
    birth_date >= DATE '1900-01-01' AND birth_date <= CURRENT_DATE
  )
);

-- 3. M:N link & 1:N child table: appointments (doctors <-> patients)
-- ON DELETE RESTRICT on doctor_id prevents deleting doctors that have clinical appointments (HTTP 409).
-- ON DELETE CASCADE on patient_id removes dependent bookings if a patient profile is deleted.
CREATE TABLE appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  patient_id uuid NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'scheduled',
  reason varchar(300) NOT NULL,
  prescribed_drug varchar(120),
  fee_kzt numeric(10, 2) NOT NULL DEFAULT 12000.00,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_appointments_doctor_starts_at UNIQUE (doctor_id, starts_at),
  CONSTRAINT chk_appointments_time_order CHECK (ends_at > starts_at),
  CONSTRAINT chk_appointments_status CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  CONSTRAINT chk_appointments_reason_len CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  CONSTRAINT chk_appointments_fee_non_negative CHECK (fee_kzt >= 0)
);

-- 4. Bonus (+0.5): Persistent external API response cache surviving server restarts
CREATE TABLE api_cache (
  key text PRIMARY KEY,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes on every foreign key and on columns used for search/filtering/reporting
CREATE INDEX idx_appointments_doctor_id ON appointments(doctor_id);
CREATE INDEX idx_appointments_patient_id ON appointments(patient_id);
CREATE INDEX idx_appointments_starts_at ON appointments(starts_at);
CREATE INDEX idx_doctors_full_name ON doctors(full_name);
CREATE INDEX idx_doctors_specialty ON doctors(specialty);
