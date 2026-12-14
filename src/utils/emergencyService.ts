import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  EmergencyCaseRecord,
  EmergencyStatus,
  TriageLevel,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import type { ActorInfo } from './patientsService';
import { formatEmergencyNumber, sortEmergencyQueue } from './phase4Helpers';

export interface EmergencyInput {
  arrivalIsoDate: string;
  arrivalTime: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  patientPhone: string;
  triageLevel: TriageLevel;
  chiefComplaint: string;
  vitalsSummary: string;
  assignedDoctorName: string;
  notes: string;
}

export function subscribeEmergencyQueue(
  onData: (cases: EmergencyCaseRecord[]) => void,
  onError: (err: unknown) => void,
  maxLimit = 200,
): Unsubscribe {
  const q = query(
    collection(db, 'emergencies'),
    orderBy('createdAt', 'desc'),
    limit(maxLimit),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<EmergencyCaseRecord, 'id'>),
      }));
      onData(sortEmergencyQueue(items));
    },
    (err) => {
      onError(err);
    },
  );
}

export async function fetchEmergencyCases(maxLimit = 200): Promise<EmergencyCaseRecord[]> {
  const path = 'emergencies';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<EmergencyCaseRecord, 'id'>),
    }));
    return sortEmergencyQueue(items);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function registerEmergencyCase(
  input: EmergencyInput,
  actor: ActorInfo,
): Promise<EmergencyCaseRecord> {
  const path = 'emergencies';
  try {
    const counterRef = doc(db, 'system', 'phase4Counters');
    const emgRef = doc(collection(db, path));
    const year = Number(input.arrivalIsoDate.slice(0, 4)) || new Date().getFullYear();

    const emergencyNumber = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextAdmissionSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextAdmissionSeq ?? 0)
        : 0;
      const nextEmergencySeq =
        (counterSnap.exists() ? Number(counterSnap.data()?.nextEmergencySeq ?? 0) : 0) + 1;
      const nextSurgerySeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextSurgerySeq ?? 0)
        : 0;
      const nextTripSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextTripSeq ?? 0)
        : 0;

      const assignedNo = formatEmergencyNumber(nextEmergencySeq, year);

      tx.set(
        counterRef,
        {
          nextAdmissionSeq,
          nextEmergencySeq,
          nextSurgerySeq,
          nextTripSeq,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(emgRef, {
        emergencyNumber: assignedNo,
        arrivalIsoDate: input.arrivalIsoDate,
        arrivalTime: input.arrivalTime.trim(),
        patientId: input.patientId.trim(),
        patientUhid: input.patientUhid.trim(),
        patientName: input.patientName.trim(),
        patientAge: Math.floor(Number(input.patientAge)),
        patientGender: input.patientGender.trim() || 'Other',
        patientPhone: input.patientPhone.trim(),
        triageLevel: input.triageLevel,
        chiefComplaint: input.chiefComplaint.trim(),
        vitalsSummary: input.vitalsSummary.trim(),
        assignedDoctorName: input.assignedDoctorName.trim(),
        status: 'Waiting' as EmergencyStatus,
        notes: input.notes.trim(),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return assignedNo;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'EMERGENCY_REGISTERED',
      module: 'Emergency',
      details: `${emergencyNumber} [${input.triageLevel}] · ${input.patientName.trim()} — ${input.chiefComplaint.trim()}`,
    });

    return {
      id: emgRef.id,
      emergencyNumber,
      arrivalIsoDate: input.arrivalIsoDate,
      arrivalTime: input.arrivalTime.trim(),
      patientId: input.patientId.trim(),
      patientUhid: input.patientUhid.trim(),
      patientName: input.patientName.trim(),
      patientAge: Math.floor(Number(input.patientAge)),
      patientGender: input.patientGender.trim() || 'Other',
      patientPhone: input.patientPhone.trim(),
      triageLevel: input.triageLevel,
      chiefComplaint: input.chiefComplaint.trim(),
      vitalsSummary: input.vitalsSummary.trim(),
      assignedDoctorName: input.assignedDoctorName.trim(),
      status: 'Waiting',
      notes: input.notes.trim(),
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateEmergencyCase(
  emgId: string,
  emergencyNumber: string,
  updates: {
    triageLevel: TriageLevel;
    status: EmergencyStatus;
    vitalsSummary: string;
    assignedDoctorName: string;
    notes: string;
  },
  actor: ActorInfo,
): Promise<void> {
  const path = `emergencies/${emgId}`;
  try {
    await updateDoc(doc(db, 'emergencies', emgId), {
      triageLevel: updates.triageLevel,
      status: updates.status,
      vitalsSummary: updates.vitalsSummary.trim(),
      assignedDoctorName: updates.assignedDoctorName.trim(),
      notes: updates.notes.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'EMERGENCY_UPDATED',
      module: 'Emergency',
      details: `${emergencyNumber} -> [${updates.triageLevel}] ${updates.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteEmergencyCaseRecord(
  emgId: string,
  label: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `emergencies/${emgId}`;
  try {
    await deleteDoc(doc(db, 'emergencies', emgId));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'EMERGENCY_DELETED',
      module: 'Emergency',
      details: label,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
