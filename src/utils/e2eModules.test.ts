import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeBranding } from '../config/branding';
import { HOSPITAL_MODULES } from '../config/modules';
import {
  buildCompactOperationalContext,
  buildMinimalPatientMatches,
  extractPatientSearchIntent,
  getAiAssistantPermissions,
  getSpeechRecognitionConfig,
} from './aiAssistantHelpers';
import {
  buildSlotLockKey,
  formatAppointmentNumber,
  formatDoctorCode,
  formatUhid,
  generateTimeSlotsForDoctorOnDate,
  isSlotDoubleBooked,
  SYNTHETIC_DEMO_DOCTORS,
  SYNTHETIC_DEMO_PATIENTS,
  validateDoctorPayload,
  validatePatientPayload,
} from './clinicalHelpers';
import { formatDateDDMMYYYY, formatINR } from './formatters';
import {
  isNoticeNew,
  sanitizeExternalUrl,
} from './mediaHelpers';
import {
  computeInvoiceTotals,
  formatInventoryItemCode,
  formatInvoiceNumber,
  formatLabOrderNumber,
  formatPharmacySaleNumber,
  getMedicineAlerts,
  summarizeRevenueByDayAndMonth,
  validateInventoryItemPayload,
  validateInvoiceInput,
  validateLabTestPayload,
  validateMedicinePayload,
} from './phase3Helpers';
import {
  canAssignBedToPatient,
  computeEndTimeHHMM,
  findOverlappingOTSlot,
  formatAdmissionNumber,
  formatAmbulanceTripNumber,
  formatEmergencyNumber,
  formatSurgeryNumber,
  sortEmergencyQueue,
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
  computeAverageRating,
  computeBloodGroupStockSummary,
  computeInclusiveDaysBetween,
  formatBloodUnitNumber,
  formatClaimNumber,
  formatRadiologyOrderNumber,
  formatStaffCode,
  getDefaultShiftTimings,
  validateBloodIssueEligibility,
  validateClaimAmounts,
  validateFeedbackInput,
  validateRadiologyOrderPayload,
  validateStaffPayload,
} from './phase5Helpers';
import {
  buildSafeFileSlug,
  computePatientReportSummary,
  computePresetDateRange,
  filterAuditLogs,
  serializeFirestoreValueForBackup,
  validateDepartmentInput,
} from './phase6Helpers';
import {
  canAccessModule,
  getDashboardPermissionsForRole,
  getReportPermissionsForRole,
} from './rbac';

function extractRuleBlock(rulesText: string, matchPattern: string): string {
  const idx = rulesText.indexOf(matchPattern);
  assert.ok(idx >= 0, `Missing Firestore match block: ${matchPattern}`);
  const afterHeader = rulesText.slice(idx + matchPattern.length);
  const openBrace = afterHeader.indexOf('{');
  assert.ok(openBrace >= 0);
  let depth = 0;
  for (let i = openBrace; i < afterHeader.length; i++) {
    if (afterHeader[i] === '{') depth += 1;
    else if (afterHeader[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return `${matchPattern}${afterHeader.slice(0, i + 1)}`;
      }
    }
  }
  throw new Error(`Unclosed brace in ${matchPattern}`);
}

test('Firestore rules enforce zero public access except read-only branding & notices and strict role scoping', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);

  const openReads = [...rules.matchAll(/allow\s+(?:read|get|list)\s*:\s*if\s+true/g)];
  assert.equal(openReads.length, 2, 'Only settings/branding get and notices read may be public');

  const brandingBlock = extractRuleBlock(rules, 'match /settings/branding');
  assert.match(brandingBlock, /allow get: if true;/);
  assert.match(brandingBlock, /allow list, delete: if false;/);
  assert.match(brandingBlock, /hasRole\(\['Admin'\]\)/);

  const noticesBlock = extractRuleBlock(rules, 'match /notices/{noticeId}');
  assert.match(noticesBlock, /allow read: if true;/);
  assert.match(noticesBlock, /hasRole\(\['Admin'\]\)/);

  const setupBlock = extractRuleBlock(rules, 'match /system/setup');
  assert.match(setupBlock, /allow get: if request\.auth != null;/);
  assert.doesNotMatch(setupBlock, /if true/);

  const wardsBlock = extractRuleBlock(rules, 'match /wards/{wardId}');
  assert.match(wardsBlock, /allow read: if hasRole\(\['Admin', 'Doctor', 'Receptionist'\]\);/);

  const bedsBlock = extractRuleBlock(rules, 'match /beds/{bedId}');
  assert.match(bedsBlock, /allow read: if hasRole\(\['Admin', 'Doctor', 'Receptionist'\]\);/);

  const ambulancesBlock = extractRuleBlock(rules, 'match /ambulances/{ambulanceId}');
  assert.match(ambulancesBlock, /allow read: if hasRole\(\['Admin', 'Receptionist'\]\);/);

  const tripsBlock = extractRuleBlock(rules, 'match /ambulanceTrips/{tripId}');
  assert.match(tripsBlock, /allow read: if hasRole\(\['Admin', 'Receptionist'\]\);/);

  const feedbackBlock = extractRuleBlock(rules, 'match /patientFeedback/{feedbackId}');
  assert.match(feedbackBlock, /allow read: if hasRole\(\['Admin', 'Doctor', 'Receptionist'\]\);/);

  const auditBlock = extractRuleBlock(rules, 'match /auditLogs/{logId}');
  assert.match(auditBlock, /allow get, list: if hasRole\(\['Admin'\]\);/);
  assert.match(auditBlock, /allow update, delete: if false;/);
});

