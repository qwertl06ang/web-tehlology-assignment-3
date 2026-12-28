const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const request = require('supertest');
const { resetTestDatabase, closeTestDatabase } = require('./db-helper');

process.env.LOG_SILENT = '1';

const app = require('../app');

test.after(async () => {
  await closeTestDatabase();
});

test('GET /api/doctors returns paginated { data, meta } with >= 10 seed records including student identity', async () => {
  await resetTestDatabase();

  const res = await request(app)
    .get('/api/doctors?limit=20')
    .expect(200)
    .expect('Content-Type', /json/);

  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.meta.page, 1);
  assert.equal(res.body.meta.limit, 20);
  assert.ok(res.body.meta.total >= 10);
  assert.equal(res.body.data.length, 10);

  const personalRecord = res.body.data.find(
    (doc) => doc.fullName.includes('Aliakbar Adilzhan') && doc.fullName.includes('254165')
  );
  assert.ok(personalRecord, 'Expected at least one seed record with student full name and ID');
});

test('GET /api/doctors supports parameterized q search, specialty filter, and whitelisted sorting', async () => {
  await resetTestDatabase();

  const filtered = await request(app)
    .get('/api/doctors?specialty=cardiology&sort=experienceYears&order=desc')
    .expect(200);

  assert.equal(filtered.body.data.length, 2);
  assert.ok(filtered.body.data.every((doc) => doc.specialty === 'cardiology'));
  assert.ok(filtered.body.data[0].experienceYears >= filtered.body.data[1].experienceYears);

  const searched = await request(app).get('/api/doctors?q=ALIAKBAR').expect(200);
  assert.equal(searched.body.data.length, 1);
  assert.equal(searched.body.data[0].room, '101A');
});

test('GET /api/doctors and GET /doctors reject invalid filter, sort, order or pagination with 400', async () => {
  await resetTestDatabase();

  for (const query of [
    'specialty=unknown_dept',
    'sort=password',
    'order=sideways',
    'page=0',
    'limit=999',
  ]) {
    const apiRes = await request(app).get(`/api/doctors?${query}`).expect(400);
    assert.equal(apiRes.body.error, 'ValidationError');

    await request(app).get(`/doctors?${query}`).expect(400).expect('Content-Type', /html/);
  }
});

test('GET /api/doctors/:id returns 200 JSON with joined appointments, 404 for missing UUID, and 400 for invalid UUID', async () => {
  await resetTestDatabase();

  const okRes = await request(app)
    .get('/api/doctors/14a0c101-7b31-4c9a-9f11-254165000001')
    .expect(200)
    .expect('Content-Type', /json/);

  assert.equal(okRes.body.room, '101A');
  assert.ok(Array.isArray(okRes.body.appointments));
  assert.equal(okRes.body.appointments.length, 2);
  assert.ok(okRes.body.appointments[0].patientName);

  const missingRes = await request(app)
    .get('/api/doctors/00000000-0000-4000-8000-000000000000')
    .expect(404)
    .expect('Content-Type', /json/);

  assert.equal(missingRes.body.error, 'NotFound');

  const badIdRes = await request(app)
    .get('/api/doctors/not-a-valid-uuid')
    .expect(400)
    .expect('Content-Type', /json/);

  assert.equal(badIdRes.body.error, 'ValidationError');
  assert.ok(!badIdRes.body.message.includes('22P02'));
});

test('GET /api/calculate and GET /calculator return 200 for valid BMI input and 400 for invalid input', async () => {
  await resetTestDatabase();

  const apiOk = await request(app)
    .get('/api/calculate?weight=70&height=175&age=20')
    .expect(200)
    .expect('Content-Type', /json/);

  assert.deepEqual(apiOk.body.input, { weight: 70, height: 175, age: 20 });
  assert.deepEqual(apiOk.body.result, {
    bmi: 22.9,
    category: 'normal',
    healthyWeightKg: { min: 56.7, max: 76.3 },
  });

  const apiBad = await request(app).get('/api/calculate?weight=-10&height=175&age=20').expect(400);
  assert.equal(apiBad.body.error, 'ValidationError');
  assert.ok(apiBad.body.errors.weight);

  const pageEmpty = await request(app).get('/calculator').expect(200);
  assert.match(pageEmpty.text, /BMI &amp; Healthy Weight Range Calculator/);

  const pageOk = await request(app).get('/calculator?weight=70&height=175&age=20').expect(200);
  assert.match(pageOk.text, /BMI 22\.9/);

  const pageBad = await request(app).get('/calculator?weight=-5&height=175&age=20').expect(400);
  assert.match(pageBad.text, /value="-5"/);
});

