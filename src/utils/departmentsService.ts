import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { DepartmentRecord } from '../types/hospital';
import { logAuditEvent } from './auditLog';
import type { ActorInfo } from './patientsService';
import {
  validateDepartmentInput,
  type DepartmentPayloadInput,
} from './phase6Helpers';

const DEFAULT_HOSPITAL_DEPARTMENTS: DepartmentPayloadInput[] = [
  {
    code: 'GENMED',
    name: 'General Medicine',
    headOfDepartment: 'Senior Physician',
    locationFloor: '1st Floor, Block A',
    phoneExtension: 'Ext 101',
    description: 'Primary outpatient and inpatient internal medicine services.',
  },
  {
    code: 'CARD',
    name: 'Cardiology',
    headOfDepartment: 'Senior Cardiologist',
    locationFloor: '2nd Floor, Block A',
    phoneExtension: 'Ext 201',
    description: 'Cardiac care, ECG/Echo diagnostics, and coronary ICU support.',
  },
  {
    code: 'ORTHO',
    name: 'Orthopedics',
    headOfDepartment: 'Consultant Orthopedic Surgeon',
    locationFloor: '2nd Floor, Block B',
    phoneExtension: 'Ext 204',
    description: 'Trauma, joint replacement, and orthopedic rehabilitation.',
  },
  {
    code: 'PEDS',
    name: 'Pediatrics & NICU',
    headOfDepartment: 'Consultant Pediatrician',
    locationFloor: '3rd Floor, Block A',
    phoneExtension: 'Ext 301',
    description: 'Child health, immunization clinic, and neonatal intensive care.',
  },
  {
    code: 'GYNAE',
    name: 'Obstetrics & Gynecology',
    headOfDepartment: 'Senior Gynecologist',
    locationFloor: '3rd Floor, Block B',
    phoneExtension: 'Ext 305',
    description: 'Maternity ward, antenatal care, and obstetric surgery.',
  },
  {
    code: 'SURG',
    name: 'General Surgery',
    headOfDepartment: 'Chief Surgeon',
    locationFloor: '4th Floor, OT Wing',
    phoneExtension: 'Ext 401',
    description: 'Elective and emergency surgical procedures and post-op care.',
  },
  {
    code: 'EMERG',
    name: 'Emergency & Trauma',
    headOfDepartment: 'Emergency Medical Officer',
    locationFloor: 'Ground Floor, Casualty Wing',
    phoneExtension: 'Ext 100',
    description: '24x7 emergency triage, resuscitation, and ambulance coordination.',
  },
  {
    code: 'PATH',
    name: 'Pathology & Laboratory',
    headOfDepartment: 'Chief Pathologist',
    locationFloor: 'Ground Floor, Diagnostics',
    phoneExtension: 'Ext 112',
    description: 'Hematology, biochemistry, microbiology, and serology testing.',
  },
  {
    code: 'RAD',
    name: 'Radiology & Imaging',
    headOfDepartment: 'Consultant Radiologist',
    locationFloor: 'Ground Floor, Imaging Wing',
    phoneExtension: 'Ext 118',
    description: 'Digital X-Ray, CT, MRI, and ultrasonography services.',
  },
  {
    code: 'PHARM',
    name: 'Pharmacy & Central Stores',
    headOfDepartment: 'Chief Pharmacist',
    locationFloor: 'Ground Floor, Lobby',
    phoneExtension: 'Ext 105',
    description: 'Dispensary operations, cold-chain inventory, and ward supply.',
  },
];

export async function fetchDepartments(maxLimit = 200): Promise<DepartmentRecord[]> {
  const path = 'departments';
  try {
    const q = query(collection(db, path), orderBy('name', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<DepartmentRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDepartment(
  input: DepartmentPayloadInput,
  actor: ActorInfo,
): Promise<DepartmentRecord> {
  const validationError = validateDepartmentInput(input);
  if (validationError) throw new Error(validationError);

  const path = 'departments';
  const cleanCode = input.code.trim().toUpperCase();
  const docId = `dept_${cleanCode}`;
  const docRef = doc(db, path, docId);

  try {
    await setDoc(docRef, {
      code: cleanCode,
      name: input.name.trim(),
      headOfDepartment: input.headOfDepartment.trim(),
      locationFloor: input.locationFloor.trim(),
      phoneExtension: input.phoneExtension.trim(),
      description: input.description.trim(),
      active: true,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DEPARTMENT_CREATED',
      module: 'Departments',
      details: `${cleanCode} · ${input.name.trim()}`,
    });

    return {
      id: docId,
      code: cleanCode,
      name: input.name.trim(),
      headOfDepartment: input.headOfDepartment.trim(),
      locationFloor: input.locationFloor.trim(),
      phoneExtension: input.phoneExtension.trim(),
      description: input.description.trim(),
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${docId}`);
  }
}

export async function updateDepartment(
  existing: DepartmentRecord,
  input: DepartmentPayloadInput,
  actor: ActorInfo,
): Promise<void> {
  const validationError = validateDepartmentInput(input);
  if (validationError) throw new Error(validationError);

  const path = `departments/${existing.id}`;
  const cleanCode = input.code.trim().toUpperCase();
  try {
    await updateDoc(doc(db, 'departments', existing.id), {
      code: cleanCode,
      name: input.name.trim(),
      headOfDepartment: input.headOfDepartment.trim(),
      locationFloor: input.locationFloor.trim(),
      phoneExtension: input.phoneExtension.trim(),
      description: input.description.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DEPARTMENT_UPDATED',
      module: 'Departments',
      details: `${cleanCode} · ${input.name.trim()}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleDepartmentActive(
  existing: DepartmentRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `departments/${existing.id}`;
  const nextActive = !existing.active;
  try {
    await updateDoc(doc(db, 'departments', existing.id), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: nextActive ? 'DEPARTMENT_ACTIVATED' : 'DEPARTMENT_DEACTIVATED',
      module: 'Departments',
      details: `${existing.code} · ${existing.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDepartment(
  existing: DepartmentRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `departments/${existing.id}`;
  try {
    await deleteDoc(doc(db, 'departments', existing.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DEPARTMENT_DELETED',
      module: 'Departments',
      details: `${existing.code} · ${existing.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedDefaultDepartments(
  existingList: DepartmentRecord[],
  actor: ActorInfo,
): Promise<{ createdCount: number; skippedCount: number }> {
  const existingCodes = new Set(existingList.map((d) => d.code.toUpperCase()));
  const toCreate = DEFAULT_HOSPITAL_DEPARTMENTS.filter(
    (item) => !existingCodes.has(item.code.toUpperCase()),
  );

  if (toCreate.length === 0) {
    return { createdCount: 0, skippedCount: DEFAULT_HOSPITAL_DEPARTMENTS.length };
  }

  try {
    const batch = writeBatch(db);
    for (const dept of toCreate) {
      const docId = `dept_${dept.code.toUpperCase()}`;
      batch.set(doc(db, 'departments', docId), {
        code: dept.code.toUpperCase(),
        name: dept.name,
        headOfDepartment: dept.headOfDepartment,
        locationFloor: dept.locationFloor,
        phoneExtension: dept.phoneExtension,
        description: dept.description,
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DEPARTMENTS_SEEDED',
      module: 'Departments',
      details: `Added ${toCreate.length} standard departments`,
    });

    return {
      createdCount: toCreate.length,
      skippedCount: DEFAULT_HOSPITAL_DEPARTMENTS.length - toCreate.length,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'departments');
  }
}
