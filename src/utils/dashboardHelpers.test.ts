import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppointmentRecord, BedRecord } from '../types/hospital';
import {
  buildAppointmentStatusSegments,
  buildBedOccupancySegments,
  buildLast7DaysPatientTrend,
  buildPatientsByDepartment,
  buildSmoothSvgCurvePath,
  countPatientsRegisteredOnDate,
  getTodaysAppointmentsSorted,
  getWelcomeGreeting,
} from './dashboardHelpers';

test('buildLast7DaysPatientTrend returns 7 consecutive days ending on referenceDate', () => {
  const ref = new Date(2026, 11, 13); // 2026-12-13
  const { points, totalInWindow } = buildLast7DaysPatientTrend(
    [
      { registrationIsoDate: '2026-12-07' },
      { registrationIsoDate: '2026-12-07' },
      { registrationIsoDate: '2026-12-10' },
      { registrationIsoDate: '2026-12-13' },
      { registrationIsoDate: '2026-11-01' }, // outside 7-day window
      { registrationIsoDate: '' },
    ],
    ref,
  );

  assert.equal(points.length, 7);
  assert.equal(points[0].isoDate, '2026-12-07');
  assert.equal(points[0].shortLabel, '07/12');
  assert.equal(points[0].count, 2);
  assert.equal(points[3].isoDate, '2026-12-10');
  assert.equal(points[3].count, 1);
  assert.equal(points[6].isoDate, '2026-12-13');
  assert.equal(points[6].count, 1);
  assert.equal(totalInWindow, 4);
});

test('buildBedOccupancySegments aggregates active bed statuses accurately', () => {
  const beds = [
    { id: 'b1', active: true, status: 'Occupied' },
    { id: 'b2', active: true, status: 'Occupied' },
    { id: 'b3', active: true, status: 'Available' },
    { id: 'b4', active: true, status: 'Cleaning' },
    { id: 'b5', active: true, status: 'Maintenance' },
    { id: 'b6', active: false, status: 'Available' },
  ] as unknown as BedRecord[];

  const result = buildBedOccupancySegments(beds);
  assert.equal(result.totalBeds, 5);
  assert.equal(result.occupiedBeds, 2);
  assert.equal(result.availableBeds, 1);
  assert.equal(result.occupancyPercent, 40);

  const byId = Object.fromEntries(result.segments.map((s) => [s.id, s.value]));
  assert.deepEqual(byId, {
    occupied: 2,
    available: 1,
    cleaning: 1,
    maintenance: 1,
  });

  const empty = buildBedOccupancySegments([]);
  assert.equal(empty.totalBeds, 0);
  assert.equal(empty.occupancyPercent, 0);
});

test('buildAppointmentStatusSegments counts statuses and appends No-show only when present', () => {
  const baseAppts = [
    { status: 'Completed' },
    { status: 'Scheduled' },
    { status: 'Scheduled' },
    { status: 'In Progress' },
    { status: 'Cancelled' },
  ] as unknown as AppointmentRecord[];

  const withoutNoShow = buildAppointmentStatusSegments(baseAppts);
  assert.equal(withoutNoShow.total, 5);
  assert.equal(withoutNoShow.segments.length, 4);
  assert.equal(withoutNoShow.segments.find((s) => s.id === 'scheduled')?.value, 2);

  const withNoShow = buildAppointmentStatusSegments([
    ...baseAppts,
    { status: 'No-show' } as unknown as AppointmentRecord,
  ]);
  assert.equal(withNoShow.total, 6);
  assert.equal(withNoShow.segments.length, 5);
  assert.equal(withNoShow.segments.find((s) => s.id === 'no_show')?.value, 1);
});

test('buildPatientsByDepartment deduplicates unique patients per department and excludes Cancelled', () => {
  const items = buildPatientsByDepartment(
    [
      { patientId: 'p1', patientName: 'A', doctorDepartment: 'Cardiology', status: 'Scheduled' },
      { patientId: 'p1', patientName: 'A', doctorDepartment: 'Cardiology', status: 'Completed' },
      { patientId: 'p2', patientName: 'B', doctorDepartment: 'Cardiology', status: 'Scheduled' },
      { patientId: 'p3', patientName: 'C', doctorDepartment: 'Cardiology', status: 'Cancelled' },
      { patientId: 'p4', patientName: 'D', doctorDepartment: 'Neurology', status: 'Scheduled' },
    ],
    [
      { patientId: 'p2', patientName: 'B', doctorDepartment: 'Cardiology' }, // already counted via appt
      { patientId: 'p5', patientName: 'E', doctorDepartment: 'Orthopedics' },
    ],
  );

  assert.deepEqual(items, [
    { department: 'Cardiology', count: 2 },
    { department: 'Neurology', count: 1 },
    { department: 'Orthopedics', count: 1 },
  ]);
});

test('getTodaysAppointmentsSorted filters by ISO date and sorts ascending by timeSlot', () => {
  const appts = [
    { id: '1', appointmentIsoDate: '2026-12-13', timeSlot: '14:30' },
    { id: '2', appointmentIsoDate: '2026-12-12', timeSlot: '09:00' },
    { id: '3', appointmentIsoDate: '2026-12-13', timeSlot: '09:15' },
    { id: '4', appointmentIsoDate: '2026-12-13', timeSlot: '11:00' },
  ] as unknown as AppointmentRecord[];

  const sorted = getTodaysAppointmentsSorted(appts, '2026-12-13');
  assert.deepEqual(
    sorted.map((a) => a.id),
    ['3', '4', '1'],
  );
});

test('getWelcomeGreeting returns morning, afternoon, and evening accurately by hour', () => {
  assert.equal(getWelcomeGreeting(new Date(2026, 11, 14, 8, 30)), 'Good morning');
  assert.equal(getWelcomeGreeting(new Date(2026, 11, 14, 13, 15)), 'Good afternoon');
  assert.equal(getWelcomeGreeting(new Date(2026, 11, 14, 19, 0)), 'Good evening');
});

test('countPatientsRegisteredOnDate counts matching ISO dates cleanly', () => {
  const count = countPatientsRegisteredOnDate(
    [
      { registrationIsoDate: '2026-12-14' },
      { registrationIsoDate: '2026-12-14T10:00:00Z' },
      { registrationIsoDate: '2026-12-13' },
      { registrationIsoDate: '' },
    ],
    '2026-12-14',
  );
  assert.equal(count, 2);
});

test('buildSmoothSvgCurvePath builds valid cubic Bezier SVG path clamped at baselineY', () => {
  assert.equal(buildSmoothSvgCurvePath([]), '');
  assert.equal(buildSmoothSvgCurvePath([{ x: 10, y: 20 }]), 'M 10.0 20.0');

  const path = buildSmoothSvgCurvePath(
    [
      { x: 0, y: 100 },
      { x: 50, y: 40 },
      { x: 100, y: 100 },
      { x: 150, y: 100 },
    ],
    100,
  );
  assert.ok(path.startsWith('M 0.0 100.0 C '));
  // Ensure control point Y never dips below baselineY (100)
  const coords = path.match(/-?\d+\.\d+/g)?.map(Number) ?? [];
  for (let i = 1; i < coords.length; i += 2) {
    assert.ok(coords[i] <= 100, `Expected y=${coords[i]} <= baseline 100`);
  }
});