test('HTML CRUD lifecycle on PostgreSQL: POST create (303), GET details, POST update (303), and POST delete (303)', async () => {
  await resetTestDatabase();

  const createRes = await request(app)
    .post('/doctors')
    .type('form')
    .send({
      fullName: 'Dr. Zhanar Serikova',
      specialty: 'dermatology',
      experienceYears: '10',
      room: '509b',
      workingDays: ['Tue', 'Thu'],
      slotMinutes: '25',
    })
    .expect(303);

  const redirectLocation = createRes.headers.location;
  assert.match(redirectLocation, /^\/doctors\/[0-9a-f-]{36}\?msg=created$/);
  const createdId = redirectLocation.split('/')[2].split('?')[0];

  const showRes = await request(app).get(redirectLocation).expect(200);
  assert.match(showRes.text, /Doctor record created successfully/);
  assert.match(showRes.text, /Dr\. Zhanar Serikova/);
  assert.match(showRes.text, /509B/);

  const updateRes = await request(app)
    .post(`/doctors/${createdId}`)
    .type('form')
    .send({
      fullName: 'Dr. Zhanar Serikova-K',
      specialty: 'dermatology',
      experienceYears: '11',
      room: '509B',
      workingDays: ['Mon', 'Tue', 'Thu'],
      slotMinutes: '30',
    })
    .expect(303);

  assert.equal(updateRes.headers.location, `/doctors/${createdId}?msg=updated`);

  const apiVerify = await request(app).get(`/api/doctors/${createdId}`).expect(200);
  assert.equal(apiVerify.body.fullName, 'Dr. Zhanar Serikova-K');
  assert.equal(apiVerify.body.experienceYears, 11);

  const deleteRes = await request(app).post(`/doctors/${createdId}/delete`).expect(303);
  assert.equal(deleteRes.headers.location, '/doctors?msg=deleted');

  await request(app).get(`/doctors/${createdId}`).expect(404);
});

test('POST /doctors validation failure returns 400 and retains entered values', async () => {
  await resetTestDatabase();

  const res = await request(app)
    .post('/doctors')
    .type('form')
    .send({
      fullName: 'X',
      specialty: 'cardiology',
      experienceYears: '75',
      room: '601',
      slotMinutes: '5',
    })
    .expect(400)
    .expect('Content-Type', /html/);

  assert.ok(res.text.includes('value="X"'));
  assert.ok(res.text.includes('value="75"'));
  assert.ok(res.text.includes('value="601"'));
  assert.ok(res.text.includes('Working days is required'));
});

test('Business rule & UNIQUE constraint: duplicate room assignment returns 409 Conflict with message on form', async () => {
  await resetTestDatabase();

  const res = await request(app)
    .post('/doctors')
    .type('form')
    .send({
      fullName: 'Dr. Duplicate Room',
      specialty: 'neurology',
      experienceYears: '6',
      room: '101a',
      workingDays: ['Mon', 'Wed'],
      slotMinutes: '30',
    })
    .expect(409)
    .expect('Content-Type', /html/);

  assert.match(res.text, /Consultation room &quot;101A&quot; is already assigned|already assigned/i);
  assert.ok(res.text.includes('value="Dr. Duplicate Room"'));
});

test('Pagination on /doctors keeps current filter and sort parameters in Previous/Next links', async () => {
  await resetTestDatabase();

  const page1 = await request(app)
    .get('/doctors?sort=experienceYears&order=desc&limit=4&page=1')
    .expect(200);

  assert.ok(page1.text.includes('/doctors?sort=experienceYears&amp;order=desc&amp;limit=4&amp;page=2'));

  const page2 = await request(app)
    .get('/doctors?sort=experienceYears&order=desc&limit=4&page=2')
    .expect(200);

  assert.ok(page2.text.includes('/doctors?sort=experienceYears&amp;order=desc&amp;limit=4&amp;page=1'));
  assert.ok(page2.text.includes('/doctors?sort=experienceYears&amp;order=desc&amp;limit=4&amp;page=3'));
});

test('XSS protection (R9): <script>alert(1)</script> is escaped and <%- is only used for partials', async () => {
  await resetTestDatabase();

  const createRes = await request(app)
    .post('/doctors')
    .type('form')
    .send({
      fullName: '<script>alert(1)</script>',
      specialty: 'pediatrics',
      experienceYears: '4',
      room: '777X',
      workingDays: ['Fri'],
      slotMinutes: '20',
    })
    .expect(303);

  const detailRes = await request(app).get(createRes.headers.location).expect(200);
  assert.ok(!detailRes.text.includes('<script>alert(1)</script>'));
  assert.ok(detailRes.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.match(detailRes.text, /Aliakbar Adilzhan/);
  assert.match(detailRes.text, /254165/);

  async function collectEjsFiles(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await collectEjsFiles(fullPath)));
      } else if (entry.name.endsWith('.ejs')) {
        files.push(fullPath);
      }
    }
    return files;
  }

  const ejsFiles = await collectEjsFiles(path.join(__dirname, '..', 'views'));
  assert.ok(ejsFiles.length >= 8);
  for (const file of ejsFiles) {
    const content = await fs.readFile(file, 'utf8');
    const unescapedTags = content.match(/<%-[\s\S]*?%>/g) || [];
    for (const tag of unescapedTags) {
      assert.match(
        tag,
        /^<%-\s*include\(/,
        `Disallowed unescaped EJS tag ${tag} found in ${path.basename(file)}`
      );
    }
  }
});

test('Unknown HTML and API routes return 404 in the matching format', async () => {
  await resetTestDatabase();

  const html404 = await request(app).get('/non-existent-page').expect(404).expect('Content-Type', /html/);
  assert.match(html404.text, /HTTP 404/);

  const api404 = await request(app).get('/api/unknown-endpoint').expect(404).expect('Content-Type', /json/);
  assert.equal(api404.body.error, 'NotFound');
});
