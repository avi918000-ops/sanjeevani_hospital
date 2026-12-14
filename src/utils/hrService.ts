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
  AttendanceStatus,
  LeaveRequestStatus,
  LeaveType,
  StaffAttendanceRecord,
  StaffLeaveRequestRecord,
  StaffRecord,
  StaffShiftName,
  StaffShiftRecord,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatINR } from './formatters';
import type { ActorInfo } from './patientsService';
import {
  computeInclusiveDaysBetween,
  formatStaffCode,
  validateStaffPayload,
} from './phase5Helpers';

const PHASE5_COUNTERS_DOC = doc(db, 'system', 'phase5Counters');

export interface StaffInput {
  fullName: string;
  department: string;
  designation: string;
  phone: string;
  email: string;
  joiningIsoDate: string;
  monthlySalaryInr: number;
}

export interface StaffShiftInput {
  staff: StaffRecord;
  shiftIsoDate: string;
  shiftName: StaffShiftName;
  startTime: string;
  endTime: string;
  notes: string;
}

export interface StaffAttendanceInput {
  staff: StaffRecord;
  attendanceIsoDate: string;
  status: AttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  remarks: string;
}

export interface StaffLeaveInput {
  staff: StaffRecord;
  leaveType: LeaveType;
  fromIsoDate: string;
  toIsoDate: string;
  reason: string;
}

