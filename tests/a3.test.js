const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const request = require('supertest');
const { resetTestDatabase, closeTestDatabase } = require('./db-helper');
const openfdaClient = require('../services/openfda.client');

process.env.LOG_SILENT = '1';

const app = require('../app');

test.after(async () => {
  await closeTestDatabase();
});

const SEEDED_DOCTOR_WITH_APPOINTMENTS = '14a0c101-7b31-4c9a-9f11-254165000001';
const SEEDED_DOCTOR_NO_APPOINTMENTS = '14a0c110-7b31-4c9a-9f11-254165000010';
const SEEDED_PATIENT_ID = '14b0c201-7b31-4c9a-9f11-254165000101';

test('R5 JSON CRUD: POST /api/doctors (201 + Location), PUT /api/doctors/:id (200), DELETE /api/doctors/:id (204)', async () => {
  await resetTestDatabase();

  const createRes = await request(app)
    .post('/api/doctors')
    .send({
      fullName: 'Dr. Bauyrzhan Iskakov',
      specialty: 'orthopedics',
      experienceYears: 13,
      room: '801A',
      workingDays: ['Mon', 'Wed', 'Fri'],
      slotMinutes: 30,
      dailyCapacity: 5,
      recommendedMedication: 'ibuprofen',
    })
    .expect(201)
    .expect('Content-Type', /json/);

  const createdId = createRes.body.id;
  assert.ok(createdId);
  assert.equal(createRes.headers.location, `/api/doctors/${createdId}`);
  assert.equal(createRes.body.room, '801A');
  assert.equal(createRes.body.dailyCapacity, 5);

  const updateRes = await request(app)
    .put(`/api/doctors/${createdId}`)
    .send({
      fullName: 'Dr. Bauyrzhan Iskakov, MD',
      specialty: 'orthopedics',
      experienceYears: 14,
      room: '802B',
      workingDays: ['Mon', 'Tue', 'Thu'],
      slotMinutes: 40,
      dailyCapacity: 6,
    })
    .expect(200);

  assert.equal(updateRes.body.fullName, 'Dr. Bauyrzhan Iskakov, MD');
  assert.equal(updateRes.body.room, '802B');
  assert.equal(updateRes.body.slotMinutes, 40);

  await request(app).delete(`/api/doctors/${createdId}`).expect(204);
  await request(app).get(`/api/doctors/${createdId}`).expect(404);
});

test('R4.3 & R5: DELETE /api/doctors/:id on a doctor with appointments returns 409 Conflict (ON DELETE RESTRICT 23503)', async () => {
  await resetTestDatabase();

  const res = await request(app)
    .delete(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}`)
    .expect(409)
    .expect('Content-Type', /json/);

  assert.equal(res.body.error, 'Conflict');
  assert.ok(!res.body.message.includes('23503'));
  assert.match(res.body.message, /related appointment/i);

  // Doctor is still present in database
  await request(app).get(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}`).expect(200);
});

