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
  ClaimStatus,
  InsuranceClaimRecord,
  InsuranceCompanyRecord,
  InsuranceCompanyType,
  PatientPolicyRecord,
  PatientRecord,
  PolicyStatus,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import { formatINR } from './formatters';
import type { ActorInfo } from './patientsService';
import { formatClaimNumber, validateClaimAmounts } from './phase5Helpers';

const PHASE5_COUNTERS_DOC = doc(db, 'system', 'phase5Counters');

export interface InsuranceCompanyInput {
  companyCode: string;
  name: string;
  companyType: InsuranceCompanyType;
  tpaName: string;
  contactPerson: string;
  phone: string;
  email: string;
}

export interface PatientPolicyInput {
  policyNumber: string;
  patient: PatientRecord;
  company: InsuranceCompanyRecord;
  sumInsuredInr: number;
  validFromIsoDate: string;
  validToIsoDate: string;
  status: PolicyStatus;
  notes: string;
}

export interface InsuranceClaimInput {
  claimIsoDate: string;
  policy: PatientPolicyRecord;
  invoiceNumber: string;
  diagnosisOrSummary: string;
  claimAmountInr: number;
  remarks: string;
}

export async function fetchInsuranceCompanies(
  maxLimit = 200,
): Promise<InsuranceCompanyRecord[]> {
  const path = 'insuranceCompanies';
  try {
    const q = query(collection(db, path), orderBy('name', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<InsuranceCompanyRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createInsuranceCompany(
  input: InsuranceCompanyInput,
  actor: ActorInfo,
): Promise<InsuranceCompanyRecord> {
  const cleanCode = input.companyCode.trim().toUpperCase();
  if (cleanCode.length < 2 || input.name.trim().length < 2) {
    throw new Error('Company code and insurer/TPA name are required.');
  }
  const path = 'insuranceCompanies';
  const ref = doc(collection(db, path));
  try {
    await runTransaction(db, async (tx) => {
      tx.set(ref, {
        companyCode: cleanCode,
        name: input.name.trim(),
        companyType: input.companyType,
        tpaName: input.tpaName.trim(),
        contactPerson: input.contactPerson.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INSURANCE_COMPANY_CREATED',
      module: 'Insurance & TPA',
      details: `${cleanCode} · ${input.name.trim()} (${input.companyType})`,
    });

    return {
      id: ref.id,
      companyCode: cleanCode,
      name: input.name.trim(),
      companyType: input.companyType,
      tpaName: input.tpaName.trim(),
      contactPerson: input.contactPerson.trim(),
      phone: input.phone.trim(),
      email: input.email.trim(),
      active: true,
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateInsuranceCompany(
  company: InsuranceCompanyRecord,
  input: InsuranceCompanyInput,
  actor: ActorInfo,
): Promise<void> {
  const path = `insuranceCompanies/${company.id}`;
  try {
    await updateDoc(doc(db, 'insuranceCompanies', company.id), {
      companyCode: input.companyCode.trim().toUpperCase(),
      name: input.name.trim(),
      companyType: input.companyType,
      tpaName: input.tpaName.trim(),
      contactPerson: input.contactPerson.trim(),
      phone: input.phone.trim(),
      email: input.email.trim(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INSURANCE_COMPANY_UPDATED',
      module: 'Insurance & TPA',
      details: `${input.companyCode.trim().toUpperCase()} · ${input.name.trim()}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchPatientPolicies(
  maxLimit = 250,
): Promise<PatientPolicyRecord[]> {
  const path = 'patientPolicies';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PatientPolicyRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPatientPolicy(
  input: PatientPolicyInput,
  actor: ActorInfo,
): Promise<PatientPolicyRecord> {
  const policyNo = input.policyNumber.trim().toUpperCase();
  if (policyNo.length < 3) throw new Error('Policy number must be at least 3 characters.');
  if (input.validToIsoDate < input.validFromIsoDate) {
    throw new Error('Policy expiry date must be on or after the start date.');
  }

  const path = 'patientPolicies';
  const ref = doc(collection(db, path));
  try {
    await runTransaction(db, async (tx) => {
      tx.set(ref, {
        policyNumber: policyNo,
        patientId: input.patient.id,
        patientUhid: input.patient.uhid,
        patientName: input.patient.fullName,
        companyId: input.company.id,
        companyName: input.company.name,
        tpaName: input.company.tpaName || input.company.name,
        sumInsuredInr: Math.max(0, Number(input.sumInsuredInr) || 0),
        validFromIsoDate: input.validFromIsoDate,
        validToIsoDate: input.validToIsoDate,
        status: input.status,
        notes: input.notes.trim(),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_POLICY_CREATED',
      module: 'Insurance & TPA',
      details: `Policy ${policyNo} · ${input.patient.uhid} ${input.patient.fullName} (${input.company.name}, Cover ${formatINR(input.sumInsuredInr)})`,
    });

    return {
      id: ref.id,
      policyNumber: policyNo,
      patientId: input.patient.id,
      patientUhid: input.patient.uhid,
      patientName: input.patient.fullName,
      companyId: input.company.id,
      companyName: input.company.name,
      tpaName: input.company.tpaName || input.company.name,
      sumInsuredInr: Math.max(0, Number(input.sumInsuredInr) || 0),
      validFromIsoDate: input.validFromIsoDate,
      validToIsoDate: input.validToIsoDate,
      status: input.status,
      notes: input.notes.trim(),
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updatePatientPolicyStatus(
  policy: PatientPolicyRecord,
  status: PolicyStatus,
  actor: ActorInfo,
): Promise<void> {
  const path = `patientPolicies/${policy.id}`;
  try {
    await updateDoc(doc(db, 'patientPolicies', policy.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'PATIENT_POLICY_STATUS_UPDATED',
      module: 'Insurance & TPA',
      details: `Policy ${policy.policyNumber} -> ${status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchInsuranceClaims(
  maxLimit = 300,
): Promise<InsuranceClaimRecord[]> {
  const path = 'insuranceClaims';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<InsuranceClaimRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createInsuranceClaim(
  input: InsuranceClaimInput,
  actor: ActorInfo,
): Promise<InsuranceClaimRecord> {
  const amountErr = validateClaimAmounts(input.claimAmountInr, 0, 0, 'Submitted');
  if (amountErr) throw new Error(amountErr);

  const path = 'insuranceClaims';
  const claimRef = doc(collection(db, path));
  let assignedNumber = '';
  const year = Number(input.claimIsoDate.slice(0, 4)) || new Date().getFullYear();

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

      const nextSeq = Number(current.nextClaimSeq ?? 0) + 1;
      assignedNumber = formatClaimNumber(nextSeq, year);

      tx.set(PHASE5_COUNTERS_DOC, {
        nextStaffSeq: Number(current.nextStaffSeq ?? 0),
        nextClaimSeq: nextSeq,
        nextBloodUnitSeq: Number(current.nextBloodUnitSeq ?? 0),
        nextRadiologySeq: Number(current.nextRadiologySeq ?? 0),
        updatedAt: serverTimestamp(),
      });

      tx.set(claimRef, {
        claimNumber: assignedNumber,
        claimIsoDate: input.claimIsoDate,
        patientId: input.policy.patientId,
        patientUhid: input.policy.patientUhid,
        patientName: input.policy.patientName,
        policyId: input.policy.id,
        policyNumber: input.policy.policyNumber,
        companyId: input.policy.companyId,
        companyName: input.policy.companyName,
        invoiceNumber: input.invoiceNumber.trim(),
        diagnosisOrSummary: input.diagnosisOrSummary.trim(),
        claimAmountInr: Math.max(0, Number(input.claimAmountInr) || 0),
        approvedAmountInr: 0,
        settledAmountInr: 0,
        status: 'Submitted',
        remarks: input.remarks.trim(),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INSURANCE_CLAIM_SUBMITTED',
      module: 'Insurance & TPA',
      details: `${assignedNumber} · ${input.policy.patientUhid} ${input.policy.patientName} (${input.policy.companyName}, Claimed ${formatINR(input.claimAmountInr)})`,
    });

    return {
      id: claimRef.id,
      claimNumber: assignedNumber,
      claimIsoDate: input.claimIsoDate,
      patientId: input.policy.patientId,
      patientUhid: input.policy.patientUhid,
      patientName: input.policy.patientName,
      policyId: input.policy.id,
      policyNumber: input.policy.policyNumber,
      companyId: input.policy.companyId,
      companyName: input.policy.companyName,
      invoiceNumber: input.invoiceNumber.trim(),
      diagnosisOrSummary: input.diagnosisOrSummary.trim(),
      claimAmountInr: Math.max(0, Number(input.claimAmountInr) || 0),
      approvedAmountInr: 0,
      settledAmountInr: 0,
      status: 'Submitted',
      remarks: input.remarks.trim(),
      createdBy: actor.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateInsuranceClaimDecision(
  claim: InsuranceClaimRecord,
  updates: {
    status: ClaimStatus;
    approvedAmountInr: number;
    settledAmountInr: number;
    remarks: string;
  },
  actor: ActorInfo,
): Promise<void> {
  const errMsg = validateClaimAmounts(
    claim.claimAmountInr,
    updates.approvedAmountInr,
    updates.settledAmountInr,
    updates.status,
  );
  if (errMsg) throw new Error(errMsg);

  const path = `insuranceClaims/${claim.id}`;
  try {
    await updateDoc(doc(db, 'insuranceClaims', claim.id), {
      status: updates.status,
      approvedAmountInr: Math.max(0, Number(updates.approvedAmountInr) || 0),
      settledAmountInr: Math.max(0, Number(updates.settledAmountInr) || 0),
      remarks: updates.remarks.trim(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: `INSURANCE_CLAIM_${updates.status.toUpperCase()}`,
      module: 'Insurance & TPA',
      details: `${claim.claimNumber} -> ${updates.status} · Approved ${formatINR(updates.approvedAmountInr)}, Settled ${formatINR(updates.settledAmountInr)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteInsuranceClaim(
  claim: InsuranceClaimRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `insuranceClaims/${claim.id}`;
  try {
    await deleteDoc(doc(db, 'insuranceClaims', claim.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'INSURANCE_CLAIM_DELETED',
      module: 'Insurance & TPA',
      details: `${claim.claimNumber} · ${claim.patientName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
