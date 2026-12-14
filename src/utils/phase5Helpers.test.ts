import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAverageRating,
  computeBloodGroupStockSummary,
  computeInclusiveDaysBetween,
  formatBloodUnitNumber,
  formatClaimNumber,
  formatRadiologyOrderNumber,
  formatStaffCode,
  getDefaultShiftTimings,
  isBloodUnitNearExpiry,
  validateBloodIssueEligibility,
  validateClaimAmounts,
  validateFeedbackInput,
  validateRadiologyOrderPayload,
  validateStaffPayload,
} from './phase5Helpers';

test('formats Phase 5 document and staff codes consistently', () => {
  assert.equal(formatStaffCode(1), 'STF-0001');
  assert.equal(formatStaffCode(42), 'STF-0042');
  assert.equal(formatClaimNumber(5, 2026), 'CLM-2026-000005');
  assert.equal(formatBloodUnitNumber(12, 2026), 'BLD-2026-000012');
  assert.equal(formatRadiologyOrderNumber(9, 2026), 'RAD-2026-000009');
});

test('computes inclusive leave days and shift timings accurately', () => {
  assert.equal(computeInclusiveDaysBetween('2026-05-10', '2026-05-10'), 1);
  assert.equal(computeInclusiveDaysBetween('2026-05-10', '2026-05-14'), 5);
  assert.equal(computeInclusiveDaysBetween('2026-05-14', '2026-05-10'), null);
  assert.deepEqual(getDefaultShiftTimings('Morning'), { startTime: '07:00', endTime: '15:00' });
  assert.deepEqual(getDefaultShiftTimings('Night'), { startTime: '23:00', endTime: '07:00' });
});

test('computes blood group stock summary, low-stock alerts, and issuance guards', () => {
  const today = '2026-06-10';
  const summary = computeBloodGroupStockSummary(
    [
      { bloodGroup: 'O+', status: 'Available', expiryIsoDate: '2026-06-25' },
      { bloodGroup: 'O+', status: 'Available', expiryIsoDate: '2026-06-14' }, // near expiry
      { bloodGroup: 'A+', status: 'Available', expiryIsoDate: '2026-06-05' }, // expired -> excluded
      { bloodGroup: 'B+', status: 'Issued', expiryIsoDate: '2026-06-30' }, // issued -> excluded
      { bloodGroup: 'AB-', status: 'Available', expiryIsoDate: '2026-07-01' }, // 1 unit (< 2 -> low stock)
    ],
    today,
    2,
  );

  assert.equal(summary.totalAvailable, 3);
  const oPos = summary.groups.find((g) => g.bloodGroup === 'O+');
  assert.equal(oPos?.availableCount, 2);
  assert.equal(oPos?.nearExpiryCount, 1);
  assert.equal(oPos?.isLowStock, false);

  const abNeg = summary.groups.find((g) => g.bloodGroup === 'AB-');
  assert.equal(abNeg?.availableCount, 1);
  assert.equal(abNeg?.isLowStock, true);
  assert.ok(summary.lowStockGroups.includes('AB-'));
  assert.ok(!summary.lowStockGroups.includes('O+'));

  assert.equal(isBloodUnitNearExpiry('2026-06-14', today, 7), true);
  assert.equal(isBloodUnitNearExpiry('2026-06-05', today, 7), false);

  assert.equal(
    validateBloodIssueEligibility(
      { status: 'Available', expiryIsoDate: '2026-06-20', unitNumber: 'BLD-2026-000001' },
      today,
    ),
    null,
  );
  assert.ok(
    validateBloodIssueEligibility(
      { status: 'Issued', expiryIsoDate: '2026-06-20', unitNumber: 'BLD-2026-000001' },
      today,
    )?.includes('Issued'),
  );
  assert.ok(
    validateBloodIssueEligibility(
      { status: 'Available', expiryIsoDate: '2026-06-01', unitNumber: 'BLD-2026-000002' },
      today,
    )?.includes('expired'),
  );
});

test('validates insurance claim amounts and statuses', () => {
  assert.equal(validateClaimAmounts(50000, 45000, 45000, 'Settled'), null);
  assert.ok(validateClaimAmounts(50000, 60000, 0, 'Approved')?.includes('exceed'));
  assert.ok(validateClaimAmounts(50000, 0, 0, 'Settled')?.includes('greater than 0'));
  assert.ok(validateClaimAmounts(50000, 1000, 0, 'Rejected')?.includes('Rejected'));
});

test('validates staff, radiology, and patient feedback payloads and computes average rating', () => {
  assert.equal(
    validateStaffPayload({
      fullName: 'Anita Sharma',
      department: 'Nursing',
      designation: 'Senior Staff Nurse',
      phone: '+91 90000 11111',
      joiningIsoDate: '2026-01-15',
      monthlySalaryInr: 42000,
    }),
    null,
  );
  assert.ok(
    validateStaffPayload({
      fullName: 'A',
      department: 'Nursing',
      designation: 'Nurse',
      phone: '9999999999',
      joiningIsoDate: '2026-01-15',
      monthlySalaryInr: 42000,
    }),
  );

  assert.equal(
    validateRadiologyOrderPayload({
      patientId: 'pat_1',
      studyName: 'Chest X-Ray PA View',
      orderIsoDate: '2026-06-10',
      priceInr: 650,
    }),
    null,
  );

  assert.equal(validateFeedbackInput(5, 'Prompt care and clean ward.'), null);
  assert.ok(validateFeedbackInput(6, 'Invalid rating'));
  assert.ok(validateFeedbackInput(0, 'Invalid rating'));

  assert.deepEqual(computeAverageRating([]), { average: 0, count: 0 });
  assert.deepEqual(computeAverageRating([5, 4, 4, 5]), { average: 4.5, count: 4 });
});
