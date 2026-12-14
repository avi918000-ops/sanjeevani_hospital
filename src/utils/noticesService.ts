import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalNotice, NoticeCategory } from '../types/hospital';
import { logAuditEvent } from './auditLog';

export async function fetchPublicNotices(maxItems = 50): Promise<HospitalNotice[]> {
  const path = 'notices';
  try {
    const q = query(
      collection(db, path),
      orderBy('publishedIsoDate', 'desc'),
      limit(maxItems),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<HospitalNotice, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export interface NoticeInputPayload {
  title: string;
  category: NoticeCategory;
  publishedIsoDate: string;
  linkUrl?: string;
  fileDataUrl?: string;
  fileName?: string;
  fileMimeType?: string;
}

export async function createHospitalNotice(
  input: NoticeInputPayload,
  actorUid: string,
  actorUsername: string,
): Promise<string> {
  const path = 'notices';
  try {
    const docRef = await addDoc(collection(db, path), {
      title: input.title.trim(),
      category: input.category,
      publishedIsoDate: input.publishedIsoDate,
      linkUrl: (input.linkUrl ?? '').trim(),
      fileDataUrl: input.fileDataUrl ?? '',
      fileName: (input.fileName ?? '').trim(),
      fileMimeType: (input.fileMimeType ?? '').trim(),
      createdBy: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actorUid,
      username: actorUsername,
      action: 'NOTICE_CREATED',
      module: 'Public Notices',
      details: `${input.category}: ${input.title.trim()}`,
    });

    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function updateHospitalNotice(
  noticeId: string,
  input: NoticeInputPayload,
  actorUid: string,
  actorUsername: string,
): Promise<void> {
  const path = `notices/${noticeId}`;
  try {
    await updateDoc(doc(db, 'notices', noticeId), {
      title: input.title.trim(),
      category: input.category,
      publishedIsoDate: input.publishedIsoDate,
      linkUrl: (input.linkUrl ?? '').trim(),
      fileDataUrl: input.fileDataUrl ?? '',
      fileName: (input.fileName ?? '').trim(),
      fileMimeType: (input.fileMimeType ?? '').trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actorUid,
      username: actorUsername,
      action: 'NOTICE_UPDATED',
      module: 'Public Notices',
      details: `${noticeId}: ${input.title.trim()}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function deleteHospitalNotice(
  noticeId: string,
  noticeTitle: string,
  actorUid: string,
  actorUsername: string,
): Promise<void> {
  const path = `notices/${noticeId}`;
  try {
    await deleteDoc(doc(db, 'notices', noticeId));
    await logAuditEvent({
      userId: actorUid,
      username: actorUsername,
      action: 'NOTICE_DELETED',
      module: 'Public Notices',
      details: `${noticeId}: ${noticeTitle}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}
