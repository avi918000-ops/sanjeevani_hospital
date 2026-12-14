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
import { getTodayIsoDate } from './formatters';
import { roundMoney } from './phase3Helpers';

export interface DateRangePreset {
  id: 'today' | 'last7' | 'thisMonth' | 'last30' | 'all';
  label: string;
}

export const REPORT_DATE_PRESETS: DateRangePreset[] = [
  { id: 'today', label: 'Today' },
  { id: 'last7', label: 'Last 7 Days' },
  { id: 'thisMonth', label: 'This Month' },
  { id: 'last30', label: 'Last 30 Days' },
  { id: 'all', label: 'All Dates' },
];

export function computePresetDateRange(
  presetId: DateRangePreset['id'],
  referenceDate: Date = new Date(),
): { fromIso: string; toIso: string } {
  const todayIso = getTodayIsoDate(referenceDate);
  if (presetId === 'all') {
    return { fromIso: '', toIso: '' };
  }
  if (presetId === 'today') {
    return { fromIso: todayIso, toIso: todayIso };
  }
  if (presetId === 'thisMonth') {
    return { fromIso: `${todayIso.slice(0, 7)}-01`, toIso: todayIso };
  }
  const daysBack = presetId === 'last7' ? 6 : 29;
  const start = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - daysBack,
  );
  return { fromIso: getTodayIsoDate(start), toIso: todayIso };
}

export function isIsoDateInRange(
  isoDate: string | undefined | null,
  fromIso: string,
  toIso: string,
): boolean {
  const target = (isoDate ?? '').trim().slice(0, 10);
  if (!fromIso && !toIso) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) return false;
  if (fromIso && target < fromIso) return false;
  if (toIso && target > toIso) return false;
  return true;
}

export interface ChartBucketItem {
  label: string;
  value: number;
  secondaryValue?: number;
}

export interface PatientReportSummary {
  totalAllTime: number;
  activeCount: number;
  inactiveCount: number;
  registeredInRange: number;
  genderBreakdown: ChartBucketItem[];
  bloodGroupBreakdown: ChartBucketItem[];
  dailyRegistrations: ChartBucketItem[];
}

export function computePatientReportSummary(
  patients: PatientRecord[],
  fromIso: string,
  toIso: string,
): PatientReportSummary {
  const activeCount = patients.filter((p) => p.active).length;
  const inactiveCount = patients.length - activeCount;
  const inRange = patients.filter((p) =>
    isIsoDateInRange(p.registrationIsoDate, fromIso, toIso),
  );

  const genderMap = new Map<string, number>();
  const bgMap = new Map<string, number>();
  const dayMap = new Map<string, number>();

  for (const p of inRange) {
    genderMap.set(p.gender, (genderMap.get(p.gender) ?? 0) + 1);
    bgMap.set(p.bloodGroup, (bgMap.get(p.bloodGroup) ?? 0) + 1);
    if (p.registrationIsoDate) {
      dayMap.set(p.registrationIsoDate, (dayMap.get(p.registrationIsoDate) ?? 0) + 1);
    }
  }

  return {
    totalAllTime: patients.length,
    activeCount,
    inactiveCount,
    registeredInRange: inRange.length,
    genderBreakdown: ['Male', 'Female', 'Other'].map((g) => ({
      label: g,
      value: genderMap.get(g) ?? 0,
    })),
    bloodGroupBreakdown: Array.from(bgMap.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value),
    dailyRegistrations: Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, value]) => ({ label, value })),
  };
}

export interface AppointmentReportSummary {
  totalInRange: number;
  scheduledCount: number;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
  statusBreakdown: ChartBucketItem[];
  topDoctors: ChartBucketItem[];
  dailyTrend: ChartBucketItem[];
}

export function computeAppointmentReportSummary(
  appointments: AppointmentRecord[],
  fromIso: string,
  toIso: string,
): AppointmentReportSummary {
  const inRange = appointments.filter((a) =>
    isIsoDateInRange(a.appointmentIsoDate, fromIso, toIso),
  );

  let scheduledCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  const docMap = new Map<string, number>();
  const dayMap = new Map<string, number>();

  for (const a of inRange) {
    if (a.status === 'Scheduled') scheduledCount += 1;
    else if (a.status === 'Completed') completedCount += 1;
    else if (a.status === 'Cancelled') cancelledCount += 1;
    else if (a.status === 'No-show') noShowCount += 1;

    if (a.doctorName) {
      docMap.set(a.doctorName, (docMap.get(a.doctorName) ?? 0) + 1);
    }
    if (a.appointmentIsoDate) {
      dayMap.set(a.appointmentIsoDate, (dayMap.get(a.appointmentIsoDate) ?? 0) + 1);
    }
  }

  return {
    totalInRange: inRange.length,
    scheduledCount,
    completedCount,
    cancelledCount,
    noShowCount,
    statusBreakdown: [
      { label: 'Scheduled', value: scheduledCount },
      { label: 'Completed', value: completedCount },
      { label: 'Cancelled', value: cancelledCount },
      { label: 'No-show', value: noShowCount },
    ],
    topDoctors: Array.from(docMap.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8),
    dailyTrend: Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, value]) => ({ label, value })),
  };
}

