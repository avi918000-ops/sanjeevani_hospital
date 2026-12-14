import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { DEFAULT_BRANDING } from '../config/branding';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import { logAuditEvent } from './auditLog';
import {
  buildSyntheticDemoDataset,
  DEMO_BRANDING_DEFAULTS,
  DEMO_COLLECTIONS,
  type DemoCollectionName,
  type DemoDatasetOffsets,
} from './demoDatasetBuilder';
import type { ActorInfo } from './patientsService';

export { DEMO_COLLECTIONS, type DemoCollectionName };

export interface DemoProgressState {
  phase: 'scanning' | 'writing' | 'finalizing' | 'removing' | 'verifying';
  message: string;
  completedOps: number;
  totalOps: number;
  percent: number;
}

export interface DemoLoadResult {
  totalWritten: number;
  alreadyLoadedSkipped: number;
  writtenByCollection: Record<string, number>;
  brandingUpdatedFields: string[];
  doctorsWritten: number;
  patientsWritten: number;
  alreadyLoadedCount: number;
}

export interface DemoRemoveResult {
  totalDeleted: number;
  deletedByCollection: Record<string, number>;
  remainingDemoCount: number;
}

const BATCH_CHUNK_SIZE = 180;

type BatchOp =
  | { kind: 'set'; ref: DocumentReference; data: Record<string, unknown> }
  | { kind: 'update'; ref: DocumentReference; data: Record<string, unknown> }
  | { kind: 'delete'; ref: DocumentReference };

function emitProgress(
  onProgress: ((p: DemoProgressState) => void) | undefined,
  phase: DemoProgressState['phase'],
  message: string,
  completedOps: number,
  totalOps: number,
): void {
  if (!onProgress) return;
  const safeTotal = Math.max(1, totalOps);
  const percent = Math.min(100, Math.max(0, Math.round((completedOps / safeTotal) * 100)));
  onProgress({ phase, message, completedOps, totalOps, percent });
}

async function commitOperationsInChunks(
  ops: BatchOp[],
  phase: DemoProgressState['phase'],
  labelPrefix: string,
  startCompleted: number,
  totalOps: number,
  onProgress?: (p: DemoProgressState) => void,
): Promise<number> {
  let completed = startCompleted;
  for (let i = 0; i < ops.length; i += BATCH_CHUNK_SIZE) {
    const chunk = ops.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.kind === 'set') {
        batch.set(op.ref, op.data);
      } else if (op.kind === 'update') {
        batch.update(op.ref, op.data);
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
    completed += chunk.length;
    emitProgress(
      onProgress,
      phase,
      `${labelPrefix} (${Math.min(completed, totalOps)} / ${totalOps})`,
      completed,
      totalOps,
    );
  }
  return completed;
}

async function queryExistingDemoDocsMap(
  collections: readonly string[],
): Promise<Map<string, Map<string, Record<string, unknown>>>> {
  const entries = await Promise.all(
    collections.map(async (colName) => {
      const snap = await getDocs(
        query(collection(db, colName), where('isDemo', '==', true), limit(500)),
      );
      const docMap = new Map<string, Record<string, unknown>>();
      snap.docs.forEach((d) => {
        docMap.set(d.id, d.data() as Record<string, unknown>);
      });
      return [colName, docMap] as const;
    }),
  );
  return new Map(entries);
}

export async function fetchDemoCountsByCollection(): Promise<Record<string, number>> {
  const existingMap = await queryExistingDemoDocsMap(DEMO_COLLECTIONS);
  const counts: Record<string, number> = {};
  for (const col of DEMO_COLLECTIONS) {
    counts[col] = existingMap.get(col)?.size ?? 0;
  }
  return counts;
}

