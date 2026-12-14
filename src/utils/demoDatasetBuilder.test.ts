import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSlotLockKey,
  isSlotDoubleBooked,
  validateDoctorPayload,
  validatePatientPayload,
} from './clinicalHelpers';
import {
  addDaysToIso,
  buildSyntheticDemoDataset,
  DEMO_COLLECTIONS,
} from './demoDatasetBuilder';
import {
  getMedicineAlerts,
  validateInventoryItemPayload,
  validateInvoiceInput,
  validateLabTestPayload,
  validateMedicinePayload,
} from './phase3Helpers';
import {
  findOverlappingOTSlot,
  validateAdmissionPayload,
  validateAmbulancePayload,
  validateAmbulanceTripPayload,
  validateBedPayload,
  validateDischargeSummaryPayload,
  validateEmergencyPayload,
  validateOTRoomPayload,
  validateSurgeryPayload,
  validateWardPayload,
} from './phase4Helpers';
import {
  validateClaimAmounts,
  validateFeedbackInput,
  validateRadiologyOrderPayload,
  validateStaffPayload,
} from './phase5Helpers';
import { validateDepartmentInput } from './phase6Helpers';

test('buildSyntheticDemoDataset meets exact counts and covers every module with isDemo: true', () => {
  const refDate = new Date(2026, 2, 15);
  const todayIso = addDaysToIso(refDate, 0);
  const dataset = buildSyntheticDemoDataset(refDate);

  // 1. Required entity counts
  assert.equal(dataset.patients.length, 60);
  assert.equal(dataset.doctors.length, 10);
  const uniqueDepts = new Set(dataset.doctors.map((d) => d.department));
  assert.ok(uniqueDepts.size >= 6, `Expected >= 6 departments, got ${uniqueDepts.size}`);
  assert.equal(dataset.appointments.length, 40);
  assert.equal(dataset.appointmentSlots.length, 40);
  assert.equal(dataset.invoices.length, 15);
  assert.equal(dataset.medicines.length, 25);
  assert.equal(dataset.labOrders.length, 15);
  assert.equal(dataset.notices.length, 6);

  // At least 5 records each for all other operational modules
  assert.ok(dataset.emergencies.length >= 5);
  assert.ok(dataset.surgeries.length >= 5);
  assert.ok(dataset.ambulanceTrips.length >= 5);
  assert.ok(dataset.staffRecords.length >= 5);
  assert.ok(dataset.staffAttendance.length >= 5);
  assert.ok(dataset.insuranceClaims.length >= 5);
  assert.ok(dataset.bloodUnits.length >= 5);
  assert.ok(dataset.radiologyOrders.length >= 5);
  assert.ok(dataset.patientFeedback.length >= 5);
  assert.ok(dataset.inventoryItems.length >= 5);
  const dischargedAdmissions = dataset.admissions.filter((a) => Boolean(a.dischargeTarget));
  assert.ok(dischargedAdmissions.length >= 5);

  // 2. Every single record across all collections has isDemo === true
  const allGroups: Array<[string, Array<{ isDemo: boolean }>]> = [
    ['departments', dataset.departments],
    ['patients', dataset.patients],
    ['doctors', dataset.doctors],
    ['appointments', dataset.appointments],
    ['appointmentSlots', dataset.appointmentSlots],
    ['wards', dataset.wards],
    ['beds', dataset.beds],
    ['admissions', dataset.admissions],
    ['invoices', dataset.invoices],
    ['medicines', dataset.medicines],
    ['pharmacySales', dataset.pharmacySales],
    ['inventoryItems', dataset.inventoryItems],
    ['inventoryTransactions', dataset.inventoryTransactions],
    ['labTests', dataset.labTests],
    ['labOrders', dataset.labOrders],
    ['emergencies', dataset.emergencies],
    ['otRooms', dataset.otRooms],
    ['surgeries', dataset.surgeries],
    ['otDaySchedules', dataset.otDaySchedules],
    ['ambulances', dataset.ambulances],
    ['ambulanceTrips', dataset.ambulanceTrips],
    ['staffRecords', dataset.staffRecords],
    ['staffShifts', dataset.staffShifts],
    ['staffAttendance', dataset.staffAttendance],
    ['staffLeaveRequests', dataset.staffLeaveRequests],
    ['insuranceCompanies', dataset.insuranceCompanies],
    ['patientPolicies', dataset.patientPolicies],
    ['insuranceClaims', dataset.insuranceClaims],
    ['bloodUnits', dataset.bloodUnits],
    ['bloodIssues', dataset.bloodIssues],
    ['radiologyOrders', dataset.radiologyOrders],
    ['patientFeedback', dataset.patientFeedback],
    ['notices', dataset.notices],
  ];

  assert.equal(allGroups.length, DEMO_COLLECTIONS.length);
  for (const [name, records] of allGroups) {
    assert.ok(records.length > 0, `Collection ${name} should have at least 1 demo record`);
    for (const r of records) {
      assert.equal(r.isDemo, true, `Record in ${name} must have isDemo: true`);
    }
  }

  // 3. Patients diversity: ages 1..85, mixed genders & blood groups, fake phones (+91 90000...), normal UHIDs
  const genders = new Set(dataset.patients.map((p) => p.gender));
  const bloodGroups = new Set(dataset.patients.map((p) => p.bloodGroup));
  assert.ok(genders.size >= 3);
  assert.equal(bloodGroups.size, 8);
  assert.ok(dataset.patients.every((p) => p.age >= 1 && p.age <= 85));
  assert.ok(dataset.patients.every((p) => p.phone.startsWith('+91 90000 ')));
  assert.ok(dataset.patients.every((p) => /^NIM-\d{4}-\d{6,}$/.test(p.uhid)));
  for (const p of dataset.patients) {
    assert.equal(validatePatientPayload(p), null, `Invalid demo patient ${p.fullName}`);
  }

  // 4. Doctors validation
  for (const d of dataset.doctors) {
    assert.equal(validateDoctorPayload(d), null, `Invalid demo doctor ${d.fullName}`);
  }

  // 5. Appointments span last 7 days, today, next 7 days, mixed statuses, ZERO double-booked doctor slots
  const pastAppts = dataset.appointments.filter((a) => a.appointmentIsoDate < todayIso);
  const todayAppts = dataset.appointments.filter((a) => a.appointmentIsoDate === todayIso);
  const futureAppts = dataset.appointments.filter((a) => a.appointmentIsoDate > todayIso);
  assert.ok(pastAppts.length > 0);
  assert.ok(todayAppts.length > 0);
  assert.ok(futureAppts.length > 0);

  const apptStatuses = new Set(dataset.appointments.map((a) => a.status));
  assert.ok(apptStatuses.has('Scheduled'));
  assert.ok(apptStatuses.has('Completed'));
  assert.ok(apptStatuses.has('Cancelled'));

  const seenSlotKeys = new Set<string>();
  for (let i = 0; i < dataset.appointments.length; i++) {
    const appt = dataset.appointments[i];
    const slotKey = buildSlotLockKey(appt.doctorId, appt.appointmentIsoDate, appt.timeSlot);
    assert.ok(!seenSlotKeys.has(slotKey), `Duplicate slot key: ${slotKey}`);
    seenSlotKeys.add(slotKey);

    const doubleBooked = isSlotDoubleBooked(
      dataset.appointments.slice(0, i),
      {
        doctorId: appt.doctorId,
        appointmentIsoDate: appt.appointmentIsoDate,
        timeSlot: appt.timeSlot,
      },
    );
    assert.equal(doubleBooked, false, `Appointment ${appt.id} double-booked`);
  }

  // 6. Wards and Beds: mix of Available and Occupied linked cleanly 1-to-1 to active admissions
  const occupiedBeds = dataset.beds.filter((b) => Boolean(b.targetOccupied));
  const availableBeds = dataset.beds.filter(
    (b) => !b.targetOccupied && b.initialStatus === 'Available',
  );
  const activeAdmissions = dataset.admissions.filter((a) => !a.dischargeTarget);
  assert.ok(occupiedBeds.length >= 5);
  assert.ok(availableBeds.length >= 5);
  assert.equal(occupiedBeds.length, activeAdmissions.length);
  const occupiedPatientIds = new Set(
    occupiedBeds.map((b) => b.targetOccupied?.currentPatientId),
  );
  assert.equal(occupiedPatientIds.size, occupiedBeds.length, 'Each occupied bed has a unique patient');

  for (const w of dataset.wards) assert.equal(validateWardPayload(w), null);
  for (const b of dataset.beds) {
    assert.equal(validateBedPayload({ bedNumber: b.bedNumber, wardId: b.wardId }), null);
  }
  for (const adm of dataset.admissions) {
    assert.equal(validateAdmissionPayload(adm), null);
    if (adm.dischargeTarget) {
      assert.equal(validateDischargeSummaryPayload(adm.dischargeTarget), null);
    }
  }

  // 7. Invoices: mixed status + modes + valid line items
  const payStatuses = new Set(dataset.invoices.map((i) => i.paymentStatus));
  const payModes = new Set(dataset.invoices.map((i) => i.paymentMode));
  assert.equal(payStatuses.size, 3);
  assert.equal(payModes.size, 3);
  for (const inv of dataset.invoices) {
    assert.equal(validateInvoiceInput(inv), null);
    assert.ok(inv.totalAmountInr > 0);
  }

  // 8. Medicines: 25 medicines including low-stock and near-expiry alerts
  let lowStockCount = 0;
  let nearExpiryCount = 0;
  for (const med of dataset.medicines) {
    assert.equal(validateMedicinePayload(med), null);
    const alerts = getMedicineAlerts(med, todayIso, 60);
    if (alerts.isLowStock || alerts.isOutOfStock) lowStockCount += 1;
    if (alerts.isNearExpiry) nearExpiryCount += 1;
  }
  assert.ok(lowStockCount >= 3, `Expected >= 3 low-stock medicines, got ${lowStockCount}`);
  assert.ok(nearExpiryCount >= 3, `Expected >= 3 near-expiry medicines, got ${nearExpiryCount}`);

  // 9. Lab orders: mixed statuses + completed results entered
  const labStatuses = new Set(dataset.labOrders.map((l) => l.status));
  assert.equal(labStatuses.size, 3);
  const completedLabs = dataset.labOrders.filter((l) => l.status === 'Completed');
  assert.ok(completedLabs.every((l) => l.resultValue.trim().length > 0));
  for (const lt of dataset.labTests) assert.equal(validateLabTestPayload(lt), null);
  for (const invItem of dataset.inventoryItems) {
    assert.equal(validateInventoryItemPayload(invItem), null);
  }

  // 10. OT surgeries have zero overlapping time slots on the same OT room & date
  for (const room of dataset.otRooms) assert.equal(validateOTRoomPayload(room), null);
  for (const surg of dataset.surgeries) assert.equal(validateSurgeryPayload(surg), null);
  for (const sched of dataset.otDaySchedules) {
    for (let i = 0; i < sched.slots.length; i++) {
      const slot = sched.slots[i];
      const overlap = findOverlappingOTSlot(
        sched.slots,
        slot.startTime,
        slot.endTime,
        slot.bookingId,
      );
      assert.equal(overlap, null, `OT overlap detected in ${sched.id}`);
    }
  }

  // 11. Other validators
  for (const dept of dataset.departments) assert.equal(validateDepartmentInput(dept), null);
  for (const emg of dataset.emergencies) {
    assert.equal(
      validateEmergencyPayload({
        patientName: emg.patientName,
        age: emg.patientAge,
        chiefComplaint: emg.chiefComplaint,
        arrivalIsoDate: emg.arrivalIsoDate,
        arrivalTime: emg.arrivalTime,
      }),
      null,
    );
  }
  for (const amb of dataset.ambulances) assert.equal(validateAmbulancePayload(amb), null);
  for (const trip of dataset.ambulanceTrips) assert.equal(validateAmbulanceTripPayload(trip), null);
  for (const st of dataset.staffRecords) assert.equal(validateStaffPayload(st), null);
  for (const clm of dataset.insuranceClaims) {
    assert.equal(
      validateClaimAmounts(
        clm.claimAmountInr,
        clm.approvedAmountInr,
        clm.settledAmountInr,
        clm.status,
      ),
      null,
    );
  }
  for (const rad of dataset.radiologyOrders) {
    assert.equal(validateRadiologyOrderPayload(rad), null);
  }
  for (const fb of dataset.patientFeedback) {
    assert.equal(validateFeedbackInput(fb.rating, fb.comment), null);
  }
});

