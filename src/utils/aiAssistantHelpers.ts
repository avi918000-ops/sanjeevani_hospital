import type {
  AppointmentRecord,
  BedRecord,
  InventoryItemRecord,
  InvoiceRecord,
  LabOrderRecord,
  LanguageCode,
  MedicineRecord,
  PatientRecord,
  PharmacySaleRecord,
  StaffRole,
} from '../types/hospital';
import { formatDateDDMMYYYY, getTodayIsoDate } from './formatters';
import { getMedicineAlerts, roundMoney } from './phase3Helpers';
import {
  computeAppointmentReportSummary,
  computeBedOccupancyReportSummary,
  computeLabTestsReportSummary,
  computePharmacySalesReportSummary,
  computeRevenueReportSummary,
} from './phase6Helpers';

export interface SpeechLanguageConfig {
  language: LanguageCode;
  bcp47: string;
  languageSupported: boolean;
}

const SPEECH_LANGUAGE_MAP: Record<
  LanguageCode,
  { bcp47: string; languageSupported: boolean }
> = {
  en: { bcp47: 'en-IN', languageSupported: true },
  hi: { bcp47: 'hi-IN', languageSupported: true },
  bn: { bcp47: 'bn-IN', languageSupported: true },
  mr: { bcp47: 'mr-IN', languageSupported: true },
  te: { bcp47: 'te-IN', languageSupported: true },
  ta: { bcp47: 'ta-IN', languageSupported: true },
  gu: { bcp47: 'gu-IN', languageSupported: true },
  ur: { bcp47: 'ur-IN', languageSupported: true },
  kn: { bcp47: 'kn-IN', languageSupported: true },
  or: { bcp47: 'or-IN', languageSupported: false },
  ml: { bcp47: 'ml-IN', languageSupported: true },
  pa: { bcp47: 'pa-Guru-IN', languageSupported: true },
  as: { bcp47: 'as-IN', languageSupported: false },
  ne: { bcp47: 'ne-NP', languageSupported: true },
  sa: { bcp47: 'sa-IN', languageSupported: false },
  ar: { bcp47: 'ar-SA', languageSupported: true },
  fr: { bcp47: 'fr-FR', languageSupported: true },
  es: { bcp47: 'es-ES', languageSupported: true },
  de: { bcp47: 'de-DE', languageSupported: true },
  zh: { bcp47: 'zh-CN', languageSupported: true },
};

export function getSpeechRecognitionConfig(
  language: LanguageCode,
): SpeechLanguageConfig {
  const entry = SPEECH_LANGUAGE_MAP[language] ?? SPEECH_LANGUAGE_MAP.en;
  return {
    language,
    bcp47: entry.bcp47,
    languageSupported: entry.languageSupported,
  };
}

export interface AiAssistantPermissions {
  appointmentsScope: 'all' | 'own' | 'none';
  canViewRevenue: boolean;
  canViewPharmacyAlerts: boolean;
  canViewPharmacySales: boolean;
  canViewInventory: boolean;
  canViewLabOrders: boolean;
  canViewBeds: boolean;
  canViewReportSummaries: boolean;
  canSearchPatients: boolean;
}