export interface RevenueReportSummary {
  invoiceCount: number;
  totalBilledInr: number;
  totalCollectedInr: number;
  outstandingInr: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  modeBreakdown: ChartBucketItem[];
  categoryBreakdown: ChartBucketItem[];
  dailyTrend: ChartBucketItem[];
}

export function computeRevenueReportSummary(
  invoices: InvoiceRecord[],
  fromIso: string,
  toIso: string,
): RevenueReportSummary {
  const inRange = invoices.filter((inv) =>
    isIsoDateInRange(inv.invoiceIsoDate, fromIso, toIso),
  );

  let totalBilledInr = 0;
  let totalCollectedInr = 0;
  let outstandingInr = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  const modeMap = new Map<string, number>([
    ['Cash', 0],
    ['UPI', 0],
    ['Card', 0],
  ]);
  const catMap = new Map<string, number>();
  const dayMap = new Map<string, { billed: number; collected: number }>();

  for (const inv of inRange) {
    const billed = Number(inv.totalAmountInr) || 0;
    const paid = Number(inv.paidAmount) || 0;
    const balance = Math.max(0, Number(inv.balanceInr) || billed - paid);

    totalBilledInr = roundMoney(totalBilledInr + billed);
    totalCollectedInr = roundMoney(totalCollectedInr + paid);
    outstandingInr = roundMoney(outstandingInr + balance);

    if (inv.paymentStatus === 'Paid') paidCount += 1;
    else if (inv.paymentStatus === 'Partial') partialCount += 1;
    else unpaidCount += 1;

    modeMap.set(inv.paymentMode, roundMoney((modeMap.get(inv.paymentMode) ?? 0) + paid));

    for (const item of inv.lineItems ?? []) {
      const cat = item.category || 'Other';
      catMap.set(cat, roundMoney((catMap.get(cat) ?? 0) + (Number(item.amountInr) || 0)));
    }

    if (inv.invoiceIsoDate) {
      const prev = dayMap.get(inv.invoiceIsoDate) ?? { billed: 0, collected: 0 };
      dayMap.set(inv.invoiceIsoDate, {
        billed: roundMoney(prev.billed + billed),
        collected: roundMoney(prev.collected + paid),
      });
    }
  }

  return {
    invoiceCount: inRange.length,
    totalBilledInr,
    totalCollectedInr,
    outstandingInr,
    paidCount,
    partialCount,
    unpaidCount,
    modeBreakdown: Array.from(modeMap.entries()).map(([label, value]) => ({
      label,
      value,
    })),
    categoryBreakdown: Array.from(catMap.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value),
    dailyTrend: Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, vals]) => ({
        label,
        value: vals.collected,
        secondaryValue: vals.billed,
      })),
  };
}

export interface PharmacySalesReportSummary {
  salesCount: number;
  totalSalesInr: number;
  totalUnitsSold: number;
  modeBreakdown: ChartBucketItem[];
  topMedicines: ChartBucketItem[];
  dailyTrend: ChartBucketItem[];
}

