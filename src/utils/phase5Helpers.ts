import {
  ALL_BLOOD_BANK_GROUPS,
  type BloodBankGroup,
  type BloodUnitRecord,
  type ClaimStatus,
  type StaffShiftName,
} from '../types/hospital';

export const DEFAULT_BLOOD_LOW_STOCK_THRESHOLD = 2;

export function formatStaffCode(seq: number): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `STF-${String(safeSeq).padStart(4, '0')}`;
}

export function formatClaimNumber(seq: number, year = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `CLM-${year}-${String(safeSeq).padStart(6, '0')}`;
}

export function formatBloodUnitNumber(seq: number, year = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `BLD-${year}-${String(safeSeq).padStart(6, '0')}`;
}

export function formatRadiologyOrderNumber(seq: number, year = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `RAD-${year}-${String(safeSeq).padStart(6, '0')}`;
}

export function getDefaultShiftTimings(shiftName: StaffShiftName): {
  startTime: string;
  endTime: string;
} {
  switch (shiftName) {
    case 'Morning':
      return { startTime: '07:00', endTime: '15:00' };
    case 'Evening':
      return { startTime: '15:00', endTime: '23:00' };
    case 'Night':
      return { startTime: '23:00', endTime: '07:00' };
    case 'General':
      return { startTime: '09:00', endTime: '17:00' };
  }
}

export function computeInclusiveDaysBetween(
  fromIsoDate: string,
  toIsoDate: string,
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIsoDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toIsoDate)) {
    return null;
  }
  const [fy, fm, fd] = fromIsoDate.split('-').map(Number);
  const [ty, tm, td] = toIsoDate.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  if (toUtc < fromUtc) return null;
  const diffDays = Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
  return diffDays + 1;
}

export function isBloodUnitExpired(expiryIsoDate: string, todayIsoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryIsoDate)) return false;
  return expiryIsoDate < todayIsoDate;
}

export function isBloodUnitNearExpiry(
  expiryIsoDate: string,
  todayIsoDate: string,
  withinDays = 7,
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryIsoDate)) return false;
  if (expiryIsoDate < todayIsoDate) return false;
  const [ey, em, ed] = expiryIsoDate.split('-').map(Number);
  const [ty, tm, td] = todayIsoDate.split('-').map(Number);
  const diffDays = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / (1000 * 60 * 60 * 24),
  );
  return diffDays >= 0 && diffDays <= withinDays;
}

export function validateBloodIssueEligibility(
  unit: Pick<BloodUnitRecord, 'status' | 'expiryIsoDate' | 'unitNumber'>,
  todayIsoDate: string,
): string | null {
  if (unit.status !== 'Available') {
    return `Unit ${unit.unitNumber} cannot be issued because its status is "${unit.status}".`;
  }
  if (isBloodUnitExpired(unit.expiryIsoDate, todayIsoDate)) {
    return `Unit ${unit.unitNumber} expired on ${unit.expiryIsoDate} and cannot be issued.`;
  }
  return null;
}

export interface BloodGroupStockStat {
  bloodGroup: BloodBankGroup;
  availableCount: number;
  nearExpiryCount: number;
  isLowStock: boolean;
}

