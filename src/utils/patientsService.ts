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
  AppointmentRecord,
  BloodGroup,
  Gender,
  PatientRecord,
  StaffRole,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatUhid } from './clinicalHelpers';

export interface PatientInput {
  fullName: string;
  age: number;
  gender: Gender;
  phone: string;
  address: string;
  bloodGroup: BloodGroup;
  emergencyContact: string;
  allergies: string;
  registrationIsoDate: string;
}

export interface ActorInfo {
  uid: string;
  username: string;
  role: StaffRole;
}

export async function fetchPatients(maxLimit = 300): Promise<PatientRecord[]> {
  const path = 'patients';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PatientRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPatient(
  input: PatientInput,
  actor: ActorInfo,
): Promise<PatientRecord> {
  const path = 'patients';
  try {
    const patientRef = doc(collection(db, path));
    const counterRef = doc(db, 'system', 'counters');
    const year = Number(input.registrationIsoDate.slice(0, 4)) || new Date().getFullYear();

    const assignedUhid = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const currentPatientSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextPatientSeq ?? 0)
        : 0;
      const currentDoctorSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextDoctorSeq ?? 0)
        : 0;

      const nextSeq = currentPatientSeq + 1;
      const uhid = formatUhid(nextSeq, year);

      tx.set(
        counterRef,
        {
          nextPatientSeq: nextSeq,
          nextDoctorSeq: currentDoctorSeq,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(patientRef, {
        uhid,
        patientCode: uhid,
        fullName: input.fullName.trim(),
        age: Math.floor(input.age),
        gender: input.gender,
        phone: input.phone.trim(),
        address: input.address.trim(),
        bloodGroup: input.bloodGroup,
        emergencyContact: input.emergencyContact.trim(),
        allergies: input.allergies.trim() || 'None known',
        registrationIsoDate: input.registrationIsoDate,
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return uhid;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_CREATED',
      module: 'Patients',
      details: `${assignedUhid} · ${input.fullName.trim()}`,
    });

    return {
      id: patientRef.id,
      uhid: assignedUhid,
      patientCode: assignedUhid,
      fullName: input.fullName.trim(),
      age: Math.floor(input.age),
      gender: input.gender,
      phone: input.phone.trim(),
      address: input.address.trim(),
      bloodGroup: input.bloodGroup,
      emergencyContact: input.emergencyContact.trim(),
      allergies: input.allergies.trim() || 'None known',
      registrationIsoDate: input.registrationIsoDate,
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updatePatient(
  patient: PatientRecord,
  input: PatientInput,
  actor: ActorInfo,
): Promise<void> {
  const path = `patients/${patient.id}`;
  try {
    await updateDoc(doc(db, 'patients', patient.id), {
      fullName: input.fullName.trim(),
      age: Math.floor(input.age),
      gender: input.gender,
      phone: input.phone.trim(),
      address: input.address.trim(),
      bloodGroup: input.bloodGroup,
      emergencyContact: input.emergencyContact.trim(),
      allergies: input.allergies.trim() || 'None known',
      registrationIsoDate: input.registrationIsoDate,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_UPDATED',
      module: 'Patients',
      details: `${patient.uhid} · ${input.fullName.trim()}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function togglePatientActive(
  patient: PatientRecord,
  nextActive: boolean,
  actor: ActorInfo,
): Promise<void> {
  const path = `patients/${patient.id}`;
  try {
    await updateDoc(doc(db, 'patients', patient.id), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: nextActive ? 'PATIENT_ACTIVATED' : 'PATIENT_DEACTIVATED',
      module: 'Patients',
      details: `${patient.uhid} · ${patient.fullName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePatientRecord(
  patient: PatientRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `patients/${patient.id}`;
  try {
    await deleteDoc(doc(db, 'patients', patient.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_DELETED',
      module: 'Patients',
      details: `${patient.uhid} · ${patient.fullName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchPatientAppointmentsHistory(
  patientId: string,
  actor: ActorInfo,
): Promise<AppointmentRecord[]> {
  const path = 'appointments';
  try {
    const constraints =
      actor.role === 'Doctor'
        ? [
            where('patientId', '==', patientId),
            where('doctorStaffUid', '==', actor.uid),
            limit(100),
          ]
        : [where('patientId', '==', patientId), limit(100)];

    const snap = await getDocs(query(collection(db, path), ...constraints));
    const list = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AppointmentRecord, 'id'>),
    }));
    return list.sort((a, b) => {
      const dateCmp = b.appointmentIsoDate.localeCompare(a.appointmentIsoDate);
      if (dateCmp !== 0) return dateCmp;
      return b.timeSlot.localeCompare(a.timeSlot);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
