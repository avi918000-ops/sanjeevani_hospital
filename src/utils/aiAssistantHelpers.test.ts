import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPPORTED_LANGUAGES } from '../i18n/languages';
import type {
  AppointmentRecord,
  InventoryItemRecord,
  InvoiceRecord,
  MedicineRecord,
  PatientRecord,
} from '../types/hospital';
import {
  buildCompactOperationalContext,
  buildMinimalPatientMatches,
  extractPatientSearchIntent,
  getAiAssistantPermissions,
  getSpeechRecognitionConfig,
} from './aiAssistantHelpers';

test('maps all 20 languages to BCP-47 speech codes and marks unsupported scripts', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 20);
  for (const lang of SUPPORTED_LANGUAGES) {
    const cfg = getSpeechRecognitionConfig(lang.code);
    assert.ok(cfg.bcp47.length >= 4);
  }
  assert.equal(getSpeechRecognitionConfig('en').bcp47, 'en-IN');
  assert.equal(getSpeechRecognitionConfig('hi').bcp47, 'hi-IN');
  assert.equal(getSpeechRecognitionConfig('bn').bcp47, 'bn-IN');
  assert.equal(getSpeechRecognitionConfig('mr').bcp47, 'mr-IN');
  assert.equal(getSpeechRecognitionConfig('ta').bcp47, 'ta-IN');
  assert.equal(getSpeechRecognitionConfig('te').bcp47, 'te-IN');
  assert.equal(getSpeechRecognitionConfig('sa').languageSupported, false);
});

test('enforces strict role permissions across all 6 staff roles', () => {
  const admin = getAiAssistantPermissions('Admin');
  assert.equal(admin.appointmentsScope, 'all');
  assert.equal(admin.canViewRevenue, true);
  assert.equal(admin.canSearchPatients, true);
  assert.equal(admin.canViewInventory, true);

  const doctor = getAiAssistantPermissions('Doctor');
  assert.equal(doctor.appointmentsScope, 'own');
  assert.equal(doctor.canViewRevenue, false);
  assert.equal(doctor.canViewPharmacySales, false);
  assert.equal(doctor.canViewPharmacyAlerts, true);
  assert.equal(doctor.canSearchPatients, true);

  const pharmacist = getAiAssistantPermissions('Pharmacist');
  assert.equal(pharmacist.appointmentsScope, 'none');
  assert.equal(pharmacist.canViewRevenue, false);
  assert.equal(pharmacist.canViewPharmacyAlerts, true);
  assert.equal(pharmacist.canViewInventory, true);
  assert.equal(pharmacist.canSearchPatients, false);

  const accountant = getAiAssistantPermissions('Accountant');
  assert.equal(accountant.canViewRevenue, true);
  assert.equal(accountant.canSearchPatients, false);
  assert.equal(accountant.appointmentsScope, 'none');

  const labTech = getAiAssistantPermissions('Lab Technician');
  assert.equal(labTech.canViewLabOrders, true);
  assert.equal(labTech.canViewInventory, true);
  assert.equal(labTech.canSearchPatients, false);
});

test('detects patient search intent and minimizes patient PII fields sent to Gemini', () => {
  const uhidIntent = extractPatientSearchIntent('Check details for NIM-2026-000001');
  assert.equal(uhidIntent.isPatientSearch, true);
  assert.equal(uhidIntent.searchQuery, 'NIM-2026-000001');

  const nameIntent = extractPatientSearchIntent('Search patient Aarav Sharma');
  assert.equal(nameIntent.isPatientSearch, true);
  assert.equal(nameIntent.searchQuery, 'Aarav Sharma');

  const nonPatientIntent = extractPatientSearchIntent('Show low stock pharmacy alerts');
  assert.equal(nonPatientIntent.isPatientSearch, false);

  const samplePatients: PatientRecord[] = [
    {
      id: 'p1',
      uhid: 'NIM-2026-000001',
      patientCode: 'NIM-2026-000001',
      fullName: 'Aarav Sharma',
      age: 34,
      gender: 'Male',
      phone: '9876543210',
      address: '42 MG Road, Sensitive Address Line',
      bloodGroup: 'O+',
      emergencyContact: '9999988888',
      allergies: 'Penicillin',
      registrationIsoDate: '2026-12-01',
      active: true,
      createdBy: 'u1',
    },
  ];

  const projected = buildMinimalPatientMatches(samplePatients, 'Aarav');
  assert.equal(projected.length, 1);
  assert.equal(projected[0].uhid, 'NIM-2026-000001');
  assert.equal(projected[0].bloodGroup, 'O+');
  assert.equal('phone' in projected[0], false);
  assert.equal('address' in projected[0], false);
  assert.equal('emergencyContact' in projected[0], false);
});

test('builds compact role-scoped context without unauthorized collections', () => {
  const perms = getAiAssistantPermissions('Pharmacist');
  const meds: MedicineRecord[] = [
    {
      id: 'm1',
      name: 'Paracetamol 500mg',
      genericName: 'Paracetamol',
      batchNumber: 'B1',
      expiryIsoDate: '2026-12-20',
      stockQty: 4,
      reorderLevel: 10,
      unitPriceInr: 15,
      manufacturer: 'Demo',
      active: true,
      createdBy: 'u1',
    },
  ];
  const inv: InventoryItemRecord[] = [
    {
      id: 'i1',
      itemCode: 'INV-0001',
      name: 'N95 Masks',
      category: 'Consumables',
      unit: 'Box',
      stockQty: 3,
      reorderLevel: 10,
      unitCostInr: 250,
      location: 'Store A',
      supplierName: 'MedSupply',
      active: true,
      createdBy: 'u1',
    },
  ];
  const invoices: InvoiceRecord[] = [
    {
      id: 'inv1',
      invoiceNumber: 'INV-2026-0001',
      invoiceIsoDate: '2026-12-13',
      patientId: 'p1',
      patientUhid: 'NIM-2026-000001',
      patientName: 'Aarav',
      patientPhone: '9999999999',
      lineItems: [],
      subtotalInr: 500,
      discountInr: 0,
      taxableAmountInr: 500,
      gstPercent: 0,
      gstAmountInr: 0,
      totalAmountInr: 500,
      amount: 500,
      paidAmount: 500,
      balanceInr: 0,
      paymentStatus: 'Paid',
      paymentMode: 'UPI',
      notes: '',
      createdBy: 'u1',
      createdByUsername: 'cashier1',
    },
  ];
  const appts: AppointmentRecord[] = [];

  const ctx = buildCompactOperationalContext({
    role: 'Pharmacist',
    todayIso: '2026-12-13',
    permissions: perms,
    appointments: appts,
    invoices,
    medicines: meds,
    inventoryItems: inv,
    patientSearchAttempted: true,
    patientSearchQuery: 'Aarav',
    patientMatches: [],
  });

  assert.deepEqual(ctx.revenueSummary, { permitted: false });
  assert.deepEqual(ctx.appointmentsSummary, { permitted: false });
  assert.equal((ctx.pharmacyAlerts as { lowStockCount: number }).lowStockCount, 1);
  assert.equal((ctx.inventoryAnalysis as { lowStockCount: number }).lowStockCount, 1);
  assert.equal((ctx.patientSearch as { permitted: boolean }).permitted, false);
});
