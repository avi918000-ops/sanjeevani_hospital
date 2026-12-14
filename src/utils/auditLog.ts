import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';

export interface AuditLogInput {
  userId: string;
  username: string;
  action: string;
  module: string;
  details?: string;
}

export async function logAuditEvent(input: AuditLogInput): Promise<string> {
  const path = 'auditLogs';
  try {
    const payload: Record<string, unknown> = {
      userId: input.userId,
      username: input.username.trim().slice(0, 64),
      action: input.action.trim().slice(0, 80),
      module: input.module.trim().slice(0, 80),
      timestamp: serverTimestamp(),
    };
    if (input.details && input.details.trim().length > 0) {
      payload.details = input.details.trim().slice(0, 500);
    }
    const docRef = await addDoc(collection(db, path), payload);
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
