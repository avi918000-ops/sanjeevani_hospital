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
  InventoryCategory,
  InventoryItemRecord,
  InventoryTransactionRecord,
  InventoryTxnType,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatINR } from './formatters';
import type { ActorInfo } from './patientsService';
import { formatInventoryItemCode, roundMoney } from './phase3Helpers';

export class InsufficientInventoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientInventoryError';
  }
}

export interface InventoryItemInput {
  name: string;
  category: InventoryCategory;
  unit: string;
  stockQty: number;
  reorderLevel: number;
  unitCostInr: number;
  location: string;
  supplierName: string;
}

export async function fetchInventoryItems(maxLimit = 300): Promise<InventoryItemRecord[]> {
  const path = 'inventoryItems';
  try {
    const q = query(collection(db, path), orderBy('itemCode', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<InventoryItemRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchInventoryTransactions(
  maxLimit = 200,
): Promise<InventoryTransactionRecord[]> {
  const path = 'inventoryTransactions';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<InventoryTransactionRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createInventoryItem(
  input: InventoryItemInput,
  actor: ActorInfo,
): Promise<InventoryItemRecord> {
  const path = 'inventoryItems';
  const counterRef = doc(db, 'system', 'phase3Counters');
  const itemRef = doc(collection(db, path));

  try {
    const itemCode = await runTransaction(db, async (tx) => {
      const cSnap = await tx.get(counterRef);
      const cData = cSnap.exists() ? cSnap.data() : {};
      const nextInventoryItemSeq = Number(cData?.nextInventoryItemSeq ?? 0) + 1;
      const generatedCode = formatInventoryItemCode(nextInventoryItemSeq);

      tx.set(
        counterRef,
        {
          nextInvoiceSeq: Number(cData?.nextInvoiceSeq ?? 0),
          nextSaleSeq: Number(cData?.nextSaleSeq ?? 0),
          nextLabOrderSeq: Number(cData?.nextLabOrderSeq ?? 0),
          nextInventoryItemSeq,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(itemRef, {
        itemCode: generatedCode,
        name: input.name.trim(),
        category: input.category,
        unit: input.unit.trim(),
        stockQty: Math.floor(input.stockQty),
        reorderLevel: Math.floor(input.reorderLevel),
        unitCostInr: roundMoney(input.unitCostInr),
        location: input.location.trim(),
        supplierName: input.supplierName.trim(),
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return generatedCode;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INVENTORY_ITEM_CREATED',
      module: 'Inventory',
      details: `${itemCode} · ${input.name.trim()} (${input.category}) · Initial stock ${Math.floor(input.stockQty)} ${input.unit.trim()} @ ${formatINR(input.unitCostInr)}`,
    });

    return {
      id: itemRef.id,
      itemCode,
      name: input.name.trim(),
      category: input.category,
      unit: input.unit.trim(),
      stockQty: Math.floor(input.stockQty),
      reorderLevel: Math.floor(input.reorderLevel),
      unitCostInr: roundMoney(input.unitCostInr),
      location: input.location.trim(),
      supplierName: input.supplierName.trim(),
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateInventoryItem(
  item: InventoryItemRecord,
  input: InventoryItemInput,
  actor: ActorInfo,
): Promise<void> {
  const path = `inventoryItems/${item.id}`;
  try {
    await updateDoc(doc(db, 'inventoryItems', item.id), {
      name: input.name.trim(),
      category: input.category,
      unit: input.unit.trim(),
      stockQty: Math.floor(input.stockQty),
      reorderLevel: Math.floor(input.reorderLevel),
      unitCostInr: roundMoney(input.unitCostInr),
      location: input.location.trim(),
      supplierName: input.supplierName.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INVENTORY_ITEM_UPDATED',
      module: 'Inventory',
      details: `${item.itemCode} · ${input.name.trim()} · Reorder ${Math.floor(input.reorderLevel)} · Cost ${formatINR(input.unitCostInr)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordInventoryMovement(
  input: {
    item: InventoryItemRecord;
    type: InventoryTxnType;
    quantity: number;
    txnIsoDate: string;
    reference: string;
  },
  actor: ActorInfo,
): Promise<void> {
  const path = 'inventoryTransactions';
  const qty = Math.floor(input.quantity);
  if (qty <= 0) {
    throw new InsufficientInventoryError('Quantity must be at least 1.');
  }

  const itemRef = doc(db, 'inventoryItems', input.item.id);
  const txnRef = doc(collection(db, path));

  try {
    const { previousStock, newStock } = await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      if (!snap.exists()) {
        throw new InsufficientInventoryError('Inventory item does not exist.');
      }
      const current = snap.data() as Omit<InventoryItemRecord, 'id'>;
      const prev = Math.floor(current.stockQty);
      const next = input.type === 'STOCK_IN' ? prev + qty : prev - qty;

      if (next < 0) {
        throw new InsufficientInventoryError(
          `Cannot issue ${qty} ${current.unit}(s) of ${current.name}; only ${prev} available.`,
        );
      }

      tx.update(itemRef, {
        stockQty: next,
        updatedAt: serverTimestamp(),
      });

      tx.set(txnRef, {
        itemId: snap.id,
        itemCode: current.itemCode,
        itemName: current.name,
        type: input.type,
        quantity: qty,
        previousStock: prev,
        newStock: next,
        txnIsoDate: input.txnIsoDate,
        reference: input.reference.trim(),
        performedBy: actor.uid,
        performedByUsername: actor.username,
        createdAt: serverTimestamp(),
      });

      return { previousStock: prev, newStock: next };
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: input.type === 'STOCK_IN' ? 'INVENTORY_STOCK_IN' : 'INVENTORY_STOCK_OUT',
      module: 'Inventory',
      details: `${input.item.itemCode} (${input.item.name}): ${input.type === 'STOCK_IN' ? '+' : '-'}${qty} (${previousStock} -> ${newStock})${input.reference.trim() ? ` · ${input.reference.trim()}` : ''}`,
    });
  } catch (err) {
    if (err instanceof InsufficientInventoryError) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleInventoryItemActive(
  item: InventoryItemRecord,
  nextActive: boolean,
  actor: ActorInfo,
): Promise<void> {
  const path = `inventoryItems/${item.id}`;
  try {
    await updateDoc(doc(db, 'inventoryItems', item.id), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: nextActive ? 'INVENTORY_ITEM_ACTIVATED' : 'INVENTORY_ITEM_DEACTIVATED',
      module: 'Inventory',
      details: `${item.itemCode} · ${item.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteInventoryItemRecord(
  item: InventoryItemRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `inventoryItems/${item.id}`;
  try {
    await deleteDoc(doc(db, 'inventoryItems', item.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INVENTORY_ITEM_DELETED',
      module: 'Inventory',
      details: `${item.itemCode} · ${item.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
