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
  LabOrderRecord,
  LabResultFlag,
  LabTestRecord,
  PatientRecord,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatINR } from './formatters';
import type { ActorInfo } from './patientsService';
import { formatLabOrderNumber, roundMoney } from './phase3Helpers';

export interface LabTestInput {
  testCode: string;
  name: string;
  category: string;
  sampleType: string;
  normalRange: string;
  unit: string;
  priceInr: number;
  turnaroundHours: number;
}

export async function fetchLabTests(maxLimit = 250): Promise<LabTestRecord[]> {
  const path = 'labTests';
  try {
    const q = query(collection(db, path), orderBy('name', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LabTestRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchLabOrders(maxLimit = 300): Promise<LabOrderRecord[]> {
  const path = 'labOrders';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LabOrderRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createLabTest(
  input: LabTestInput,
  actor: ActorInfo,
): Promise<LabTestRecord> {
  const path = 'labTests';
  const testRef = doc(collection(db, path));
  const cleanCode = input.testCode.trim().toUpperCase();

  try {
    await runTransaction(db, async (tx) => {
      tx.set(testRef, {
        testCode: cleanCode,
        name: input.name.trim(),
        category: input.category.trim(),
        sampleType: input.sampleType.trim(),
        normalRange: input.normalRange.trim(),
        unit: input.unit.trim(),
        priceInr: roundMoney(input.priceInr),
        turnaroundHours: Math.max(0, Number(input.turnaroundHours) || 0),
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'LAB_TEST_CREATED',
      module: 'Laboratory',
      details: `${cleanCode} · ${input.name.trim()} (${input.category}) · ${formatINR(input.priceInr)}`,
    });

    return {
      id: testRef.id,
      testCode: cleanCode,
      name: input.name.trim(),
      category: input.category.trim(),
      sampleType: input.sampleType.trim(),
      normalRange: input.normalRange.trim(),
      unit: input.unit.trim(),
      priceInr: roundMoney(input.priceInr),
      turnaroundHours: Math.max(0, Number(input.turnaroundHours) || 0),
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateLabTest(
  test: LabTestRecord,
  input: LabTestInput,
  actor: ActorInfo,
): Promise<void> {
  const path = `labTests/${test.id}`;
  const cleanCode = input.testCode.trim().toUpperCase();
  try {
    await updateDoc(doc(db, 'labTests', test.id), {
      testCode: cleanCode,
      name: input.name.trim(),
      category: input.category.trim(),
      sampleType: input.sampleType.trim(),
      normalRange: input.normalRange.trim(),
      unit: input.unit.trim(),
      priceInr: roundMoney(input.priceInr),
      turnaroundHours: Math.max(0, Number(input.turnaroundHours) || 0),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'LAB_TEST_UPDATED',
      module: 'Laboratory',
      details: `${cleanCode} · ${input.name.trim()} · ${formatINR(input.priceInr)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleLabTestActive(
  test: LabTestRecord,
  nextActive: boolean,
  actor: ActorInfo,
): Promise<void> {
  const path = `labTests/${test.id}`;
  try {
    await updateDoc(doc(db, 'labTests', test.id), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: nextActive ? 'LAB_TEST_ACTIVATED' : 'LAB_TEST_DEACTIVATED',
      module: 'Laboratory',
      details: `${test.testCode} · ${test.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createLabOrder(
  input: {
    patient: PatientRecord;
    test: LabTestRecord;
    orderIsoDate: string;
    doctorName: string;
    remarks: string;
  },
  actor: ActorInfo,
): Promise<LabOrderRecord> {
  const path = 'labOrders';
  const counterRef = doc(db, 'system', 'phase3Counters');
  const orderRef = doc(collection(db, path));
  const year = Number(input.orderIsoDate.slice(0, 4)) || new Date().getFullYear();

  try {
    const orderNumber = await runTransaction(db, async (tx) => {
      const cSnap = await tx.get(counterRef);
      const cData = cSnap.exists() ? cSnap.data() : {};
      const nextLabOrderSeq = Number(cData?.nextLabOrderSeq ?? 0) + 1;
      const generatedOrderNumber = formatLabOrderNumber(nextLabOrderSeq, year);

      tx.set(
        counterRef,
        {
          nextInvoiceSeq: Number(cData?.nextInvoiceSeq ?? 0),
          nextSaleSeq: Number(cData?.nextSaleSeq ?? 0),
          nextLabOrderSeq,
          nextInventoryItemSeq: Number(cData?.nextInventoryItemSeq ?? 0),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(orderRef, {
        orderNumber: generatedOrderNumber,
        orderIsoDate: input.orderIsoDate,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        patientAge: input.patient.age,
        patientGender: input.patient.gender,
        doctorName: input.doctorName.trim(),
        testId: input.test.id,
        testCode: input.test.testCode,
        testName: input.test.name,
        sampleType: input.test.sampleType,
        normalRange: input.test.normalRange,
        unit: input.test.unit,
        priceInr: input.test.priceInr,
        status: 'Ordered',
        sampleCollectedIsoDate: '',
        completedIsoDate: '',
        resultValue: '',
        resultFlag: 'Pending',
        remarks: input.remarks.trim(),
        verifiedByName: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return generatedOrderNumber;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'LAB_ORDER_CREATED',
      module: 'Laboratory',
      details: `${orderNumber} · ${input.patient.uhid} (${input.patient.fullName}) · ${input.test.testCode} (${input.test.name}) · ${formatINR(input.test.priceInr)}`,
    });

    return {
      id: orderRef.id,
      orderNumber,
      orderIsoDate: input.orderIsoDate,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      patientAge: input.patient.age,
      patientGender: input.patient.gender,
      doctorName: input.doctorName.trim(),
      testId: input.test.id,
      testCode: input.test.testCode,
      testName: input.test.name,
      sampleType: input.test.sampleType,
      normalRange: input.test.normalRange,
      unit: input.test.unit,
      priceInr: input.test.priceInr,
      status: 'Ordered',
      sampleCollectedIsoDate: '',
      completedIsoDate: '',
      resultValue: '',
      resultFlag: 'Pending',
      remarks: input.remarks.trim(),
      verifiedByName: '',
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markLabSampleCollected(
  order: LabOrderRecord,
  collectedIsoDate: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `labOrders/${order.id}`;
  try {
    await updateDoc(doc(db, 'labOrders', order.id), {
      status: 'Sample collected',
      sampleCollectedIsoDate: collectedIsoDate,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'LAB_SAMPLE_COLLECTED',
      module: 'Laboratory',
      details: `${order.orderNumber} · ${order.patientUhid} · ${order.testCode}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitLabResult(
  order: LabOrderRecord,
  input: {
    resultValue: string;
    resultFlag: LabResultFlag;
    remarks: string;
    verifiedByName: string;
    completedIsoDate: string;
  },
  actor: ActorInfo,
): Promise<void> {
  const path = `labOrders/${order.id}`;
  try {
    await updateDoc(doc(db, 'labOrders', order.id), {
      status: 'Completed',
      sampleCollectedIsoDate: order.sampleCollectedIsoDate || input.completedIsoDate,
      completedIsoDate: input.completedIsoDate,
      resultValue: input.resultValue.trim(),
      resultFlag: input.resultFlag,
      remarks: input.remarks.trim(),
      verifiedByName: input.verifiedByName.trim() || actor.username,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'LAB_RESULT_COMPLETED',
      module: 'Laboratory',
      details: `${order.orderNumber} · ${order.testCode} · Result: ${input.resultValue.trim()} (${input.resultFlag})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteLabOrderRecord(
  order: LabOrderRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `labOrders/${order.id}`;
  try {
    await deleteDoc(doc(db, 'labOrders', order.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'LAB_ORDER_DELETED',
      module: 'Laboratory',
      details: `${order.orderNumber} · ${order.patientName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