test('R5 & R6 Transaction: POST /api/doctors/:id/appointments updates doctors + appointments atomically and rolls back on failure', async () => {
  await resetTestDatabase();

  const beforeDoc = await request(app)
    .get(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}`)
    .expect(200);
  assert.equal(beforeDoc.body.bookedCount, 2);

  // 1. Valid two-table transaction: increments doctors.booked_count and inserts into appointments
  const createdAppt = await request(app)
    .post(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}/appointments`)
    .send({
      patientId: SEEDED_PATIENT_ID,
      startsAt: '2026-12-28T09:00:00.000Z',
      reason: 'Post-treatment ECG follow-up',
      prescribedDrug: 'aspirin',
      feeKzt: 18500,
    })
    .expect(201);

  assert.equal(createdAppt.body.doctorBookedCount, 3);
  assert.equal(createdAppt.body.endsAt, '2026-12-28T09:30:00.000Z');

  // 2. Failure case A: overlapping appointment slot -> 409 Conflict -> ROLLBACK keeps bookedCount at 3
  await request(app)
    .post(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}/appointments`)
    .send({
      patientId: SEEDED_PATIENT_ID,
      startsAt: '2026-12-28T09:15:00.000Z',
      reason: 'Overlapping booking attempt',
      feeKzt: 15000,
    })
    .expect(409);

  // 3. Failure case B: PostgreSQL CHECK constraint violation (ends_at <= starts_at, 23514) -> 400 -> ROLLBACK
  const badCheckRes = await request(app)
    .post(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}/appointments`)
    .send({
      patientId: SEEDED_PATIENT_ID,
      startsAt: '2026-12-28T14:00:00.000Z',
      endsAt: '2026-12-28T13:00:00.000Z',
      reason: 'Backwards end timestamp check violation',
      feeKzt: 15000,
    })
    .expect(400);
  assert.equal(badCheckRes.body.error, 'ValidationError');

  // 4. Failure case C: Unknown foreign key patientId (23503) -> 400 -> ROLLBACK
  await request(app)
    .post(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}/appointments`)
    .send({
      patientId: '00000000-0000-4000-8000-999999999999',
      startsAt: '2026-12-29T10:00:00.000Z',
      reason: 'Non-existent patient reference',
      feeKzt: 15000,
    })
    .expect(400);

  // Verify booked_count was NOT incremented by any of the three rolled-back transactions!
  const afterDoc = await request(app)
    .get(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}`)
    .expect(200);
  assert.equal(afterDoc.body.bookedCount, 3);
  assert.equal(afterDoc.body.appointments.length, 3);

  // Verify GET /api/doctors/:id/appointments and optional ?status= filter
  const apptsAll = await request(app)
    .get(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}/appointments`)
    .expect(200);
  assert.equal(apptsAll.body.length, 3);

  const apptsCompleted = await request(app)
    .get(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}/appointments?status=completed`)
    .expect(200);
  assert.equal(apptsCompleted.body.length, 1);

  await request(app)
    .get(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}/appointments?status=invalid_state`)
    .expect(400);
});

test('R6 Daily capacity enforcement rolls back transaction when doctor reaches daily_capacity', async () => {
  await resetTestDatabase();

  const createDoc = await request(app)
    .post('/api/doctors')
    .send({
      fullName: 'Dr. Capacity Limit Test',
      specialty: 'neurology',
      experienceYears: 8,
      room: '999C',
      workingDays: ['Mon'],
      slotMinutes: 30,
      dailyCapacity: 1,
    })
    .expect(201);

  const docId = createDoc.body.id;

  await request(app)
    .post(`/api/doctors/${docId}/appointments`)
    .send({
      patientId: SEEDED_PATIENT_ID,
      startsAt: '2026-12-30T09:00:00.000Z',
      reason: 'First slot within capacity 1',
    })
    .expect(201);

  await request(app)
    .post(`/api/doctors/${docId}/appointments`)
    .send({
      patientId: SEEDED_PATIENT_ID,
      startsAt: '2026-12-30T11:00:00.000Z',
      reason: 'Second slot exceeding daily capacity 1',
    })
    .expect(409);

  const checkDoc = await request(app).get(`/api/doctors/${docId}`).expect(200);
  assert.equal(checkDoc.body.bookedCount, 1);
  assert.equal(checkDoc.body.appointments.length, 1);
});

test('R7 Report Query: GET /api/reports/doctor-workload aggregates JOIN + GROUP BY + COUNT/SUM/AVG with optional date range', async () => {
  await resetTestDatabase();

  const fullReport = await request(app)
    .get('/api/reports/doctor-workload')
    .expect(200)
    .expect('Content-Type', /json/);

  assert.equal(fullReport.body.report, 'doctor-workload');
  assert.equal(fullReport.body.data.length, 10);

  const topDoc = fullReport.body.data.find((r) => r.doctorId === SEEDED_DOCTOR_WITH_APPOINTMENTS);
  assert.equal(topDoc.totalAppointments, 2);
  assert.equal(topDoc.totalRevenueKzt, 38000);
  assert.equal(topDoc.avgFeeKzt, 19000);

  // LEFT JOIN ensures doctors with 0 appointments still appear with 0 counts
  const zeroDoc = fullReport.body.data.find((r) => r.doctorId === SEEDED_DOCTOR_NO_APPOINTMENTS);
  assert.equal(zeroDoc.totalAppointments, 0);
  assert.equal(zeroDoc.totalRevenueKzt, 0);

  // Filtered date range
  const rangedReport = await request(app)
    .get('/api/reports/doctor-workload?from=2026-12-21&to=2026-12-22')
    .expect(200);
  const topRanged = rangedReport.body.data.find(
    (r) => r.doctorId === SEEDED_DOCTOR_WITH_APPOINTMENTS
  );
  assert.equal(topRanged.totalAppointments, 1);
  assert.equal(topRanged.totalRevenueKzt, 18000);

  // Invalid date range returns 400
  await request(app)
    .get('/api/reports/doctor-workload?from=2026-12-30&to=2026-12-01')
    .expect(400);
  await request(app).get('/api/reports/doctor-workload?from=not-a-date').expect(400);
});

test('R8 External API: validation (400), cleaned fields + computed values (200), memory & DB cache, enrichment, 404, 502, and 504 timeout', async (t) => {
  await resetTestDatabase();
  openfdaClient.clearMemoryCache();

  let upstreamHits = 0;

  const mockServer = http.createServer((req, res) => {
    upstreamHits += 1;
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    const search = reqUrl.searchParams.get('search') || '';

    if (search.includes('slowdrug')) {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ results: [] }));
      }, 350);
      return;
    }

    if (search.includes('broken500')) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'service unavailable' }));
      return;
    }

    if (search.includes('badjson')) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>not json</html>');
      return;
    }

    if (search.includes('missingdrug')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'No matches found!' } }));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        meta: { disclaimer: 'mock openFDA' },
        results: [
          {
            purpose: ['Pain reliever and fever reducer for clinical adult care.'],
            warnings: ['Stomach bleeding warning: contains NSAID.'],
            ask_doctor: ['Ask a doctor before use if you have high blood pressure.'],
            extra_ignored_field_1: 'ignored',
            extra_ignored_field_2: 'ignored',
            openfda: {
              brand_name: ['Bayer Aspirin'],
              generic_name: ['ASPIRIN'],
              manufacturer_name: ['Bayer HealthCare LLC'],
              route: ['ORAL'],
              product_type: ['HUMAN OTC DRUG'],
            },
          },
        ],
      })
    );
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  const prevBaseUrl = process.env.OPENFDA_BASE_URL;
  const prevTimeout = process.env.OPENFDA_TIMEOUT_MS;
  process.env.OPENFDA_BASE_URL = `http://127.0.0.1:${port}/drug/label.json`;
  process.env.OPENFDA_TIMEOUT_MS = '150';

  t.after(async () => {
    if (prevBaseUrl === undefined) delete process.env.OPENFDA_BASE_URL;
    else process.env.OPENFDA_BASE_URL = prevBaseUrl;

    if (prevTimeout === undefined) delete process.env.OPENFDA_TIMEOUT_MS;
    else process.env.OPENFDA_TIMEOUT_MS = prevTimeout;

    openfdaClient.clearMemoryCache();
    await new Promise((resolve) => mockServer.close(resolve));
  });

  // 1. Invalid input rejected with 400 BEFORE calling external API
  await request(app).get('/api/external/drugs?q=').expect(400);
  await request(app).get('/api/external/drugs?q=x').expect(400);
  await request(app).get('/api/external/drugs?q=bad$symbol!').expect(400);
  assert.equal(upstreamHits, 0);

  // 2. Successful lookup returns <= 10 cleaned fields + server-computed values
  const ok1 = await request(app).get('/api/external/drugs?q=aspirin').expect(200);
  assert.equal(upstreamHits, 1);
  assert.ok(Object.keys(ok1.body).length <= 10);
  assert.equal(ok1.body.brandName, 'Bayer Aspirin');
  assert.equal(ok1.body.warningCount, 2);
  assert.equal(ok1.body.requiresPrescription, false);
  assert.equal(ok1.body.cached, false);

  // 3. Second call hits in-memory cache without reaching upstream API
  const ok2 = await request(app).get('/api/external/drugs?q=aspirin').expect(200);
  assert.equal(upstreamHits, 1);
  assert.equal(ok2.body.cached, true);

  // 4. Bonus (+0.5): Clearing in-memory cache still hits PostgreSQL api_cache table without calling upstream!
  openfdaClient.clearMemoryCache();
  const ok3 = await request(app).get('/api/external/drugs?q=aspirin').expect(200);
  assert.equal(upstreamHits, 1);
  assert.equal(ok3.body.cached, true);

  // 5. Enrichment on read: GET /api/doctors/:id?include=external attaches externalDrugInfo
  const enrichedDoc = await request(app)
    .get(`/api/doctors/${SEEDED_DOCTOR_WITH_APPOINTMENTS}?include=external`)
    .expect(200);
  assert.ok(enrichedDoc.body.externalDrugInfo);
  assert.equal(enrichedDoc.body.externalDrugInfo.brandName, 'Bayer Aspirin');

  // 6. Upstream 404 NOT_FOUND -> 404
  await request(app).get('/api/external/drugs?q=missingdrug').expect(404);

  // 7. Upstream 5xx and malformed JSON -> 502 Bad Gateway
  await request(app).get('/api/external/drugs?q=broken500').expect(502);
  await request(app).get('/api/external/drugs?q=badjson').expect(502);

  // 8. Upstream timeout -> 504 Gateway Timeout
  await request(app).get('/api/external/drugs?q=slowdrug').expect(504);
});
