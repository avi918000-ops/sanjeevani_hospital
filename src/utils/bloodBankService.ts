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
  BloodBankGroup,
  BloodComponentType,
  BloodIssueLogRecord,
  BloodUnitRecord,
  BloodUnitStatus,
  PatientRecord,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { getTodayIsoDate } from './formatters';
import type { ActorInfo } from './patientsService';
import {
  formatBloodUnitNumber,
  validateBloodIssueEligibility,
} from './phase5Helpers';

const PHASE5_COUNTERS_DOC = doc(db, 'system', 'phase5Counters');

export interface BloodUnitInput {
  bagNumber: string;
  bloodGroup: BloodBankGroup;
  componentType: BloodComponentType;
  volumeMl: number;
  donorName: string;
  donorPhone: string;
  collectionIsoDate: string;
  expiryIsoDate: string;
  initialStatus: 'Available' | 'Quarantined';
}

export interface IssueBloodUnitInput {
  unit: BloodUnitRecord;
  patient: PatientRecord;
  doctorName: string;
  issueIsoDate: string;
  crossMatchRef: string;
  notes: string;
  issuedByName: string;
}

export async function fetchBloodUnits(maxLimit = 300): Promise<BloodUnitRecord[]> {
  const path = 'bloodUnits';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<BloodUnitRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchBloodIssueLogs(
  maxLimit = 250,
): Promise<BloodIssueLogRecord[]> {
  const path = 'bloodIssues';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<BloodIssueLogRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createBloodUnit(
  input: BloodUnitInput,
  actor: ActorInfo,
): Promise<BloodUnitRecord> {
  if (input.bagNumber.trim().length < 2) {
    throw new Error('Bag number is required.');
  }
  if (input.expiryIsoDate < input.collectionIsoDate) {
    throw new Error('Expiry date must be on or after the collection date.');
  }
  if (!Number.isFinite(input.volumeMl) || input.volumeMl < 50 || input.volumeMl > 1000) {
    throw new Error('Unit volume must be between 50 mL and 1000 mL.');
  }

  const path = 'bloodUnits';
  const unitRef = doc(collection(db, path));
  let assignedNumber = '';
  const year = Number(input.collectionIsoDate.slice(0, 4)) || new Date().getFullYear();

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

      const nextSeq = Number(current.nextBloodUnitSeq ?? 0) + 1;
      assignedNumber = formatBloodUnitNumber(nextSeq, year);

      tx.set(PHASE5_COUNTERS_DOC, {
        nextStaffSeq: Number(current.nextStaffSeq ?? 0),
        nextClaimSeq: Number(current.nextClaimSeq ?? 0),
        nextBloodUnitSeq: nextSeq,
        nextRadiologySeq: Number(current.nextRadiologySeq ?? 0),
        updatedAt: serverTimestamp(),
      });

      tx.set(unitRef, {
        unitNumber: assignedNumber,
        bagNumber: input.bagNumber.trim().toUpperCase(),
        bloodGroup: input.bloodGroup,
        componentType: input.componentType,
        volumeMl: Math.round(input.volumeMl),
        donorName: input.donorName.trim(),
        donorPhone: input.donorPhone.trim(),
        collectionIsoDate: input.collectionIsoDate,
        expiryIsoDate: input.expiryIsoDate,
        status: input.initialStatus,
        issuedToPatientId: '',
        issuedToPatientUhid: '',
        issuedToPatientName: '',
        issuedIsoDate: '',
        issuedNotes: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BLOOD_UNIT_ADDED',
      module: 'Blood Bank',
      details: `${assignedNumber} (Bag ${input.bagNumber.trim().toUpperCase()}) · ${input.bloodGroup} ${input.componentType} (${Math.round(input.volumeMl)} mL, Exp ${input.expiryIsoDate})`,
    });

    return {
      id: unitRef.id,
      unitNumber: assignedNumber,
      bagNumber: input.bagNumber.trim().toUpperCase(),
      bloodGroup: input.bloodGroup,
      componentType: input.componentType,
      volumeMl: Math.round(input.volumeMl),
      donorName: input.donorName.trim(),
      donorPhone: input.donorPhone.trim(),
      collectionIsoDate: input.collectionIsoDate,
      expiryIsoDate: input.expiryIsoDate,
      status: input.initialStatus,
      issuedToPatientId: '',
      issuedToPatientUhid: '',
      issuedToPatientName: '',
      issuedIsoDate: '',
      issuedNotes: '',
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function issueBloodUnitToPatient(
  input: IssueBloodUnitInput,
  actor: ActorInfo,
): Promise<void> {
  const todayIso = getTodayIsoDate();
  const unitRef = doc(db, 'bloodUnits', input.unit.id);
  const issueRef = doc(collection(db, 'bloodIssues'));
  const path = `bloodUnits/${input.unit.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const liveUnitSnap = await tx.get(unitRef);
      if (!liveUnitSnap.exists()) {
        throw new Error('Blood unit record no longer exists.');
      }
      const liveUnit = liveUnitSnap.data() as Omit<BloodUnitRecord, 'id'>;
      const eligibilityErr = validateBloodIssueEligibility(
        {
          status: liveUnit.status,
          expiryIsoDate: liveUnit.expiryIsoDate,
          unitNumber: liveUnit.unitNumber,
        },
        todayIso,
      );
      if (eligibilityErr) {
        throw new Error(eligibilityErr);
      }

      tx.update(unitRef, {
        status: 'Issued',
        issuedToPatientId: input.patient.id,
        issuedToPatientUhid: input.patient.uhid,
        issuedToPatientName: input.patient.fullName,
        issuedIsoDate: input.issueIsoDate,
        issuedNotes: input.notes.trim(),
        updatedAt: serverTimestamp(),
      });

      tx.set(issueRef, {
        unitId: input.unit.id,
        unitNumber: liveUnit.unitNumber,
        bagNumber: liveUnit.bagNumber,
        bloodGroup: liveUnit.bloodGroup,
        componentType: liveUnit.componentType,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        doctorName: input.doctorName.trim(),
        issueIsoDate: input.issueIsoDate,
        crossMatchRef: input.crossMatchRef.trim(),
        notes: input.notes.trim(),
        issuedByUid: actor.uid,
        issuedByName: input.issuedByName.trim() || actor.username,
        createdAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BLOOD_UNIT_ISSUED',
      module: 'Blood Bank',
      details: `${input.unit.unitNumber} (${input.unit.bloodGroup} ${input.unit.componentType}) issued to ${input.patient.uhid} ${input.patient.fullName}`,
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('cannot be issued') || err.message.includes('expired'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBloodUnitStatus(
  unit: BloodUnitRecord,
  nextStatus: Exclude<BloodUnitStatus, 'Issued'>,
  actor: ActorInfo,
): Promise<void> {
  if (unit.status === 'Issued') {
    throw new Error('Issued blood units cannot be reverted to stock.');
  }
  const path = `bloodUnits/${unit.id}`;
  try {
    await updateDoc(doc(db, 'bloodUnits', unit.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BLOOD_UNIT_STATUS_UPDATED',
      module: 'Blood Bank',
      details: `${unit.unitNumber} (${unit.bloodGroup}) -> ${nextStatus}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteBloodUnit(
  unit: BloodUnitRecord,
  actor: ActorInfo,
): Promise<void> {
  if (unit.status === 'Issued') {
    throw new Error('Issued blood units cannot be deleted.');
  }
  const path = `bloodUnits/${unit.id}`;
  try {
    await deleteDoc(doc(db, 'bloodUnits', unit.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BLOOD_UNIT_DELETED',
      module: 'Blood Bank',
      details: `${unit.unitNumber} (Bag ${unit.bagNumber})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
