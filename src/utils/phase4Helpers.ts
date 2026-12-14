import type {
  BedRecord,
  DischargeCondition,
  EmergencyCaseRecord,
  OTDaySlotEntry,
  TriageLevel,
  WardType,
} from '../types/hospital';

export function formatAdmissionNumber(seq: number, year = new Date().getFullYear()): string {
  const padded = String(Math.max(1, Math.floor(seq))).padStart(6, '0');
  return `IPD-${year}-${padded}`;
}

export function formatEmergencyNumber(seq: number, year = new Date().getFullYear()): string {
  const padded = String(Math.max(1, Math.floor(seq))).padStart(6, '0');
  return `EMG-${year}-${padded}`;
}

export function formatSurgeryNumber(seq: number, year = new Date().getFullYear()): string {
  const padded = String(Math.max(1, Math.floor(seq))).padStart(6, '0');
  return `OT-${year}-${padded}`;
}

export function formatAmbulanceTripNumber(seq: number, year = new Date().getFullYear()): string {
  const padded = String(Math.max(1, Math.floor(seq))).padStart(6, '0');
  return `AMB-${year}-${padded}`;
}

export function getNowTimeHHMM(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function parseTimeToMinutes(hhmm: string): number {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return NaN;
  const [hhStr, mmStr] = hhmm.split(':');
  const hh = Number(hhStr);
  const mm = Number(mmStr);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return NaN;
  return hh * 60 + mm;
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function computeEndTimeHHMM(startTime: string, durationMinutes: number): string | null {
  const startMin = parseTimeToMinutes(startTime);
  if (!Number.isFinite(startMin)) return null;
  if (!Number.isFinite(durationMinutes) || durationMinutes < 15 || durationMinutes > 720) {
    return null;
  }
  const endMin = startMin + Math.floor(durationMinutes);
  if (endMin > 23 * 60 + 59) return null;
  return minutesToHHMM(endMin);
}

export function hasTimeRangeOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && startB < endA;
}

export function findOverlappingOTSlot(
  slots: OTDaySlotEntry[],
  candidateStartTime: string,
  candidateEndTime: string,
  excludeBookingId?: string,
): OTDaySlotEntry | null {
  const startA = parseTimeToMinutes(candidateStartTime);
  const endA = parseTimeToMinutes(candidateEndTime);
  if (!Number.isFinite(startA) || !Number.isFinite(endA) || startA >= endA) {
    return null;
  }

  for (const slot of slots) {
    if (slot.status === 'Cancelled') continue;
    if (excludeBookingId && slot.bookingId === excludeBookingId) continue;
    const startB = parseTimeToMinutes(slot.startTime);
    const endB = parseTimeToMinutes(slot.endTime);
    if (!Number.isFinite(startB) || !Number.isFinite(endB)) continue;
    if (hasTimeRangeOverlap(startA, endA, startB, endB)) {
      return slot;
    }
  }
  return null;
}

export function canAssignBedToPatient(
  bed: Pick<BedRecord, 'status' | 'active' | 'currentPatientId' | 'currentAdmissionId'>,
): { ok: boolean; reason?: string } {
  if (!bed.active) {
    return { ok: false, reason: 'Selected bed is deactivated.' };
  }
  if (bed.status !== 'Available') {
    return {
      ok: false,
      reason: `Bed is currently ${bed.status} and cannot be assigned.`,
    };
  }
  if (bed.currentPatientId || bed.currentAdmissionId) {
    return {
      ok: false,
      reason: 'Bed is already assigned to another patient.',
    };
  }
  return { ok: true };
}

const TRIAGE_WEIGHT: Record<TriageLevel, number> = {
  Red: 0,
  Yellow: 1,
  Green: 2,
};

export function sortEmergencyQueue(cases: EmergencyCaseRecord[]): EmergencyCaseRecord[] {
  return [...cases].sort((a, b) => {
    const aActive = a.status === 'Waiting' || a.status === 'In Treatment' ? 0 : 1;
    const bActive = b.status === 'Waiting' || b.status === 'In Treatment' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;

    const aTriage = TRIAGE_WEIGHT[a.triageLevel] ?? 9;
    const bTriage = TRIAGE_WEIGHT[b.triageLevel] ?? 9;
    if (aTriage !== bTriage) return aTriage - bTriage;

    const aDate = `${a.arrivalIsoDate} ${a.arrivalTime}`;
    const bDate = `${b.arrivalIsoDate} ${b.arrivalTime}`;
    if (aActive === 0) {
      return aDate.localeCompare(bDate); // oldest active first within same triage
    }
    return bDate.localeCompare(aDate); // newest closed first
  });
}

export function validateWardPayload(input: {
  wardCode: string;
  name: string;
  wardType: WardType;
  dailyChargeInr: number;
}): string | null {
  if (input.wardCode.trim().length < 2) return 'Ward code must be at least 2 characters.';
  if (input.name.trim().length < 2) return 'Ward name must be at least 2 characters.';
  if (!Number.isFinite(input.dailyChargeInr) || input.dailyChargeInr < 0) {
    return 'Daily bed charge must be 0 or greater.';
  }
  return null;
}

export function validateBedPayload(input: {
  bedNumber: string;
  wardId: string;
}): string | null {
  if (!input.wardId.trim()) return 'Select a ward for this bed.';
  if (input.bedNumber.trim().length < 1) return 'Bed number is required.';
  return null;
}

export function validateAdmissionPayload(input: {
  patientId: string;
  doctorId: string;
  bedId: string;
  admissionIsoDate: string;
  admissionReason: string;
}): string | null {
  if (!input.patientId.trim()) return 'Select a patient to admit.';
  if (!input.doctorId.trim()) return 'Select an admitting doctor.';
  if (!input.bedId.trim()) return 'Select an available bed.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.admissionIsoDate)) {
    return 'Enter a valid admission date.';
  }
  if (input.admissionReason.trim().length < 2) {
    return 'Enter the admission reason or presenting diagnosis.';
  }
  return null;
}

