import {
  ALL_BLOOD_GROUPS,
  ALL_GENDERS,
  ALL_WEEKDAYS,
  type AppointmentStatus,
  type BloodGroup,
  type DoctorAvailabilityBlock,
  type DoctorRecord,
  type Gender,
  type WeekdayShort,
} from '../types/hospital';
import { getTodayIsoDate } from './formatters';

export interface GeneratedSlotOption {
  time: string; // HH:MM
  isBooked: boolean;
}

export interface CalendarCell {
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function formatUhid(sequenceNumber: number, year: number = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `NIM-${year}-${String(safeSeq).padStart(6, '0')}`;
}

export function formatDoctorCode(sequenceNumber: number): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `DOC-${String(safeSeq).padStart(3, '0')}`;
}

export function formatAppointmentNumber(isoDate: string, randomSuffix: string): string {
  const compact = isoDate.replaceAll('-', '');
  const cleanSuffix = randomSuffix.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || '001';
  return `APT-${compact}-${cleanSuffix}`;
}

export function buildSlotLockKey(doctorId: string, appointmentIsoDate: string, timeSlot: string): string {
  const cleanDoc = doctorId.replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanDate = appointmentIsoDate.replace(/[^0-9-]/g, '');
  const cleanTime = timeSlot.replace(/[^0-9]/g, '-');
  return `${cleanDoc}_${cleanDate}_${cleanTime}`;
}

const JS_DAY_TO_WEEKDAY: WeekdayShort[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getWeekdayFromIsoDate(isoDate: string): WeekdayShort | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [yStr, mStr, dStr] = isoDate.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  return JS_DAY_TO_WEEKDAY[dt.getUTCDay()];
}