export function computePharmacySalesReportSummary(
  sales: PharmacySaleRecord[],
  fromIso: string,
  toIso: string,
): PharmacySalesReportSummary {
  const inRange = sales.filter((s) => isIsoDateInRange(s.saleIsoDate, fromIso, toIso));

  let totalSalesInr = 0;
  let totalUnitsSold = 0;
  const modeMap = new Map<string, number>([
    ['Cash', 0],
    ['UPI', 0],
    ['Card', 0],
  ]);
  const medMap = new Map<string, { revenue: number; qty: number }>();
  const dayMap = new Map<string, number>();

  for (const s of inRange) {
    const amt = Number(s.totalAmountInr) || 0;
    totalSalesInr = roundMoney(totalSalesInr + amt);
    modeMap.set(s.paymentMode, roundMoney((modeMap.get(s.paymentMode) ?? 0) + amt));

    for (const item of s.items ?? []) {
      const qty = Math.max(0, Number(item.quantity) || 0);
      totalUnitsSold += qty;
      const cur = medMap.get(item.medicineName) ?? { revenue: 0, qty: 0 };
      medMap.set(item.medicineName, {
        revenue: roundMoney(cur.revenue + (Number(item.lineTotalInr) || 0)),
        qty: cur.qty + qty,
      });
    }

    if (s.saleIsoDate) {
      dayMap.set(s.saleIsoDate, roundMoney((dayMap.get(s.saleIsoDate) ?? 0) + amt));
    }
  }

  return {
    salesCount: inRange.length,
    totalSalesInr,
    totalUnitsSold,
    modeBreakdown: Array.from(modeMap.entries()).map(([label, value]) => ({
      label,
      value,
    })),
    topMedicines: Array.from(medMap.entries())
      .map(([label, data]) => ({
        label,
        value: data.revenue,
        secondaryValue: data.qty,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8),
    dailyTrend: Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, value]) => ({ label, value })),
  };
}

export interface WardOccupancyItem {
  wardName: string;
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  occupancyPercent: number;
}

export interface BedOccupancyReportSummary {
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  cleaningBeds: number;
  maintenanceBeds: number;
  occupancyPercent: number;
  admissionsInRange: number;
  dischargesInRange: number;
  statusBreakdown: ChartBucketItem[];
  wardBreakdown: WardOccupancyItem[];
}

export function computeBedOccupancyReportSummary(
  beds: BedRecord[],
  admissions: AdmissionRecord[],
  fromIso: string,
  toIso: string,
): BedOccupancyReportSummary {
  const activeBeds = beds.filter((b) => b.active !== false);
  let occupiedBeds = 0;
  let availableBeds = 0;
  let cleaningBeds = 0;
  let maintenanceBeds = 0;
  const wardMap = new Map<string, { total: number; occupied: number; available: number }>();

  for (const b of activeBeds) {
    const statusLower = String(b.status).toLowerCase();
    const wardName = b.ward || 'General';
    const w = wardMap.get(wardName) ?? { total: 0, occupied: 0, available: 0 };
    w.total += 1;

    if (statusLower === 'occupied') {
      occupiedBeds += 1;
      w.occupied += 1;
    } else if (statusLower === 'available') {
      availableBeds += 1;
      w.available += 1;
    } else if (statusLower === 'cleaning') {
      cleaningBeds += 1;
    } else {
      maintenanceBeds += 1;
    }
    wardMap.set(wardName, w);
  }

  const totalBeds = activeBeds.length;
  const occupancyPercent =
    totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 1000) / 10 : 0;

  const admissionsInRange = admissions.filter((a) =>
    isIsoDateInRange(a.admissionIsoDate, fromIso, toIso),
  ).length;
  const dischargesInRange = admissions.filter(
    (a) =>
      a.status === 'Discharged' &&
      isIsoDateInRange(a.dischargeIsoDate, fromIso, toIso),
  ).length;

  return {
    totalBeds,
    occupiedBeds,
    availableBeds,
    cleaningBeds,
    maintenanceBeds,
    occupancyPercent,
    admissionsInRange,
    dischargesInRange,
    statusBreakdown: [
      { label: 'Occupied', value: occupiedBeds },
      { label: 'Available', value: availableBeds },
      { label: 'Cleaning', value: cleaningBeds },
      { label: 'Maintenance', value: maintenanceBeds },
    ],
    wardBreakdown: Array.from(wardMap.entries())
      .map(([wardName, w]) => ({
        wardName,
        totalBeds: w.total,
        occupiedBeds: w.occupied,
        availableBeds: w.available,
        occupancyPercent:
          w.total > 0 ? Math.round((w.occupied / w.total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.totalBeds - a.totalBeds),
  };
}

export interface LabTestsReportSummary {
  totalOrders: number;
  orderedCount: number;
  sampleCollectedCount: number;
  completedCount: number;
  totalValueInr: number;
  statusBreakdown: ChartBucketItem[];
  flagBreakdown: ChartBucketItem[];
  topTests: ChartBucketItem[];
  dailyTrend: ChartBucketItem[];
}

export function computeLabTestsReportSummary(
  orders: LabOrderRecord[],
  fromIso: string,
  toIso: string,
): LabTestsReportSummary {
  const inRange = orders.filter((o) => isIsoDateInRange(o.orderIsoDate, fromIso, toIso));

  let orderedCount = 0;
  let sampleCollectedCount = 0;
  let completedCount = 0;
  let totalValueInr = 0;
  const flagMap = new Map<string, number>([
    ['Normal', 0],
    ['Abnormal', 0],
    ['Critical', 0],
    ['Pending', 0],
  ]);
  const testMap = new Map<string, number>();
  const dayMap = new Map<string, number>();

  for (const o of inRange) {
    totalValueInr = roundMoney(totalValueInr + (Number(o.priceInr) || 0));
    if (o.status === 'Completed') completedCount += 1;
    else if (o.status === 'Sample collected') sampleCollectedCount += 1;
    else orderedCount += 1;

    flagMap.set(o.resultFlag || 'Pending', (flagMap.get(o.resultFlag || 'Pending') ?? 0) + 1);
    testMap.set(o.testName, (testMap.get(o.testName) ?? 0) + 1);
    if (o.orderIsoDate) {
      dayMap.set(o.orderIsoDate, (dayMap.get(o.orderIsoDate) ?? 0) + 1);
    }
  }

  return {
    totalOrders: inRange.length,
    orderedCount,
    sampleCollectedCount,
    completedCount,
    totalValueInr,
    statusBreakdown: [
      { label: 'Ordered', value: orderedCount },
      { label: 'Sample collected', value: sampleCollectedCount },
      { label: 'Completed', value: completedCount },
    ],
    flagBreakdown: Array.from(flagMap.entries()).map(([label, value]) => ({
      label,
      value,
    })),
    topTests: Array.from(testMap.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8),
    dailyTrend: Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, value]) => ({ label, value })),
  };
}

