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
  PatientRecord,
  RadiologyModality,
  RadiologyOrderRecord,
  RadiologyOrderStatus,
  RadiologyPriority,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatINR } from './formatters';
import type { ActorInfo } from './patientsService';
import {
  formatRadiologyOrderNumber,
  validateRadiologyOrderPayload,
} from './phase5Helpers';

const PHASE5_COUNTERS_DOC = doc(db, 'system', 'phase5Counters');

export interface RadiologyOrderInput {
  orderIsoDate: string;
  patient: PatientRecord;
  doctorName: string;
  modality: RadiologyModality;
  studyName: string;
  clinicalIndication: string;
  priority: RadiologyPriority;
  priceInr: number;
}

export interface RadiologyReportUpdate {
  status: RadiologyOrderStatus;
  performedIsoDate: string;
  completedIsoDate: string;
  findingsText: string;
  impressionText: string;
  radiologistName: string;
}

export async function fetchRadiologyOrders(
  maxLimit = 300,
): Promise<RadiologyOrderRecord[]> {
  const path = 'radiologyOrders';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RadiologyOrderRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createRadiologyOrder(
  input: RadiologyOrderInput,
  actor: ActorInfo,
): Promise<RadiologyOrderRecord> {
  const validationErr = validateRadiologyOrderPayload({
    patientId: input.patient.id,
    studyName: input.studyName,
    orderIsoDate: input.orderIsoDate,
    priceInr: input.priceInr,
  });
  if (validationErr) throw new Error(validationErr);

  const path = 'radiologyOrders';
  const orderRef = doc(collection(db, path));
  let assignedNumber = '';
  const year = Number(input.orderIsoDate.slice(0, 4)) || new Date().getFullYear();

  try {
    await runTransaction(db, async (tx) => {
      const countersSnap = await tx.get(PHASE5_COUNTERS_DOC);
      const current = countersSnap.exists()
        ? (countersSnap.data() as {
            nextStaffSeq?: number;
            nextClaimSeq?: number;
            nextBloodUnitSeq?: number;
            nextRadiologySeq?: number;
          })
        : { nextStaffSeq: 0, nextClaimSeq: 0, nextBloodUnitSeq: 0, nextRadiologySeq: 0 };

      const nextSeq = Number(current.nextRadiologySeq ?? 0) + 1;
      assignedNumber = formatRadiologyOrderNumber(nextSeq, year);

      tx.set(PHASE5_COUNTERS_DOC, {
        nextStaffSeq: Number(current.nextStaffSeq ?? 0),
        nextClaimSeq: Number(current.nextClaimSeq ?? 0),
        nextBloodUnitSeq: Number(current.nextBloodUnitSeq ?? 0),
        nextRadiologySeq: nextSeq,
        updatedAt: serverTimestamp(),
      });

      tx.set(orderRef, {
        orderNumber: assignedNumber,
        orderIsoDate: input.orderIsoDate,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        patientAge: input.patient.age,
        patientGender: input.patient.gender,
        doctorName: input.doctorName.trim(),
        modality: input.modality,
        studyName: input.studyName.trim(),
        clinicalIndication: input.clinicalIndication.trim(),
        priority: input.priority,
        status: 'Ordered',
        performedIsoDate: '',
        completedIsoDate: '',
        findingsText: '',
        impressionText: '',
        radiologistName: '',
        priceInr: Math.max(0, Number(input.priceInr) || 0),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'RADIOLOGY_ORDER_CREATED',
      module: 'Radiology',
      details: `${assignedNumber} · ${input.modality} ${input.studyName.trim()} for ${input.patient.uhid} ${input.patient.fullName} (${formatINR(input.priceInr)})`,
    });

    return {
      id: orderRef.id,
      orderNumber: assignedNumber,
      orderIsoDate: input.orderIsoDate,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      patientAge: input.patient.age,
      patientGender: input.patient.gender,
      doctorName: input.doctorName.trim(),
      modality: input.modality,
      studyName: input.studyName.trim(),
      clinicalIndication: input.clinicalIndication.trim(),
      priority: input.priority,
      status: 'Ordered',
      performedIsoDate: '',
      completedIsoDate: '',
      findingsText: '',
      impressionText: '',
      radiologistName: '',
      priceInr: Math.max(0, Number(input.priceInr) || 0),
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRadiologyOrderReport(
  order: RadiologyOrderRecord,
  updates: RadiologyReportUpdate,
  actor: ActorInfo,
): Promise<void> {
  if (
    updates.status === 'Completed' &&
    updates.findingsText.trim().length < 3 &&
    updates.impressionText.trim().length < 3
  ) {
    throw new Error('Completed imaging reports must include findings or an impression.');
  }

  const path = `radiologyOrders/${order.id}`;
  try {
    await updateDoc(doc(db, 'radiologyOrders', order.id), {
      status: updates.status,
      performedIsoDate: updates.performedIsoDate,
      completedIsoDate: updates.completedIsoDate,
      findingsText: updates.findingsText.trim(),
      impressionText: updates.impressionText.trim(),
      radiologistName: updates.radiologistName.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'RADIOLOGY_ORDER_UPDATED',
      module: 'Radiology',
      details: `${order.orderNumber} (${order.modality} - ${order.studyName}) -> ${updates.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRadiologyOrder(
  order: RadiologyOrderRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `radiologyOrders/${order.id}`;
  try {
    await deleteDoc(doc(db, 'radiologyOrders', order.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'RADIOLOGY_ORDER_DELETED',
      module: 'Radiology',
      details: `${order.orderNumber} · ${order.patientName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