export function parseTimeToMinutes(hhmm: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [hh, mm] = hhmm.split(':').map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export function minutesToTimeString(totalMinutes: number): string {
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function generateTimeSlotsForDoctorOnDate(
  doctor: Pick<DoctorRecord, 'weeklyAvailability'> | null | undefined,
  isoDate: string,
  bookedSlots: ReadonlySet<string> = new Set(),
): GeneratedSlotOption[] {
  if (!doctor || !Array.isArray(doctor.weeklyAvailability)) return [];
  const weekday = getWeekdayFromIsoDate(isoDate);
  if (!weekday) return [];

  const matchingBlocks = doctor.weeklyAvailability.filter((block) => block.day === weekday);
  if (matchingBlocks.length === 0) return [];

  const uniqueTimes = new Set<string>();
  for (const block of matchingBlocks) {
    const startMins = parseTimeToMinutes(block.startTime);
    const endMins = parseTimeToMinutes(block.endTime);
    const step = Number.isFinite(block.slotMinutes) ? Math.max(10, Math.min(120, Math.floor(block.slotMinutes))) : 30;
    if (startMins === null || endMins === null || endMins <= startMins) continue;

    for (let cursor = startMins; cursor + step <= endMins; cursor += step) {
      uniqueTimes.add(minutesToTimeString(cursor));
    }
  }

  return Array.from(uniqueTimes)
    .sort((a, b) => a.localeCompare(b))
    .map((time) => ({
      time,
      isBooked: bookedSlots.has(time),
    }));
}

export function isSlotDoubleBooked(
  existingAppointments: ReadonlyArray<{
    id?: string;
    doctorId: string;
    appointmentIsoDate: string;
    timeSlot: string;
    status: AppointmentStatus;
  }>,
  candidate: {
    doctorId: string;
    appointmentIsoDate: string;
    timeSlot: string;
    excludeAppointmentId?: string;
  },
): boolean {
  return existingAppointments.some((appt) => {
    if (candidate.excludeAppointmentId && appt.id === candidate.excludeAppointmentId) {
      return false;
    }
    if (appt.status === 'Cancelled') return false;
    return (
      appt.doctorId === candidate.doctorId &&
      appt.appointmentIsoDate === candidate.appointmentIsoDate &&
      appt.timeSlot === candidate.timeSlot
    );
  });
}

export function validatePatientPayload(input: {
  fullName: string;
  age: number;
  gender: Gender;
  phone: string;
  address: string;
  bloodGroup: BloodGroup;
  emergencyContact: string;
  allergies: string;
  registrationIsoDate: string;
}): string | null {
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 120) {
    return 'Patient name must be between 2 and 120 characters.';
  }
  if (!Number.isFinite(input.age) || input.age < 0 || input.age > 150) {
    return 'Age must be between 0 and 150.';
  }
  if (!ALL_GENDERS.includes(input.gender)) {
    return 'Please select a valid gender.';
  }
  if (input.phone.trim().length < 6 || input.phone.trim().length > 24) {
    return 'Phone number must be between 6 and 24 characters.';
  }
  if (!ALL_BLOOD_GROUPS.includes(input.bloodGroup)) {
    return 'Please select a valid blood group.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.registrationIsoDate)) {
    return 'Please enter a valid registration date.';
  }
  if (input.address.trim().length > 300) {
    return 'Address must not exceed 300 characters.';
  }
  if (input.emergencyContact.trim().length > 120) {
    return 'Emergency contact must not exceed 120 characters.';
  }
  if (input.allergies.trim().length > 500) {
    return 'Allergies field must not exceed 500 characters.';
  }
  return null;
}

export function validateDoctorPayload(input: {
  fullName: string;
  specialization: string;
  department: string;
  qualification: string;
  consultationFeeInr: number;
  weeklyAvailability: DoctorAvailabilityBlock[];
}): string | null {
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 120) {
    return 'Doctor name must be between 2 and 120 characters.';
  }
  if (input.specialization.trim().length < 2 || input.specialization.trim().length > 100) {
    return 'Specialization must be between 2 and 100 characters.';
  }
  if (input.department.trim().length < 2 || input.department.trim().length > 80) {
    return 'Department must be between 2 and 80 characters.';
  }
  if (input.qualification.trim().length < 2 || input.qualification.trim().length > 120) {
    return 'Qualification must be between 2 and 120 characters.';
  }
  if (!Number.isFinite(input.consultationFeeInr) || input.consultationFeeInr < 0 || input.consultationFeeInr > 1000000) {
    return 'Consultation fee must be a valid INR amount (0 or higher).';
  }
  if (input.weeklyAvailability.length > 21) {
    return 'Maximum 21 weekly availability blocks are supported.';
  }
  for (const block of input.weeklyAvailability) {
    if (!ALL_WEEKDAYS.includes(block.day)) {
      return `Invalid availability weekday: ${block.day}`;
    }
    const start = parseTimeToMinutes(block.startTime);
    const end = parseTimeToMinutes(block.endTime);
    if (start === null || end === null || end <= start) {
      return `End time must be after start time for ${block.day}.`;
    }
    if (block.slotMinutes < 10 || block.slotMinutes > 120) {
      return `Slot duration must be between 10 and 120 minutes for ${block.day}.`;
    }
  }
  return null;
}

export function buildMonthCalendarGrid(
  year: number,
  monthZeroIndexed: number,
  todayIso: string = getTodayIsoDate(),
): CalendarCell[] {
  const firstOfMonth = new Date(year, monthZeroIndexed, 1);
  // Start calendar week on Monday (Mon=0 .. Sun=6)
  const jsDay = firstOfMonth.getDay(); // Sun=0..Sat=6
  const mondayOffset = (jsDay + 6) % 7;

  const startDate = new Date(year, monthZeroIndexed, 1 - mondayOffset);
  const cells: CalendarCell[] = [];

  for (let i = 0; i < 42; i++) {
    const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const isoDate = `${yyyy}-${mm}-${dd}`;
    cells.push({
      isoDate,
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthZeroIndexed && dt.getFullYear() === year,
      isToday: isoDate === todayIso,
    });
  }
  return cells;
}

export function formatAvailabilitySummary(blocks: DoctorAvailabilityBlock[]): string {
  if (!blocks || blocks.length === 0) return 'No weekly slots configured';
  return blocks
    .map((b) => `${b.day} ${b.startTime}-${b.endTime}`)
    .join(', ');
}

