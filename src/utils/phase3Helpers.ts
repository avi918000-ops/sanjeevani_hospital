import {
  ALL_INVOICE_CATEGORIES,
  ALL_INVENTORY_CATEGORIES,
  ALL_PAYMENT_MODES,
  ALL_PAYMENT_STATUSES,
  type InvoiceLineItem,
  type InvoiceRecord,
  type InventoryCategory,
  type MedicineRecord,
  type PaymentMode,
  type PaymentStatus,
} from '../types/hospital';
import { getTodayIsoDate } from './formatters';

export interface InvoiceCalculationInput {
  lineItems: Array<{
    id?: string;
    category: InvoiceLineItem['category'];
    description: string;
    quantity: number;
    unitPriceInr: number;
  }>;
  discountInr: number;
  gstPercent: number;
  paymentStatus: PaymentStatus;
  paidAmountInput?: number;
}

export interface InvoiceCalculationResult {
  lineItems: InvoiceLineItem[];
  subtotalInr: number;
  discountInr: number;
  taxableAmountInr: number;
  gstPercent: number;
  gstAmountInr: number;
  totalAmountInr: number;
  paidAmount: number;
  balanceInr: number;
  paymentStatus: PaymentStatus;
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatInvoiceNumber(sequenceNumber: number, year: number = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `INV-${year}-${String(safeSeq).padStart(6, '0')}`;
}

export function formatPharmacySaleNumber(sequenceNumber: number, year: number = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `PHM-${year}-${String(safeSeq).padStart(6, '0')}`;
}

export function formatInventoryItemCode(sequenceNumber: number): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `ITM-${String(safeSeq).padStart(4, '0')}`;
}

export function formatLabOrderNumber(sequenceNumber: number, year: number = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `LAB-${year}-${String(safeSeq).padStart(6, '0')}`;
}

export function computeInvoiceTotals(input: InvoiceCalculationInput): InvoiceCalculationResult {
  const normalizedLines: InvoiceLineItem[] = input.lineItems.map((item, idx) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.unitPriceInr) || 0);
    const amountInr = roundMoney(qty * unitPrice);
    return {
      id: item.id || `line_${idx + 1}`,
      category: ALL_INVOICE_CATEGORIES.includes(item.category) ? item.category : 'Other',
      description: String(item.description || '').trim(),
      quantity: qty,
      unitPriceInr: roundMoney(unitPrice),
      amountInr,
    };
  });

  const subtotalInr = roundMoney(
    normalizedLines.reduce((acc, row) => acc + row.amountInr, 0),
  );
  const rawDiscount = Math.max(0, Number(input.discountInr) || 0);
  const discountInr = roundMoney(Math.min(rawDiscount, subtotalInr));
  const taxableAmountInr = roundMoney(Math.max(0, subtotalInr - discountInr));

  const clampedGst = Math.max(0, Math.min(28, Number(input.gstPercent) || 0));
  const gstPercent = roundMoney(clampedGst);
  const gstAmountInr = roundMoney((taxableAmountInr * gstPercent) / 100);
  const totalAmountInr = roundMoney(taxableAmountInr + gstAmountInr);

  let paidAmount = 0;
  let paymentStatus: PaymentStatus = input.paymentStatus;
  if (input.paymentStatus === 'Paid') {
    paidAmount = totalAmountInr;
  } else if (input.paymentStatus === 'Unpaid') {
    paidAmount = 0;
  } else {
    const rawPaid = Math.max(0, Number(input.paidAmountInput ?? 0) || 0);
    paidAmount = roundMoney(Math.min(rawPaid, totalAmountInr));
    if (totalAmountInr > 0 && paidAmount >= totalAmountInr) {
      paymentStatus = 'Paid';
      paidAmount = totalAmountInr;
    } else if (paidAmount <= 0) {
      paymentStatus = 'Unpaid';
      paidAmount = 0;
    }
  }

  const balanceInr = roundMoney(Math.max(0, totalAmountInr - paidAmount));

  return {
    lineItems: normalizedLines,
    subtotalInr,
    discountInr,
    taxableAmountInr,
    gstPercent,
    gstAmountInr,
    totalAmountInr,
    paidAmount,
    balanceInr,
    paymentStatus,
  };
}

