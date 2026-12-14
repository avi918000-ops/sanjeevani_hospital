import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AdmissionRecord,
  AppointmentRecord,
  AuditLogEntry,
  BedRecord,
  InvoiceRecord,
  LabOrderRecord,
  PatientRecord,
  PharmacySaleRecord,
} from '../types/hospital';
import {
  buildSafeFileSlug,
  computeAppointmentReportSummary,
  computeBedOccupancyReportSummary,
  computeLabTestsReportSummary,
  computePatientReportSummary,
  computePharmacySalesReportSummary,
  computePresetDateRange,
  computeRevenueReportSummary,
  filterAuditLogs,
  isIsoDateInRange,
  serializeFirestoreValueForBackup,
  validateDepartmentInput,
} from './phase6Helpers';

test('computes preset date ranges and filters ISO dates cleanly', () => {
  const ref = new Date(2026, 11, 13); // 13 Dec 2026
  assert.deepEqual(computePresetDateRange('today', ref), {
    fromIso: '2026-12-13',
    toIso: '2026-12-13',
  });
  assert.deepEqual(computePresetDateRange('thisMonth', ref), {
    fromIso: '2026-12-01',
    toIso: '2026-12-13',
  });
  assert.deepEqual(computePresetDateRange('last7', ref), {
    fromIso: '2026-12-07',
    toIso: '2026-12-13',
  });
  assert.equal(isIsoDateInRange('2026-12-10', '2026-12-07', '2026-12-13'), true);
  assert.equal(isIsoDateInRange('2026-12-01', '2026-12-07', '2026-12-13'), false);
  assert.equal(isIsoDateInRange('2026-01-01', '', ''), true);
});

test('aggregates patient, appointment, revenue, pharmacy, bed occupancy, and lab test analytics', () => {
  const patients = [
    {
      id: 'p1',
      uhid: 'NIM-2026-000001',
      patientCode: 'PAT-1',
      fullName: 'Aarav Sharma',
      age: 34,
      gender: 'Male',
      phone: '9876543210',
      address: 'Delhi',
      bloodGroup: 'O+',
      emergencyContact: '9999999999',
      allergies: '',
      registrationIsoDate: '2026-12-10',
      active: true,
      createdBy: 'u1',
    },
    {
      id: 'p2',
      uhid: 'NIM-2026-000002',
      patientCode: 'PAT-2',
      fullName: 'Meera Nair',
      age: 29,
      gender: 'Female',
      phone: '9876543211',
      address: 'Pune',
      bloodGroup: 'A+',
      emergencyContact: '9999999998',
      allergies: '',
      registrationIsoDate: '2026-11-20',
      active: false,
      createdBy: 'u1',
    },
  ] as PatientRecord[];

  const patSummary = computePatientReportSummary(patients, '2026-12-01', '2026-12-31');
  assert.equal(patSummary.totalAllTime, 2);
  assert.equal(patSummary.activeCount, 1);
  assert.equal(patSummary.registeredInRange, 1);

  const appts = [
    {
      id: 'a1',
      appointmentIsoDate: '2026-12-10',
      status: 'Completed',
      doctorName: 'Dr. Kavita Iyer',
    },
    {
      id: 'a2',
      appointmentIsoDate: '2026-12-11',
      status: 'Scheduled',
      doctorName: 'Dr. Kavita Iyer',
    },
  ] as AppointmentRecord[];
  const apptSummary = computeAppointmentReportSummary(appts, '2026-12-01', '2026-12-31');
  assert.equal(apptSummary.totalInRange, 2);
  assert.equal(apptSummary.completedCount, 1);
  assert.equal(apptSummary.scheduledCount, 1);

  const invoices = [
    {
      id: 'i1',
      invoiceIsoDate: '2026-12-10',
      totalAmountInr: 1500,
      paidAmount: 1000,
      balanceInr: 500,
      paymentStatus: 'Partial',
      paymentMode: 'UPI',
      lineItems: [{ id: '1', category: 'Consultation', description: 'OPD', quantity: 1, unitPriceInr: 1500, amountInr: 1500 }],
    },
  ] as InvoiceRecord[];
  const revSummary = computeRevenueReportSummary(invoices, '2026-12-01', '2026-12-31');
  assert.equal(revSummary.totalBilledInr, 1500);
  assert.equal(revSummary.totalCollectedInr, 1000);
  assert.equal(revSummary.outstandingInr, 500);

  const sales = [
    {
      id: 's1',
      saleIsoDate: '2026-12-10',
      totalAmountInr: 320,
      paymentMode: 'Cash',
      items: [{ medicineId: 'm1', medicineName: 'Paracetamol 650', batchNumber: 'B1', expiryIsoDate: '2027-01-01', quantity: 4, unitPriceInr: 80, lineTotalInr: 320 }],
    },
  ] as PharmacySaleRecord[];
  const pharmSummary = computePharmacySalesReportSummary(sales, '2026-12-01', '2026-12-31');
  assert.equal(pharmSummary.salesCount, 1);
  assert.equal(pharmSummary.totalSalesInr, 320);
  assert.equal(pharmSummary.totalUnitsSold, 4);

  const beds = [
    { id: 'b1', bedNumber: 'ICU-1', ward: 'ICU', status: 'Occupied', active: true },
    { id: 'b2', bedNumber: 'ICU-2', ward: 'ICU', status: 'Available', active: true },
    { id: 'b3', bedNumber: 'GEN-1', ward: 'General', status: 'Cleaning', active: true },
  ] as BedRecord[];
  const admissions = [
    { id: 'ad1', admissionIsoDate: '2026-12-08', dischargeIsoDate: '', status: 'Admitted' },
    { id: 'ad2', admissionIsoDate: '2026-12-01', dischargeIsoDate: '2026-12-09', status: 'Discharged' },
  ] as AdmissionRecord[];
  const bedSummary = computeBedOccupancyReportSummary(beds, admissions, '2026-12-01', '2026-12-31');
  assert.equal(bedSummary.totalBeds, 3);
  assert.equal(bedSummary.occupiedBeds, 1);
  assert.equal(bedSummary.occupancyPercent, 33.3);
  assert.equal(bedSummary.admissionsInRange, 2);
  assert.equal(bedSummary.dischargesInRange, 1);

  const labOrders = [
    { id: 'l1', orderIsoDate: '2026-12-11', testName: 'CBC', status: 'Completed', resultFlag: 'Normal', priceInr: 450 },
    { id: 'l2', orderIsoDate: '2026-12-12', testName: 'LFT', status: 'Ordered', resultFlag: 'Pending', priceInr: 800 },
  ] as LabOrderRecord[];
  const labSummary = computeLabTestsReportSummary(labOrders, '2026-12-01', '2026-12-31');
  assert.equal(labSummary.totalOrders, 2);
  assert.equal(labSummary.completedCount, 1);
  assert.equal(labSummary.totalValueInr, 1250);
});

