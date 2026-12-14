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
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  AdmissionRecord,
  BedRecord,
  BedStatus,
  BedTransferHistoryItem,
  DischargeCondition,
  DoctorRecord,
  PatientRecord,
  WardRecord,
  WardType,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import type { ActorInfo } from './patientsService';
import {
  canAssignBedToPatient,
  formatAdmissionNumber,
  getNowTimeHHMM,
} from './phase4Helpers';

export class BedOccupancyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BedOccupancyError';
  }
}

export interface WardInput {
  wardCode: string;
  name: string;
  floor: string;
  wardType: WardType;
  dailyChargeInr: number;
}

export interface BedInput {
  bedNumber: string;
  ward: WardRecord;
  initialStatus: Exclude<BedStatus, 'Occupied'>;
}

export interface AdmitPatientInput {
  patient: PatientRecord;
  doctor: DoctorRecord;
  bed: BedRecord;
  admissionIsoDate: string;
  admissionTime?: string;
  admissionReason: string;
  diagnosis: string;
}

export interface TransferBedInput {
  admission: AdmissionRecord;
  targetBed: BedRecord;
  transferIsoDate: string;
  previousBedNextStatus: 'Available' | 'Cleaning';
  notes: string;
}

export interface DischargePatientInput {
  admission: AdmissionRecord;
  dischargeIsoDate: string;
  dischargeTime?: string;
  dischargeCondition: Exclude<DischargeCondition, ''>;
  diagnosis: string;
  clinicalSummary: string;
  treatmentGiven: string;
  medicationsOnDischarge: string;
  followUpInstructions: string;
}

// ---------- WARDS ----------

