const doctorsService = require('../services/doctors.service');
const appointmentsService = require('../services/appointments.service');
const patientsRepository = require('../models/patients.repository');
const openfdaClient = require('../services/openfda.client');

async function listDoctors(req, res) {
  const payload = await doctorsService.listDoctorsForApi(req.query);
  return res.status(200).json(payload);
}

async function getDoctor(req, res) {
  const includeExternal = req.query.include === 'external';
  const drug = req.query.drug || '';
  const doctor = await doctorsService.getDoctorWithDetails(req.params.id, {
    includeExternal,
    drug,
  });
  return res.status(200).json(doctor);
}

async function createDoctor(req, res) {
  const created = await doctorsService.createDoctor(req.validated);
  return res
    .status(201)
    .location(`/api/doctors/${created.id}`)
    .json(created);
}

async function updateDoctor(req, res) {
  const updated = await doctorsService.updateDoctor(req.params.id, req.validated);
  return res.status(200).json(updated);
}

async function deleteDoctor(req, res) {
  await doctorsService.deleteDoctor(req.params.id);
  return res.status(204).end();
}

async function listDoctorAppointments(req, res) {
  const appointments = await appointmentsService.listDoctorAppointments(
    req.params.id,
    req.query
  );
  return res.status(200).json(appointments);
}

async function createDoctorAppointment(req, res) {
  const created = await appointmentsService.bookAppointment(req.params.id, req.validated);
  return res
    .status(201)
    .location(`/api/doctors/${req.params.id}/appointments`)
    .json(created);
}

async function listPatients(_req, res) {
  const patients = await patientsRepository.findAll();
  return res.status(200).json(patients);
}

async function getDoctorWorkloadReport(req, res) {
  const report = await appointmentsService.getWorkloadReport(req.query);
  return res.status(200).json(report);
}

async function lookupDrugLabel(req, res) {
  const query = req.query.q !== undefined ? req.query.q : req.query.name;
  const drugInfo = await openfdaClient.lookupDrugLabel(query);
  return res.status(200).json(drugInfo);
}

module.exports = {
  listDoctors,
  getDoctor,
  createDoctor,
  updateDoctor,
  deleteDoctor,
  listDoctorAppointments,
  createDoctorAppointment,
  listPatients,
  getDoctorWorkloadReport,
  lookupDrugLabel,
};