export async function fetchStaffRecords(maxLimit = 250): Promise<StaffRecord[]> {
  const path = 'staffRecords';
  try {
    const q = query(collection(db, path), orderBy('staffCode', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StaffRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createStaffRecord(
  input: StaffInput,
  actor: ActorInfo,
): Promise<StaffRecord> {
  const validationErr = validateStaffPayload(input);
  if (validationErr) throw new Error(validationErr);

  const path = 'staffRecords';
  const staffRef = doc(collection(db, path));
  let assignedCode = '';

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

      const nextSeq = Number(current.nextStaffSeq ?? 0) + 1;
      assignedCode = formatStaffCode(nextSeq);

      tx.set(PHASE5_COUNTERS_DOC, {
        nextStaffSeq: nextSeq,
        nextClaimSeq: Number(current.nextClaimSeq ?? 0),
        nextBloodUnitSeq: Number(current.nextBloodUnitSeq ?? 0),
        nextRadiologySeq: Number(current.nextRadiologySeq ?? 0),
        updatedAt: serverTimestamp(),
      });

      tx.set(staffRef, {
        staffCode: assignedCode,
        fullName: input.fullName.trim(),
        department: input.department.trim(),
        designation: input.designation.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        joiningIsoDate: input.joiningIsoDate,
        monthlySalaryInr: Math.max(0, Number(input.monthlySalaryInr) || 0),
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'STAFF_CREATED',
      module: 'Staff & HR',
      details: `${assignedCode} · ${input.fullName.trim()} (${input.department} - ${input.designation}, Salary ${formatINR(input.monthlySalaryInr)})`,
    });

    return {
      id: staffRef.id,
      staffCode: assignedCode,
      fullName: input.fullName.trim(),
      department: input.department.trim(),
      designation: input.designation.trim(),
      phone: input.phone.trim(),
      email: input.email.trim(),
      joiningIsoDate: input.joiningIsoDate,
      monthlySalaryInr: Math.max(0, Number(input.monthlySalaryInr) || 0),
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStaffRecord(
  staff: StaffRecord,
  input: StaffInput,
  actor: ActorInfo,
): Promise<void> {
  const validationErr = validateStaffPayload(input);
  if (validationErr) throw new Error(validationErr);

  const path = `staffRecords/${staff.id}`;
  try {
    await updateDoc(doc(db, 'staffRecords', staff.id), {
      fullName: input.fullName.trim(),
      department: input.department.trim(),
      designation: input.designation.trim(),
      phone: input.phone.trim(),
      email: input.email.trim(),
      joiningIsoDate: input.joiningIsoDate,
      monthlySalaryInr: Math.max(0, Number(input.monthlySalaryInr) || 0),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'STAFF_UPDATED',
      module: 'Staff & HR',
      details: `${staff.staffCode} · ${input.fullName.trim()} (${input.department})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleStaffActive(
  staff: StaffRecord,
  active: boolean,
  actor: ActorInfo,
): Promise<void> {
  const path = `staffRecords/${staff.id}`;
  try {
    await updateDoc(doc(db, 'staffRecords', staff.id), {
      active,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: active ? 'STAFF_REACTIVATED' : 'STAFF_DEACTIVATED',
      module: 'Staff & HR',
      details: `${staff.staffCode} · ${staff.fullName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStaffRecord(
  staff: StaffRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `staffRecords/${staff.id}`;
  try {
    await deleteDoc(doc(db, 'staffRecords', staff.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'STAFF_DELETED',
      module: 'Staff & HR',
      details: `${staff.staffCode} · ${staff.fullName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchStaffShifts(maxLimit = 300): Promise<StaffShiftRecord[]> {
  const path = 'staffShifts';
  try {
    const q = query(collection(db, path), orderBy('shiftIsoDate', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StaffShiftRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createStaffShift(
  input: StaffShiftInput,
  actor: ActorInfo,
): Promise<StaffShiftRecord> {
  const path = 'staffShifts';
  const shiftRef = doc(collection(db, path));
  try {
    await runTransaction(db, async (tx) => {
      tx.set(shiftRef, {
        staffId: input.staff.id,
        staffCode: input.staff.staffCode,
        staffName: input.staff.fullName,
        department: input.staff.department,
        shiftIsoDate: input.shiftIsoDate,
        shiftName: input.shiftName,
        startTime: input.startTime,
        endTime: input.endTime,
        notes: input.notes.trim(),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'SHIFT_ASSIGNED',
      module: 'Staff & HR',
      details: `${input.staff.staffCode} ${input.staff.fullName} -> ${input.shiftIsoDate} ${input.shiftName} (${input.startTime}-${input.endTime})`,
    });

    return {
      id: shiftRef.id,
      staffId: input.staff.id,
      staffCode: input.staff.staffCode,
      staffName: input.staff.fullName,
      department: input.staff.department,
      shiftIsoDate: input.shiftIsoDate,
      shiftName: input.shiftName,
      startTime: input.startTime,
      endTime: input.endTime,
      notes: input.notes.trim(),
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteStaffShift(
  shift: StaffShiftRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `staffShifts/${shift.id}`;
  try {
    await deleteDoc(doc(db, 'staffShifts', shift.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'SHIFT_DELETED',
      module: 'Staff & HR',
      details: `${shift.staffCode} ${shift.shiftIsoDate} ${shift.shiftName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchStaffAttendance(
  maxLimit = 300,
): Promise<StaffAttendanceRecord[]> {
  const path = 'staffAttendance';
  try {
    const q = query(
      collection(db, path),
      orderBy('attendanceIsoDate', 'desc'),
      limit(maxLimit),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StaffAttendanceRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markStaffAttendance(
  input: StaffAttendanceInput,
  actor: ActorInfo,
): Promise<void> {
  const docId = `${input.staff.id}_${input.attendanceIsoDate}`;
  const path = `staffAttendance/${docId}`;
  const ref = doc(db, 'staffAttendance', docId);

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(ref);
      if (existingSnap.exists()) {
        tx.update(ref, {
          staffCode: input.staff.staffCode,
          staffName: input.staff.fullName,
          department: input.staff.department,
          status: input.status,
          checkInTime: input.checkInTime.trim(),
          checkOutTime: input.checkOutTime.trim(),
          remarks: input.remarks.trim(),
          markedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          staffId: input.staff.id,
          staffCode: input.staff.staffCode,
          staffName: input.staff.fullName,
          department: input.staff.department,
          attendanceIsoDate: input.attendanceIsoDate,
          status: input.status,
          checkInTime: input.checkInTime.trim(),
          checkOutTime: input.checkOutTime.trim(),
          remarks: input.remarks.trim(),
          markedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'ATTENDANCE_MARKED',
      module: 'Staff & HR',
      details: `${input.staff.staffCode} ${input.staff.fullName} · ${input.attendanceIsoDate} -> ${input.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchStaffLeaveRequests(
  maxLimit = 250,
): Promise<StaffLeaveRequestRecord[]> {
  const path = 'staffLeaveRequests';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StaffLeaveRequestRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createLeaveRequest(
  input: StaffLeaveInput,
  actor: ActorInfo,
): Promise<StaffLeaveRequestRecord> {
  const daysCount = computeInclusiveDaysBetween(input.fromIsoDate, input.toIsoDate);
  if (!daysCount) {
    throw new Error('Leave end date must be on or after the start date.');
  }
  if (input.reason.trim().length < 2) {
    throw new Error('Please enter a leave reason.');
  }

  const path = 'staffLeaveRequests';
  const leaveRef = doc(collection(db, path));
  try {
    await runTransaction(db, async (tx) => {
      tx.set(leaveRef, {
        staffId: input.staff.id,
        staffCode: input.staff.staffCode,
        staffName: input.staff.fullName,
        department: input.staff.department,
        leaveType: input.leaveType,
        fromIsoDate: input.fromIsoDate,
        toIsoDate: input.toIsoDate,
        daysCount,
        reason: input.reason.trim(),
        status: 'Pending',
        reviewedByUid: '',
        reviewedByName: '',
        reviewNotes: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'LEAVE_REQUESTED',
      module: 'Staff & HR',
      details: `${input.staff.staffCode} ${input.staff.fullName} · ${input.leaveType} (${input.fromIsoDate} to ${input.toIsoDate}, ${daysCount}d)`,
    });

    return {
      id: leaveRef.id,
      staffId: input.staff.id,
      staffCode: input.staff.staffCode,
      staffName: input.staff.fullName,
      department: input.staff.department,
      leaveType: input.leaveType,
      fromIsoDate: input.fromIsoDate,
      toIsoDate: input.toIsoDate,
      daysCount,
      reason: input.reason.trim(),
      status: 'Pending',
      reviewedByUid: '',
      reviewedByName: '',
      reviewNotes: '',
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function reviewLeaveRequest(
  leave: StaffLeaveRequestRecord,
  status: Exclude<LeaveRequestStatus, 'Pending'>,
  reviewNotes: string,
  reviewerName: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `staffLeaveRequests/${leave.id}`;
  try {
    await updateDoc(doc(db, 'staffLeaveRequests', leave.id), {
      status,
      reviewedByUid: actor.uid,
      reviewedByName: reviewerName.trim() || actor.username,
      reviewNotes: reviewNotes.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: status === 'Approved' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      module: 'Staff & HR',
      details: `${leave.staffCode} ${leave.staffName} (${leave.leaveType}, ${leave.daysCount}d) -> ${status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
