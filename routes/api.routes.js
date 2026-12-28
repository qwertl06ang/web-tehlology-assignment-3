const express = require('express');
const apiController = require('../controllers/api.controller');
const calculatorController = require('../controllers/calculator.controller');
const validate = require('../middlewares/validate');
const { doctorSchema, appointmentSchema, calculatorSchema } = require('../lib/schemas');

const router = express.Router();

// R5: Main resource CRUD (/api/doctors)
router.get('/doctors', apiController.listDoctors);
router.post('/doctors', validate(doctorSchema), apiController.createDoctor);
router.get('/doctors/:id', apiController.getDoctor);
router.put('/doctors/:id', validate(doctorSchema), apiController.updateDoctor);
router.delete('/doctors/:id', apiController.deleteDoctor);

// R5 & R6: Related child / M:N link records (/api/doctors/:id/appointments)
router.get('/doctors/:id/appointments', apiController.listDoctorAppointments);
router.post(
  '/doctors/:id/appointments',
  validate(appointmentSchema),
  apiController.createDoctorAppointment
);

// Helper read endpoint for patients lookup
router.get('/patients', apiController.listPatients);

// R5 & R7: Aggregated report with JOIN + GROUP BY
router.get('/reports/doctor-workload', apiController.getDoctorWorkloadReport);

// R5 & R8: External openFDA Drug Label API integration
router.get('/external/drugs', apiController.lookupDrugLabel);

// Preserved A1/A2 BMI calculator JSON endpoint
router.get('/calculate', validate(calculatorSchema, 'query'), calculatorController.calculate);

module.exports = router;
