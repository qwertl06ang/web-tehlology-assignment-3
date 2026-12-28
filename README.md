# Assignment 3 — API and Database Integration with PostgreSQL

## Identity & Variant

- **Student:** Aliakbar Adilzhan
- **Student ID:** `254165`
- **Group:** `SE-2521`
- **Variant:** `14` — **Clinic Appointments**
- **Main Resource (`<items>`):** `doctors` (`/doctors`, `/api/doctors`)
- **Related Resource (`<children>` / M:N link):** `appointments` (`/api/doctors/:id/appointments`, linking `doctors` ↔ `patients`)
- **External API:** **openFDA Drug Label API** (`https://api.fda.gov/drug/label.json`, no key required, optional key via `.env`)
- **A1 Calculator Feature:** Adult BMI & Healthy Weight Range Calculator (`/calculator`, `/api/calculate`)
- **Branch / Tag:** `a3` / `a3-final`

---

## R1. Entity-Relationship (ER) Model

The domain schema models **three core relational tables** (`doctors`, `patients`, `appointments`) plus a persistent **`api_cache`** table (Bonus `+0.5`):

- **1:N Relationships:**
  - One `doctor` conducts many `appointments` (`doctors.id` 1:N `appointments.doctor_id`).
  - One `patient` books many `appointments` (`patients.id` 1:N `appointments.patient_id`).
- **M:N Relationship:**
  - `doctors` ↔ `patients` have a many-to-many relationship resolved through the **`appointments`** link table (a physician treats multiple patients, and a patient schedules consultations with multiple specialists).

```mermaid
erDiagram
    DOCTORS ||--o{ APPOINTMENTS : "conducts (1:N, ON DELETE RESTRICT)"
    PATIENTS ||--o{ APPOINTMENTS : "books (1:N, ON DELETE CASCADE)"

    DOCTORS {
        uuid id PK "DEFAULT gen_random_uuid()"
        varchar_120 full_name "NOT NULL, CHECK len 2..120"
        varchar_40 specialty "NOT NULL, CHECK enum"
        integer experience_years "NOT NULL, CHECK 0..60"
        varchar_20 room UK "NOT NULL, UNIQUE, CHECK ^[A-Z0-9-]+$"
        text_array working_days "NOT NULL, CHECK 1..6 days"
        integer slot_minutes "NOT NULL, CHECK 10..60"
        integer daily_capacity "NOT NULL, DEFAULT 8, CHECK 1..30"
        integer booked_count "NOT NULL, DEFAULT 0, CHECK >= 0"
        varchar_120 recommended_medication "NULL"
        timestamptz created_at "NOT NULL, DEFAULT now()"
        timestamptz updated_at "NOT NULL, DEFAULT now()"
    }

    PATIENTS {
        uuid id PK "DEFAULT gen_random_uuid()"
        varchar_120 full_name "NOT NULL, CHECK len 2..120"
        varchar_160 email UK "NOT NULL, UNIQUE, CHECK contains @"
        varchar_30 phone "NOT NULL"
        date birth_date "NOT NULL, CHECK 1900-01-01..CURRENT_DATE"
        timestamptz created_at "NOT NULL, DEFAULT now()"
    }

    APPOINTMENTS {
        uuid id PK "DEFAULT gen_random_uuid()"
        uuid doctor_id FK "NOT NULL -> doctors(id), UK(doctor_id, starts_at)"
        uuid patient_id FK "NOT NULL -> patients(id)"
        timestamptz starts_at "NOT NULL, UK(doctor_id, starts_at)"
        timestamptz ends_at "NOT NULL, CHECK ends_at > starts_at"
        varchar_20 status "NOT NULL, CHECK scheduled|completed|cancelled"
        varchar_300 reason "NOT NULL, CHECK len 3..300"
        varchar_120 prescribed_drug "NULL"
        numeric_10_2 fee_kzt "NOT NULL, DEFAULT 12000.00, CHECK >= 0"
        timestamptz created_at "NOT NULL, DEFAULT now()"
    }

    API_CACHE {
        text key PK
        jsonb payload "NOT NULL"
        timestamptz fetched_at "NOT NULL, DEFAULT now()"
    }
```

### `ON DELETE` Choices & Constraints Justification (R2)

1. **`appointments.doctor_id REFERENCES doctors(id) ON DELETE RESTRICT`:**
   A physician who already has scheduled or historical clinical appointments cannot be deleted accidentally. Attempting `DELETE /api/doctors/:id` on a doctor with appointments raises a PostgreSQL foreign-key restrict violation (`23001` / `23503`), which `middlewares/error-handler.js` maps to **`409 Conflict`** without exposing raw database messages.
2. **`appointments.patient_id REFERENCES patients(id) ON DELETE CASCADE`:**
   If a patient account/profile is permanently removed (e.g., privacy erasure request), dependent booking records for that patient are removed automatically without leaving orphaned rows.