export interface DemoDoctorSeed {
  id: string;
  doctorCode: string;
  fullName: string;
  specialization: string;
  department: string;
  qualification: string;
  consultationFeeInr: number;
  weeklyAvailability: DoctorAvailabilityBlock[];
}

export interface DemoPatientSeed {
  id: string;
  seq: number;
  fullName: string;
  age: number;
  gender: Gender;
  phone: string;
  address: string;
  bloodGroup: BloodGroup;
  emergencyContact: string;
  allergies: string;
  registrationIsoDate: string;
}

export const SYNTHETIC_DEMO_DOCTORS: DemoDoctorSeed[] = [
  {
    id: 'demo_doc_01',
    doctorCode: 'DOC-001',
    fullName: 'Dr. Aarav Kulkarni (Demo)',
    specialization: 'Interventional Cardiology',
    department: 'Cardiology',
    qualification: 'MBBS, MD, DM (Cardiology)',
    consultationFeeInr: 900,
    weeklyAvailability: [
      { day: 'Mon', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
      { day: 'Wed', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
      { day: 'Fri', startTime: '14:00', endTime: '18:00', slotMinutes: 30 },
      { day: 'Sat', startTime: '10:00', endTime: '13:00', slotMinutes: 30 },
    ],
  },
  {
    id: 'demo_doc_02',
    doctorCode: 'DOC-002',
    fullName: 'Dr. Meera Iyer (Demo)',
    specialization: 'Pediatrics & Neonatology',
    department: 'Pediatrics',
    qualification: 'MBBS, MD (Pediatrics)',
    consultationFeeInr: 650,
    weeklyAvailability: [
      { day: 'Mon', startTime: '10:00', endTime: '13:00', slotMinutes: 20 },
      { day: 'Tue', startTime: '10:00', endTime: '14:00', slotMinutes: 20 },
      { day: 'Thu', startTime: '10:00', endTime: '14:00', slotMinutes: 20 },
      { day: 'Sat', startTime: '09:30', endTime: '12:30', slotMinutes: 30 },
    ],
  },
  {
    id: 'demo_doc_03',
    doctorCode: 'DOC-003',
    fullName: 'Dr. Rohan Malhotra (Demo)',
    specialization: 'Joint Replacement & Spine',
    department: 'Orthopedics',
    qualification: 'MBBS, MS (Orthopedics)',
    consultationFeeInr: 800,
    weeklyAvailability: [
      { day: 'Tue', startTime: '11:00', endTime: '15:00', slotMinutes: 30 },
      { day: 'Thu', startTime: '11:00', endTime: '15:00', slotMinutes: 30 },
      { day: 'Fri', startTime: '09:00', endTime: '12:00', slotMinutes: 30 },
      { day: 'Sun', startTime: '10:00', endTime: '12:00', slotMinutes: 30 },
    ],
  },
  {
    id: 'demo_doc_04',
    doctorCode: 'DOC-004',
    fullName: 'Dr. Farah Siddiqui (Demo)',
    specialization: 'Internal Medicine & Diabetology',
    department: 'General Medicine',
    qualification: 'MBBS, DNB (General Medicine)',
    consultationFeeInr: 550,
    weeklyAvailability: [
      { day: 'Mon', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
      { day: 'Tue', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
      { day: 'Wed', startTime: '15:00', endTime: '18:00', slotMinutes: 30 },
      { day: 'Thu', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
      { day: 'Fri', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
      { day: 'Sat', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
    ],
  },
];

export const SYNTHETIC_DEMO_PATIENTS: DemoPatientSeed[] = [
  {
    id: 'demo_pat_01',
    seq: 1,
    fullName: 'Ramesh Verma (Demo)',
    age: 54,
    gender: 'Male',
    phone: '+91 90000 00101',
    address: '12, Sector 4, Civic Lines, New Delhi',
    bloodGroup: 'B+',
    emergencyContact: 'Sunita Verma (+91 90000 00201)',
    allergies: 'Penicillin',
    registrationIsoDate: '2026-12-01',
  },
  {
    id: 'demo_pat_02',
    seq: 2,
    fullName: 'Kavita Deshpande (Demo)',
    age: 38,
    gender: 'Female',
    phone: '+91 90000 00102',
    address: '45, Park View Colony, Pune',
    bloodGroup: 'O+',
    emergencyContact: 'Nikhil Deshpande (+91 90000 00202)',
    allergies: 'None known',
    registrationIsoDate: '2026-12-02',
  },
  {
    id: 'demo_pat_03',
    seq: 3,
    fullName: 'Arjun Nair (Demo)',
    age: 29,
    gender: 'Male',
    phone: '+91 90000 00103',
    address: '8, Lake Garden Lane, Kochi',
    bloodGroup: 'A+',
    emergencyContact: 'Lakshmi Nair (+91 90000 00203)',
    allergies: 'Sulfa drugs',
    registrationIsoDate: '2026-12-03',
  },
  {
    id: 'demo_pat_04',
    seq: 4,
    fullName: 'Priya Chatterjee (Demo)',
    age: 42,
    gender: 'Female',
    phone: '+91 90000 00104',
    address: '19, Salt Lake Block B, Kolkata',
    bloodGroup: 'AB+',
    emergencyContact: 'Sourav Chatterjee (+91 90000 00204)',
    allergies: 'Dust mites, Aspirin',
    registrationIsoDate: '2026-12-04',
  },
  {
    id: 'demo_pat_05',
    seq: 5,
    fullName: 'Harpreet Singh Gill (Demo)',
    age: 61,
    gender: 'Male',
    phone: '+91 90000 00105',
    address: '104, Model Town Extension, Ludhiana',
    bloodGroup: 'O-',
    emergencyContact: 'Gurpreet Kaur (+91 90000 00205)',
    allergies: 'None known',
    registrationIsoDate: '2026-12-05',
  },
  {
    id: 'demo_pat_06',
    seq: 6,
    fullName: 'Nandini Reddy (Demo)',
    age: 33,
    gender: 'Female',
    phone: '+91 90000 00106',
    address: '27, Jubilee Road, Hyderabad',
    bloodGroup: 'A-',
    emergencyContact: 'Karthik Reddy (+91 90000 00206)',
    allergies: 'Shellfish',
    registrationIsoDate: '2026-12-06',
  },
  {
    id: 'demo_pat_07',
    seq: 7,
    fullName: 'Devendra Patel (Demo)',
    age: 47,
    gender: 'Male',
    phone: '+91 90000 00107',
    address: '63, Satellite Road, Ahmedabad',
    bloodGroup: 'B-',
    emergencyContact: 'Hetal Patel (+91 90000 00207)',
    allergies: 'Ibuprofen',
    registrationIsoDate: '2026-12-07',
  },
  {
    id: 'demo_pat_08',
    seq: 8,
    fullName: 'Aisha Begum (Demo)',
    age: 26,
    gender: 'Female',
    phone: '+91 90000 00108',
    address: '31, Hazratganj Avenue, Lucknow',
    bloodGroup: 'O+',
    emergencyContact: 'Imran Khan (+91 90000 00208)',
    allergies: 'None known',
    registrationIsoDate: '2026-12-08',
  },
  {
    id: 'demo_pat_09',
    seq: 9,
    fullName: 'Suresh Gowda (Demo)',
    age: 67,
    gender: 'Male',
    phone: '+91 90000 00109',
    address: '5, Indiranagar 2nd Stage, Bengaluru',
    bloodGroup: 'AB-',
    emergencyContact: 'Rekha Gowda (+91 90000 00209)',
    allergies: 'Latex, Cephalosporins',
    registrationIsoDate: '2026-12-09',
  },
  {
    id: 'demo_pat_10',
    seq: 10,
    fullName: 'Anjali Sharma (Demo)',
    age: 9,
    gender: 'Female',
    phone: '+91 90000 00110',
    address: '82, Malviya Nagar, Jaipur',
    bloodGroup: 'A+',
    emergencyContact: 'Vikash Sharma (+91 90000 00210)',
    allergies: 'Peanuts',
    registrationIsoDate: '2026-12-10',
  },
];