export async function fetchWards(maxLimit = 200): Promise<WardRecord[]> {
  const path = 'wards';
  try {
    const q = query(collection(db, path), orderBy('wardCode', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<WardRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createWard(input: WardInput, actor: ActorInfo): Promise<WardRecord> {
  const path = 'wards';
  try {
    const wardRef = doc(collection(db, path));
    const payload = {
      wardCode: input.wardCode.trim().toUpperCase(),
      name: input.name.trim(),
      floor: input.floor.trim(),
      wardType: input.wardType,
      dailyChargeInr: Number(input.dailyChargeInr),
      active: true,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await runTransaction(db, async (tx) => {
      tx.set(wardRef, payload);
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'WARD_CREATED',
      module: 'Wards & Beds',
      details: `${payload.wardCode} · ${payload.name} (${payload.wardType})`,
    });

    return {
      id: wardRef.id,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateWard(
  wardId: string,
  input: WardInput & { active: boolean },
  actor: ActorInfo,
): Promise<void> {
  const path = `wards/${wardId}`;
  try {
    await updateDoc(doc(db, 'wards', wardId), {
      wardCode: input.wardCode.trim().toUpperCase(),
      name: input.name.trim(),
      floor: input.floor.trim(),
      wardType: input.wardType,
      dailyChargeInr: Number(input.dailyChargeInr),
      active: input.active,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'WARD_UPDATED',
      module: 'Wards & Beds',
      details: `${input.wardCode.trim().toUpperCase()} · ${input.name.trim()}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWardRecord(
  wardId: string,
  label: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `wards/${wardId}`;
  try {
    await deleteDoc(doc(db, 'wards', wardId));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'WARD_DELETED',
      module: 'Wards & Beds',
      details: label,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- BEDS ----------

export async function fetchBeds(maxLimit = 400): Promise<BedRecord[]> {
  const path = 'beds';
  try {
    const q = query(collection(db, path), orderBy('bedNumber', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<BedRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createBed(input: BedInput, actor: ActorInfo): Promise<BedRecord> {
  const path = 'beds';
  try {
    const bedRef = doc(collection(db, path));
    const payload = {
      bedNumber: input.bedNumber.trim().toUpperCase(),
      ward: input.ward.name,
      wardId: input.ward.id,
      wardType: input.ward.wardType,
      dailyChargeInr: Number(input.ward.dailyChargeInr),
      status: input.initialStatus,
      currentAdmissionId: '',
      currentPatientId: '',
      currentPatientUhid: '',
      currentPatientName: '',
      active: true,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await runTransaction(db, async (tx) => {
      tx.set(bedRef, payload);
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BED_CREATED',
      module: 'Wards & Beds',
      details: `${payload.bedNumber} in ${payload.ward} (${payload.status})`,
    });

    return {
      id: bedRef.id,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateBedManualStatus(
  bed: BedRecord,
  nextStatus: 'Available' | 'Cleaning' | 'Maintenance',
  actor: ActorInfo,
): Promise<void> {
  const path = `beds/${bed.id}`;
  try {
    const bedRef = doc(db, 'beds', bed.id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(bedRef);
      if (!snap.exists()) {
        throw new BedOccupancyError('Bed no longer exists.');
      }
      const data = snap.data() as BedRecord;
      if (data.status === 'Occupied' || data.currentAdmissionId || data.currentPatientId) {
        throw new BedOccupancyError(
          `Bed ${data.bedNumber} is currently occupied by ${data.currentPatientName || 'a patient'}. Discharge or transfer the patient first.`,
        );
      }

      tx.update(bedRef, {
        status: nextStatus,
        currentAdmissionId: '',
        currentPatientId: '',
        currentPatientUhid: '',
        currentPatientName: '',
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BED_STATUS_UPDATED',
      module: 'Wards & Beds',
      details: `${bed.bedNumber} (${bed.ward}) -> ${nextStatus}`,
    });
  } catch (err) {
    if (err instanceof BedOccupancyError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteBedRecord(
  bed: BedRecord,
  actor: ActorInfo,
): Promise<void> {
  if (bed.status === 'Occupied' || bed.currentPatientId) {
    throw new BedOccupancyError('Cannot delete an occupied bed.');
  }
  const path = `beds/${bed.id}`;
  try {
    await deleteDoc(doc(db, 'beds', bed.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BED_DELETED',
      module: 'Wards & Beds',
      details: `${bed.bedNumber} (${bed.ward})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- ADMISSIONS, TRANSFERS, & DISCHARGE ----------

export async function fetchAdmissions(maxLimit = 300): Promise<AdmissionRecord[]> {
  const path = 'admissions';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AdmissionRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function admitPatientToBed(
  input: AdmitPatientInput,
  actor: ActorInfo,
): Promise<AdmissionRecord> {
  const path = 'admissions';
  try {
    // Prevent admitting a patient who is already actively admitted to another bed
    const activeAdmissionSnap = await getDocs(
      query(
        collection(db, 'admissions'),
        where('patientId', '==', input.patient.id),
        where('status', '==', 'Admitted'),
        limit(1),
      ),
    );
    if (!activeAdmissionSnap.empty) {
      const existing = activeAdmissionSnap.docs[0].data() as AdmissionRecord;
      throw new BedOccupancyError(
        `${input.patient.fullName} is already admitted to ${existing.wardName} · Bed ${existing.bedNumber} (${existing.admissionNumber}). Use Transfer Bed or Discharge first.`,
      );
    }

    const counterRef = doc(db, 'system', 'phase4Counters');
    const admissionRef = doc(collection(db, path));
    const bedRef = doc(db, 'beds', input.bed.id);
    const year = Number(input.admissionIsoDate.slice(0, 4)) || new Date().getFullYear();
    const admissionTime = input.admissionTime?.trim() || getNowTimeHHMM();

    const initialHistory: BedTransferHistoryItem[] = [
      {
        bedId: input.bed.id,
        bedNumber: input.bed.bedNumber,
        wardName: input.bed.ward,
        fromIsoDate: input.admissionIsoDate,
        toIsoDate: '',
        notes: 'Initial IPD bed assignment',
      },
    ];

    const admissionNumber = await runTransaction(db, async (tx) => {
      const [counterSnap, bedSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(bedRef),
      ]);

      if (!bedSnap.exists()) {
        throw new BedOccupancyError('Selected bed does not exist.');
      }

      const liveBed = { id: bedSnap.id, ...(bedSnap.data() as Omit<BedRecord, 'id'>) };
      const check = canAssignBedToPatient(liveBed);
      if (!check.ok) {
        throw new BedOccupancyError(check.reason ?? 'Bed is not available for assignment.');
      }

      const nextAdmissionSeq =
        (counterSnap.exists() ? Number(counterSnap.data()?.nextAdmissionSeq ?? 0) : 0) + 1;
      const nextEmergencySeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextEmergencySeq ?? 0)
        : 0;
      const nextSurgerySeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextSurgerySeq ?? 0)
        : 0;
      const nextTripSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextTripSeq ?? 0)
        : 0;

      const assignedNo = formatAdmissionNumber(nextAdmissionSeq, year);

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

      tx.update(bedRef, {
        status: 'Occupied',
        currentAdmissionId: admissionRef.id,
        currentPatientId: input.patient.id,
        currentPatientUhid: input.patient.uhid,
        currentPatientName: input.patient.fullName,
        updatedAt: serverTimestamp(),
      });

      tx.set(admissionRef, {
        admissionNumber: assignedNo,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        patientAge: Number(input.patient.age),
        patientGender: input.patient.gender,
        patientPhone: input.patient.phone,
        doctorId: input.doctor.id,
        doctorName: input.doctor.fullName,
        doctorDepartment: input.doctor.department,
        wardId: liveBed.wardId,
        wardName: liveBed.ward,
        bedId: liveBed.id,
        bedNumber: liveBed.bedNumber,
        admissionIsoDate: input.admissionIsoDate,
        admissionTime,
        admissionReason: input.admissionReason.trim(),
        diagnosis: input.diagnosis.trim(),
        status: 'Admitted',
        bedHistory: initialHistory,
        dischargeIsoDate: '',
        dischargeTime: '',
        dischargeCondition: '',
        clinicalSummary: '',
        treatmentGiven: '',
        medicationsOnDischarge: '',
        followUpInstructions: '',
        dischargedByUid: '',
        dischargedByName: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return assignedNo;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_ADMITTED',
      module: 'Wards & Beds',
      details: `${admissionNumber} · ${input.patient.fullName} (${input.patient.uhid}) -> ${input.bed.ward} Bed ${input.bed.bedNumber}`,
    });

    return {
      id: admissionRef.id,
      admissionNumber,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      patientAge: Number(input.patient.age),
      patientGender: input.patient.gender,
      patientPhone: input.patient.phone,
      doctorId: input.doctor.id,
      doctorName: input.doctor.fullName,
      doctorDepartment: input.doctor.department,
      wardId: input.bed.wardId,
      wardName: input.bed.ward,
      bedId: input.bed.id,
      bedNumber: input.bed.bedNumber,
      admissionIsoDate: input.admissionIsoDate,
      admissionTime,
      admissionReason: input.admissionReason.trim(),
      diagnosis: input.diagnosis.trim(),
      status: 'Admitted',
      bedHistory: initialHistory,
      dischargeIsoDate: '',
      dischargeTime: '',
      dischargeCondition: '',
      clinicalSummary: '',
      treatmentGiven: '',
      medicationsOnDischarge: '',
      followUpInstructions: '',
      dischargedByUid: '',
      dischargedByName: '',
      createdBy: actor.uid,
    };
  } catch (err) {
    if (err instanceof BedOccupancyError) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function transferPatientBed(
  input: TransferBedInput,
  actor: ActorInfo,
): Promise<void> {
  if (input.admission.bedId === input.targetBed.id) {
    throw new BedOccupancyError('Target bed must be different from the current bed.');
  }

  const path = `admissions/${input.admission.id}`;
  try {
    const admissionRef = doc(db, 'admissions', input.admission.id);
    const oldBedRef = doc(db, 'beds', input.admission.bedId);
    const newBedRef = doc(db, 'beds', input.targetBed.id);

    await runTransaction(db, async (tx) => {
      const [admSnap, oldBedSnap, newBedSnap] = await Promise.all([
        tx.get(admissionRef),
        tx.get(oldBedRef),
        tx.get(newBedRef),
      ]);

      if (!admSnap.exists()) {
        throw new BedOccupancyError('Admission record no longer exists.');
      }
      const liveAdmission = admSnap.data() as AdmissionRecord;
      if (liveAdmission.status !== 'Admitted') {
        throw new BedOccupancyError('Cannot transfer bed for an already discharged patient.');
      }
      if (!newBedSnap.exists()) {
        throw new BedOccupancyError('Target bed does not exist.');
      }

      const liveTargetBed = {
        id: newBedSnap.id,
        ...(newBedSnap.data() as Omit<BedRecord, 'id'>),
      };
      const check = canAssignBedToPatient(liveTargetBed);
      if (!check.ok) {
        throw new BedOccupancyError(
          check.reason ?? 'Target bed is already assigned or unavailable.',
        );
      }

      const updatedHistory = [...(liveAdmission.bedHistory ?? [])];
      if (updatedHistory.length > 0) {
        const lastIdx = updatedHistory.length - 1;
        updatedHistory[lastIdx] = {
          ...updatedHistory[lastIdx],
          toIsoDate: input.transferIsoDate,
        };
      }
      updatedHistory.push({
        bedId: liveTargetBed.id,
        bedNumber: liveTargetBed.bedNumber,
        wardName: liveTargetBed.ward,
        fromIsoDate: input.transferIsoDate,
        toIsoDate: '',
        notes: input.notes.trim() || 'Bed transfer',
      });

      if (oldBedSnap.exists()) {
        tx.update(oldBedRef, {
          status: input.previousBedNextStatus,
          currentAdmissionId: '',
          currentPatientId: '',
          currentPatientUhid: '',
          currentPatientName: '',
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(newBedRef, {
        status: 'Occupied',
        currentAdmissionId: admissionRef.id,
        currentPatientId: liveAdmission.patientId,
        currentPatientUhid: liveAdmission.patientUhid,
        currentPatientName: liveAdmission.patientName,
        updatedAt: serverTimestamp(),
      });

      tx.update(admissionRef, {
        wardId: liveTargetBed.wardId,
        wardName: liveTargetBed.ward,
        bedId: liveTargetBed.id,
        bedNumber: liveTargetBed.bedNumber,
        bedHistory: updatedHistory.slice(-30),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'BED_TRANSFERRED',
      module: 'Wards & Beds',
      details: `${input.admission.admissionNumber} · ${input.admission.patientName}: ${input.admission.bedNumber} -> ${input.targetBed.bedNumber} (${input.targetBed.ward})`,
    });
  } catch (err) {
    if (err instanceof BedOccupancyError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function dischargePatient(
  input: DischargePatientInput,
  actor: ActorInfo,
  actorDisplayName: string,
): Promise<void> {
  const path = `admissions/${input.admission.id}`;
  try {
    const admissionRef = doc(db, 'admissions', input.admission.id);
    const dischargeTime = input.dischargeTime?.trim() || getNowTimeHHMM();

    await runTransaction(db, async (tx) => {
      const admSnap = await tx.get(admissionRef);
      if (!admSnap.exists()) {
        throw new BedOccupancyError('Admission record not found.');
      }
      const liveAdmission = admSnap.data() as AdmissionRecord;
      if (liveAdmission.status !== 'Admitted') {
        throw new BedOccupancyError('Patient is already discharged.');
      }

      const bedRef = doc(db, 'beds', liveAdmission.bedId);
      const bedSnap = await tx.get(bedRef);

      const updatedHistory = [...(liveAdmission.bedHistory ?? [])];
      if (updatedHistory.length > 0) {
        const lastIdx = updatedHistory.length - 1;
        updatedHistory[lastIdx] = {
          ...updatedHistory[lastIdx],
          toIsoDate: input.dischargeIsoDate,
        };
      }

      // Free the assigned bed automatically if it belongs to this admission
      if (bedSnap.exists()) {
        const bedData = bedSnap.data() as BedRecord;
        if (
          bedData.currentAdmissionId === admissionRef.id ||
          bedData.currentPatientId === liveAdmission.patientId
        ) {
          tx.update(bedRef, {
            status: 'Available',
            currentAdmissionId: '',
            currentPatientId: '',
            currentPatientUhid: '',
            currentPatientName: '',
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(admissionRef, {
        status: 'Discharged',
        bedHistory: updatedHistory.slice(-30),
        dischargeIsoDate: input.dischargeIsoDate,
        dischargeTime,
        dischargeCondition: input.dischargeCondition,
        diagnosis: input.diagnosis.trim() || liveAdmission.diagnosis,
        clinicalSummary: input.clinicalSummary.trim(),
        treatmentGiven: input.treatmentGiven.trim(),
        medicationsOnDischarge: input.medicationsOnDischarge.trim(),
        followUpInstructions: input.followUpInstructions.trim(),
        dischargedByUid: actor.uid,
        dischargedByName: actorDisplayName.trim() || actor.username,
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_DISCHARGED',
      module: 'Discharge',
      details: `${input.admission.admissionNumber} · ${input.admission.patientName} · Bed ${input.admission.bedNumber} freed automatically`,
    });
  } catch (err) {
    if (err instanceof BedOccupancyError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateDischargeSummaryText(
  admissionId: string,
  updates: {
    diagnosis: string;
    dischargeCondition: Exclude<DischargeCondition, ''>;
    clinicalSummary: string;
    treatmentGiven: string;
    medicationsOnDischarge: string;
    followUpInstructions: string;
  },
  actor: ActorInfo,
): Promise<void> {
  const path = `admissions/${admissionId}`;
  try {
    await updateDoc(doc(db, 'admissions', admissionId), {
      diagnosis: updates.diagnosis.trim(),
      dischargeCondition: updates.dischargeCondition,
      clinicalSummary: updates.clinicalSummary.trim(),
      treatmentGiven: updates.treatmentGiven.trim(),
      medicationsOnDischarge: updates.medicationsOnDischarge.trim(),
      followUpInstructions: updates.followUpInstructions.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DISCHARGE_SUMMARY_UPDATED',
      module: 'Discharge',
      details: `Updated discharge summary (${admissionId})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