3. **`UNIQUE` Constraints:**
   - `uq_doctors_room UNIQUE (room)` — guarantees no two doctors share the same consultation room.
   - `uq_patients_email UNIQUE (email)` — prevents duplicate patient registrations.
   - `uq_appointments_doctor_starts_at UNIQUE (doctor_id, starts_at)` — enforces Variant 14's rule that a doctor cannot have two appointments starting at the same timestamp.
4. **`CHECK` Constraints (12 total, `>= 3` required):**
   - `experience_years BETWEEN 0 AND 60`, `slot_minutes BETWEEN 10 AND 60`, `daily_capacity BETWEEN 1 AND 30`, `booked_count >= 0`, `specialty IN (...)`, `ends_at > starts_at`, `fee_kzt >= 0`, `status IN ('scheduled', 'completed', 'cancelled')`, etc.
5. **Indexes:**
   - Foreign-key indexes: `idx_appointments_doctor_id`, `idx_appointments_patient_id`.
   - Search/filter/report indexes: `idx_doctors_full_name`, `idx_doctors_specialty`, `idx_appointments_starts_at`.

---

## R3. Database Driver & Pool Choice

- **Why `pg` (`node-postgres`) with parameterized queries instead of an ORM:**
  We chose `pg` over Sequelize so every SQL query (`LEFT JOIN`, `SELECT ... FOR UPDATE`, `GROUP BY` with `FILTER`, `ILIKE`, and explicit `BEGIN / COMMIT / ROLLBACK` transactions) is transparent, predictable, and free of hidden N+1 queries.
- **Runtime dependencies:** `express` (5.x), `ejs`, `pg` (PostgreSQL pool & parameterized queries), and `dotenv` (loads `DATABASE_URL` and `OPENFDA_*` settings from `.env`).
- **Single connection pool & graceful shutdown:** `db/pool.js` maintains one shared `Pool` instance across the entire application, and `server.js` closes both the HTTP server and the PostgreSQL pool on `SIGINT` and `SIGTERM`.
- **Controller layer note (R4.1):** All A2 server-rendered controllers (`controllers/doctors.controller.js`, `controllers/calculator.controller.js`) and EJS templates keep working on PostgreSQL. A dedicated `controllers/api.controller.js` was introduced for the expanded R5 JSON API contract (`{ data, meta }` envelope, `201 Created` with `Location`, `PUT`, `204 DELETE`, child appointments, SQL report, and external API endpoint).

---

## Setup & How to Run

### Prerequisites
- Node.js 20+ (tested on Node.js 24+)
- PostgreSQL 15+ database (local instance or cloud URL such as Neon/Supabase)

### Clean Clone Workflow (R2.3)

```bash
npm install
cp .env.example .env
# Edit .env and set DATABASE_URL to your PostgreSQL database
npm run db:setup
npm start
```

On Windows PowerShell:

```powershell
npm install
Copy-Item .env.example .env
# Edit .env and set DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/clinic_appointments
npm run db:setup
npm start
```

Open <http://localhost:3000>.

### Automated Tests & Packaging

```bash
# Runs 35 unit + Supertest integration tests (executes schema.sql, seed.sql, transactions, and queries on embedded PostgreSQL 16 WASM)
npm test

# Build clean LMS submission.zip (excludes node_modules, .git, and .env)
npm run bundle
```

---

## R5. JSON API Endpoints