export function validateInvoiceInput(input: {
  patientId: string;
  invoiceIsoDate: string;
  lineItems: InvoiceLineItem[];
  discountInr: number;
  gstPercent: number;
  paymentStatus: PaymentStatus;
  paymentMode: PaymentMode;
}): string | null {
  if (!input.patientId.trim()) {
    return 'Please select a patient.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.invoiceIsoDate)) {
    return 'Please provide a valid invoice date.';
  }
  if (!input.lineItems || input.lineItems.length === 0) {
    return 'Add at least one billable line item.';
  }
  if (input.lineItems.length > 30) {
    return 'Maximum 30 line items per invoice.';
  }
  for (const item of input.lineItems) {
    if (item.description.trim().length < 2 || item.description.trim().length > 160) {
      return 'Each line item description must be between 2 and 160 characters.';
    }
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      return `Quantity must be greater than 0 for "${item.description}".`;
    }
    if (!Number.isFinite(item.unitPriceInr) || item.unitPriceInr < 0) {
      return `Unit price must be 0 or greater for "${item.description}".`;
    }
  }
  if (!Number.isFinite(input.discountInr) || input.discountInr < 0) {
    return 'Discount cannot be negative.';
  }
  if (!Number.isFinite(input.gstPercent) || input.gstPercent < 0 || input.gstPercent > 28) {
    return 'GST % must be between 0 and 28.';
  }
  if (!ALL_PAYMENT_STATUSES.includes(input.paymentStatus)) {
    return 'Invalid payment status.';
  }
  if (!ALL_PAYMENT_MODES.includes(input.paymentMode)) {
    return 'Invalid payment mode.';
  }
  return null;
}

export interface RevenuePeriodRow {
  periodKey: string; // YYYY-MM-DD or YYYY-MM
  invoiceCount: number;
  billedInr: number;
  collectedInr: number;
  pendingInr: number;
  cashCollectedInr: number;
  upiCollectedInr: number;
  cardCollectedInr: number;
}

export interface RevenueSummaryReport {
  totalBilledInr: number;
  totalCollectedInr: number;
  totalPendingInr: number;
  byDay: RevenuePeriodRow[];
  byMonth: RevenuePeriodRow[];
}

export function summarizeRevenueByDayAndMonth(
  invoices: ReadonlyArray<
    Pick<
      InvoiceRecord,
      'invoiceIsoDate' | 'totalAmountInr' | 'paidAmount' | 'balanceInr' | 'paymentMode'
    >
  >,
): RevenueSummaryReport {
  const dayMap = new Map<string, RevenuePeriodRow>();
  const monthMap = new Map<string, RevenuePeriodRow>();

  let totalBilledInr = 0;
  let totalCollectedInr = 0;
  let totalPendingInr = 0;

  const accumulate = (
    targetMap: Map<string, RevenuePeriodRow>,
    key: string,
    inv: Pick<
      InvoiceRecord,
      'totalAmountInr' | 'paidAmount' | 'balanceInr' | 'paymentMode'
    >,
  ) => {
    const existing = targetMap.get(key) ?? {
      periodKey: key,
      invoiceCount: 0,
      billedInr: 0,
      collectedInr: 0,
      pendingInr: 0,
      cashCollectedInr: 0,
      upiCollectedInr: 0,
      cardCollectedInr: 0,
    };
    existing.invoiceCount += 1;
    existing.billedInr = roundMoney(existing.billedInr + (inv.totalAmountInr || 0));
    existing.collectedInr = roundMoney(existing.collectedInr + (inv.paidAmount || 0));
    existing.pendingInr = roundMoney(existing.pendingInr + (inv.balanceInr || 0));
    if (inv.paymentMode === 'Cash') {
      existing.cashCollectedInr = roundMoney(existing.cashCollectedInr + (inv.paidAmount || 0));
    } else if (inv.paymentMode === 'UPI') {
      existing.upiCollectedInr = roundMoney(existing.upiCollectedInr + (inv.paidAmount || 0));
    } else if (inv.paymentMode === 'Card') {
      existing.cardCollectedInr = roundMoney(existing.cardCollectedInr + (inv.paidAmount || 0));
    }
    targetMap.set(key, existing);
  };

  for (const inv of invoices) {
    if (!inv.invoiceIsoDate || inv.invoiceIsoDate.length < 7) continue;
    totalBilledInr = roundMoney(totalBilledInr + (inv.totalAmountInr || 0));
    totalCollectedInr = roundMoney(totalCollectedInr + (inv.paidAmount || 0));
    totalPendingInr = roundMoney(totalPendingInr + (inv.balanceInr || 0));

    accumulate(dayMap, inv.invoiceIsoDate, inv);
    accumulate(monthMap, inv.invoiceIsoDate.slice(0, 7), inv);
  }

  return {
    totalBilledInr,
    totalCollectedInr,
    totalPendingInr,
    byDay: Array.from(dayMap.values()).sort((a, b) =>
      b.periodKey.localeCompare(a.periodKey),
    ),
    byMonth: Array.from(monthMap.values()).sort((a, b) =>
      b.periodKey.localeCompare(a.periodKey),
    ),
  };
}

// ---------- Pharmacy Expiry & Low-Stock Helpers ----------