export function computeBloodGroupStockSummary(
  units: Pick<BloodUnitRecord, 'bloodGroup' | 'status' | 'expiryIsoDate'>[],
  todayIsoDate: string,
  lowStockThreshold = DEFAULT_BLOOD_LOW_STOCK_THRESHOLD,
): {
  groups: BloodGroupStockStat[];
  lowStockGroups: BloodBankGroup[];
  totalAvailable: number;
} {
  const counts = new Map<BloodBankGroup, { available: number; nearExpiry: number }>();
  for (const bg of ALL_BLOOD_BANK_GROUPS) {
    counts.set(bg, { available: 0, nearExpiry: 0 });
  }

  for (const unit of units) {
    if (unit.status !== 'Available') continue;
    if (isBloodUnitExpired(unit.expiryIsoDate, todayIsoDate)) continue;
    const entry = counts.get(unit.bloodGroup);
    if (!entry) continue;
    entry.available += 1;
    if (isBloodUnitNearExpiry(unit.expiryIsoDate, todayIsoDate, 7)) {
      entry.nearExpiry += 1;
    }
  }

  let totalAvailable = 0;
  const lowStockGroups: BloodBankGroup[] = [];
  const groups: BloodGroupStockStat[] = ALL_BLOOD_BANK_GROUPS.map((bloodGroup) => {
    const entry = counts.get(bloodGroup) ?? { available: 0, nearExpiry: 0 };
    totalAvailable += entry.available;
    const isLowStock = entry.available < lowStockThreshold;
    if (isLowStock) {
      lowStockGroups.push(bloodGroup);
    }
    return {
      bloodGroup,
      availableCount: entry.available,
      nearExpiryCount: entry.nearExpiry,
      isLowStock,
    };
  });

  return { groups, lowStockGroups, totalAvailable };
}

export function validateClaimAmounts(
  claimAmountInr: number,
  approvedAmountInr: number,
  settledAmountInr: number,
  status: ClaimStatus,
): string | null {
  if (!Number.isFinite(claimAmountInr) || claimAmountInr <= 0) {
    return 'Claim amount must be greater than ₹0.';
  }
  if (!Number.isFinite(approvedAmountInr) || approvedAmountInr < 0) {
    return 'Approved amount cannot be negative.';
  }
  if (!Number.isFinite(settledAmountInr) || settledAmountInr < 0) {
    return 'Settled amount cannot be negative.';
  }
  if (approvedAmountInr > claimAmountInr) {
    return 'Approved amount cannot exceed claimed amount.';
  }
  if (settledAmountInr > claimAmountInr) {
    return 'Settled amount cannot exceed claimed amount.';
  }
  if (status === 'Settled' && settledAmountInr <= 0) {
    return 'Settled claims must record a settled INR amount greater than 0.';
  }
  if (status === 'Rejected' && (approvedAmountInr > 0 || settledAmountInr > 0)) {
    return 'Rejected claims must have ₹0 approved and ₹0 settled amounts.';
  }
  return null;
}

export function validateStaffPayload(input: {
  fullName: string;
  department: string;
  designation: string;
  phone: string;
  joiningIsoDate: string;
  monthlySalaryInr: number;
}): string | null {
  if (input.fullName.trim().length < 2) return 'Staff full name must be at least 2 characters.';
  if (input.department.trim().length < 2) return 'Department is required.';
  if (input.designation.trim().length < 2) return 'Designation is required.';
  if (input.phone.trim().length < 6) return 'Valid phone number is required.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.joiningIsoDate)) return 'Valid joining date is required.';
  if (!Number.isFinite(input.monthlySalaryInr) || input.monthlySalaryInr < 0) {
    return 'Monthly salary must be ₹0 or greater.';
  }
  return null;
}

export function validateRadiologyOrderPayload(input: {
  patientId: string;
  studyName: string;
  orderIsoDate: string;
  priceInr: number;
}): string | null {
  if (!input.patientId.trim()) return 'Please select a patient.';
  if (input.studyName.trim().length < 2) return 'Imaging study name is required.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.orderIsoDate)) return 'Valid order date is required.';
  if (!Number.isFinite(input.priceInr) || input.priceInr < 0) {
    return 'Charge must be ₹0 or greater.';
  }
  return null;
}

export function validateFeedbackInput(rating: number, comment: string): string | null {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return 'Rating must be an integer between 1 and 5 stars.';
  }
  if (comment.trim().length > 600) {
    return 'Feedback comment must be 600 characters or fewer.';
  }
  return null;
}

export function computeAverageRating(ratings: number[]): {
  average: number;
  count: number;
} {
  const valid = ratings.filter((r) => Number.isFinite(r) && r >= 1 && r <= 5);
  if (valid.length === 0) return { average: 0, count: 0 };
  const sum = valid.reduce((acc, r) => acc + r, 0);
  return {
    average: Math.round((sum / valid.length) * 10) / 10,
    count: valid.length,
  };
}