| Method | Path | Query / Body | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/doctors` | `?q=`, `?specialty=`, `?sort=fullName\|experienceYears\|slotMinutes\|room\|createdAt`, `?order=asc\|desc`, `?page=1`, `?limit=10` (`<= 50`) | `200`, `{ data: [...], meta: { page, limit, total } }` | `400` |
| `GET` | `/api/doctors/:id` | Optional `?include=external` or `?drug=<name>` | `200`, doctor object with joined `appointments` array (single `LEFT JOIN` query) | `400` (bad UUID), `404` |
| `POST` | `/api/doctors` | JSON (`doctorSchema`) | `201`, created doctor + `Location: /api/doctors/<id>` | `400`, `409` (duplicate room) |
| `PUT` | `/api/doctors/:id` | JSON (`doctorSchema`, all editable fields) | `200`, updated doctor | `400`, `404`, `409` |
| `DELETE` | `/api/doctors/:id` | — | `204` (empty body) | `400`, `404`, `409` (referenced by appointments) |
| `GET` | `/api/doctors/:id/appointments` | Optional `?status=scheduled\|completed\|cancelled` | `200`, array of doctor appointments with patient details | `400`, `404` |
| `POST` | `/api/doctors/:id/appointments` | JSON (`appointmentSchema`) | `201`, booked appointment + `doctorBookedCount` (runs R6 two-table transaction) | `400`, `404`, `409` (overlap / capacity full) |
| `GET` | `/api/reports/doctor-workload` | Optional `?from=YYYY-MM-DD&to=YYYY-MM-DD` | `200`, `{ report, filters, data: [...] }` | `400` |
| `GET` | `/api/external/drugs` | `?q=<medicine>` (e.g. `?q=aspirin`) | `200`, cleaned openFDA drug label JSON (`<= 10` fields) | `400`, `404`, `502`, `504` |
| `GET` | `/api/patients` | — | `200`, array of patients | — |
| `GET` | `/api/calculate` | `?weight=70&height=175&age=20` | `200`, A1 BMI calculation JSON | `400` |

All A2 server-rendered EJS routes (`GET /`, `GET /doctors`, `GET /doctors/new`, `POST /doctors`, `GET /doctors/:id`, `GET /doctors/:id/edit`, `POST /doctors/:id`, `POST /doctors/:id/delete`, `GET /calculator`, `GET /about`) continue working directly on top of PostgreSQL.

---

## R6. Two-Table Transaction (`POST /api/doctors/:id/appointments`)

Implemented in `models/appointments.repository.js` (`createInTransaction`):

1. Starts a transaction with `BEGIN` on a dedicated pooled client.
2. Locks the parent physician row using **`SELECT ... FROM doctors WHERE id = $1 FOR UPDATE`** so concurrent requests cannot overbook or create overlapping slots.
3. **Table 1 change (`doctors`):** Increments `booked_count = booked_count + 1` and updates `updated_at = now()` on `doctors` (and optionally inserts/upserts into `patients` when inline patient registration fields are supplied).
4. Verifies that the doctor's `daily_capacity` for that UTC date is not exceeded and that no non-cancelled appointment overlaps `[starts_at, ends_at)`.
5. **Table 2 change (`appointments`):** Inserts the new row into `appointments` (checked by `UNIQUE (doctor_id, starts_at)`, `CHECK (ends_at > starts_at)`, and `FOREIGN KEY (patient_id)`).
6. Calls `COMMIT` on success. If step 4 or step 5 fails (overlapping slot, full capacity, `23514` check violation, or `23503` unknown `patientId`), `catch` executes **`ROLLBACK`**, reverting the `doctors.booked_count` update so **nothing is saved** in either table.

---

## R7. Aggregated Report Query (`GET /api/reports/doctor-workload`)

Uses `LEFT JOIN` (so doctors with `0` appointments in the date range still appear with zeroed metrics), `GROUP BY`, and `COUNT`, `SUM`, and `AVG` aggregates:

```sql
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
ORDER BY total_appointments DESC, total_revenue_kzt DESC, d.full_name ASC;
```

---

## R8. External API Integration (`services/openfda.client.js`)

- **Upstream API:** **openFDA Drug Label API** (`OPENFDA_BASE_URL` and optional `OPENFDA_API_KEY` from `.env`; the browser never calls openFDA directly).
- **Timeout & Error Mapping:**
  - Uses global `fetch` with `AbortSignal.timeout(5000)` (configurable via `OPENFDA_TIMEOUT_MS`).
  - Invalid/missing `q` → **`400 Bad Request`** before calling `fetch`.
  - Drug not found on openFDA → **`404 Not Found`**.
  - Upstream `5xx`, network error, or malformed JSON → **`502 Bad Gateway`**.
  - Timeout exceeded → **`504 Gateway Timeout`**.
- **Cleaned Response Fields (`10` fields `<= 10`) & Server-Computed Values:**
  - `query`, `brandName`, `genericName`, `manufacturer`, `route`, `purpose`, `warningsSummary`, `cached`, plus two server-computed fields:
    1. **`warningCount`** — integer count of distinct FDA warning/precaution sections present on the label.
    2. **`requiresPrescription`** — boolean computed from `openfda.product_type` (`Rx` vs `OTC`).
- **Two-Tier Caching (10-minute TTL + Bonus `+0.5`):**
  - L1 in-memory `Map` cache (`10` minutes) for sub-millisecond repeat lookups.
  - L2 PostgreSQL `api_cache (key, payload, fetched_at)` table so cached responses survive server restarts.
- **Domain Enrichment on Read:**
  - `GET /api/doctors/:id?include=external` attaches `externalDrugInfo` for the doctor's recommended or prescribed medication.
  - `GET /doctors/:id?drug=aspirin` renders the FDA drug label card directly on the server-rendered Doctor Details page.

---

## R9. Postman Collection

Import both files from `postman/`:
1. `postman/variant14-clinic-appointments.postman_collection.json`
2. `postman/clinic-appointments.postman_environment.json` (`{{baseUrl}}` = `http://localhost:3000`)

- **Folder 1 (`1. Positive R5 Endpoints`):** Covers every R5 endpoint with status and response-shape assertions, saves `{{createdDoctorId}}` on `POST /api/doctors`, and chains it into `PUT` and `DELETE`.
- **Folder 2 (`2. Negative Error Handling Tests`):** Verifies `400` (validation), `400` (bad UUID `22P02`), `404`, `409` (duplicate room `23505`), `409` (delete referenced doctor `ON DELETE RESTRICT`), `409` (overlapping appointment rollback), and `502`/`504` (to run the `502`/`504` test, set `OPENFDA_BASE_URL=http://127.0.0.1:59999/bad-url` in `.env` and restart the server).
