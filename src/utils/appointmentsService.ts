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
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  AppointmentRecord,
  AppointmentSlotLock,
  AppointmentStatus,
  DoctorRecord,
  PatientRecord,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import {
  buildSlotLockKey,
  formatAppointmentNumber,
} from './clinicalHelpers';
import type { ActorInfo } from './patientsService';

export class DoubleBookingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DoubleBookingError';
  }
}

export async function fetchAppointments(
  actor: ActorInfo,
  maxLimit = 400,
): Promise<AppointmentRecord[]> {
  const path = 'appointments';
  try {
    const q =
      actor.role === 'Doctor'
        ? query(
            collection(db, path),
            where('doctorStaffUid', '==', actor.uid),
            limit(maxLimit),
          )
        : query(
            collection(db, path),
            orderBy('appointmentIsoDate', 'desc'),
            limit(maxLimit),
          );

    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AppointmentRecord, 'id'>),
    }));

    return items.sort((a, b) => {
      const dateCmp = b.appointmentIsoDate.localeCompare(a.appointmentIsoDate);
      if (dateCmp !== 0) return dateCmp;
      return a.timeSlot.localeCompare(b.timeSlot);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchBookedSlotsForDoctorDate(
  doctorId: string,
  appointmentIsoDate: string,
): Promise<Set<string>> {
  const path = 'appointmentSlots';
  try {
    const q = query(
      collection(db, path),
      where('doctorId', '==', doctorId),
      where('appointmentIsoDate', '==', appointmentIsoDate),
      limit(100),
    );
    const snap = await getDocs(q);
    const booked = new Set<string>();
    for (const d of snap.docs) {
      const data = d.data() as AppointmentSlotLock;
      if (data.status !== 'Cancelled' && data.timeSlot) {
        booked.add(data.timeSlot);
      }
    }
    return booked;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface BookAppointmentInput {
  patient: PatientRecord;
  doctor: DoctorRecord;
  appointmentIsoDate: string;
  timeSlot: string;
  notes: string;
}

export async function bookAppointment(
  input: BookAppointmentInput,
  actor: ActorInfo,
): Promise<AppointmentRecord> {
  const path = 'appointments';
  const slotKey = buildSlotLockKey(
    input.doctor.id,
    input.appointmentIsoDate,
    input.timeSlot,
  );
  const slotLockRef = doc(db, 'appointmentSlots', slotKey);
  const apptRef = doc(collection(db, path));
  const appointmentNumber = formatAppointmentNumber(
    input.appointmentIsoDate,
    apptRef.id.slice(-4),
  );

  try {
    await runTransaction(db, async (tx) => {
      const slotSnap = await tx.get(slotLockRef);
      if (slotSnap.exists()) {
        const existing = slotSnap.data() as AppointmentSlotLock;
        if (existing.status !== 'Cancelled') {
          throw new DoubleBookingError(
            `${input.doctor.fullName} is already booked at ${input.timeSlot} on this date. Please select another slot.`,
          );
        }
      }

      tx.set(apptRef, {
        appointmentNumber,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        doctorId: input.doctor.id,
        doctorName: input.doctor.fullName,
        doctorDepartment: input.doctor.department,
        doctorStaffUid: input.doctor.linkedStaffUid || '',
        appointmentIsoDate: input.appointmentIsoDate,
        timeSlot: input.timeSlot,
        status: 'Scheduled',
        notes: input.notes.trim(),
        consultationFeeInr: input.doctor.consultationFeeInr,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(slotLockRef, {
        doctorId: input.doctor.id,
        doctorStaffUid: input.doctor.linkedStaffUid || '',
        appointmentIsoDate: input.appointmentIsoDate,
        timeSlot: input.timeSlot,
        appointmentId: apptRef.id,
        status: 'Scheduled',
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'APPOINTMENT_BOOKED',
      module: 'Appointments',
      details: `${appointmentNumber} · ${input.patient.uhid} with ${input.doctor.fullName} @ ${input.appointmentIsoDate} ${input.timeSlot}`,
    });

    return {
      id: apptRef.id,
      appointmentNumber,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      doctorId: input.doctor.id,
      doctorName: input.doctor.fullName,
      doctorDepartment: input.doctor.department,
      doctorStaffUid: input.doctor.linkedStaffUid || '',
      appointmentIsoDate: input.appointmentIsoDate,
      timeSlot: input.timeSlot,
      status: 'Scheduled',
      notes: input.notes.trim(),
      consultationFeeInr: input.doctor.consultationFeeInr,
      createdBy: actor.uid,
    };
  } catch (err) {
    if (err instanceof DoubleBookingError) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAppointmentStatusAndNotes(
  appointment: AppointmentRecord,
  nextStatus: AppointmentStatus,
  notes: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  const slotKey = buildSlotLockKey(
    appointment.doctorId,
    appointment.appointmentIsoDate,
    appointment.timeSlot,
  );
  const slotRef = doc(db, 'appointmentSlots', slotKey);
  const apptRef = doc(db, 'appointments', appointment.id);

  try {
    await runTransaction(db, async (tx) => {
      if (nextStatus !== 'Cancelled' && appointment.status === 'Cancelled') {
        const slotSnap = await tx.get(slotRef);
        if (slotSnap.exists()) {
          const existing = slotSnap.data() as AppointmentSlotLock;
          if (existing.status !== 'Cancelled' && existing.appointmentId !== appointment.id) {
            throw new DoubleBookingError(
              `Slot ${appointment.timeSlot} has since been booked for another patient.`,
            );
          }
        }
      }

      tx.update(apptRef, {
        status: nextStatus,
        notes: notes.trim(),
        updatedAt: serverTimestamp(),
      });

      tx.set(
        slotRef,
        {
          doctorId: appointment.doctorId,
          doctorStaffUid: appointment.doctorStaffUid || '',
          appointmentIsoDate: appointment.appointmentIsoDate,
          timeSlot: appointment.timeSlot,
          appointmentId: appointment.id,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'APPOINTMENT_UPDATED',
      module: 'Appointments',
      details: `${appointment.appointmentNumber} -> ${nextStatus}`,
    });
  } catch (err) {
    if (err instanceof DoubleBookingError) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function rescheduleAppointment(
  appointment: AppointmentRecord,
  nextIsoDate: string,
  nextTimeSlot: string,
  nextNotes: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  const oldSlotRef = doc(
    db,
    'appointmentSlots',
    buildSlotLockKey(
      appointment.doctorId,
      appointment.appointmentIsoDate,
      appointment.timeSlot,
    ),
  );
  const newSlotRef = doc(
    db,
    'appointmentSlots',
    buildSlotLockKey(appointment.doctorId, nextIsoDate, nextTimeSlot),
  );
  const apptRef = doc(db, 'appointments', appointment.id);
  const slotChanged =
    appointment.appointmentIsoDate !== nextIsoDate ||
    appointment.timeSlot !== nextTimeSlot;

  try {
    await runTransaction(db, async (tx) => {
      if (slotChanged) {
        const targetSlotSnap = await tx.get(newSlotRef);
        if (targetSlotSnap.exists()) {
          const existing = targetSlotSnap.data() as AppointmentSlotLock;
          if (existing.status !== 'Cancelled' && existing.appointmentId !== appointment.id) {
            throw new DoubleBookingError(
              `${appointment.doctorName} is already booked at ${nextTimeSlot} on that date.`,
            );
          }
        }

        tx.set(
          oldSlotRef,
          {
            doctorId: appointment.doctorId,
            doctorStaffUid: appointment.doctorStaffUid || '',
            appointmentIsoDate: appointment.appointmentIsoDate,
            timeSlot: appointment.timeSlot,
            appointmentId: appointment.id,
            status: 'Cancelled',
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }

      const nextStatus: AppointmentStatus =
        appointment.status === 'Cancelled' ? 'Scheduled' : appointment.status;

      tx.update(apptRef, {
        appointmentIsoDate: nextIsoDate,
        timeSlot: nextTimeSlot,
        status: nextStatus,
        notes: nextNotes.trim(),
        updatedAt: serverTimestamp(),
      });

      tx.set(
        newSlotRef,
        {
          doctorId: appointment.doctorId,
          doctorStaffUid: appointment.doctorStaffUid || '',
          appointmentIsoDate: nextIsoDate,
          timeSlot: nextTimeSlot,
          appointmentId: appointment.id,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'APPOINTMENT_RESCHEDULED',
      module: 'Appointments',
      details: `${appointment.appointmentNumber} -> ${nextIsoDate} ${nextTimeSlot}`,
    });
  } catch (err) {
    if (err instanceof DoubleBookingError) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAppointmentRecord(
  appointment: AppointmentRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  const slotRef = doc(
    db,
    'appointmentSlots',
    buildSlotLockKey(
      appointment.doctorId,
      appointment.appointmentIsoDate,
      appointment.timeSlot,
    ),
  );
  try {
    await deleteDoc(doc(db, 'appointments', appointment.id));
    await deleteDoc(slotRef).catch(() => {});
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'APPOINTMENT_DELETED',
      module: 'Appointments',
      details: `${appointment.appointmentNumber} · ${appointment.patientName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