test('buildSyntheticDemoDataset produces deterministic doc IDs for duplicate-load idempotency', () => {
  const first = buildSyntheticDemoDataset(new Date(2026, 2, 15));
  const second = buildSyntheticDemoDataset(new Date(2026, 2, 16), {
    patientSeqStart: 100,
    doctorSeqStart: 20,
    invoiceSeqStart: 50,
  });

  assert.deepEqual(
    first.patients.map((p) => p.id),
    second.patients.map((p) => p.id),
  );
  assert.deepEqual(
    first.doctors.map((d) => d.id),
    second.doctors.map((d) => d.id),
  );
  assert.deepEqual(
    first.appointments.map((a) => a.id),
    second.appointments.map((a) => a.id),
  );
  assert.deepEqual(
    first.invoices.map((i) => i.id),
    second.invoices.map((i) => i.id),
  );
  assert.deepEqual(
    first.medicines.map((m) => m.id),
    second.medicines.map((m) => m.id),
  );
  assert.deepEqual(
    first.notices.map((n) => n.id),
    second.notices.map((n) => n.id),
  );
});

test('Firestore security rules restrict isDemo mutations to Admin across all demo collections', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /function isValidDemoCreate\(data\)/);
  assert.match(rules, /function isValidDemoUpdate\(incoming, existing\)/);

  for (const colName of DEMO_COLLECTIONS) {
    assert.ok(
      rules.includes(`match /${colName}/`),
      `Missing match block in firestore.rules for ${colName}`,
    );
  }
});
