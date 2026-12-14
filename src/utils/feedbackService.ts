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
import type { PatientFeedbackRecord } from '../types/hospital';
import { logAuditEvent } from './auditLog';
import type { ActorInfo } from './patientsService';
import { validateFeedbackInput } from './phase5Helpers';

export interface PatientFeedbackInput {
  patientId: string;
  patientUhid: string;
  patientName: string;
  appointmentId: string;
  appointmentNumber: string;
  doctorName: string;
  visitIsoDate: string;
  rating: number;
  comment: string;
}

export async function fetchPatientFeedback(
  maxLimit = 250,
): Promise<PatientFeedbackRecord[]> {
  const path = 'patientFeedback';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PatientFeedbackRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchFeedbackForPatient(
  patientId: string,
): Promise<PatientFeedbackRecord[]> {
  const path = 'patientFeedback';
  try {
    const q = query(
      collection(db, path),
      where('patientId', '==', patientId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PatientFeedbackRecord, 'id'>),
      }))
      .sort((a, b) => b.visitIsoDate.localeCompare(a.visitIsoDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitPatientVisitFeedback(
  input: PatientFeedbackInput,
  actor: ActorInfo,
): Promise<PatientFeedbackRecord> {
  const validationErr = validateFeedbackInput(input.rating, input.comment);
  if (validationErr) throw new Error(validationErr);

  const path = 'patientFeedback';
  // Use deterministic ID per appointment when appointmentId is supplied so each visit has one canonical feedback record
  const docId = input.appointmentId.trim()
    ? `fb_${input.appointmentId.trim()}`
    : doc(collection(db, path)).id;
  const feedbackRef = doc(db, path, docId);

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(feedbackRef);
      if (existingSnap.exists()) {
        tx.update(feedbackRef, {
          rating: input.rating,
          comment: input.comment.trim(),
          submittedByUid: actor.uid,
          submittedByUsername: actor.username,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(feedbackRef, {
          patientId: input.patientId,
          patientUhid: input.patientUhid,
          patientName: input.patientName,
          appointmentId: input.appointmentId,
          appointmentNumber: input.appointmentNumber,
          doctorName: input.doctorName,
          visitIsoDate: input.visitIsoDate,
          rating: input.rating,
          comment: input.comment.trim(),
          submittedByUid: actor.uid,
          submittedByUsername: actor.username,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_FEEDBACK_SAVED',
      module: 'Patient Feedback',
      details: `${input.patientUhid} ${input.patientName} (${input.appointmentNumber || input.visitIsoDate}) rated ${input.rating}/5 stars`,
    });

    return {
      id: docId,
      patientId: input.patientId,
      patientUhid: input.patientUhid,
      patientName: input.patientName,
      appointmentId: input.appointmentId,
      appointmentNumber: input.appointmentNumber,
      doctorName: input.doctorName,
      visitIsoDate: input.visitIsoDate,
      rating: input.rating,
      comment: input.comment.trim(),
      submittedByUid: actor.uid,
      submittedByUsername: actor.username,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${docId}`);
  }
}

export async function deletePatientFeedback(
  feedbackId: string,
  actor: ActorInfo,
): Promise<void> {
  const path = `patientFeedback/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'patientFeedback', feedbackId));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_FEEDBACK_DELETED',
      module: 'Patient Feedback',
      details: `Removed feedback record ${feedbackId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
