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
  DoctorAvailabilityBlock,
  DoctorRecord,
  UserProfile,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatDoctorCode } from './clinicalHelpers';
import type { ActorInfo } from './patientsService';

export interface DoctorInput {
  fullName: string;
  specialization: string;
  department: string;
  qualification: string;
  consultationFeeInr: number;
  linkedStaffUid: string;
  linkedStaffUsername: string;
  weeklyAvailability: DoctorAvailabilityBlock[];
}

export async function fetchDoctors(maxLimit = 200): Promise<DoctorRecord[]> {
  const path = 'doctors';
  try {
    const q = query(collection(db, path), orderBy('doctorCode', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<DoctorRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchDoctorStaffAccounts(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), where('role', '==', 'Doctor'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as UserProfile)
      .filter((u) => u.active);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDoctor(
  input: DoctorInput,
  actor: ActorInfo,
): Promise<DoctorRecord> {
  const path = 'doctors';
  try {
    const docRef = doc(collection(db, path));
    const counterRef = doc(db, 'system', 'counters');

    const assignedCode = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const currentPatientSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextPatientSeq ?? 0)
        : 0;
      const currentDoctorSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextDoctorSeq ?? 0)
        : 0;

      const nextDocSeq = currentDoctorSeq + 1;
      const code = formatDoctorCode(nextDocSeq);

      tx.set(
        counterRef,
        {
          nextPatientSeq: currentPatientSeq,
          nextDoctorSeq: nextDocSeq,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(docRef, {
        doctorCode: code,
        fullName: input.fullName.trim(),
        specialization: input.specialization.trim(),
        department: input.department.trim(),
        qualification: input.qualification.trim(),
        consultationFeeInr: Number(input.consultationFeeInr),
        linkedStaffUid: input.linkedStaffUid.trim(),
        linkedStaffUsername: input.linkedStaffUsername.trim(),
        weeklyAvailability: input.weeklyAvailability,
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return code;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DOCTOR_CREATED',
      module: 'Doctors',
      details: `${assignedCode} · ${input.fullName.trim()} (${input.department.trim()})`,
    });

    return {
      id: docRef.id,
      doctorCode: assignedCode,
      fullName: input.fullName.trim(),
      specialization: input.specialization.trim(),
      department: input.department.trim(),
      qualification: input.qualification.trim(),
      consultationFeeInr: Number(input.consultationFeeInr),
      linkedStaffUid: input.linkedStaffUid.trim(),
      linkedStaffUsername: input.linkedStaffUsername.trim(),
      weeklyAvailability: input.weeklyAvailability,
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDoctor(
  doctor: DoctorRecord,
  input: DoctorInput,
  actor: ActorInfo,
): Promise<void> {
  const path = `doctors/${doctor.id}`;
  try {
    await updateDoc(doc(db, 'doctors', doctor.id), {
      fullName: input.fullName.trim(),
      specialization: input.specialization.trim(),
      department: input.department.trim(),
      qualification: input.qualification.trim(),
      consultationFeeInr: Number(input.consultationFeeInr),
      linkedStaffUid: input.linkedStaffUid.trim(),
      linkedStaffUsername: input.linkedStaffUsername.trim(),
      weeklyAvailability: input.weeklyAvailability,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DOCTOR_UPDATED',
      module: 'Doctors',
      details: `${doctor.doctorCode} · ${input.fullName.trim()}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleDoctorActive(
  doctor: DoctorRecord,
  nextActive: boolean,
  actor: ActorInfo,
): Promise<void> {
  const path = `doctors/${doctor.id}`;
  try {
    await updateDoc(doc(db, 'doctors', doctor.id), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: nextActive ? 'DOCTOR_ACTIVATED' : 'DOCTOR_DEACTIVATED',
      module: 'Doctors',
      details: `${doctor.doctorCode} · ${doctor.fullName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDoctorRecord(
  doctor: DoctorRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `doctors/${doctor.id}`;
  try {
    await deleteDoc(doc(db, 'doctors', doctor.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DOCTOR_DELETED',
      module: 'Doctors',
      details: `${doctor.doctorCode} · ${doctor.fullName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