export function getAiAssistantPermissions(
  role: StaffRole | undefined | null,
): AiAssistantPermissions {
  switch (role) {
    case 'Admin':
      return {
        appointmentsScope: 'all',
        canViewRevenue: true,
        canViewPharmacyAlerts: true,
        canViewPharmacySales: true,
        canViewInventory: true,
        canViewLabOrders: true,
        canViewBeds: true,
        canViewReportSummaries: true,
        canSearchPatients: true,
      };
    case 'Doctor':
      return {
        appointmentsScope: 'own',
        canViewRevenue: false,
        canViewPharmacyAlerts: true,
        canViewPharmacySales: false,
        canViewInventory: false,
        canViewLabOrders: true,
        canViewBeds: true,
        canViewReportSummaries: true,
        canSearchPatients: true,
      };
    case 'Receptionist':
      return {
        appointmentsScope: 'all',
        canViewRevenue: true,
        canViewPharmacyAlerts: false,
        canViewPharmacySales: false,
        canViewInventory: false,
        canViewLabOrders: false,
        canViewBeds: true,
        canViewReportSummaries: false,
        canSearchPatients: true,
      };
    case 'Accountant':
      return {
        appointmentsScope: 'none',
        canViewRevenue: true,
        canViewPharmacyAlerts: false,
        canViewPharmacySales: false,
        canViewInventory: false,
        canViewLabOrders: false,
        canViewBeds: false,
        canViewReportSummaries: true,
        canSearchPatients: false,
      };
    case 'Pharmacist':
      return {
        appointmentsScope: 'none',
        canViewRevenue: false,
        canViewPharmacyAlerts: true,
        canViewPharmacySales: true,
        canViewInventory: true,
        canViewLabOrders: false,
        canViewBeds: false,
        canViewReportSummaries: false,
        canSearchPatients: false,
      };
    case 'Lab Technician':
      return {
        appointmentsScope: 'none',
        canViewRevenue: false,
        canViewPharmacyAlerts: false,
        canViewPharmacySales: false,
        canViewInventory: true,
        canViewLabOrders: true,
        canViewBeds: false,
        canViewReportSummaries: false,
        canSearchPatients: false,
      };
    default:
      return {
        appointmentsScope: 'none',
        canViewRevenue: false,
        canViewPharmacyAlerts: false,
        canViewPharmacySales: false,
        canViewInventory: false,
        canViewLabOrders: false,
        canViewBeds: false,
        canViewReportSummaries: false,
        canSearchPatients: false,
      };
  }
}

export interface PatientSearchIntent {
  isPatientSearch: boolean;
  searchQuery: string;
}

const UHID_PATTERN = /\bNIM-\d{4}-\d{3,8}\b/i;
const PATIENT_KEYWORDS =
  /\b(patient|patients|uhid|blood group|allergy|allergies|lookup|find patient|search patient|रोगी|मरीज|மருத்துவ|রোগী)\b/i;