export interface AuditLogFilterCriteria {
  search: string;
  username: string;
  module: string;
  fromIso: string;
  toIso: string;
}

export function extractLocalIsoDateFromTimestamp(input: unknown): string {
  if (!input) return '';
  let date: Date | null = null;
  if (input instanceof Date) {
    date = input;
  } else if (
    typeof input === 'object' &&
    input !== null &&
    'toDate' in input &&
    typeof (input as { toDate: unknown }).toDate === 'function'
  ) {
    date = (input as { toDate: () => Date }).toDate();
  } else if (typeof input === 'string' || typeof input === 'number') {
    date = new Date(input);
  }
  if (!date || Number.isNaN(date.getTime())) return '';
  return getTodayIsoDate(date);
}

export function filterAuditLogs(
  logs: AuditLogEntry[],
  criteria: AuditLogFilterCriteria,
): AuditLogEntry[] {
  const q = criteria.search.trim().toLowerCase();
  return logs.filter((log) => {
    if (criteria.username !== 'ALL' && log.username !== criteria.username) {
      return false;
    }
    if (criteria.module !== 'ALL' && log.module !== criteria.module) {
      return false;
    }
    if (criteria.fromIso || criteria.toIso) {
      const logIso = extractLocalIsoDateFromTimestamp(log.timestamp);
      if (!isIsoDateInRange(logIso, criteria.fromIso, criteria.toIso)) {
        return false;
      }
    }
    if (!q) return true;
    return (
      log.username.toLowerCase().includes(q) ||
      log.action.toLowerCase().includes(q) ||
      log.module.toLowerCase().includes(q) ||
      (log.details ?? '').toLowerCase().includes(q)
    );
  });
}

export interface DepartmentPayloadInput {
  code: string;
  name: string;
  headOfDepartment: string;
  locationFloor: string;
  phoneExtension: string;
  description: string;
}

export function validateDepartmentInput(input: DepartmentPayloadInput): string | null {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  if (code.length < 2 || code.length > 20 || !/^[A-Z0-9_-]+$/.test(code)) {
    return 'Department code must be 2-20 characters (letters, numbers, hyphens, or underscores).';
  }
  if (name.length < 2 || name.length > 100) {
    return 'Department name must be between 2 and 100 characters.';
  }
  if (input.headOfDepartment.trim().length > 120) {
    return 'Head of department cannot exceed 120 characters.';
  }
  if (input.locationFloor.trim().length > 80) {
    return 'Location / floor cannot exceed 80 characters.';
  }
  if (input.phoneExtension.trim().length > 30) {
    return 'Phone extension cannot exceed 30 characters.';
  }
  if (input.description.trim().length > 400) {
    return 'Description cannot exceed 400 characters.';
  }
  return null;
}

export function serializeFirestoreValueForBackup(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    const dt = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeFirestoreValueForBackup(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serializeFirestoreValueForBackup(v);
    }
    return out;
  }
  return value;
}

export function buildSafeFileSlug(hospitalName: string): string {
  const cleaned = hospitalName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'hospital';
}