export function validateDischargeSummaryPayload(input: {
  dischargeIsoDate: string;
  dischargeCondition: DischargeCondition;
  clinicalSummary: string;
}): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dischargeIsoDate)) {
    return 'Enter a valid discharge date.';
  }
  if (!input.dischargeCondition) {
    return 'Select discharge condition.';
  }
  if (input.clinicalSummary.trim().length < 5) {
    return 'Enter clinical discharge summary notes (minimum 5 characters).';
  }
  return null;
}

export function validateEmergencyPayload(input: {
  patientName: string;
  age: number;
  chiefComplaint: string;
  arrivalIsoDate: string;
  arrivalTime: string;
}): string | null {
  if (input.patientName.trim().length < 2) return 'Patient name must be at least 2 characters.';
  if (!Number.isFinite(input.age) || input.age < 0 || input.age > 150) {
    return 'Enter a valid age between 0 and 150.';
  }
  if (input.chiefComplaint.trim().length < 2) {
    return 'Enter chief complaint / emergency reason.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.arrivalIsoDate)) {
    return 'Enter a valid arrival date.';
  }
  if (!/^\d{2}:\d{2}$/.test(input.arrivalTime)) {
    return 'Enter a valid arrival time (HH:MM).';
  }
  return null;
}

export function validateOTRoomPayload(input: {
  roomCode: string;
  name: string;
  otType: string;
}): string | null {
  if (input.roomCode.trim().length < 2) return 'OT room code must be at least 2 characters.';
  if (input.name.trim().length < 2) return 'OT room name must be at least 2 characters.';
  if (input.otType.trim().length < 2) return 'OT specialty / type is required.';
  return null;
}

export function validateSurgeryPayload(input: {
  patientId: string;
  surgeonId: string;
  otRoomId: string;
  procedureName: string;
  scheduledIsoDate: string;
  startTime: string;
  durationMinutes: number;
}): string | null {
  if (!input.patientId.trim()) return 'Select a patient.';
  if (!input.surgeonId.trim()) return 'Select a surgeon.';
  if (!input.otRoomId.trim()) return 'Select an OT room.';
  if (input.procedureName.trim().length < 2) return 'Enter surgical procedure name.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.scheduledIsoDate)) {
    return 'Select a valid surgery date.';
  }
  if (!computeEndTimeHHMM(input.startTime, input.durationMinutes)) {
    return 'Invalid start time or duration (must finish before 23:59, 15–720 mins).';
  }
  return null;
}

export function validateAmbulancePayload(input: {
  vehicleNumber: string;
  vehicleType: string;
  driverName: string;
  driverPhone: string;
}): string | null {
  if (input.vehicleNumber.trim().length < 3) {
    return 'Vehicle registration number must be at least 3 characters.';
  }
  if (input.vehicleType.trim().length < 2) return 'Select ambulance type.';
  if (input.driverName.trim().length < 2) return 'Driver name must be at least 2 characters.';
  if (input.driverPhone.trim().length < 6) return 'Enter a valid driver contact phone.';
  return null;
}

export function validateAmbulanceTripPayload(input: {
  ambulanceId: string;
  patientName: string;
  pickupLocation: string;
  dropLocation: string;
  tripIsoDate: string;
  distanceKm: number;
  fareInr: number;
}): string | null {
  if (!input.ambulanceId.trim()) return 'Select an ambulance vehicle.';
  if (input.patientName.trim().length < 2) return 'Enter patient or caller name.';
  if (input.pickupLocation.trim().length < 2) return 'Enter pickup location.';
  if (input.dropLocation.trim().length < 2) return 'Enter destination / drop location.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.tripIsoDate)) return 'Enter a valid trip date.';
  if (!Number.isFinite(input.distanceKm) || input.distanceKm < 0) {
    return 'Distance must be 0 or greater.';
  }
  if (!Number.isFinite(input.fareInr) || input.fareInr < 0) {
    return 'Fare must be 0 or greater.';
  }
  return null;
}