export function extractPatientSearchIntent(message: string): PatientSearchIntent {
  const trimmed = message.trim();
  if (!trimmed) {
    return { isPatientSearch: false, searchQuery: '' };
  }

  const uhidMatch = UHID_PATTERN.exec(trimmed);
  if (uhidMatch) {
    return {
      isPatientSearch: true,
      searchQuery: uhidMatch[0].toUpperCase(),
    };
  }

  if (PATIENT_KEYWORDS.test(trimmed)) {
    const cleaned = trimmed
      .replace(
        /\b(find|search|look up|lookup|check|show|get|patient|patients|details|record|records|for|about|named|with|uhid|is|please)\b/gi,
        ' ',
      )
      .replace(/[?!.,:;'"]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      isPatientSearch: true,
      searchQuery: cleaned || trimmed,
    };
  }

  return { isPatientSearch: false, searchQuery: '' };
}

export interface MinimalPatientProjection {
  uhid: string;
  fullName: string;
  age: number;
  gender: string;
  bloodGroup: string;
  allergies: string;
  active: boolean;
  registeredOn: string;
}

export function buildMinimalPatientMatches(
  patients: PatientRecord[],
  queryText: string,
  maxResults = 5,
): MinimalPatientProjection[] {
  const q = queryText.trim().toLowerCase();
  if (!q) return [];

  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  const effectiveTokens = tokens.length > 0 ? tokens : [q];

  const scored = patients
    .map((p) => {
      const uhidLower = p.uhid.toLowerCase();
      const nameLower = p.fullName.toLowerCase();
      const bgLower = p.bloodGroup.toLowerCase();

      if (uhidLower === q) {
        return { patient: p, score: 100 };
      }
      if (nameLower.includes(q) || uhidLower.includes(q)) {
        return { patient: p, score: 50 };
      }
      const matchedTokens = effectiveTokens.filter(
        (tok) =>
          nameLower.includes(tok) ||
          uhidLower.includes(tok) ||
          bgLower === tok,
      ).length;

      return { patient: p, score: matchedTokens * 10 };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);

  return scored.map(({ patient }) => ({
    uhid: patient.uhid,
    fullName: patient.fullName,
    age: patient.age,
    gender: patient.gender,
    bloodGroup: patient.bloodGroup,
    allergies: patient.allergies || 'None recorded',
    active: patient.active,
    registeredOn: formatDateDDMMYYYY(patient.registrationIsoDate),
  }));
}

export function buildCompactOperationalContext(params: {
  role: StaffRole;
  todayIso?: string;
  permissions: AiAssistantPermissions;
  totalPatientCount?: number | null;
  appointments?: AppointmentRecord[];
  invoices?: InvoiceRecord[];
  medicines?: MedicineRecord[];
  pharmacySales?: PharmacySaleRecord[];
  inventoryItems?: InventoryItemRecord[];
  beds?: BedRecord[];
  labOrders?: LabOrderRecord[];
  patientSearchAttempted: boolean;
  patientSearchQuery: string;
  patientMatches: MinimalPatientProjection[];
}): Record<string, unknown> {
  const todayIso = params.todayIso ?? getTodayIsoDate();
  const { permissions } = params;

  const context: Record<string, unknown> = {
    asOfDate: formatDateDDMMYYYY(todayIso),
    role: params.role,
  };

  if (typeof params.totalPatientCount === 'number') {
    context.patientRegistrySummary = {
      permitted: true,
      totalRegisteredPatients: params.totalPatientCount,
    };
  }

  if (permissions.appointmentsScope !== 'none') {
    const appts = params.appointments ?? [];
    const todaySummary = computeAppointmentReportSummary(appts, todayIso, todayIso);
    const allSummary = computeAppointmentReportSummary(appts, '', '');
    context.appointmentsSummary = {
      permitted: true,
      scope: permissions.appointmentsScope,
      today: {
        total: todaySummary.totalInRange,
        scheduled: todaySummary.scheduledCount,
        completed: todaySummary.completedCount,
        cancelled: todaySummary.cancelledCount,
        noShow: todaySummary.noShowCount,
      },
      overallLoaded: {
        total: allSummary.totalInRange,
        scheduled: allSummary.scheduledCount,
        completed: allSummary.completedCount,
        topDoctors: allSummary.topDoctors.slice(0, 5),
      },
    };
  } else {
    context.appointmentsSummary = { permitted: false };
  }

  if (permissions.canViewRevenue) {
    const invs = params.invoices ?? [];
    const todayRev = computeRevenueReportSummary(invs, todayIso, todayIso);
    const monthStart = `${todayIso.slice(0, 7)}-01`;
    const monthRev = computeRevenueReportSummary(invs, monthStart, todayIso);
    const allRev = computeRevenueReportSummary(invs, '', '');
    context.revenueSummary = {
      permitted: true,
      currency: 'INR',
      today: {
        invoices: todayRev.invoiceCount,
        billedInr: todayRev.totalBilledInr,
        collectedInr: todayRev.totalCollectedInr,
        outstandingInr: todayRev.outstandingInr,
      },
      thisMonth: {
        invoices: monthRev.invoiceCount,
        billedInr: monthRev.totalBilledInr,
        collectedInr: monthRev.totalCollectedInr,
        outstandingInr: monthRev.outstandingInr,
      },
      overall: {
        invoices: allRev.invoiceCount,
        billedInr: allRev.totalBilledInr,
        collectedInr: allRev.totalCollectedInr,
        outstandingInr: allRev.outstandingInr,
        unpaidCount: allRev.unpaidCount,
        partialCount: allRev.partialCount,
        paidCount: allRev.paidCount,
      },
    };
  } else {
    context.revenueSummary = { permitted: false };
  }

  if (permissions.canViewPharmacyAlerts) {
    const meds = params.medicines ?? [];
    const outOfStock: MedicineRecord[] = [];
    const lowStock: MedicineRecord[] = [];
    const nearExpiry: MedicineRecord[] = [];
    const expired: MedicineRecord[] = [];
    for (const m of meds) {
      const flag = getMedicineAlerts(m, todayIso);
      if (flag.isOutOfStock) outOfStock.push(m);
      else if (flag.isLowStock) lowStock.push(m);
      if (flag.isExpired) expired.push(m);
      else if (flag.isNearExpiry) nearExpiry.push(m);
    }

    const salesSummary = permissions.canViewPharmacySales
      ? computePharmacySalesReportSummary(params.pharmacySales ?? [], '', '')
      : null;

    context.pharmacyAlerts = {
      permitted: true,
      totalMedicines: meds.length,
      outOfStockCount: outOfStock.length,
      lowStockCount: lowStock.length,
      nearExpiryCount: nearExpiry.length,
      expiredCount: expired.length,
      lowOrOutOfStockItems: [...outOfStock, ...lowStock]
        .slice(0, 10)
        .map((m) => ({
          name: m.name,
          batch: m.batchNumber,
          stockQty: m.stockQty,
          reorderLevel: m.reorderLevel,
        })),
      nearExpiryOrExpiredItems: [...expired, ...nearExpiry]
        .slice(0, 10)
        .map((m) => ({
          name: m.name,
          batch: m.batchNumber,
          expiryDate: formatDateDDMMYYYY(m.expiryIsoDate),
          stockQty: m.stockQty,
        })),
      salesSummary: salesSummary
        ? {
            totalSalesCount: salesSummary.salesCount,
            totalSalesInr: salesSummary.totalSalesInr,
            totalUnitsSold: salesSummary.totalUnitsSold,
          }
        : { permitted: false },
    };
  } else {
    context.pharmacyAlerts = { permitted: false };
  }

  if (permissions.canViewInventory) {
    const items = params.inventoryItems ?? [];
    const activeItems = items.filter((i) => i.active);
    const lowStock = activeItems.filter((i) => i.stockQty <= i.reorderLevel);
    const totalValuationInr = roundMoney(
      activeItems.reduce((sum, i) => sum + i.stockQty * i.unitCostInr, 0),
    );
    context.inventoryAnalysis = {
      permitted: true,
      totalItems: items.length,
      activeItems: activeItems.length,
      lowStockCount: lowStock.length,
      totalValuationInr,
      lowStockItems: lowStock.slice(0, 10).map((i) => ({
        itemCode: i.itemCode,
        name: i.name,
        category: i.category,
        stockQty: i.stockQty,
        reorderLevel: i.reorderLevel,
        unit: i.unit,
      })),
    };
  } else {
    context.inventoryAnalysis = { permitted: false };
  }

  if (permissions.canViewBeds) {
    const bedSummary = computeBedOccupancyReportSummary(
      params.beds ?? [],
      [],
      todayIso,
      todayIso,
    );
    context.bedOccupancySummary = {
      permitted: true,
      totalBeds: bedSummary.totalBeds,
      occupiedBeds: bedSummary.occupiedBeds,
      availableBeds: bedSummary.availableBeds,
      cleaningBeds: bedSummary.cleaningBeds,
      maintenanceBeds: bedSummary.maintenanceBeds,
      occupancyPercent: bedSummary.occupancyPercent,
    };
  } else {
    context.bedOccupancySummary = { permitted: false };
  }

  if (permissions.canViewLabOrders) {
    const labSummary = computeLabTestsReportSummary(params.labOrders ?? [], '', '');
    context.labTestsSummary = {
      permitted: true,
      totalOrders: labSummary.totalOrders,
      orderedCount: labSummary.orderedCount,
      sampleCollectedCount: labSummary.sampleCollectedCount,
      completedCount: labSummary.completedCount,
    };
  } else {
    context.labTestsSummary = { permitted: false };
  }

  if (params.patientSearchAttempted) {
    context.patientSearch = permissions.canSearchPatients
      ? {
          permitted: true,
          query: params.patientSearchQuery,
          matchedCount: params.patientMatches.length,
          matches: params.patientMatches,
        }
      : {
          permitted: false,
          reason: `Role "${params.role}" does not have permission to search patient records.`,
        };
  }

  return context;
}
