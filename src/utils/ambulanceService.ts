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
  AmbulanceStatus,
  AmbulanceTripRecord,
  AmbulanceTripStatus,
  AmbulanceVehicleRecord,
} from '../types/hospital';
import { logAuditEvent } from './auditLog';
import type { ActorInfo } from './patientsService';
import { formatAmbulanceTripNumber, getNowTimeHHMM } from './phase4Helpers';

export class AmbulanceDispatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AmbulanceDispatchError';
  }
}

export interface AmbulanceInput {
  vehicleNumber: string;
  vehicleType: string;
  driverName: string;
  driverPhone: string;
  status: Exclude<AmbulanceStatus, 'On Trip'>;
}

export interface AmbulanceTripInput {
  ambulance: AmbulanceVehicleRecord;
  patientId: string;
  patientUhid: string;
  patientName: string;
  callerPhone: string;
  pickupLocation: string;
  dropLocation: string;
  emergencyNotes: string;
  tripIsoDate: string;
  distanceKm: number;
  fareInr: number;
  dispatchImmediately: boolean;
}

export async function fetchAmbulances(maxLimit = 100): Promise<AmbulanceVehicleRecord[]> {
  const path = 'ambulances';
  try {
    const q = query(collection(db, path), orderBy('vehicleNumber', 'asc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AmbulanceVehicleRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createAmbulance(
  input: AmbulanceInput,
  actor: ActorInfo,
): Promise<AmbulanceVehicleRecord> {
  const path = 'ambulances';
  try {
    const ref = doc(collection(db, path));
    const payload = {
      vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
      vehicleType: input.vehicleType.trim(),
      driverName: input.driverName.trim(),
      driverPhone: input.driverPhone.trim(),
      status: input.status,
      currentTripId: '',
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
      action: 'AMBULANCE_ADDED',
      module: 'Ambulance',
      details: `${payload.vehicleNumber} · Driver: ${payload.driverName}`,
    });

    return { id: ref.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAmbulance(
  vehicle: AmbulanceVehicleRecord,
  updates: {
    vehicleNumber: string;
    vehicleType: string;
    driverName: string;
    driverPhone: string;
    status: AmbulanceStatus;
    active: boolean;
  },
  actor: ActorInfo,
): Promise<void> {
  if (vehicle.status === 'On Trip' && updates.status !== 'On Trip' && vehicle.currentTripId) {
    throw new AmbulanceDispatchError(
      'Vehicle is currently on an active trip. Complete or cancel the trip first.',
    );
  }
  const path = `ambulances/${vehicle.id}`;
  try {
    await updateDoc(doc(db, 'ambulances', vehicle.id), {
      vehicleNumber: updates.vehicleNumber.trim().toUpperCase(),
      vehicleType: updates.vehicleType.trim(),
      driverName: updates.driverName.trim(),
      driverPhone: updates.driverPhone.trim(),
      status: updates.status,
      currentTripId: updates.status === 'On Trip' ? vehicle.currentTripId : '',
      active: updates.active,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'AMBULANCE_UPDATED',
      module: 'Ambulance',
      details: `${updates.vehicleNumber.trim().toUpperCase()} -> ${updates.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAmbulanceRecord(
  vehicle: AmbulanceVehicleRecord,
  actor: ActorInfo,
): Promise<void> {
  if (vehicle.status === 'On Trip') {
    throw new AmbulanceDispatchError('Cannot delete an ambulance while it is On Trip.');
  }
  const path = `ambulances/${vehicle.id}`;
  try {
    await deleteDoc(doc(db, 'ambulances', vehicle.id));
    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'AMBULANCE_DELETED',
      module: 'Ambulance',
      details: vehicle.vehicleNumber,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchAmbulanceTrips(maxLimit = 300): Promise<AmbulanceTripRecord[]> {
  const path = 'ambulanceTrips';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AmbulanceTripRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createAmbulanceTrip(
  input: AmbulanceTripInput,
  actor: ActorInfo,
): Promise<AmbulanceTripRecord> {
  const path = 'ambulanceTrips';
  try {
    const counterRef = doc(db, 'system', 'phase4Counters');
    const tripRef = doc(collection(db, path));
    const ambRef = doc(db, 'ambulances', input.ambulance.id);
    const year = Number(input.tripIsoDate.slice(0, 4)) || new Date().getFullYear();
    const nowTime = getNowTimeHHMM();
    const initialStatus: AmbulanceTripStatus = input.dispatchImmediately
      ? 'Dispatched'
      : 'Requested';

    const tripNumber = await runTransaction(db, async (tx) => {
      const [counterSnap, ambSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(ambRef),
      ]);

      if (!ambSnap.exists() || !ambSnap.data()?.active) {
        throw new AmbulanceDispatchError('Selected ambulance is inactive or missing.');
      }
      const liveAmb = ambSnap.data() as AmbulanceVehicleRecord;
      if (input.dispatchImmediately && liveAmb.status !== 'Available') {
        throw new AmbulanceDispatchError(
          `Ambulance ${liveAmb.vehicleNumber} is currently ${liveAmb.status} and cannot be dispatched immediately.`,
        );
      }

      const nextAdmissionSeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextAdmissionSeq ?? 0)
        : 0;
      const nextEmergencySeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextEmergencySeq ?? 0)
        : 0;
      const nextSurgerySeq = counterSnap.exists()
        ? Number(counterSnap.data()?.nextSurgerySeq ?? 0)
        : 0;
      const nextTripSeq =
        (counterSnap.exists() ? Number(counterSnap.data()?.nextTripSeq ?? 0) : 0) + 1;

      const assignedNo = formatAmbulanceTripNumber(nextTripSeq, year);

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

      if (input.dispatchImmediately) {
        tx.update(ambRef, {
          status: 'On Trip',
          currentTripId: tripRef.id,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(tripRef, {
        tripNumber: assignedNo,
        ambulanceId: input.ambulance.id,
        vehicleNumber: liveAmb.vehicleNumber,
        driverName: liveAmb.driverName,
        driverPhone: liveAmb.driverPhone,
        patientId: input.patientId.trim(),
        patientUhid: input.patientUhid.trim(),
        patientName: input.patientName.trim(),
        callerPhone: input.callerPhone.trim(),
        pickupLocation: input.pickupLocation.trim(),
        dropLocation: input.dropLocation.trim(),
        emergencyNotes: input.emergencyNotes.trim(),
        tripIsoDate: input.tripIsoDate,
        requestedTime: nowTime,
        dispatchedTime: input.dispatchImmediately ? nowTime : '',
        completedTime: '',
        distanceKm: Number(input.distanceKm),
        fareInr: Number(input.fareInr),
        status: initialStatus,
        createdBy: actor.uid,
        createdByUsername: actor.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return assignedNo;
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: input.dispatchImmediately
        ? 'AMBULANCE_DISPATCHED'
        : 'AMBULANCE_TRIP_REQUESTED',
      module: 'Ambulance',
      details: `${tripNumber} · ${input.ambulance.vehicleNumber} · ${input.pickupLocation.trim()} -> ${input.dropLocation.trim()}`,
    });

    return {
      id: tripRef.id,
      tripNumber,
      ambulanceId: input.ambulance.id,
      vehicleNumber: input.ambulance.vehicleNumber,
      driverName: input.ambulance.driverName,
      driverPhone: input.ambulance.driverPhone,
      patientId: input.patientId.trim(),
      patientUhid: input.patientUhid.trim(),
      patientName: input.patientName.trim(),
      callerPhone: input.callerPhone.trim(),
      pickupLocation: input.pickupLocation.trim(),
      dropLocation: input.dropLocation.trim(),
      emergencyNotes: input.emergencyNotes.trim(),
      tripIsoDate: input.tripIsoDate,
      requestedTime: nowTime,
      dispatchedTime: input.dispatchImmediately ? nowTime : '',
      completedTime: '',
      distanceKm: Number(input.distanceKm),
      fareInr: Number(input.fareInr),
      status: initialStatus,
      createdBy: actor.uid,
      createdByUsername: actor.username,
    };
  } catch (err) {
    if (err instanceof AmbulanceDispatchError) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function dispatchAmbulanceTrip(
  trip: AmbulanceTripRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `ambulanceTrips/${trip.id}`;
  try {
    const tripRef = doc(db, 'ambulanceTrips', trip.id);
    const ambRef = doc(db, 'ambulances', trip.ambulanceId);
    const nowTime = getNowTimeHHMM();

    await runTransaction(db, async (tx) => {
      const [tripSnap, ambSnap] = await Promise.all([tx.get(tripRef), tx.get(ambRef)]);
      if (!tripSnap.exists()) throw new AmbulanceDispatchError('Trip record not found.');
      if (!ambSnap.exists()) throw new AmbulanceDispatchError('Ambulance not found.');

      const liveTrip = tripSnap.data() as AmbulanceTripRecord;
      const liveAmb = ambSnap.data() as AmbulanceVehicleRecord;

      if (liveTrip.status !== 'Requested') {
        throw new AmbulanceDispatchError('Only Requested trips can be dispatched.');
      }
      if (liveAmb.status !== 'Available') {
        throw new AmbulanceDispatchError(
          `Ambulance ${liveAmb.vehicleNumber} is currently ${liveAmb.status}.`,
        );
      }

      tx.update(ambRef, {
        status: 'On Trip',
        currentTripId: trip.id,
        updatedAt: serverTimestamp(),
      });
      tx.update(tripRef, {
        status: 'Dispatched',
        dispatchedTime: nowTime,
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'AMBULANCE_DISPATCHED',
      module: 'Ambulance',
      details: `${trip.tripNumber} · ${trip.vehicleNumber}`,
    });
  } catch (err) {
    if (err instanceof AmbulanceDispatchError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function completeAmbulanceTrip(
  trip: AmbulanceTripRecord,
  updates: { distanceKm: number; fareInr: number; emergencyNotes: string },
  actor: ActorInfo,
): Promise<void> {
  const path = `ambulanceTrips/${trip.id}`;
  try {
    const tripRef = doc(db, 'ambulanceTrips', trip.id);
    const ambRef = doc(db, 'ambulances', trip.ambulanceId);
    const nowTime = getNowTimeHHMM();

    await runTransaction(db, async (tx) => {
      const [tripSnap, ambSnap] = await Promise.all([tx.get(tripRef), tx.get(ambRef)]);
      if (!tripSnap.exists()) throw new AmbulanceDispatchError('Trip record not found.');

      if (ambSnap.exists()) {
        const liveAmb = ambSnap.data() as AmbulanceVehicleRecord;
        if (liveAmb.currentTripId === trip.id || liveAmb.status === 'On Trip') {
          tx.update(ambRef, {
            status: 'Available',
            currentTripId: '',
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(tripRef, {
        status: 'Completed',
        completedTime: nowTime,
        distanceKm: Number(updates.distanceKm),
        fareInr: Number(updates.fareInr),
        emergencyNotes: updates.emergencyNotes.trim(),
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'AMBULANCE_TRIP_COMPLETED',
      module: 'Ambulance',
      details: `${trip.tripNumber} · ${trip.vehicleNumber} (${updates.distanceKm} km, ₹${updates.fareInr})`,
    });
  } catch (err) {
    if (err instanceof AmbulanceDispatchError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cancelAmbulanceTrip(
  trip: AmbulanceTripRecord,
  actor: ActorInfo,
): Promise<void> {
  const path = `ambulanceTrips/${trip.id}`;
  try {
    const tripRef = doc(db, 'ambulanceTrips', trip.id);
    const ambRef = doc(db, 'ambulances', trip.ambulanceId);

    await runTransaction(db, async (tx) => {
      const [tripSnap, ambSnap] = await Promise.all([tx.get(tripRef), tx.get(ambRef)]);
      if (!tripSnap.exists()) return;

      if (ambSnap.exists()) {
        const liveAmb = ambSnap.data() as AmbulanceVehicleRecord;
        if (liveAmb.currentTripId === trip.id) {
          tx.update(ambRef, {
            status: 'Available',
            currentTripId: '',
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(tripRef, {
        status: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
    });

    await logAuditEvent({
      userId: actor.uid,
      username: actor.username,
      action: 'AMBULANCE_TRIP_CANCELLED',
      module: 'Ambulance',
      details: `${trip.tripNumber} · ${trip.vehicleNumber}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
