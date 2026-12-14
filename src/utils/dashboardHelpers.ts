import type {
  AdmissionRecord,
  AppointmentRecord,
  BedRecord,
  PatientRecord,
} from '../types/hospital';
import { formatDateDDMMYYYY, getTodayIsoDate } from './formatters';

export interface DailyTrendPoint {
  isoDate: string;
  shortLabel: string;
  fullLabel: string;
  count: number;
}

export interface DonutSegment {
  id: string;
  label: string;
  value: number;
  color: string;
  dotClass: string;
}

export interface DepartmentPatientItem {
  department: string;
  count: number;
}

export function getSevenDaysAgoIso(referenceDate: Date = new Date()): string {
  const start = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - 6,
  );
  return getTodayIsoDate(start);
}

export function buildLast7DaysPatientTrend(
  patients: Pick<PatientRecord, 'registrationIsoDate'>[],
  referenceDate: Date = new Date(),
): { points: DailyTrendPoint[]; totalInWindow: number } {
  const countsMap = new Map<string, number>();
  for (const p of patients) {
    const iso = (p.registrationIsoDate ?? '').trim().slice(0, 10);
    if (iso) {
      countsMap.set(iso, (countsMap.get(iso) ?? 0) + 1);
    }
  }

  const points: DailyTrendPoint[] = [];
  let totalInWindow = 0;

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - offset,
    );
    const isoDate = getTodayIsoDate(d);
    const fullLabel = formatDateDDMMYYYY(d);
    const shortLabel = fullLabel.slice(0, 5); // DD/MM
    const count = countsMap.get(isoDate) ?? 0;
    totalInWindow += count;
    points.push({ isoDate, shortLabel, fullLabel, count });
  }

  return { points, totalInWindow };
}

export function buildBedOccupancySegments(beds: BedRecord[]): {
  totalBeds: number;
  availableBeds: number;
  occupiedBeds: number;
  occupancyPercent: number;
  segments: DonutSegment[];
} {
  const activeBeds = beds.filter((b) => b.active !== false);
  let occupied = 0;
  let available = 0;
  let cleaning = 0;
  let maintenance = 0;

  for (const b of activeBeds) {
    const st = String(b.status).toLowerCase();
    if (st === 'occupied') occupied += 1;
    else if (st === 'available') available += 1;
    else if (st === 'cleaning') cleaning += 1;
    else maintenance += 1;
  }

  const totalBeds = activeBeds.length;
  const occupancyPercent = totalBeds > 0 ? Math.round((occupied / totalBeds) * 100) : 0;

  return {
    totalBeds,
    availableBeds: available,
    occupiedBeds: occupied,
    occupancyPercent,
    segments: [
      { id: 'occupied', label: 'Occupied', value: occupied, color: '#2563EB', dotClass: 'bg-blue-600' },
      { id: 'available', label: 'Available', value: available, color: '#10B981', dotClass: 'bg-emerald-500' },
      { id: 'cleaning', label: 'Cleaning', value: cleaning, color: '#F59E0B', dotClass: 'bg-amber-500' },
      { id: 'maintenance', label: 'Maintenance', value: maintenance, color: '#EF4444', dotClass: 'bg-rose-500' },
    ],
  };
}

export function buildAppointmentStatusSegments(appointments: AppointmentRecord[]): {
  total: number;
  segments: DonutSegment[];
} {
  let completed = 0;
  let scheduled = 0;
  let inProgress = 0;
  let cancelled = 0;
  let noShow = 0;

  for (const a of appointments) {
    const status = String(a.status);
    if (status === 'Completed') completed += 1;
    else if (status === 'Scheduled') scheduled += 1;
    else if (status === 'In Progress') inProgress += 1;
    else if (status === 'Cancelled') cancelled += 1;
    else if (status === 'No-show') noShow += 1;
  }

  const segments: DonutSegment[] = [
    { id: 'completed', label: 'Completed', value: completed, color: '#10B981', dotClass: 'bg-emerald-500' },
    { id: 'scheduled', label: 'Scheduled', value: scheduled, color: '#3B82F6', dotClass: 'bg-blue-500' },
    { id: 'in_progress', label: 'In Progress', value: inProgress, color: '#F59E0B', dotClass: 'bg-amber-500' },
    { id: 'cancelled', label: 'Cancelled', value: cancelled, color: '#EF4444', dotClass: 'bg-rose-500' },
  ];

  if (noShow > 0) {
    segments.push({
      id: 'no_show',
      label: 'No-show',
      value: noShow,
      color: '#64748B',
      dotClass: 'bg-slate-500',
    });
  }

  return {
    total: appointments.length,
    segments,
  };
}

export function buildPatientsByDepartment(
  appointments: Pick<AppointmentRecord, 'patientId' | 'patientName' | 'doctorDepartment' | 'status'>[],
  admissions: Pick<AdmissionRecord, 'patientId' | 'patientName' | 'doctorDepartment'>[],
): DepartmentPatientItem[] {
  const deptPatients = new Map<string, Set<string>>();

  for (const appt of appointments) {
    if (appt.status === 'Cancelled') continue;
    const dept = (appt.doctorDepartment || '').trim() || 'General';
    const key = appt.patientId || appt.patientName;
    if (!key) continue;
    if (!deptPatients.has(dept)) deptPatients.set(dept, new Set<string>());
    deptPatients.get(dept)!.add(key);
  }

  for (const adm of admissions) {
    const dept = (adm.doctorDepartment || '').trim() || 'General';
    const key = adm.patientId || adm.patientName;
    if (!key) continue;
    if (!deptPatients.has(dept)) deptPatients.set(dept, new Set<string>());
    deptPatients.get(dept)!.add(key);
  }

  return Array.from(deptPatients.entries())
    .map(([department, set]) => ({
      department,
      count: set.size,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 7);
}

export function getTodaysAppointmentsSorted(
  appointments: AppointmentRecord[],
  todayIso: string,
): AppointmentRecord[] {
  return appointments
    .filter((a) => a.appointmentIsoDate === todayIso)
    .slice()
    .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
}

export function getWelcomeGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function countPatientsRegisteredOnDate(
  patients: Pick<PatientRecord, 'registrationIsoDate'>[],
  isoDate: string,
): number {
  return patients.filter(
    (p) => (p.registrationIsoDate ?? '').trim().slice(0, 10) === isoDate,
  ).length;
}

export function buildSmoothSvgCurvePath(
  points: ReadonlyArray<{ x: number; y: number }>,
  baselineY?: number,
): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  }

  const clampY = (y: number): number =>
    baselineY !== undefined ? Math.min(baselineY, y) : y;

  let path = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  return path;
}