export async function loadSyntheticDemoData(
  actor: ActorInfo,
  onProgress?: (p: DemoProgressState) => void,
): Promise<DemoLoadResult> {
  if (actor.role !== 'Admin') {
    throw new Error('Only Administrators can load synthetic demo data.');
  }

  try {
    emitProgress(onProgress, 'scanning', 'Checking existing hospital data & sequences...', 0, 100);

    const [
      c1Snap,
      c3Snap,
      c4Snap,
      c5Snap,
      brandingSnap,
      existingDemoMap,
    ] = await Promise.all([
      getDoc(doc(db, 'system', 'counters')),
      getDoc(doc(db, 'system', 'phase3Counters')),
      getDoc(doc(db, 'system', 'phase4Counters')),
      getDoc(doc(db, 'system', 'phase5Counters')),
      getDoc(doc(db, 'settings', 'branding')),
      queryExistingDemoDocsMap(DEMO_COLLECTIONS),
    ]);

    const c1 = c1Snap.exists() ? c1Snap.data() : {};
    const c3 = c3Snap.exists() ? c3Snap.data() : {};
    const c4 = c4Snap.exists() ? c4Snap.data() : {};
    const c5 = c5Snap.exists() ? c5Snap.data() : {};

    const hasExistingDemoPatients = (existingDemoMap.get('patients')?.size ?? 0) > 0;
    const hasExistingDemoDoctors = (existingDemoMap.get('doctors')?.size ?? 0) > 0;
    const hasExistingDemoInvoices = (existingDemoMap.get('invoices')?.size ?? 0) > 0;
    const hasExistingDemoSales = (existingDemoMap.get('pharmacySales')?.size ?? 0) > 0;
    const hasExistingDemoLabs = (existingDemoMap.get('labOrders')?.size ?? 0) > 0;
    const hasExistingDemoInv = (existingDemoMap.get('inventoryItems')?.size ?? 0) > 0;
    const hasExistingDemoAdm = (existingDemoMap.get('admissions')?.size ?? 0) > 0;
    const hasExistingDemoEmg = (existingDemoMap.get('emergencies')?.size ?? 0) > 0;
    const hasExistingDemoSurg = (existingDemoMap.get('surgeries')?.size ?? 0) > 0;
    const hasExistingDemoTrips = (existingDemoMap.get('ambulanceTrips')?.size ?? 0) > 0;
    const hasExistingDemoStaff = (existingDemoMap.get('staffRecords')?.size ?? 0) > 0;
    const hasExistingDemoClaims = (existingDemoMap.get('insuranceClaims')?.size ?? 0) > 0;
    const hasExistingDemoBlood = (existingDemoMap.get('bloodUnits')?.size ?? 0) > 0;
    const hasExistingDemoRad = (existingDemoMap.get('radiologyOrders')?.size ?? 0) > 0;

    const offsets: DemoDatasetOffsets = {
      patientSeqStart: hasExistingDemoPatients ? 0 : Number(c1?.nextPatientSeq ?? 0),
      doctorSeqStart: hasExistingDemoDoctors ? 0 : Number(c1?.nextDoctorSeq ?? 0),
      invoiceSeqStart: hasExistingDemoInvoices ? 0 : Number(c3?.nextInvoiceSeq ?? 0),
      saleSeqStart: hasExistingDemoSales ? 0 : Number(c3?.nextSaleSeq ?? 0),
      labOrderSeqStart: hasExistingDemoLabs ? 0 : Number(c3?.nextLabOrderSeq ?? 0),
      inventoryItemSeqStart: hasExistingDemoInv ? 0 : Number(c3?.nextInventoryItemSeq ?? 0),
      admissionSeqStart: hasExistingDemoAdm ? 0 : Number(c4?.nextAdmissionSeq ?? 0),
      emergencySeqStart: hasExistingDemoEmg ? 0 : Number(c4?.nextEmergencySeq ?? 0),
      surgerySeqStart: hasExistingDemoSurg ? 0 : Number(c4?.nextSurgerySeq ?? 0),
      tripSeqStart: hasExistingDemoTrips ? 0 : Number(c4?.nextTripSeq ?? 0),
      staffSeqStart: hasExistingDemoStaff ? 0 : Number(c5?.nextStaffSeq ?? 0),
      claimSeqStart: hasExistingDemoClaims ? 0 : Number(c5?.nextClaimSeq ?? 0),
      bloodUnitSeqStart: hasExistingDemoBlood ? 0 : Number(c5?.nextBloodUnitSeq ?? 0),
      radiologySeqStart: hasExistingDemoRad ? 0 : Number(c5?.nextRadiologySeq ?? 0),
    };

    const dataset = buildSyntheticDemoDataset(new Date(), offsets);
    const phase1Ops: BatchOp[] = [];
    const phase2Ops: BatchOp[] = [];
    const writtenByCollection: Record<string, number> = {};
    let alreadyLoadedSkipped = 0;

    const queueCreate = (
      colName: DemoCollectionName,
      docId: string,
      payload: Record<string, unknown>,
    ): boolean => {
      if (existingDemoMap.get(colName)?.has(docId)) {
        alreadyLoadedSkipped += 1;
        return false;
      }
      phase1Ops.push({
        kind: 'set',
        ref: doc(db, colName, docId),
        data: payload,
      });
      writtenByCollection[colName] = (writtenByCollection[colName] ?? 0) + 1;
      return true;
    };

    // 1. Departments
    for (const dept of dataset.departments) {
      queueCreate('departments', dept.id, {
        code: dept.code,
        name: dept.name,
        headOfDepartment: dept.headOfDepartment,
        locationFloor: dept.locationFloor,
        phoneExtension: dept.phoneExtension,
        description: dept.description,
        active: dept.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Patients
    for (const pat of dataset.patients) {
      queueCreate('patients', pat.id, {
        uhid: pat.uhid,
        patientCode: pat.patientCode,
        fullName: pat.fullName,
        age: pat.age,
        gender: pat.gender,
        phone: pat.phone,
        address: pat.address,
        bloodGroup: pat.bloodGroup,
        emergencyContact: pat.emergencyContact,
        allergies: pat.allergies,
        registrationIsoDate: pat.registrationIsoDate,
        active: pat.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 3. Doctors
    for (const d of dataset.doctors) {
      queueCreate('doctors', d.id, {
        doctorCode: d.doctorCode,
        fullName: d.fullName,
        specialization: d.specialization,
        department: d.department,
        qualification: d.qualification,
        consultationFeeInr: d.consultationFeeInr,
        linkedStaffUid: d.linkedStaffUid,
        linkedStaffUsername: d.linkedStaffUsername,
        weeklyAvailability: d.weeklyAvailability,
        active: d.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Appointments + Slot Locks
    for (const appt of dataset.appointments) {
      queueCreate('appointments', appt.id, {
        appointmentNumber: appt.appointmentNumber,
        patientId: appt.patientId,
        patientUhid: appt.patientUhid,
        patientName: appt.patientName,
        doctorId: appt.doctorId,
        doctorName: appt.doctorName,
        doctorDepartment: appt.doctorDepartment,
        doctorStaffUid: appt.doctorStaffUid,
        appointmentIsoDate: appt.appointmentIsoDate,
        timeSlot: appt.timeSlot,
        status: appt.status,
        notes: appt.notes,
        consultationFeeInr: appt.consultationFeeInr,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const slot of dataset.appointmentSlots) {
      queueCreate('appointmentSlots', slot.id, {
        doctorId: slot.doctorId,
        doctorStaffUid: slot.doctorStaffUid,
        appointmentIsoDate: slot.appointmentIsoDate,
        timeSlot: slot.timeSlot,
        appointmentId: slot.appointmentId,
        status: slot.status,
        isDemo: true,
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Wards, Beds, Admissions & Discharges
    for (const ward of dataset.wards) {
      queueCreate('wards', ward.id, {
        wardCode: ward.wardCode,
        name: ward.name,
        floor: ward.floor,
        wardType: ward.wardType,
        dailyChargeInr: ward.dailyChargeInr,
        active: ward.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const bed of dataset.beds) {
      const created = queueCreate('beds', bed.id, {
        bedNumber: bed.bedNumber,
        ward: bed.ward,
        wardId: bed.wardId,
        wardType: bed.wardType,
        dailyChargeInr: bed.dailyChargeInr,
        status: bed.initialStatus,
        currentAdmissionId: '',
        currentPatientId: '',
        currentPatientUhid: '',
        currentPatientName: '',
        active: bed.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (created && bed.targetOccupied) {
        phase2Ops.push({
          kind: 'update',
          ref: doc(db, 'beds', bed.id),
          data: {
            status: 'Occupied',
            currentAdmissionId: bed.targetOccupied.currentAdmissionId,
            currentPatientId: bed.targetOccupied.currentPatientId,
            currentPatientUhid: bed.targetOccupied.currentPatientUhid,
            currentPatientName: bed.targetOccupied.currentPatientName,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    for (const adm of dataset.admissions) {
      const created = queueCreate('admissions', adm.id, {
        admissionNumber: adm.admissionNumber,
        patientId: adm.patientId,
        patientUhid: adm.patientUhid,
        patientName: adm.patientName,
        patientAge: adm.patientAge,
        patientGender: adm.patientGender,
        patientPhone: adm.patientPhone,
        doctorId: adm.doctorId,
        doctorName: adm.doctorName,
        doctorDepartment: adm.doctorDepartment,
        wardId: adm.wardId,
        wardName: adm.wardName,
        bedId: adm.bedId,
        bedNumber: adm.bedNumber,
        admissionIsoDate: adm.admissionIsoDate,
        admissionTime: adm.admissionTime,
        admissionReason: adm.admissionReason,
        diagnosis: adm.diagnosis,
        status: 'Admitted',
        bedHistory: adm.bedHistory,
        dischargeIsoDate: '',
        dischargeTime: '',
        dischargeCondition: '',
        clinicalSummary: '',
        treatmentGiven: '',
        medicationsOnDischarge: '',
        followUpInstructions: '',
        dischargedByUid: '',
        dischargedByName: '',
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (created && adm.dischargeTarget) {
        phase2Ops.push({
          kind: 'update',
          ref: doc(db, 'admissions', adm.id),
          data: {
            status: 'Discharged',
            dischargeIsoDate: adm.dischargeTarget.dischargeIsoDate,
            dischargeTime: adm.dischargeTarget.dischargeTime,
            dischargeCondition: adm.dischargeTarget.dischargeCondition,
            clinicalSummary: adm.dischargeTarget.clinicalSummary,
            treatmentGiven: adm.dischargeTarget.treatmentGiven,
            medicationsOnDischarge: adm.dischargeTarget.medicationsOnDischarge,
            followUpInstructions: adm.dischargeTarget.followUpInstructions,
            dischargedByUid: actor.uid,
            dischargedByName: actor.username,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    // 6. Billing Invoices
    for (const inv of dataset.invoices) {
      queueCreate('invoices', inv.id, {
        invoiceNumber: inv.invoiceNumber,
        invoiceIsoDate: inv.invoiceIsoDate,
        patientId: inv.patientId,
        patientUhid: inv.patientUhid,
        patientName: inv.patientName,
        patientPhone: inv.patientPhone,
        lineItems: inv.lineItems,
        subtotalInr: inv.subtotalInr,
        discountInr: inv.discountInr,
        taxableAmountInr: inv.taxableAmountInr,
        gstPercent: inv.gstPercent,
        gstAmountInr: inv.gstAmountInr,
        totalAmountInr: inv.totalAmountInr,
        amount: inv.amount,
        paidAmount: inv.paidAmount,
        balanceInr: inv.balanceInr,
        paymentStatus: inv.paymentStatus,
        paymentMode: inv.paymentMode,
        notes: inv.notes,
        isDemo: true,
        createdBy: actor.uid,
        createdByUsername: actor.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 7. Pharmacy Medicines & Sales
    for (const med of dataset.medicines) {
      queueCreate('medicines', med.id, {
        name: med.name,
        genericName: med.genericName,
        batchNumber: med.batchNumber,
        expiryIsoDate: med.expiryIsoDate,
        stockQty: med.stockQty,
        reorderLevel: med.reorderLevel,
        unitPriceInr: med.unitPriceInr,
        manufacturer: med.manufacturer,
        active: med.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const sale of dataset.pharmacySales) {
      queueCreate('pharmacySales', sale.id, {
        saleNumber: sale.saleNumber,
        saleIsoDate: sale.saleIsoDate,
        patientId: sale.patientId,
        patientUhid: sale.patientUhid,
        patientName: sale.patientName,
        items: sale.items,
        totalAmountInr: sale.totalAmountInr,
        paymentMode: sale.paymentMode,
        notes: sale.notes,
        isDemo: true,
        createdBy: actor.uid,
        createdByUsername: actor.username,
        createdAt: serverTimestamp(),
      });
    }

    // 8. Inventory Items & Transactions
    for (const item of dataset.inventoryItems) {
      queueCreate('inventoryItems', item.id, {
        itemCode: item.itemCode,
        name: item.name,
        category: item.category,
        unit: item.unit,
        stockQty: item.stockQty,
        reorderLevel: item.reorderLevel,
        unitCostInr: item.unitCostInr,
        location: item.location,
        supplierName: item.supplierName,
        active: item.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const txn of dataset.inventoryTransactions) {
      queueCreate('inventoryTransactions', txn.id, {
        itemId: txn.itemId,
        itemCode: txn.itemCode,
        itemName: txn.itemName,
        type: txn.type,
        quantity: txn.quantity,
        previousStock: txn.previousStock,
        newStock: txn.newStock,
        txnIsoDate: txn.txnIsoDate,
        reference: txn.reference,
        isDemo: true,
        performedBy: actor.uid,
        performedByUsername: actor.username,
        createdAt: serverTimestamp(),
      });
    }

    // 9. Lab Tests & Lab Orders
    for (const lt of dataset.labTests) {
      queueCreate('labTests', lt.id, {
        testCode: lt.testCode,
        name: lt.name,
        category: lt.category,
        sampleType: lt.sampleType,
        normalRange: lt.normalRange,
        unit: lt.unit,
        priceInr: lt.priceInr,
        turnaroundHours: lt.turnaroundHours,
        active: lt.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const lo of dataset.labOrders) {
      queueCreate('labOrders', lo.id, {
        orderNumber: lo.orderNumber,
        orderIsoDate: lo.orderIsoDate,
        patientId: lo.patientId,
        patientUhid: lo.patientUhid,
        patientName: lo.patientName,
        patientAge: lo.patientAge,
        patientGender: lo.patientGender,
        doctorName: lo.doctorName,
        testId: lo.testId,
        testCode: lo.testCode,
        testName: lo.testName,
        sampleType: lo.sampleType,
        normalRange: lo.normalRange,
        unit: lo.unit,
        priceInr: lo.priceInr,
        status: lo.status,
        sampleCollectedIsoDate: lo.sampleCollectedIsoDate,
        completedIsoDate: lo.completedIsoDate,
        resultValue: lo.resultValue,
        resultFlag: lo.resultFlag,
        remarks: lo.remarks,
        verifiedByName: lo.verifiedByName,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 10. Emergency Cases
    for (const emg of dataset.emergencies) {
      queueCreate('emergencies', emg.id, {
        emergencyNumber: emg.emergencyNumber,
        arrivalIsoDate: emg.arrivalIsoDate,
        arrivalTime: emg.arrivalTime,
        patientId: emg.patientId,
        patientUhid: emg.patientUhid,
        patientName: emg.patientName,
        patientAge: emg.patientAge,
        patientGender: emg.patientGender,
        patientPhone: emg.patientPhone,
        triageLevel: emg.triageLevel,
        chiefComplaint: emg.chiefComplaint,
        vitalsSummary: emg.vitalsSummary,
        assignedDoctorName: emg.assignedDoctorName,
        status: emg.status,
        notes: emg.notes,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 11. OT Rooms, Surgeries & OT Day Schedules
    for (const room of dataset.otRooms) {
      queueCreate('otRooms', room.id, {
        roomCode: room.roomCode,
        name: room.name,
        floor: room.floor,
        otType: room.otType,
        status: room.status,
        active: room.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const surg of dataset.surgeries) {
      queueCreate('surgeries', surg.id, {
        bookingNumber: surg.bookingNumber,
        patientId: surg.patientId,
        patientUhid: surg.patientUhid,
        patientName: surg.patientName,
        surgeonId: surg.surgeonId,
        surgeonName: surg.surgeonName,
        surgeonDepartment: surg.surgeonDepartment,
        anesthetistName: surg.anesthetistName,
        otRoomId: surg.otRoomId,
        otRoomCode: surg.otRoomCode,
        otRoomName: surg.otRoomName,
        procedureName: surg.procedureName,
        scheduledIsoDate: surg.scheduledIsoDate,
        startTime: surg.startTime,
        endTime: surg.endTime,
        durationMinutes: surg.durationMinutes,
        status: surg.status,
        preOpNotes: surg.preOpNotes,
        postOpNotes: surg.postOpNotes,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const sched of dataset.otDaySchedules) {
      queueCreate('otDaySchedules', sched.id, {
        otRoomId: sched.otRoomId,
        scheduledIsoDate: sched.scheduledIsoDate,
        slots: sched.slots,
        isDemo: true,
        updatedAt: serverTimestamp(),
      });
    }

    // 12. Ambulances & Trips
    for (const amb of dataset.ambulances) {
      queueCreate('ambulances', amb.id, {
        vehicleNumber: amb.vehicleNumber,
        vehicleType: amb.vehicleType,
        driverName: amb.driverName,
        driverPhone: amb.driverPhone,
        status: amb.status,
        currentTripId: amb.currentTripId,
        active: amb.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const trip of dataset.ambulanceTrips) {
      queueCreate('ambulanceTrips', trip.id, {
        tripNumber: trip.tripNumber,
        ambulanceId: trip.ambulanceId,
        vehicleNumber: trip.vehicleNumber,
        driverName: trip.driverName,
        driverPhone: trip.driverPhone,
        patientId: trip.patientId,
        patientUhid: trip.patientUhid,
        patientName: trip.patientName,
        callerPhone: trip.callerPhone,
        pickupLocation: trip.pickupLocation,
        dropLocation: trip.dropLocation,
        emergencyNotes: trip.emergencyNotes,
        tripIsoDate: trip.tripIsoDate,
        requestedTime: trip.requestedTime,
        dispatchedTime: trip.dispatchedTime,
        completedTime: trip.completedTime,
        distanceKm: trip.distanceKm,
        fareInr: trip.fareInr,
        status: trip.status,
        isDemo: true,
        createdBy: actor.uid,
        createdByUsername: actor.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 13. Staff HR (Records, Shifts, Attendance, Leave Requests)
    for (const st of dataset.staffRecords) {
      queueCreate('staffRecords', st.id, {
        staffCode: st.staffCode,
        fullName: st.fullName,
        department: st.department,
        designation: st.designation,
        phone: st.phone,
        email: st.email,
        joiningIsoDate: st.joiningIsoDate,
        monthlySalaryInr: st.monthlySalaryInr,
        active: st.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const sh of dataset.staffShifts) {
      queueCreate('staffShifts', sh.id, {
        staffId: sh.staffId,
        staffCode: sh.staffCode,
        staffName: sh.staffName,
        department: sh.department,
        shiftIsoDate: sh.shiftIsoDate,
        shiftName: sh.shiftName,
        startTime: sh.startTime,
        endTime: sh.endTime,
        notes: sh.notes,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const att of dataset.staffAttendance) {
      queueCreate('staffAttendance', att.id, {
        staffId: att.staffId,
        staffCode: att.staffCode,
        staffName: att.staffName,
        department: att.department,
        attendanceIsoDate: att.attendanceIsoDate,
        status: att.status,
        checkInTime: att.checkInTime,
        checkOutTime: att.checkOutTime,
        remarks: att.remarks,
        isDemo: true,
        markedBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const lv of dataset.staffLeaveRequests) {
      const created = queueCreate('staffLeaveRequests', lv.id, {
        staffId: lv.staffId,
        staffCode: lv.staffCode,
        staffName: lv.staffName,
        department: lv.department,
        leaveType: lv.leaveType,
        fromIsoDate: lv.fromIsoDate,
        toIsoDate: lv.toIsoDate,
        daysCount: lv.daysCount,
        reason: lv.reason,
        status: 'Pending',
        reviewedByUid: '',
        reviewedByName: '',
        reviewNotes: '',
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (created && lv.targetStatus !== 'Pending') {
        phase2Ops.push({
          kind: 'update',
          ref: doc(db, 'staffLeaveRequests', lv.id),
          data: {
            status: lv.targetStatus,
            reviewedByUid: actor.uid,
            reviewedByName: actor.username,
            reviewNotes: lv.reviewNotes,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    // 14. Insurance & TPA
    for (const co of dataset.insuranceCompanies) {
      queueCreate('insuranceCompanies', co.id, {
        companyCode: co.companyCode,
        name: co.name,
        companyType: co.companyType,
        tpaName: co.tpaName,
        contactPerson: co.contactPerson,
        phone: co.phone,
        email: co.email,
        active: co.active,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const pol of dataset.patientPolicies) {
      queueCreate('patientPolicies', pol.id, {
        policyNumber: pol.policyNumber,
        patientId: pol.patientId,
        patientUhid: pol.patientUhid,
        patientName: pol.patientName,
        companyId: pol.companyId,
        companyName: pol.companyName,
        tpaName: pol.tpaName,
        sumInsuredInr: pol.sumInsuredInr,
        validFromIsoDate: pol.validFromIsoDate,
        validToIsoDate: pol.validToIsoDate,
        status: pol.status,
        notes: pol.notes,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const clm of dataset.insuranceClaims) {
      queueCreate('insuranceClaims', clm.id, {
        claimNumber: clm.claimNumber,
        claimIsoDate: clm.claimIsoDate,
        patientId: clm.patientId,
        patientUhid: clm.patientUhid,
        patientName: clm.patientName,
        policyId: clm.policyId,
        policyNumber: clm.policyNumber,
        companyId: clm.companyId,
        companyName: clm.companyName,
        invoiceNumber: clm.invoiceNumber,
        diagnosisOrSummary: clm.diagnosisOrSummary,
        claimAmountInr: clm.claimAmountInr,
        approvedAmountInr: clm.approvedAmountInr,
        settledAmountInr: clm.settledAmountInr,
        status: clm.status,
        remarks: clm.remarks,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 15. Blood Bank Units & Issues
    for (const unit of dataset.bloodUnits) {
      const created = queueCreate('bloodUnits', unit.id, {
        unitNumber: unit.unitNumber,
        bagNumber: unit.bagNumber,
        bloodGroup: unit.bloodGroup,
        componentType: unit.componentType,
        volumeMl: unit.volumeMl,
        donorName: unit.donorName,
        donorPhone: unit.donorPhone,
        collectionIsoDate: unit.collectionIsoDate,
        expiryIsoDate: unit.expiryIsoDate,
        status: unit.initialStatus,
        issuedToPatientId: '',
        issuedToPatientUhid: '',
        issuedToPatientName: '',
        issuedIsoDate: '',
        issuedNotes: '',
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (created && unit.targetIssue) {
        phase2Ops.push({
          kind: 'update',
          ref: doc(db, 'bloodUnits', unit.id),
          data: {
            status: 'Issued',
            issuedToPatientId: unit.targetIssue.patientId,
            issuedToPatientUhid: unit.targetIssue.patientUhid,
            issuedToPatientName: unit.targetIssue.patientName,
            issuedIsoDate: unit.targetIssue.issuedIsoDate,
            issuedNotes: unit.targetIssue.issuedNotes,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }
    for (const issue of dataset.bloodIssues) {
      queueCreate('bloodIssues', issue.id, {
        unitId: issue.unitId,
        unitNumber: issue.unitNumber,
        bagNumber: issue.bagNumber,
        bloodGroup: issue.bloodGroup,
        componentType: issue.componentType,
        patientId: issue.patientId,
        patientUhid: issue.patientUhid,
        patientName: issue.patientName,
        doctorName: issue.doctorName,
        issueIsoDate: issue.issueIsoDate,
        crossMatchRef: issue.crossMatchRef,
        notes: issue.notes,
        isDemo: true,
        issuedByUid: actor.uid,
        issuedByName: actor.username,
        createdAt: serverTimestamp(),
      });
    }

    // 16. Radiology Orders
    for (const rad of dataset.radiologyOrders) {
      queueCreate('radiologyOrders', rad.id, {
        orderNumber: rad.orderNumber,
        orderIsoDate: rad.orderIsoDate,
        patientId: rad.patientId,
        patientUhid: rad.patientUhid,
        patientName: rad.patientName,
        patientAge: rad.patientAge,
        patientGender: rad.patientGender,
        doctorName: rad.doctorName,
        modality: rad.modality,
        studyName: rad.studyName,
        clinicalIndication: rad.clinicalIndication,
        priority: rad.priority,
        status: rad.status,
        performedIsoDate: rad.performedIsoDate,
        completedIsoDate: rad.completedIsoDate,
        findingsText: rad.findingsText,
        impressionText: rad.impressionText,
        radiologistName: rad.radiologistName,
        priceInr: rad.priceInr,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 17. Patient Feedback
    for (const fb of dataset.patientFeedback) {
      queueCreate('patientFeedback', fb.id, {
        patientId: fb.patientId,
        patientUhid: fb.patientUhid,
        patientName: fb.patientName,
        appointmentId: fb.appointmentId,
        appointmentNumber: fb.appointmentNumber,
        doctorName: fb.doctorName,
        visitIsoDate: fb.visitIsoDate,
        rating: fb.rating,
        comment: fb.comment,
        isDemo: true,
        submittedByUid: actor.uid,
        submittedByUsername: actor.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 18. Notices (6)
    for (const n of dataset.notices) {
      queueCreate('notices', n.id, {
        title: n.title,
        category: n.category,
        publishedIsoDate: n.publishedIsoDate,
        linkUrl: n.linkUrl,
        fileName: n.fileName,
        fileDataUrl: n.fileDataUrl,
        fileMimeType: n.fileMimeType,
        isDemo: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const totalOps = phase1Ops.length + phase2Ops.length + 2;
    let completedOps = 0;

    if (phase1Ops.length > 0) {
      emitProgress(
        onProgress,
        'writing',
        `Writing demo records across hospital modules (0 / ${totalOps})`,
        0,
        totalOps,
      );
      completedOps = await commitOperationsInChunks(
        phase1Ops,
        'writing',
        'Writing demo records',
        completedOps,
        totalOps,
        onProgress,
      );
    }

    if (phase2Ops.length > 0) {
      completedOps = await commitOperationsInChunks(
        phase2Ops,
        'writing',
        'Linking occupied beds, discharges, blood issues & leave statuses',
        completedOps,
        totalOps,
        onProgress,
      );
    }

    // Update atomic sequence counters cleanly
    emitProgress(
      onProgress,
      'finalizing',
      'Updating sequence counters & checking branding text...',
      completedOps,
      totalOps,
    );

    const max = dataset.counterMaximums;
    await Promise.all([
      runTransaction(db, async (tx) => {
        const ref = doc(db, 'system', 'counters');
        const snap = await tx.get(ref);
        const cur = snap.exists() ? snap.data() : {};
        tx.set(
          ref,
          {
            nextPatientSeq: Math.max(Number(cur?.nextPatientSeq ?? 0), max.nextPatientSeq),
            nextDoctorSeq: Math.max(Number(cur?.nextDoctorSeq ?? 0), max.nextDoctorSeq),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }),
      runTransaction(db, async (tx) => {
        const ref = doc(db, 'system', 'phase3Counters');
        const snap = await tx.get(ref);
        const cur = snap.exists() ? snap.data() : {};
        tx.set(
          ref,
          {
            nextInvoiceSeq: Math.max(Number(cur?.nextInvoiceSeq ?? 0), max.nextInvoiceSeq),
            nextSaleSeq: Math.max(Number(cur?.nextSaleSeq ?? 0), max.nextSaleSeq),
            nextLabOrderSeq: Math.max(Number(cur?.nextLabOrderSeq ?? 0), max.nextLabOrderSeq),
            nextInventoryItemSeq: Math.max(
              Number(cur?.nextInventoryItemSeq ?? 0),
              max.nextInventoryItemSeq,
            ),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }),
      runTransaction(db, async (tx) => {
        const ref = doc(db, 'system', 'phase4Counters');
        const snap = await tx.get(ref);
        const cur = snap.exists() ? snap.data() : {};
        tx.set(
          ref,
          {
            nextAdmissionSeq: Math.max(
              Number(cur?.nextAdmissionSeq ?? 0),
              max.nextAdmissionSeq,
            ),
            nextEmergencySeq: Math.max(
              Number(cur?.nextEmergencySeq ?? 0),
              max.nextEmergencySeq,
            ),
            nextSurgerySeq: Math.max(Number(cur?.nextSurgerySeq ?? 0), max.nextSurgerySeq),
            nextTripSeq: Math.max(Number(cur?.nextTripSeq ?? 0), max.nextTripSeq),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }),
      runTransaction(db, async (tx) => {
        const ref = doc(db, 'system', 'phase5Counters');
        const snap = await tx.get(ref);
        const cur = snap.exists() ? snap.data() : {};
        tx.set(
          ref,
          {
            nextStaffSeq: Math.max(Number(cur?.nextStaffSeq ?? 0), max.nextStaffSeq),
            nextClaimSeq: Math.max(Number(cur?.nextClaimSeq ?? 0), max.nextClaimSeq),
            nextBloodUnitSeq: Math.max(
              Number(cur?.nextBloodUnitSeq ?? 0),
              max.nextBloodUnitSeq,
            ),
            nextRadiologySeq: Math.max(
              Number(cur?.nextRadiologySeq ?? 0),
              max.nextRadiologySeq,
            ),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }),
    ]);

    // Update Hospital tagline & About Us text ONLY if currently empty
    const brandingUpdatedFields: string[] = [];
    const brandingRef = doc(db, 'settings', 'branding');
    if (brandingSnap.exists()) {
      const bData = brandingSnap.data();
      const existingTagline = typeof bData.tagline === 'string' ? bData.tagline.trim() : '';
      const existingAbout = typeof bData.aboutText === 'string' ? bData.aboutText.trim() : '';
      const patch: Record<string, unknown> = {};
      if (!existingTagline) {
        patch.tagline = DEMO_BRANDING_DEFAULTS.tagline;
        brandingUpdatedFields.push('tagline');
      }
      if (!existingAbout) {
        patch.aboutText = DEMO_BRANDING_DEFAULTS.aboutText;
        brandingUpdatedFields.push('aboutText');
      }
      if (brandingUpdatedFields.length > 0) {
        await updateDoc(brandingRef, {
          ...patch,
          updatedAt: serverTimestamp(),
          updatedBy: actor.uid,
        });
      }
    } else {
      await setDoc(brandingRef, {
        ...DEFAULT_BRANDING,
        tagline: DEMO_BRANDING_DEFAULTS.tagline,
        aboutText: DEMO_BRANDING_DEFAULTS.aboutText,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
      brandingUpdatedFields.push('tagline', 'aboutText');
    }

    const totalWritten = phase1Ops.length;
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DEMO_DATA_LOADED',
      module: 'Admin Settings',
      details: `Loaded ${totalWritten} synthetic isDemo records across ${Object.keys(writtenByCollection).length} collections (${alreadyLoadedSkipped} existing skipped)`,
    });

    emitProgress(onProgress, 'finalizing', 'Demo data load complete.', totalOps, totalOps);

    return {
      totalWritten,
      alreadyLoadedSkipped,
      writtenByCollection,
      brandingUpdatedFields,
      doctorsWritten: writtenByCollection.doctors ?? 0,
      patientsWritten: writtenByCollection.patients ?? 0,
      alreadyLoadedCount: alreadyLoadedSkipped,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'demoData');
  }
}

export async function removeSyntheticDemoData(
  actor: ActorInfo,
  onProgress?: (p: DemoProgressState) => void,
): Promise<DemoRemoveResult> {
  if (actor.role !== 'Admin') {
    throw new Error('Only Administrators can remove synthetic demo data.');
  }

  try {
    emitProgress(onProgress, 'scanning', 'Scanning collections for isDemo records...', 0, 100);

    const existingDemoMap = await queryExistingDemoDocsMap(DEMO_COLLECTIONS);
    const resetBedOps: BatchOp[] = [];
    const deleteOps: BatchOp[] = [];
    const deletedByCollection: Record<string, number> = {};

    for (const colName of DEMO_COLLECTIONS) {
      const colDocs = existingDemoMap.get(colName);
      if (!colDocs || colDocs.size === 0) continue;

      colDocs.forEach((docData, docId) => {
        const ref = doc(db, colName, docId);
        if (colName === 'beds' && String(docData.status) === 'Occupied') {
          resetBedOps.push({
            kind: 'update',
            ref,
            data: {
              status: 'Available',
              currentAdmissionId: '',
              currentPatientId: '',
              currentPatientUhid: '',
              currentPatientName: '',
              updatedAt: serverTimestamp(),
            },
          });
        }
        deleteOps.push({ kind: 'delete', ref });
        deletedByCollection[colName] = (deletedByCollection[colName] ?? 0) + 1;
      });
    }

    const totalOps = resetBedOps.length + deleteOps.length + 1;
    let completedOps = 0;

    if (resetBedOps.length > 0) {
      completedOps = await commitOperationsInChunks(
        resetBedOps,
        'removing',
        'Releasing occupied demo beds',
        completedOps,
        totalOps,
        onProgress,
      );
    }

    if (deleteOps.length > 0) {
      completedOps = await commitOperationsInChunks(
        deleteOps,
        'removing',
        'Deleting isDemo records',
        completedOps,
        totalOps,
        onProgress,
      );
    }

    // Handle rare case where a collection had >500 demo documents
    let extraPasses = 0;
    while (extraPasses < 5) {
      extraPasses += 1;
      const checkMap = await queryExistingDemoDocsMap(DEMO_COLLECTIONS);
      const extraDeleteOps: BatchOp[] = [];
      for (const colName of DEMO_COLLECTIONS) {
        const colDocs = checkMap.get(colName);
        if (!colDocs || colDocs.size === 0) continue;
        colDocs.forEach((_data, docId) => {
          extraDeleteOps.push({ kind: 'delete', ref: doc(db, colName, docId) });
          deletedByCollection[colName] = (deletedByCollection[colName] ?? 0) + 1;
        });
      }
      if (extraDeleteOps.length === 0) break;
      await commitOperationsInChunks(
        extraDeleteOps,
        'removing',
        'Cleaning remaining isDemo records',
        completedOps,
        completedOps + extraDeleteOps.length,
        onProgress,
      );
    }

    emitProgress(
      onProgress,
      'verifying',
      'Verifying zero demo records remain...',
      Math.max(0, totalOps - 1),
      totalOps,
    );

    const verifyMap = await queryExistingDemoDocsMap(DEMO_COLLECTIONS);
    let remainingDemoCount = 0;
    verifyMap.forEach((docMap) => {
      remainingDemoCount += docMap.size;
    });

    const totalDeleted = Object.values(deletedByCollection).reduce((sum, n) => sum + n, 0);

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'DEMO_DATA_REMOVED',
      module: 'Admin Settings',
      details: `Removed ${totalDeleted} synthetic isDemo records across ${Object.keys(deletedByCollection).length} collections (remaining: ${remainingDemoCount})`,
    });

    emitProgress(onProgress, 'verifying', 'Demo data removal verified.', totalOps, totalOps);

    return {
      totalDeleted,
      deletedByCollection,
      remainingDemoCount,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'demoData');
  }
}
