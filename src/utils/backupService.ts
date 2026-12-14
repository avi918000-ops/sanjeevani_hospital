import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
} from 'firebase/firestore';
import { db, firestoreDatabaseId } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import { logAuditEvent } from './auditLog';
import { getTodayIsoDate } from './formatters';
import type { ActorInfo } from './patientsService';
import {
  buildSafeFileSlug,
  serializeFirestoreValueForBackup,
} from './phase6Helpers';

export interface BackupCollectionDescriptor {
  id: string;
  label: string;
  group:
    | 'System & Admin'
    | 'Clinical & Inpatient'
    | 'Billing, Pharmacy & Lab'
    | 'HR, Insurance, Blood & Radiology';
}

export const BACKUP_COLLECTION_DESCRIPTORS: BackupCollectionDescriptor[] = [
  { id: 'settings/branding', label: 'Hospital Branding & Footer', group: 'System & Admin' },
  { id: 'users', label: 'Staff Users & Roles', group: 'System & Admin' },
  { id: 'departments', label: 'Hospital Departments', group: 'System & Admin' },
  { id: 'notices', label: 'Public Notices', group: 'System & Admin' },
  { id: 'auditLogs', label: 'System Audit Logs', group: 'System & Admin' },

  { id: 'patients', label: 'Patients (UHID Registry)', group: 'Clinical & Inpatient' },
  { id: 'doctors', label: 'Doctors & Schedules', group: 'Clinical & Inpatient' },
  { id: 'appointments', label: 'Appointments', group: 'Clinical & Inpatient' },
  { id: 'wards', label: 'Wards Master', group: 'Clinical & Inpatient' },
  { id: 'beds', label: 'Hospital Beds', group: 'Clinical & Inpatient' },
  { id: 'admissions', label: 'IPD Admissions & Discharge Summaries', group: 'Clinical & Inpatient' },
  { id: 'emergencies', label: 'Emergency & Triage Queue', group: 'Clinical & Inpatient' },
  { id: 'otRooms', label: 'Operation Theatre Rooms', group: 'Clinical & Inpatient' },
  { id: 'surgeries', label: 'Surgery Bookings', group: 'Clinical & Inpatient' },
  { id: 'ambulances', label: 'Ambulance Fleet', group: 'Clinical & Inpatient' },
  { id: 'ambulanceTrips', label: 'Ambulance Trip Logs', group: 'Clinical & Inpatient' },

  { id: 'invoices', label: 'Billing Invoices', group: 'Billing, Pharmacy & Lab' },
  { id: 'medicines', label: 'Pharmacy Medicine Master', group: 'Billing, Pharmacy & Lab' },
  { id: 'pharmacySales', label: 'Pharmacy Dispensing Sales', group: 'Billing, Pharmacy & Lab' },
  { id: 'inventoryItems', label: 'General Inventory Items', group: 'Billing, Pharmacy & Lab' },
  { id: 'inventoryTransactions', label: 'Inventory Stock Movements', group: 'Billing, Pharmacy & Lab' },
  { id: 'labTests', label: 'Lab Test Master', group: 'Billing, Pharmacy & Lab' },
  { id: 'labOrders', label: 'Laboratory Orders & Results', group: 'Billing, Pharmacy & Lab' },

  { id: 'staffRecords', label: 'HR Staff Directory', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'staffShifts', label: 'HR Shift Roster', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'staffAttendance', label: 'HR Daily Attendance', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'staffLeaveRequests', label: 'HR Leave Requests', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'insuranceCompanies', label: 'Insurance & TPA Companies', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'patientPolicies', label: 'Patient Insurance Policies', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'insuranceClaims', label: 'Insurance Claims', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'bloodUnits', label: 'Blood Bank Units', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'bloodIssues', label: 'Blood Issue Ledger', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'radiologyOrders', label: 'Radiology Imaging Orders', group: 'HR, Insurance, Blood & Radiology' },
  { id: 'patientFeedback', label: 'Patient Feedback Ratings', group: 'HR, Insurance, Blood & Radiology' },
];

export interface HospitalBackupResult {
  fileName: string;
  totalRecords: number;
  collectionCounts: Record<string, number>;
  jsonPayload: Record<string, unknown>;
}

export async function generateAndDownloadHospitalBackup(params: {
  selectedCollectionIds: string[];
  hospitalName: string;
  appName: string;
  actor: ActorInfo;
  onProgress?: (label: string, completed: number, total: number) => void;
}): Promise<HospitalBackupResult> {
  const targets = BACKUP_COLLECTION_DESCRIPTORS.filter((d) =>
    params.selectedCollectionIds.includes(d.id),
  );
  if (targets.length === 0) {
    throw new Error('Select at least one data collection to include in the JSON backup.');
  }

  const collectionsData: Record<string, unknown> = {};
  const collectionCounts: Record<string, number> = {};
  let totalRecords = 0;

  for (let i = 0; i < targets.length; i += 1) {
    const desc = targets[i];
    params.onProgress?.(desc.label, i, targets.length);

    if (desc.id === 'settings/branding') {
      try {
        const snap = await getDoc(doc(db, 'settings', 'branding'));
        const serialized = snap.exists()
          ? serializeFirestoreValueForBackup({ id: snap.id, ...snap.data() })
          : null;
        collectionsData['settings_branding'] = serialized;
        collectionCounts[desc.id] = serialized ? 1 : 0;
        if (serialized) totalRecords += 1;
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'settings/branding');
      }
      continue;
    }

    try {
      const snap = await getDocs(query(collection(db, desc.id), limit(1000)));
      const docs = snap.docs.map((d) =>
        serializeFirestoreValueForBackup({
          id: d.id,
          ...d.data(),
        }),
      );
      collectionsData[desc.id] = docs;
      collectionCounts[desc.id] = docs.length;
      totalRecords += docs.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, desc.id);
    }
  }

  params.onProgress?.('Finalizing JSON archive...', targets.length, targets.length);

  const exportedAtIso = new Date().toISOString();
  const payload = {
    schemaVersion: '1.0',
    hospitalName: params.hospitalName,
    appName: params.appName,
    firestoreDatabaseId,
    exportedAtIso,
    exportedByUid: params.actor.uid,
    exportedByUsername: params.actor.username,
    totalRecords,
    collectionCounts,
    data: collectionsData,
  };

  const jsonText = JSON.stringify(payload, null, 2);
  const slug = buildSafeFileSlug(params.hospitalName);
  const fileName = `${slug}-backup-${getTodayIsoDate()}.json`;

  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  await logAuditEvent({
    userId: params.actor.uid,
    username: params.actor.username,
    action: 'ADMIN_BACKUP_EXPORTED',
    module: 'Admin Settings',
    details: `${fileName} · ${targets.length} collections · ${totalRecords} records`,
  });

  return {
    fileName,
    totalRecords,
    collectionCounts,
    jsonPayload: payload,
  };
}
