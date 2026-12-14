import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMonthCalendarGrid,
  buildSlotLockKey,
  formatDoctorCode,
  formatUhid,
  generateTimeSlotsForDoctorOnDate,
  getWeekdayFromIsoDate,
  isSlotDoubleBooked,
  SYNTHETIC_DEMO_DOCTORS,
  SYNTHETIC_DEMO_PATIENTS,
  validateDoctorPayload,
  validatePatientPayload,
} from './clinicalHelpers';

test('formats sequential UHID and Doctor codes deterministically', () => {
  assert.equal(formatUhid(1, 2026), 'NIM-2026-000001');
  assert.equal(formatUhid(42, 2026), 'NIM-2026-000042');
  assert.equal(formatDoctorCode(4), 'DOC-004');
});

test('computes weekday and generates doctor slots with booked flags', () => {
  // 2026-12-14 is a Monday
  assert.equal(getWeekdayFromIsoDate('2026-12-14'), 'Mon');
  const slots = generateTimeSlotsForDoctorOnDate(
    {
      weeklyAvailability: [
        { day: 'Mon', startTime: '09:00', endTime: '10:30', slotMinutes: 30 },
        { day: 'Wed', startTime: '14:00', endTime: '15:00', slotMinutes: 30 },
      ],
    },
    '2026-12-14',
    new Set(['09:30']),
  );

  assert.deepEqual(slots, [
    { time: '09:00', isBooked: false },
    { time: '09:30', isBooked: true },
    { time: '10:00', isBooked: false },
  ]);

  // Tuesday has no availability
  assert.deepEqual(
    generateTimeSlotsForDoctorOnDate(
      { weeklyAvailability: [{ day: 'Mon', startTime: '09:00', endTime: '10:00', slotMinutes: 30 }] },
      '2026-12-15',
    ),
    [],
  );
});

test('prevents double booking while ignoring Cancelled slots', () => {
  const existing = [
    {
      id: 'a1',
      doctorId: 'doc_1',
      appointmentIsoDate: '2026-12-14',
      timeSlot: '09:00',
      status: 'Scheduled' as const,
    },
    {
      id: 'a2',
      doctorId: 'doc_1',
      appointmentIsoDate: '2026-12-14',
      timeSlot: '09:30',
      status: 'Cancelled' as const,
    },
  ];

  assert.equal(
    isSlotDoubleBooked(existing, {
      doctorId: 'doc_1',
      appointmentIsoDate: '2026-12-14',
      timeSlot: '09:00',
    }),
    true,
  );
  assert.equal(
    isSlotDoubleBooked(existing, {
      doctorId: 'doc_1',
      appointmentIsoDate: '2026-12-14',
      timeSlot: '09:30',
    }),
    false,
  );
  assert.equal(
    isSlotDoubleBooked(existing, {
      doctorId: 'doc_1',
      appointmentIsoDate: '2026-12-14',
      timeSlot: '09:00',
      excludeAppointmentId: 'a1',
    }),
    false,
  );
  assert.equal(buildSlotLockKey('doc_1', '2026-12-14', '09:30'), 'doc_1_2026-12-14_09-30');
});

test('validates patient and doctor payloads cleanly', () => {
  assert.equal(
    validatePatientPayload({
      fullName: 'Ramesh Verma',
      age: 54,
      gender: 'Male',
      phone: '+91 90000 00101',
      address: 'New Delhi',
      bloodGroup: 'B+',
      emergencyContact: 'Sunita',
      allergies: 'None',
      registrationIsoDate: '2026-12-12',
    }),
    null,
  );
  assert.ok(
    validatePatientPayload({
      fullName: 'A',
      age: 54,
      gender: 'Male',
      phone: '123456',
      address: '',
      bloodGroup: 'O+',
      emergencyContact: '',
      allergies: '',
      registrationIsoDate: '2026-12-12',
    }),
  );
  assert.equal(
    validateDoctorPayload({
      fullName: 'Dr. Aarav Kulkarni',
      specialization: 'Cardiology',
      department: 'Cardiology',
      qualification: 'MBBS, DM',
      consultationFeeInr: 900,
      weeklyAvailability: [{ day: 'Mon', startTime: '09:00', endTime: '13:00', slotMinutes: 30 }],
    }),
    null,
  );
});

test('builds 42-cell month calendar grid and contains 10 demo patients + 4 demo doctors', () => {
  const grid = buildMonthCalendarGrid(2026, 11, '2026-12-12');
  assert.equal(grid.length, 42);
  assert.equal(grid.filter((c) => c.inCurrentMonth).length, 31);
  assert.equal(grid.filter((c) => c.isToday).length, 1);

  assert.equal(SYNTHETIC_DEMO_PATIENTS.length, 10);
  assert.equal(SYNTHETIC_DEMO_DOCTORS.length, 4);
});
