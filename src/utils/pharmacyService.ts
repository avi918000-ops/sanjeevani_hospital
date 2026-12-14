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
  MedicineRecord,
  PatientRecord,
  PaymentMode,
  PharmacySaleLineItem,
  PharmacySaleRecord,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatINR } from './formatters';
import type { ActorInfo } from './patientsService';
import { formatPharmacySaleNumber, roundMoney } from './phase3Helpers';

export class InsufficientStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientStockError';
  }
}

export interface MedicineInput {
  name: string;
  genericName: string;
  batchNumber: string;
  expiryIsoDate: string;
  stockQty: number;
  reorderLevel: number;
  unitPriceInr: number;
  manufacturer: string;
}

export async function fetchMedicines(maxLimit = 300): Promise<MedicineRecord[]> {
  const path = 'medicines';
  try {
    const q = query(collection(db, path), orderBy('name', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<MedicineRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchPharmacySales(maxLimit = 200): Promise<PharmacySaleRecord[]> {
  const path = 'pharmacySales';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PharmacySaleRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createMedicine(
  input: MedicineInput,
  actor: ActorInfo,
): Promise<MedicineRecord> {
  const path = 'medicines';
  const medRef = doc(collection(db, path));
  try {
    await runTransaction(db, async (tx) => {
      tx.set(medRef, {
        name: input.name.trim(),
        genericName: input.genericName.trim(),
        batchNumber: input.batchNumber.trim(),
        expiryIsoDate: input.expiryIsoDate,
        stockQty: Math.floor(input.stockQty),
        reorderLevel: Math.floor(input.reorderLevel),
        unitPriceInr: roundMoney(input.unitPriceInr),
        manufacturer: input.manufacturer.trim(),
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'MEDICINE_CREATED',
      module: 'Pharmacy',
      details: `${input.name.trim()} (Batch ${input.batchNumber.trim()}) · Stock ${Math.floor(input.stockQty)} @ ${formatINR(input.unitPriceInr)}`,
    });

    return {
      id: medRef.id,
      name: input.name.trim(),
      genericName: input.genericName.trim(),
      batchNumber: input.batchNumber.trim(),
      expiryIsoDate: input.expiryIsoDate,
      stockQty: Math.floor(input.stockQty),
      reorderLevel: Math.floor(input.reorderLevel),
      unitPriceInr: roundMoney(input.unitPriceInr),
      manufacturer: input.manufacturer.trim(),
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMedicine(
  medicine: MedicineRecord,
  input: MedicineInput,
  actor: ActorInfo,
): Promise<void> {
  const path = `medicines/${medicine.id}`;
  try {
    await updateDoc(doc(db, 'medicines', medicine.id), {
      name: input.name.trim(),
      genericName: input.genericName.trim(),
      batchNumber: input.batchNumber.trim(),
      expiryIsoDate: input.expiryIsoDate,
      stockQty: Math.floor(input.stockQty),
      reorderLevel: Math.floor(input.reorderLevel),
      unitPriceInr: roundMoney(input.unitPriceInr),
      manufacturer: input.manufacturer.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'MEDICINE_UPDATED',
      module: 'Pharmacy',
      details: `${input.name.trim()} (Batch ${input.batchNumber.trim()}) · Stock ${Math.floor(input.stockQty)} @ ${formatINR(input.unitPriceInr)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleMedicineActive(
  medicine: MedicineRecord,
  nextActive: boolean,
  actor: ActorInfo,
): Promise<void> {
  const path = `medicines/${medicine.id}`;
  try {
    await updateDoc(doc(db, 'medicines', medicine.id), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: nextActive ? 'MEDICINE_ACTIVATED' : 'MEDICINE_DEACTIVATED',
      module: 'Pharmacy',
      details: `${medicine.name} (Batch ${medicine.batchNumber})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMedicineRecord(
  medicine: MedicineRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `medicines/${medicine.id}`;
  try {
    await deleteDoc(doc(db, 'medicines', medicine.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'MEDICINE_DELETED',
      module: 'Pharmacy',
      details: `${medicine.name} (Batch ${medicine.batchNumber})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface DispenseCartEntry {
  medicineId: string;
  quantity: number;
}

export async function dispenseMedicinesToPatient(
  input: {
    patient: PatientRecord;
    saleIsoDate: string;
    cart: DispenseCartEntry[];
    paymentMode: PaymentMode;
    notes: string;
  },
  actor: ActorInfo,
): Promise<PharmacySaleRecord> {
  const path = 'pharmacySales';
  if (!input.cart.length) {
    throw new InsufficientStockError('Add at least one medicine to dispense.');
  }

  const counterRef = doc(db, 'system', 'phase3Counters');
  const saleRef = doc(collection(db, path));
  const year = Number(input.saleIsoDate.slice(0, 4)) || new Date().getFullYear();

  try {
    const result = await runTransaction(db, async (tx) => {
      // Firestore rule: execute all reads before any writes inside a transaction
      const cSnap = await tx.get(counterRef);
      const medSnaps = await Promise.all(
        input.cart.map((entry) => tx.get(doc(db, 'medicines', entry.medicineId))),
      );

      const saleItems: PharmacySaleLineItem[] = [];
      let totalAmountInr = 0;

      const stockUpdates: Array<{
        ref: ReturnType<typeof doc>;
        nextStock: number;
      }> = [];

      for (let i = 0; i < input.cart.length; i++) {
        const entry = input.cart[i];
        const snap = medSnaps[i];
        if (!snap.exists()) {
          throw new InsufficientStockError('One of the selected medicines no longer exists.');
        }
        const med = snap.data() as Omit<MedicineRecord, 'id'>;
        const qty = Math.floor(entry.quantity);
        if (qty <= 0) {
          throw new InsufficientStockError(`Quantity must be greater than 0 for ${med.name}.`);
        }
        if (med.expiryIsoDate < input.saleIsoDate) {
          throw new InsufficientStockError(
            `${med.name} (Batch ${med.batchNumber}) expired on ${med.expiryIsoDate} and cannot be dispensed.`,
          );
        }
        if (med.stockQty < qty) {
          throw new InsufficientStockError(
            `Insufficient stock for ${med.name} (Available: ${med.stockQty}, Requested: ${qty}).`,
          );
        }

        const lineTotalInr = roundMoney(qty * med.unitPriceInr);
        totalAmountInr = roundMoney(totalAmountInr + lineTotalInr);

        saleItems.push({
          medicineId: snap.id,
          medicineName: med.name,
          batchNumber: med.batchNumber,
          expiryIsoDate: med.expiryIsoDate,
          quantity: qty,
          unitPriceInr: med.unitPriceInr,
          lineTotalInr,
        });

        stockUpdates.push({
          ref: doc(db, 'medicines', snap.id),
          nextStock: med.stockQty - qty,
        });
      }

      const cData = cSnap.exists() ? cSnap.data() : {};
      const nextSaleSeq = Number(cData?.nextSaleSeq ?? 0) + 1;
      const saleNumber = formatPharmacySaleNumber(nextSaleSeq, year);

      tx.set(
        counterRef,
        {
          nextInvoiceSeq: Number(cData?.nextInvoiceSeq ?? 0),
          nextSaleSeq,
          nextLabOrderSeq: Number(cData?.nextLabOrderSeq ?? 0),
          nextInventoryItemSeq: Number(cData?.nextInventoryItemSeq ?? 0),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      for (const upd of stockUpdates) {
        tx.update(upd.ref, {
          stockQty: upd.nextStock,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(saleRef, {
        saleNumber,
        saleIsoDate: input.saleIsoDate,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        items: saleItems,
        totalAmountInr,
        paymentMode: input.paymentMode,
        notes: input.notes.trim(),
        createdBy: actor.uid,
        createdByUsername: actor.username,
        createdAt: serverTimestamp(),
      });

      return { saleNumber, saleItems, totalAmountInr };
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PHARMACY_SALE_COMPLETED',
      module: 'Pharmacy',
      details: `${result.saleNumber} · ${input.patient.uhid} (${input.patient.fullName}) · ${result.saleItems.length} medicine(s) · Total ${formatINR(result.totalAmountInr)} (${input.paymentMode})`,
    });

    return {
      id: saleRef.id,
      saleNumber: result.saleNumber,
      saleIsoDate: input.saleIsoDate,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      items: result.saleItems,
      totalAmountInr: result.totalAmountInr,
      paymentMode: input.paymentMode,
      notes: input.notes.trim(),
      createdBy: actor.uid,
      createdByUsername: actor.username,
    };
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
