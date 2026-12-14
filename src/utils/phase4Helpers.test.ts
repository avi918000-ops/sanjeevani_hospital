import test from 'node:test';
import assert from 'node:assert/strict';
import type { EmergencyCaseRecord, OTDaySlotEntry } from '../types/hospital';
import {
  canAssignBedToPatient,
  computeEndTimeHHMM,
  findOverlappingOTSlot,
  formatAdmissionNumber,
  formatAmbulanceTripNumber,
  formatEmergencyNumber,
  formatSurgeryNumber,
  sortEmergencyQueue,
  validateAdmissionPayload,
  validateAmbulanceTripPayload,
  validateDischargeSummaryPayload,
  validateSurgeryPayload,
} from './phase4Helpers';

test('formats deterministic Phase 4 sequence codes', () => {
  assert.equal(formatAdmissionNumber(1, 2026), 'IPD-2026-000001');
  assert.equal(formatEmergencyNumber(42, 2026), 'EMG-2026-000042');
  assert.equal(formatSurgeryNumber(9, 2026), 'OT-2026-000009');
  assert.equal(formatAmbulanceTripNumber(15, 2026), 'AMB-2026-000015');
});

test('computes OT surgery end times and rejects invalid durations/overflow', () => {
  assert.equal(computeEndTimeHHMM('09:30', 90), '11:00');
  assert.equal(computeEndTimeHHMM('14:15', 45), '15:00');
  assert.equal(computeEndTimeHHMM('23:00', 90), null);
  assert.equal(computeEndTimeHHMM('09:00', 10), null);
  assert.equal(computeEndTimeHHMM('bad', 60), null);
});

test('detects overlapping OT room bookings while allowing adjacent or cancelled slots', () => {
  const existingSlots: OTDaySlotEntry[] = [
    {
      bookingId: 'b1',
      bookingNumber: 'OT-2026-000001',
      startTime: '09:00',
      endTime: '11:00',
      status: 'Scheduled',
    },
    {
      bookingId: 'b2',
      bookingNumber: 'OT-2026-000002',
      startTime: '11:00',
      endTime: '13:00',
      status: 'Cancelled',
    },
  ];

  // Overlapping inside b1
  const overlap1 = findOverlappingOTSlot(existingSlots, '10:30', '12:00');
  assert.equal(overlap1?.bookingId, 'b1');

  // Exact same window inside b1
  const overlap2 = findOverlappingOTSlot(existingSlots, '09:00', '11:00');
  assert.equal(overlap2?.bookingId, 'b1');

  // Adjacent at 11:00 against cancelled b2 -> allowed!
  const okAdjacent = findOverlappingOTSlot(existingSlots, '11:00', '12:30');
  assert.equal(okAdjacent, null);

  // Self-edit excluded
  const okSelf = findOverlappingOTSlot(existingSlots, '09:30', '10:30', 'b1');
  assert.equal(okSelf, null);
});

test('blocks double assignment of occupied, cleaning, or maintenance beds', () => {
  assert.deepEqual(
    canAssignBedToPatient({
      status: 'Available',
      active: true,
      currentPatientId: '',
      currentAdmissionId: '',
    }),
    { ok: true },
  );

  const occupied = canAssignBedToPatient({
    status: 'Occupied',
    active: true,
    currentPatientId: 'p1',
    currentAdmissionId: 'adm1',
  });
  assert.equal(occupied.ok, false);

  const cleaning = canAssignBedToPatient({
    status: 'Cleaning',
    active: true,
    currentPatientId: '',
    currentAdmissionId: '',
  });
  assert.equal(cleaning.ok, false);
});

test('sorts emergency queue by active status, Red -> Yellow -> Green triage, then arrival time', () => {
  const mk = (
    id: string,
    triageLevel: 'Red' | 'Yellow' | 'Green',
    status: EmergencyCaseRecord['status'],
    arrivalTime: string,
  ): EmergencyCaseRecord => ({
    id,
    emergencyNumber: id,
    arrivalIsoDate: '2026-12-12',
    arrivalTime,
    patientId: id,
    patientUhid: '',
    patientName: id,
    patientAge: 35,
    patientGender: 'Male',
    patientPhone: '9999999999',
    triageLevel,
    chiefComplaint: 'Chest pain',
    vitalsSummary: 'BP 120/80',
    assignedDoctorName: 'Dr. Demo',
    status,
    notes: '',
    createdBy: 'u1',
  });

  const sorted = sortEmergencyQueue([
    mk('green-early', 'Green', 'Waiting', '08:00'),
    mk('red-done', 'Red', 'Discharged', '07:30'),
    mk('yellow-1', 'Yellow', 'In Treatment', '09:00'),
    mk('red-late', 'Red', 'Waiting', '10:00'),
    mk('red-early', 'Red', 'Waiting', '09:15'),
  ]);

  assert.deepEqual(
    sorted.map((c) => c.id),
    ['red-early', 'red-late', 'yellow-1', 'green-early', 'red-done'],
  );
});

test('validates admission, discharge summary, surgery, and ambulance trip payloads', () => {
  assert.equal(
    validateAdmissionPayload({
      patientId: 'p1',
      doctorId: 'd1',
      bedId: 'bed1',
      admissionIsoDate: '2026-12-12',
      admissionReason: 'Acute appendicitis',
    }),
    null,
  );
  assert.ok(
    validateDischargeSummaryPayload({
      dischargeIsoDate: '2026-12-12',
      dischargeCondition: 'Stable',
      clinicalSummary: 'ok',
    }),
  );
  assert.equal(
    validateSurgeryPayload({
      patientId: 'p1',
      surgeonId: 'd1',
      otRoomId: 'ot1',
      procedureName: 'Laparoscopic Appendectomy',
      scheduledIsoDate: '2026-12-12',
      startTime: '09:00',
      durationMinutes: 90,
    }),
    null,
  );
  assert.equal(
    validateAmbulanceTripPayload({
      ambulanceId: 'amb1',
      patientName: 'Rohan Sharma',
      pickupLocation: 'Sector 14 Gate',
      dropLocation: 'Emergency Bay 1',
      tripIsoDate: '2026-12-12',
      distanceKm: 12,
      fareInr: 1200,
    }),
    null,
  );
});