export type MedicineAlertState = 'OK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NEAR_EXPIRY' | 'EXPIRED';

export function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
    return NaN;
  }
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
}

export function getMedicineAlerts(
  med: Pick<MedicineRecord, 'stockQty' | 'reorderLevel' | 'expiryIsoDate'>,
  referenceIsoDate: string = getTodayIsoDate(),
  nearExpiryThresholdDays = 60,
): {
  isOutOfStock: boolean;
  isLowStock: boolean;
  isExpired: boolean;
  isNearExpiry: boolean;
  daysToExpiry: number;
} {
  const daysToExpiry = daysBetweenIsoDates(referenceIsoDate, med.expiryIsoDate);
  const isOutOfStock = med.stockQty <= 0;
  const isLowStock = med.stockQty > 0 && med.stockQty <= med.reorderLevel;
  const isExpired = Number.isFinite(daysToExpiry) && daysToExpiry < 0;
  const isNearExpiry =
    Number.isFinite(daysToExpiry) &&
    daysToExpiry >= 0 &&
    daysToExpiry <= nearExpiryThresholdDays;

  return {
    isOutOfStock,
    isLowStock,
    isExpired,
    isNearExpiry,
    daysToExpiry,
  };
}

export function validateMedicinePayload(input: {
  name: string;
  genericName: string;
  batchNumber: string;
  expiryIsoDate: string;
  stockQty: number;
  reorderLevel: number;
  unitPriceInr: number;
}): string | null {
  if (input.name.trim().length < 2 || input.name.trim().length > 120) {
    return 'Medicine name must be between 2 and 120 characters.';
  }
  if (input.batchNumber.trim().length < 1 || input.batchNumber.trim().length > 40) {
    return 'Batch number is required (max 40 characters).';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expiryIsoDate)) {
    return 'Valid expiry date (YYYY-MM-DD) is required.';
  }
  if (!Number.isInteger(input.stockQty) || input.stockQty < 0 || input.stockQty > 1000000) {
    return 'Stock quantity must be a whole number (0 or higher).';
  }
  if (!Number.isInteger(input.reorderLevel) || input.reorderLevel < 0 || input.reorderLevel > 100000) {
    return 'Reorder level must be a whole number (0 or higher).';
  }
  if (!Number.isFinite(input.unitPriceInr) || input.unitPriceInr < 0 || input.unitPriceInr > 1000000) {
    return 'Unit price (INR) must be 0 or higher.';
  }
  return null;
}

export function validateInventoryItemPayload(input: {
  name: string;
  category: InventoryCategory;
  unit: string;
  stockQty: number;
  reorderLevel: number;
  unitCostInr: number;
}): string | null {
  if (input.name.trim().length < 2 || input.name.trim().length > 120) {
    return 'Item name must be between 2 and 120 characters.';
  }
  if (!ALL_INVENTORY_CATEGORIES.includes(input.category)) {
    return 'Please select a valid category.';
  }
  if (input.unit.trim().length < 1 || input.unit.trim().length > 30) {
    return 'Unit is required (max 30 characters).';
  }
  if (!Number.isInteger(input.stockQty) || input.stockQty < 0 || input.stockQty > 1000000) {
    return 'Stock quantity must be a whole number (0 or higher).';
  }
  if (!Number.isInteger(input.reorderLevel) || input.reorderLevel < 0 || input.reorderLevel > 100000) {
    return 'Reorder level must be a whole number (0 or higher).';
  }
  if (!Number.isFinite(input.unitCostInr) || input.unitCostInr < 0 || input.unitCostInr > 10000000) {
    return 'Unit cost (INR) must be 0 or higher.';
  }
  return null;
}

export function validateLabTestPayload(input: {
  testCode: string;
  name: string;
  category: string;
  sampleType: string;
  priceInr: number;
  turnaroundHours: number;
}): string | null {
  if (input.testCode.trim().length < 2 || input.testCode.trim().length > 40) {
    return 'Test code must be between 2 and 40 characters.';
  }
  if (input.name.trim().length < 2 || input.name.trim().length > 120) {
    return 'Test name must be between 2 and 120 characters.';
  }
  if (input.category.trim().length < 2 || input.category.trim().length > 60) {
    return 'Category is required.';
  }
  if (input.sampleType.trim().length < 2 || input.sampleType.trim().length > 40) {
    return 'Sample type is required.';
  }
  if (!Number.isFinite(input.priceInr) || input.priceInr < 0 || input.priceInr > 1000000) {
    return 'Test price (INR) must be 0 or higher.';
  }
  if (!Number.isFinite(input.turnaroundHours) || input.turnaroundHours < 0 || input.turnaroundHours > 720) {
    return 'Turnaround time (hours) must be between 0 and 720.';
  }
  return null;
}
