import test from 'node:test';
import assert from 'node:assert/strict';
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

test('computes invoice subtotal, discount, GST, total, paid, and balance accurately', () => {
  const paidCalc = computeInvoiceTotals({
    lineItems: [
      { category: 'Consultation', description: 'OPD Visit', quantity: 1, unitPriceInr: 800 },
      { category: 'Laboratory', description: 'CBC Panel', quantity: 2, unitPriceInr: 350 },
    ],
    discountInr: 100,
    gstPercent: 18,
    paymentStatus: 'Paid',
  });

  // Subtotal = 800 + 700 = 1500; taxable = 1400; GST 18% = 252; total = 1652
  assert.equal(paidCalc.subtotalInr, 1500);
  assert.equal(paidCalc.discountInr, 100);
  assert.equal(paidCalc.taxableAmountInr, 1400);
  assert.equal(paidCalc.gstAmountInr, 252);
  assert.equal(paidCalc.totalAmountInr, 1652);
  assert.equal(paidCalc.paidAmount, 1652);
  assert.equal(paidCalc.balanceInr, 0);
  assert.equal(paidCalc.paymentStatus, 'Paid');

  const partialCalc = computeInvoiceTotals({
    lineItems: [{ category: 'Bed', description: 'ICU Bed', quantity: 1, unitPriceInr: 5000 }],
    discountInr: 0,
    gstPercent: 5,
    paymentStatus: 'Partial',
    paidAmountInput: 2000,
  });
  assert.equal(partialCalc.totalAmountInr, 5250);
  assert.equal(partialCalc.paidAmount, 2000);
  assert.equal(partialCalc.balanceInr, 3250);
  assert.equal(partialCalc.paymentStatus, 'Partial');
});

test('formats deterministic Phase 3 sequence codes', () => {
  assert.equal(formatInvoiceNumber(7, 2026), 'INV-2026-000007');
  assert.equal(formatPharmacySaleNumber(12, 2026), 'PHM-2026-000012');
  assert.equal(formatInventoryItemCode(4), 'ITM-0004');
  assert.equal(formatLabOrderNumber(99, 2026), 'LAB-2026-000099');
});

test('summarizes revenue by day and month across payment modes', () => {
  const report = summarizeRevenueByDayAndMonth([
    {
      invoiceIsoDate: '2026-12-10',
      totalAmountInr: 1200,
      paidAmount: 1200,
      balanceInr: 0,
      paymentMode: 'UPI',
    },
    {
      invoiceIsoDate: '2026-12-10',
      totalAmountInr: 800,
      paidAmount: 500,
      balanceInr: 300,
      paymentMode: 'Cash',
    },
    {
      invoiceIsoDate: '2026-11-28',
      totalAmountInr: 2000,
      paidAmount: 2000,
      balanceInr: 0,
      paymentMode: 'Card',
    },
  ]);

  assert.equal(report.totalBilledInr, 4000);
  assert.equal(report.totalCollectedInr, 3700);
  assert.equal(report.totalPendingInr, 300);
  assert.equal(report.byDay.length, 2);
  assert.equal(report.byDay[0].periodKey, '2026-12-10');
  assert.equal(report.byDay[0].collectedInr, 1700);
  assert.equal(report.byDay[0].upiCollectedInr, 1200);
  assert.equal(report.byDay[0].cashCollectedInr, 500);
  assert.equal(report.byMonth.length, 2);
  assert.equal(report.byMonth[0].periodKey, '2026-12');
  assert.equal(report.byMonth[1].cardCollectedInr, 2000);
});

test('computes pharmacy low-stock, out-of-stock, near-expiry, and expired alerts accurately', () => {
  const expired = getMedicineAlerts(
    { stockQty: 40, reorderLevel: 10, expiryIsoDate: '2026-12-01' },
    '2026-12-12',
  );
  assert.equal(expired.isExpired, true);
  assert.equal(expired.isNearExpiry, false);

  const nearExpiryLow = getMedicineAlerts(
    { stockQty: 8, reorderLevel: 15, expiryIsoDate: '2027-01-15' },
    '2026-12-12',
  );
  assert.equal(nearExpiryLow.isExpired, false);
  assert.equal(nearExpiryLow.isNearExpiry, true);
  assert.equal(nearExpiryLow.isLowStock, true);

  const outOfStock = getMedicineAlerts(
    { stockQty: 0, reorderLevel: 10, expiryIsoDate: '2027-10-01' },
    '2026-12-12',
  );
  assert.equal(outOfStock.isOutOfStock, true);
  assert.equal(outOfStock.isLowStock, false);
});

test('validates invoice, medicine, inventory, and lab test payloads cleanly', () => {
  assert.equal(
    validateInvoiceInput({
      patientId: 'pat1',
      invoiceIsoDate: '2026-12-12',
      lineItems: [
        {
          id: '1',
          category: 'Consultation',
          description: 'Doctor Consultation',
          quantity: 1,
          unitPriceInr: 600,
          amountInr: 600,
        },
      ],
      discountInr: 0,
      gstPercent: 0,
      paymentStatus: 'Paid',
      paymentMode: 'UPI',
    }),
    null,
  );
  assert.ok(
    validateMedicinePayload({
      name: 'Paracetamol 500mg',
      genericName: 'Acetaminophen',
      batchNumber: '',
      expiryIsoDate: '2027-06-01',
      stockQty: 50,
      reorderLevel: 10,
      unitPriceInr: 12,
    }),
  );
  assert.equal(
    validateInventoryItemPayload({
      name: 'Sterile Nitrile Gloves',
      category: 'Consumables',
      unit: 'Box',
      stockQty: 25,
      reorderLevel: 5,
      unitCostInr: 420,
    }),
    null,
  );
  assert.equal(
    validateLabTestPayload({
      testCode: 'CBC',
      name: 'Complete Blood Count',
      category: 'Hematology',
      sampleType: 'Whole Blood',
      priceInr: 350,
      turnaroundHours: 4,
    }),
    null,
  );
});