test('Frontend source files contain zero hardcoded secrets, Gemini keys, or placeholder undefined handlers', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const walk = (dir: string): string[] => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...walk(full));
      } else if (/\.(ts|tsx|css|html)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
        files.push(full);
      }
    }
    return files;
  };

  for (const filePath of walk(srcRoot)) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.doesNotMatch(content, /GEMINI_API_KEY/, `Unexpected GEMINI_API_KEY ref in ${filePath}`);
    assert.doesNotMatch(content, /-----BEGIN PRIVATE KEY-----/, `Private key in ${filePath}`);
    assert.doesNotMatch(content, /onClick:\s*\(\)\s*=>\s*undefined/, `Dead handler in ${filePath}`);
  }
});

test('End-to-end synthetic workflow verification across Phases 1 to 7 modules', () => {
  // Phase 1B: Branding & Public Notices
  const branding = normalizeBranding({ hospitalName: 'Synthetic Medical Institute' });
  assert.ok(branding.enabledLanguages.includes('en'));
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('https://hospital.example.org/notice'), 'https://hospital.example.org/notice');
  assert.equal(isNoticeNew('2026-04-10', new Date('2026-04-12T10:00:00Z')), true);

  // Phase 2: Synthetic Patients (10), Doctors (4), Appointments & Double-Booking Guard
  assert.equal(SYNTHETIC_DEMO_PATIENTS.length, 10);
  assert.equal(SYNTHETIC_DEMO_DOCTORS.length, 4);
  const samplePatient = SYNTHETIC_DEMO_PATIENTS[0];
  assert.equal(
    validatePatientPayload({
      fullName: samplePatient.fullName,
      age: samplePatient.age,
      gender: samplePatient.gender,
      phone: samplePatient.phone,
      address: samplePatient.address,
      bloodGroup: samplePatient.bloodGroup,
      emergencyContact: samplePatient.emergencyContact,
      allergies: samplePatient.allergies,
      registrationIsoDate: samplePatient.registrationIsoDate,
    }),
    null,
  );
  assert.equal(formatUhid(samplePatient.seq, 2026), 'NIM-2026-000001');

  const sampleDoctor = SYNTHETIC_DEMO_DOCTORS[0];
  assert.equal(validateDoctorPayload(sampleDoctor), null);
  assert.equal(formatDoctorCode(1), 'DOC-001');
  const slots = generateTimeSlotsForDoctorOnDate(sampleDoctor, '2026-04-13', new Set(['09:00']));
  assert.ok(slots.some((s) => s.time === '09:00' && s.isBooked));
  assert.ok(slots.some((s) => s.time === '09:30' && !s.isBooked));
  assert.equal(
    isSlotDoubleBooked(
      [{ id: 'a1', doctorId: 'doc_1', appointmentIsoDate: '2026-04-13', timeSlot: '09:30', status: 'Scheduled' }],
      { doctorId: 'doc_1', appointmentIsoDate: '2026-04-13', timeSlot: '09:30' },
    ),
    true,
  );
  assert.match(formatAppointmentNumber('2026-04-13', 'ab12'), /^APT-20260413-AB12$/);
  assert.equal(buildSlotLockKey('doc_1', '2026-04-13', '09:30'), 'doc_1_2026-04-13_09-30');

  // Phase 3: Billing, Pharmacy, Inventory, Laboratory
  const totals = computeInvoiceTotals({
    lineItems: [
      { category: 'Consultation', description: 'Cardiology OPD', quantity: 1, unitPriceInr: 1000 },
      { category: 'Laboratory', description: 'CBC Panel', quantity: 1, unitPriceInr: 500 },
    ],
    discountInr: 100,
    gstPercent: 5,
    paymentStatus: 'Partial',
    paidAmountInput: 1000,
  });
  assert.equal(totals.totalAmountInr, 1470);
  assert.equal(totals.balanceInr, 470);
  assert.equal(
    validateInvoiceInput({
      patientId: 'pat_1',
      invoiceIsoDate: '2026-04-13',
      lineItems: totals.lineItems,
      discountInr: totals.discountInr,
      gstPercent: totals.gstPercent,
      paymentStatus: totals.paymentStatus,
      paymentMode: 'UPI',
    }),
    null,
  );
  const rev = summarizeRevenueByDayAndMonth([
    {
      invoiceIsoDate: '2026-04-13',
      totalAmountInr: 1470,
      paidAmount: 1000,
      balanceInr: 470,
      paymentMode: 'UPI',
    },
  ]);
  assert.equal(rev.totalCollectedInr, 1000);
  assert.equal(formatInvoiceNumber(5, 2026), 'INV-2026-000005');
  assert.equal(formatPharmacySaleNumber(2, 2026), 'PHM-2026-000002');
  assert.equal(formatInventoryItemCode(9), 'ITM-0009');
  assert.equal(formatLabOrderNumber(12, 2026), 'LAB-2026-000012');

  assert.equal(
    validateMedicinePayload({
      name: 'Paracetamol 500mg',
      genericName: 'Acetaminophen',
      batchNumber: 'B2601',
      expiryIsoDate: '2026-05-01',
      stockQty: 5,
      reorderLevel: 10,
      unitPriceInr: 12,
    }),
    null,
  );
  const alerts = getMedicineAlerts({ stockQty: 5, reorderLevel: 10, expiryIsoDate: '2026-05-01' }, '2026-04-13');
  assert.equal(alerts.isLowStock, true);
  assert.equal(alerts.isNearExpiry, true);
  assert.equal(
    validateInventoryItemPayload({
      name: 'Nitrile Gloves',
      category: 'Consumables',
      unit: 'Box',
      stockQty: 20,
      reorderLevel: 5,
      unitCostInr: 350,
    }),
    null,
  );
  assert.equal(
    validateLabTestPayload({
      testCode: 'CBC',
      name: 'Complete Blood Count',
      category: 'Hematology',
      sampleType: 'Whole Blood',
      priceInr: 450,
      turnaroundHours: 4,
    }),
    null,
  );

  // Phase 4: Wards/Beds, Admissions/Discharge, Emergency, OT, Ambulance
  assert.equal(validateWardPayload({ wardCode: 'ICU-1', name: 'Intensive Care', wardType: 'ICU', dailyChargeInr: 6500 }), null);
  assert.equal(validateBedPayload({ bedNumber: 'ICU-01', wardId: 'ward_1' }), null);
  assert.equal(
    canAssignBedToPatient({ status: 'Occupied', active: true, currentPatientId: 'pat_1', currentAdmissionId: 'adm_1' }).ok,
    false,
  );
  assert.equal(
    canAssignBedToPatient({ status: 'Available', active: true, currentPatientId: '', currentAdmissionId: '' }).ok,
    true,
  );
  assert.equal(
    validateAdmissionPayload({
      patientId: 'pat_1',
      doctorId: 'doc_1',
      bedId: 'bed_1',
      admissionIsoDate: '2026-04-13',
      admissionReason: 'Acute observation',
    }),
    null,
  );
  assert.equal(
    validateDischargeSummaryPayload({
      dischargeIsoDate: '2026-04-15',
      dischargeCondition: 'Stable',
      clinicalSummary: 'Patient recovered well and is discharged in stable condition.',
    }),
    null,
  );
  assert.equal(
    validateEmergencyPayload({
      patientName: 'Rohan Test (Demo)',
      age: 34,
      chiefComplaint: 'High fever',
      arrivalIsoDate: '2026-04-13',
      arrivalTime: '10:15',
    }),
    null,
  );
  const sortedEmg = sortEmergencyQueue([
    {
      id: 'e1',
      emergencyNumber: 'EMG-1',
      arrivalIsoDate: '2026-04-13',
      arrivalTime: '09:00',
      patientId: '',
      patientUhid: '',
      patientName: 'Low',
      patientAge: 25,
      patientGender: 'Male',
      patientPhone: '',
      triageLevel: 'Green',
      chiefComplaint: 'Sprain',
      vitalsSummary: '',
      assignedDoctorName: '',
      status: 'Waiting',
      notes: '',
      createdBy: 'u1',
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'e2',
      emergencyNumber: 'EMG-2',
      arrivalIsoDate: '2026-04-13',
      arrivalTime: '09:10',
      patientId: '',
      patientUhid: '',
      patientName: 'Crit',
      patientAge: 52,
      patientGender: 'Female',
      patientPhone: '',
      triageLevel: 'Red',
      chiefComplaint: 'Chest pain',
      vitalsSummary: '',
      assignedDoctorName: '',
      status: 'Waiting',
      notes: '',
      createdBy: 'u1',
      createdAt: null,
      updatedAt: null,
    },
  ]);
  assert.equal(sortedEmg[0].triageLevel, 'Red');

  assert.equal(validateOTRoomPayload({ roomCode: 'OT-1', name: 'Modular OT 1', otType: 'General Surgery' }), null);
  assert.equal(
    validateSurgeryPayload({
      patientId: 'pat_1',
      surgeonId: 'doc_1',
      otRoomId: 'ot_1',
      procedureName: 'Laparoscopic Cholecystectomy',
      scheduledIsoDate: '2026-04-13',
      startTime: '10:00',
      durationMinutes: 90,
    }),
    null,
  );
  assert.equal(computeEndTimeHHMM('10:00', 90), '11:30');
  const overlap = findOverlappingOTSlot(
    [{ bookingId: 'b1', bookingNumber: 'OT-1', startTime: '10:00', endTime: '11:30', status: 'Scheduled' }],
    '11:00',
    '12:00',
  );
  assert.ok(overlap);
  assert.equal(validateAmbulancePayload({ vehicleNumber: 'MH-12-AB-1001', vehicleType: 'ALS', driverName: 'Ramesh Demo', driverPhone: '9876543210' }), null);
  assert.equal(
    validateAmbulanceTripPayload({
      ambulanceId: 'amb_1',
      patientName: 'Synthetic Caller',
      pickupLocation: 'Sector 4',
      dropLocation: 'Emergency Bay',
      tripIsoDate: '2026-04-13',
      distanceKm: 8,
      fareInr: 1200,
    }),
    null,
  );
  assert.equal(formatAdmissionNumber(1, 2026), 'IPD-2026-000001');
  assert.equal(formatEmergencyNumber(1, 2026), 'EMG-2026-000001');
  assert.equal(formatSurgeryNumber(1, 2026), 'OT-2026-000001');
  assert.equal(formatAmbulanceTripNumber(1, 2026), 'AMB-2026-000001');

  // Phase 5: Staff/HR, Insurance/TPA, Blood Bank, Radiology, Patient Feedback
  assert.equal(formatStaffCode(3), 'STF-0003');
  assert.equal(formatClaimNumber(4, 2026), 'CLM-2026-000004');
  assert.equal(formatBloodUnitNumber(7, 2026), 'BLD-2026-000007');
  assert.equal(formatRadiologyOrderNumber(8, 2026), 'RAD-2026-000008');
  assert.deepEqual(getDefaultShiftTimings('Morning'), { startTime: '07:00', endTime: '15:00' });
  assert.equal(computeInclusiveDaysBetween('2026-04-10', '2026-04-12'), 3);
  assert.equal(
    validateStaffPayload({
      fullName: 'Nurse Priya Demo',
      department: 'Nursing',
      designation: 'Senior Staff Nurse',
      phone: '9876500011',
      joiningIsoDate: '2026-01-10',
      monthlySalaryInr: 42000,
    }),
    null,
  );
  assert.equal(validateClaimAmounts(50000, 40000, 40000, 'Settled'), null);
  assert.ok(validateBloodIssueEligibility({ status: 'Issued', expiryIsoDate: '2026-05-01', unitNumber: 'BLD-1' }, '2026-04-13'));
  const bloodSummary = computeBloodGroupStockSummary(
    [{ bloodGroup: 'O+', status: 'Available', expiryIsoDate: '2026-05-10' }],
    '2026-04-13',
  );
  assert.equal(bloodSummary.totalAvailable, 1);
  assert.equal(
    validateRadiologyOrderPayload({
      patientId: 'pat_1',
      studyName: 'Chest X-Ray PA',
      orderIsoDate: '2026-04-13',
      priceInr: 650,
    }),
    null,
  );
  assert.equal(validateFeedbackInput(5, 'Prompt clinical service'), null);
  assert.deepEqual(computeAverageRating([5, 4]), { average: 4.5, count: 2 });

  // Phase 6: Reports, Departments, Audit Filters, Backup Serialization
  const range = computePresetDateRange('last7', new Date(2026, 3, 13));
  assert.equal(range.toIso, '2026-04-13');
  const patReport = computePatientReportSummary(
    [
      {
        id: 'p1',
        uhid: 'NIM-2026-000001',
        patientCode: 'NIM-2026-000001',
        fullName: 'Synthetic One',
        age: 30,
        gender: 'Female',
        phone: '9876543210',
        address: 'Pune',
        bloodGroup: 'O+',
        emergencyContact: '9876543211',
        allergies: 'None',
        registrationIsoDate: '2026-04-13',
        active: true,
        createdBy: 'u1',
        createdAt: null,
        updatedAt: null,
      },
    ],
    '2026-04-01',
    '2026-04-30',
  );
  assert.equal(patReport.registeredInRange, 1);
  assert.equal(
    validateDepartmentInput({
      code: 'CARD',
      name: 'Cardiology',
      headOfDepartment: 'Dr. Kulkarni',
      locationFloor: '2nd Floor',
      phoneExtension: '204',
      description: 'Cardiac care unit',
    }),
    null,
  );
  const filteredLogs = filterAuditLogs(
    [{ id: 'l1', userId: 'u1', username: 'admin_chief', action: 'PATIENT_CREATED', module: 'Patients', details: 'NIM-2026-000001', timestamp: '2026-04-13T10:00:00Z' }],
    { search: 'NIM-2026', username: 'ALL', module: 'Patients', fromIso: '', toIso: '' },
  );
  assert.equal(filteredLogs.length, 1);
  assert.equal(serializeFirestoreValueForBackup({ toDate: () => new Date('2026-04-13T00:00:00.000Z') }), '2026-04-13T00:00:00.000Z');
  assert.equal(buildSafeFileSlug('NIMACT HOSPITAL MANAGEMENT PRO MAX'), 'nimact-hospital-management-pro-max');

  // Phase 7: YOUR SOUL AI Role Guardrails, PII Minimization, Speech Map & Formatting
  const pharmAi = getAiAssistantPermissions('Pharmacist');
  assert.equal(pharmAi.canSearchPatients, false);
  assert.equal(pharmAi.canViewRevenue, false);
  assert.equal(pharmAi.canViewPharmacyAlerts, true);
  const intent = extractPatientSearchIntent('Lookup patient NIM-2026-000001');
  assert.equal(intent.isPatientSearch, true);
  const matches = buildMinimalPatientMatches(
    [
      {
        id: 'p1',
        uhid: 'NIM-2026-000001',
        patientCode: 'NIM-2026-000001',
        fullName: 'Synthetic One',
        age: 30,
        gender: 'Female',
        phone: '9999999999',
        address: 'Private Street 42',
        bloodGroup: 'O+',
        emergencyContact: '9888888888',
        allergies: 'Penicillin',
        registrationIsoDate: '2026-04-13',
        active: true,
        createdBy: 'u1',
        createdAt: null,
        updatedAt: null,
      },
    ],
    intent.searchQuery,
  );
  assert.equal(matches.length, 1);
  assert.equal('phone' in matches[0], false, 'Phone must not be sent to Gemini');
  assert.equal('address' in matches[0], false, 'Address must not be sent to Gemini');
  const compactCtx = buildCompactOperationalContext({
    role: 'Pharmacist',
    permissions: pharmAi,
    patientSearchAttempted: true,
    patientSearchQuery: 'NIM-2026-000001',
    patientMatches: matches,
  });
  assert.equal((compactCtx.patientSearch as { permitted: boolean }).permitted, false);
  assert.equal(getSpeechRecognitionConfig('hi').bcp47, 'hi-IN');
  assert.equal(getSpeechRecognitionConfig('or').languageSupported, false);

  // Global Formatters & RBAC Matrix Sanity
  assert.equal(formatDateDDMMYYYY('2026-04-13'), '13/04/2026');
  assert.match(formatINR(125000), /1,25,000/);
  assert.equal(HOSPITAL_MODULES.length, 22);
  assert.equal(canAccessModule('Pharmacist', 'billing'), false);
  assert.equal(canAccessModule('Accountant', 'billing'), true);
  assert.equal(getDashboardPermissionsForRole('Pharmacist').canReadBeds, false);
  assert.equal(getReportPermissionsForRole('Doctor').appointmentsScope, 'own');
});