test('filters audit logs by user, module, search text, and date range', () => {
  const logs: AuditLogEntry[] = [
    {
      id: '1',
      userId: 'u1',
      username: 'admin_hospital',
      action: 'INVOICE_CREATED',
      module: 'Billing',
      details: 'INV-2026-000001',
      timestamp: new Date(2026, 11, 10, 10, 0),
    },
    {
      id: '2',
      userId: 'u2',
      username: 'dr_kavita',
      action: 'LAB_ORDERED',
      module: 'Laboratory',
      details: 'CBC ordered',
      timestamp: new Date(2026, 11, 12, 14, 0),
    },
  ];

  assert.equal(
    filterAuditLogs(logs, { search: 'inv', username: 'ALL', module: 'ALL', fromIso: '', toIso: '' }).length,
    1,
  );
  assert.equal(
    filterAuditLogs(logs, { search: '', username: 'dr_kavita', module: 'Laboratory', fromIso: '2026-12-11', toIso: '2026-12-13' }).length,
    1,
  );
});

test('validates departments, serializes Firestore Timestamps for backup, and builds safe slugs', () => {
  assert.equal(
    validateDepartmentInput({
      code: 'CARD',
      name: 'Cardiology',
      headOfDepartment: 'Dr. Kavita',
      locationFloor: '2nd Floor',
      phoneExtension: '201',
      description: 'Heart care',
    }),
    null,
  );
  assert.ok(
    validateDepartmentInput({
      code: 'X',
      name: 'A',
      headOfDepartment: '',
      locationFloor: '',
      phoneExtension: '',
      description: '',
    }),
  );

  const fakeTimestamp = { toDate: () => new Date('2026-12-13T08:00:00.000Z') };
  const serialized = serializeFirestoreValueForBackup({
    name: 'Test',
    createdAt: fakeTimestamp,
    nested: [{ ts: fakeTimestamp }],
  }) as { name: string; createdAt: string; nested: Array<{ ts: string }> };

  assert.equal(serialized.createdAt, '2026-12-13T08:00:00.000Z');
  assert.equal(serialized.nested[0].ts, '2026-12-13T08:00:00.000Z');
  assert.equal(buildSafeFileSlug('City Care Hospital & Trauma Center!'), 'city-care-hospital-trauma-center');
});
