import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  InvoiceLineItem,
  InvoiceRecord,
  PatientRecord,
  PaymentMode,
  PaymentStatus,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatINR } from './formatters';
import type { ActorInfo } from './patientsService';
import {
  computeInvoiceTotals,
  formatInvoiceNumber,
  roundMoney,
} from './phase3Helpers';

export interface CreateInvoiceInput {
  patient: PatientRecord;
  invoiceIsoDate: string;
  lineItems: InvoiceLineItem[];
  discountInr: number;
  gstPercent: number;
  paymentStatus: PaymentStatus;
  paymentMode: PaymentMode;
  paidAmountInput?: number;
  notes: string;
}

export async function fetchInvoices(maxLimit = 400): Promise<InvoiceRecord[]> {
  const path = 'invoices';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<InvoiceRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createInvoice(
  input: CreateInvoiceInput,
  actor: ActorInfo,
): Promise<InvoiceRecord> {
  const path = 'invoices';
  const counterRef = doc(db, 'system', 'phase3Counters');
  const invoiceRef = doc(collection(db, path));
  const year = Number(input.invoiceIsoDate.slice(0, 4)) || new Date().getFullYear();

  const calc = computeInvoiceTotals({
    lineItems: input.lineItems,
    discountInr: input.discountInr,
    gstPercent: input.gstPercent,
    paymentStatus: input.paymentStatus,
    paidAmountInput: input.paidAmountInput,
  });

  try {
    const invoiceNumber = await runTransaction(db, async (tx) => {
      const cSnap = await tx.get(counterRef);
      const data = cSnap.exists() ? cSnap.data() : {};
      const nextInvoiceSeq = Number(data?.nextInvoiceSeq ?? 0) + 1;
      const nextSaleSeq = Number(data?.nextSaleSeq ?? 0);
      const nextLabOrderSeq = Number(data?.nextLabOrderSeq ?? 0);
      const nextInventoryItemSeq = Number(data?.nextInventoryItemSeq ?? 0);

      const generatedNumber = formatInvoiceNumber(nextInvoiceSeq, year);

      tx.set(
        counterRef,
        {
          nextInvoiceSeq,
          nextSaleSeq,
          nextLabOrderSeq,
          nextInventoryItemSeq,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(invoiceRef, {
        invoiceNumber: generatedNumber,
        invoiceIsoDate: input.invoiceIsoDate,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        patientPhone: input.patient.phone || '',
        lineItems: calc.lineItems,
        subtotalInr: calc.subtotalInr,
        discountInr: calc.discountInr,
        taxableAmountInr: calc.taxableAmountInr,
        gstPercent: calc.gstPercent,
        gstAmountInr: calc.gstAmountInr,
        totalAmountInr: calc.totalAmountInr,
        amount: calc.totalAmountInr,
        paidAmount: calc.paidAmount,
        balanceInr: calc.balanceInr,
        paymentStatus: calc.paymentStatus,
        paymentMode: input.paymentMode,
        notes: input.notes.trim(),
        createdBy: actor.uid,
        createdByUsername: actor.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return generatedNumber;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INVOICE_CREATED',
      module: 'Billing',
      details: `${invoiceNumber} · ${input.patient.uhid} (${input.patient.fullName}) · Total ${formatINR(calc.totalAmountInr)} · Paid ${formatINR(calc.paidAmount)} (${calc.paymentStatus}, ${input.paymentMode})`,
    });

    return {
      id: invoiceRef.id,
      invoiceNumber,
      invoiceIsoDate: input.invoiceIsoDate,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      patientPhone: input.patient.phone || '',
      lineItems: calc.lineItems,
      subtotalInr: calc.subtotalInr,
      discountInr: calc.discountInr,
      taxableAmountInr: calc.taxableAmountInr,
      gstPercent: calc.gstPercent,
      gstAmountInr: calc.gstAmountInr,
      totalAmountInr: calc.totalAmountInr,
      amount: calc.totalAmountInr,
      paidAmount: calc.paidAmount,
      balanceInr: calc.balanceInr,
      paymentStatus: calc.paymentStatus,
      paymentMode: input.paymentMode,
      notes: input.notes.trim(),
      createdBy: actor.uid,
      createdByUsername: actor.username,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateInvoicePayment(
  invoice: InvoiceRecord,
  paymentStatus: PaymentStatus,
  paymentMode: PaymentMode,
  paidAmountInput: number,
  notes: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `invoices/${invoice.id}`;
  const total = roundMoney(invoice.totalAmountInr);
  let nextPaid = 0;
  let nextStatus: PaymentStatus = paymentStatus;

  if (paymentStatus === 'Paid') {
    nextPaid = total;
  } else if (paymentStatus === 'Unpaid') {
    nextPaid = 0;
  } else {
    nextPaid = roundMoney(Math.max(0, Math.min(paidAmountInput, total)));
    if (total > 0 && nextPaid >= total) {
      nextPaid = total;
      nextStatus = 'Paid';
    } else if (nextPaid <= 0) {
      nextPaid = 0;
      nextStatus = 'Unpaid';
    }
  }
  const balanceInr = roundMoney(Math.max(0, total - nextPaid));

  try {
    await updateDoc(doc(db, 'invoices', invoice.id), {
      paymentStatus: nextStatus,
      paymentMode,
      paidAmount: nextPaid,
      balanceInr,
      notes: notes.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INVOICE_PAYMENT_UPDATED',
      module: 'Billing',
      details: `${invoice.invoiceNumber} · ${invoice.patientUhid} · ${nextStatus} (${paymentMode}) · Paid ${formatINR(nextPaid)} / ${formatINR(total)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteInvoiceRecord(
  invoice: InvoiceRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `invoices/${invoice.id}`;
  try {
    await deleteDoc(doc(db, 'invoices', invoice.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INVOICE_DELETED',
      module: 'Billing',
      details: `${invoice.invoiceNumber} · ${invoice.patientName} · Total ${formatINR(invoice.totalAmountInr)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
