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
  DoctorRecord,
  OTDaySlotEntry,
  OTRoomRecord,
  OTRoomStatus,
  PatientRecord,
  SurgeryBookingRecord,
  SurgeryStatus,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import type { ActorInfo } from './patientsService';
import {
  computeEndTimeHHMM,
  findOverlappingOTSlot,
  formatSurgeryNumber,
} from './phase4Helpers';

export class OTConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OTConflictError';
  }
}

export interface OTRoomInput {
  roomCode: string;
  name: string;
  floor: string;
  otType: string;
  status: OTRoomStatus;
}

export interface SurgeryInput {
  patient: PatientRecord;
  surgeon: DoctorRecord;
  anesthetistName: string;
  otRoom: OTRoomRecord;
  procedureName: string;
  scheduledIsoDate: string;
  startTime: string;
  durationMinutes: number;
  preOpNotes: string;
}

function getOTDayScheduleId(otRoomId: string, isoDate: string): string {
  return `${otRoomId}_${isoDate}`;
}

// ---------- OT ROOMS ----------

export async function fetchOTRooms(maxLimit = 100): Promise<OTRoomRecord[]> {
  const path = 'otRooms';
  try {
    const q = query(collection(db, path), orderBy('roomCode', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OTRoomRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createOTRoom(
  input: OTRoomInput,
  actor: ActorInfo,
): Promise<OTRoomRecord> {
  const path = 'otRooms';
  try {
    const ref = doc(collection(db, path));
    const payload = {
      roomCode: input.roomCode.trim().toUpperCase(),
      name: input.name.trim(),
      floor: input.floor.trim(),
      otType: input.otType.trim(),
      status: input.status,
      active: true,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await runTransaction(db, async (tx) => {
      tx.set(ref, payload);
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'OT_ROOM_CREATED',
      module: 'Operation Theatre',
      details: `${payload.roomCode} · ${payload.name} (${payload.otType})`,
    });

    return { id: ref.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateOTRoom(
  roomId: string,
  input: OTRoomInput & { active: boolean },
  actor: ActorInfo,
): Promise<void> {
  const path = `otRooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'otRooms', roomId), {
      roomCode: input.roomCode.trim().toUpperCase(),
      name: input.name.trim(),
      floor: input.floor.trim(),
      otType: input.otType.trim(),
      status: input.status,
      active: input.active,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'OT_ROOM_UPDATED',
      module: 'Operation Theatre',
      details: `${input.roomCode.trim().toUpperCase()} (${input.status})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- SURGERY SCHEDULING ----------

export async function fetchSurgeries(maxLimit = 300): Promise<SurgeryBookingRecord[]> {
  const path = 'surgeries';
  try {
    const q = query(collection(db, path), orderBy('scheduledIsoDate', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SurgeryBookingRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function scheduleSurgery(
  input: SurgeryInput,
  actor: ActorInfo,
): Promise<SurgeryBookingRecord> {
  const endTime = computeEndTimeHHMM(input.startTime, input.durationMinutes);
  if (!endTime) {
    throw new OTConflictError(
      'Invalid surgery start time or duration (15–720 minutes, finishing before 23:59).',
    );
  }

  const path = 'surgeries';
  try {
    const counterRef = doc(db, 'system', 'phase4Counters');
    const surgeryRef = doc(collection(db, path));
    const scheduleRef = doc(
      db,
      'otDaySchedules',
      getOTDayScheduleId(input.otRoom.id, input.scheduledIsoDate),
    );
    const otRoomRef = doc(db, 'otRooms', input.otRoom.id);
    const year = Number(input.scheduledIsoDate.slice(0, 4)) || new Date().getFullYear();

    const bookingNumber = await runTransaction(db, async (tx) => {
      const [counterSnap, scheduleSnap, roomSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(scheduleRef),
        tx.get(otRoomRef),
      ]);

      if (!roomSnap.exists() || !roomSnap.data()?.active) {
        throw new OTConflictError('Selected OT room is inactive or missing.');
      }
      if (roomSnap.data()?.status === 'Maintenance') {
        throw new OTConflictError(
          `${input.otRoom.name} is currently under Maintenance and cannot be booked.`,
        );
      }

      const existingSlots: OTDaySlotEntry[] = scheduleSnap.exists()
        ? ((scheduleSnap.data()?.slots as OTDaySlotEntry[]) ?? [])
        : [];

      const conflict = findOverlappingOTSlot(existingSlots, input.startTime, endTime);
      if (conflict) {
        throw new OTConflictError(
          `Time overlap detected in ${input.otRoom.name}: conflicts with ${conflict.bookingNumber} (${conflict.startTime}–${conflict.endTime}).`,
        );
      }

      const nextAdmissionSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextAdmissionSeq ?? 0)
        : 0;
      const nextEmergencySeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextEmergencySeq ?? 0)
        : 0;
      const nextSurgerySeq =
        (counterSnap.exists() ? Number(counterSnap.data()?.nextSurgerySeq ?? 0) : 0) + 1;
      const nextTripSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextTripSeq ?? 0)
        : 0;

      const assignedNo = formatSurgeryNumber(nextSurgerySeq, year);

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

      const updatedSlots: OTDaySlotEntry[] = [
        ...existingSlots.filter((s) => s.status !== 'Cancelled'),
        {
          bookingId: surgeryRef.id,
          bookingNumber: assignedNo,
          startTime: input.startTime,
          endTime,
          status: 'Scheduled' as SurgeryStatus,
        },
      ].slice(-40);

      tx.set(scheduleRef, {
        otRoomId: input.otRoom.id,
        scheduledIsoDate: input.scheduledIsoDate,
        slots: updatedSlots,
        updatedAt: serverTimestamp(),
      });

      tx.set(surgeryRef, {
        bookingNumber: assignedNo,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        surgeonId: input.surgeon.id,
        surgeonName: input.surgeon.fullName,
        surgeonDepartment: input.surgeon.department,
        anesthetistName: input.anesthetistName.trim(),
        otRoomId: input.otRoom.id,
        otRoomCode: input.otRoom.roomCode,
        otRoomName: input.otRoom.name,
        procedureName: input.procedureName.trim(),
        scheduledIsoDate: input.scheduledIsoDate,
        startTime: input.startTime,
        endTime,
        durationMinutes: Math.floor(input.durationMinutes),
        status: 'Scheduled' as SurgeryStatus,
        preOpNotes: input.preOpNotes.trim(),
        postOpNotes: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return assignedNo;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'SURGERY_SCHEDULED',
      module: 'Operation Theatre',
      details: `${bookingNumber} · ${input.procedureName.trim()} (${input.otRoom.name} on ${input.scheduledIsoDate} ${input.startTime}–${endTime})`,
    });

    return {
      id: surgeryRef.id,
      bookingNumber,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      surgeonId: input.surgeon.id,
      surgeonName: input.surgeon.fullName,
      surgeonDepartment: input.surgeon.department,
      anesthetistName: input.anesthetistName.trim(),
      otRoomId: input.otRoom.id,
      otRoomCode: input.otRoom.roomCode,
      otRoomName: input.otRoom.name,
      procedureName: input.procedureName.trim(),
      scheduledIsoDate: input.scheduledIsoDate,
      startTime: input.startTime,
      endTime,
      durationMinutes: Math.floor(input.durationMinutes),
      status: 'Scheduled',
      preOpNotes: input.preOpNotes.trim(),
      postOpNotes: '',
      createdBy: actor.uid,
    };
  } catch (err) {
    if (err instanceof OTConflictError) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSurgeryStatusAndNotes(
  surgery: SurgeryBookingRecord,
  updates: {
    status: SurgeryStatus;
    postOpNotes: string;
  },
  actor: ActorInfo,
): Promise<void> {
  const path = `surgeries/${surgery.id}`;
  try {
    const surgeryRef = doc(db, 'surgeries', surgery.id);
    const scheduleRef = doc(
      db,
      'otDaySchedules',
      getOTDayScheduleId(surgery.otRoomId, surgery.scheduledIsoDate),
    );
    const roomRef = doc(db, 'otRooms', surgery.otRoomId);

    await runTransaction(db, async (tx) => {
      const [scheduleSnap, roomSnap] = await Promise.all([
        tx.get(scheduleRef),
        tx.get(roomRef),
      ]);

      if (scheduleSnap.exists()) {
        const existingSlots = (scheduleSnap.data()?.slots as OTDaySlotEntry[]) ?? [];
        const updatedSlots = existingSlots.map((slot) =>
          slot.bookingId === surgery.id ? { ...slot, status: updates.status } : slot,
        );
        tx.update(scheduleRef, {
          slots: updatedSlots,
          updatedAt: serverTimestamp(),
        });
      }

      if (roomSnap.exists()) {
        if (updates.status === 'In Progress') {
          tx.update(roomRef, { status: 'In Use', updatedAt: serverTimestamp() });
        } else if (
          (updates.status === 'Completed' || updates.status === 'Cancelled') &&
          roomSnap.data()?.status === 'In Use'
        ) {
          tx.update(roomRef, {
            status: updates.status === 'Completed' ? 'Cleaning' : 'Available',
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(surgeryRef, {
        status: updates.status,
        postOpNotes: updates.postOpNotes.trim(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'SURGERY_STATUS_UPDATED',
      module: 'Operation Theatre',
      details: `${surgery.bookingNumber} -> ${updates.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSurgeryRecord(
  surgery: SurgeryBookingRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `surgeries/${surgery.id}`;
  try {
    const scheduleRef = doc(
      db,
      'otDaySchedules',
      getOTDayScheduleId(surgery.otRoomId, surgery.scheduledIsoDate),
    );

    await runTransaction(db, async (tx) => {
      const scheduleSnap = await tx.get(scheduleRef);
      if (scheduleSnap.exists()) {
        const existingSlots = (scheduleSnap.data()?.slots as OTDaySlotEntry[]) ?? [];
        tx.update(scheduleRef, {
          slots: existingSlots.filter((s) => s.bookingId !== surgery.id),
          updatedAt: serverTimestamp(),
        });
      }
      tx.delete(doc(db, 'surgeries', surgery.id));
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'SURGERY_DELETED',
      module: 'Operation Theatre',
      details: `${surgery.bookingNumber} · ${surgery.procedureName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
