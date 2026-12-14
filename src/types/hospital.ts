export type StaffRole =
  | 'Admin'
  | 'Doctor'
  | 'Receptionist'
  | 'Accountant'
  | 'Pharmacist'
  | 'Lab Technician';

export const ALL_STAFF_ROLES: StaffRole[] = [
  'Admin',
  'Doctor',
  'Receptionist',
  'Accountant',
  'Pharmacist',
  'Lab Technician',
];

export type ThemePresetId =
  | 'navy-gold'
  | 'royal-blue'
  | 'premium-dark'
  | 'modern-light'
  | 'classic'
  | 'emerald-healthcare'
  | 'soft-blue'
  | 'soft-mint'
  | 'custom';

export type ThemeMode = 'light' | 'dark';

export interface ThemePreference {
  preset: ThemePresetId;
  mode: ThemeMode;
  primaryColor: string;
  sidebarColor: string;
  backgroundColor: string;
  fontFamily: string;
}

export type LanguageCode =
  | 'en'
  | 'hi'
  | 'bn'
  | 'mr'
  | 'te'
  | 'ta'
  | 'gu'
  | 'ur'
  | 'kn'
  | 'or'
  | 'ml'
  | 'pa'
  | 'as'
  | 'ne'
  | 'sa'
  | 'ar'
  | 'fr'
  | 'es'
  | 'de'
  | 'zh';

export interface UserProfile {
  uid: string;
  username: string;
  fullName: string;
  role: StaffRole;
  active: boolean;
  mustChangePassword: boolean;
  themePreference: ThemePreference;
  language?: LanguageCode;
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  passwordResetRequestedAt?: unknown;
}

export type SocialPlatform =
  | 'instagram'
  | 'facebook'
  | 'telegram'
  | 'google'
  | 'youtube'
  | 'whatsapp'
  | 'x'
  | 'linkedin';

export interface SocialLinkItem {
  id: string;
  platform: SocialPlatform;
  label: string;
  url: string;
}

export interface BrandingSettings {
  hospitalName: string;
  appName: string;
  tagline: string;
  aboutText: string;
  address: string;
  phone: string;
  email: string;
  gstNumber: string;
  logoDataUrl: string;
  bannerDataUrl: string;
  developerName: string;
  developerEmail: string;
  developerPhone: string;
  socialLinks: SocialLinkItem[];
  enabledLanguages: LanguageCode[];
  updatedAt?: unknown;
  updatedBy?: string;
}

export type NoticeCategory = 'results_announcements' | 'important_notices';

export interface HospitalNotice {
  id: string;
  title: string;
  category: NoticeCategory;
  publishedIsoDate: string; // YYYY-MM-DD (rendered DD/MM/YYYY)
  linkUrl?: string;
  fileDataUrl?: string;
  fileName?: string;
  fileMimeType?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  username: string;
  action: string;
  module: string;
  details?: string;
  timestamp?: unknown;
}

export type ModuleGroup =
  | 'Core Workspace'
  | 'Clinical & Inpatient'
  | 'Diagnostics & Pharmacy'
  | 'Finance & Administration';

export interface HospitalModule {
  id: string;
  label: string;
  group: ModuleGroup;
  description: string;
  allowedRoles: StaffRole[];
  implementedInPhase1: boolean;
  implementedInPhase2?: boolean;
  implementedInPhase3?: boolean;
  implementedInPhase4?: boolean;
  implementedInPhase5?: boolean;
  implementedInPhase6?: boolean;
}

export interface DashboardMetrics {
  patientsCount: number | null;
  doctorsCount: number | null;
  todayAppointmentsCount: number | null;
  bedsCount: number | null;
  availableBedsCount: number | null;
  revenueInr: number | null;
  feedbackAvgRating: number | null;
  feedbackCount: number | null;
}

export type Gender = 'Male' | 'Female' | 'Other';

export const ALL_GENDERS: Gender[] = ['Male', 'Female', 'Other'];

export type BloodGroup =
  | 'A+'
  | 'A-'
  | 'B+'
  | 'B-'
  | 'AB+'
  | 'AB-'
  | 'O+'
  | 'O-'
  | 'Unknown';

export const ALL_BLOOD_GROUPS: BloodGroup[] = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
  'Unknown',
];

export interface PatientRecord {
  id: string;
  uhid: string;
  patientCode: string;
  fullName: string;
  age: number;
  gender: Gender;
  phone: string;
  address: string;
  bloodGroup: BloodGroup;
  emergencyContact: string;
  allergies: string;
  registrationIsoDate: string; // YYYY-MM-DD (rendered DD/MM/YYYY)
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type WeekdayShort = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export const ALL_WEEKDAYS: WeekdayShort[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
];

export interface DoctorAvailabilityBlock {
  day: WeekdayShort;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  slotMinutes: number; // e.g. 15, 20, 30
}

export interface DoctorRecord {
  id: string;
  doctorCode: string;
  fullName: string;
  specialization: string;
  department: string;
  qualification: string;
  consultationFeeInr: number;
  linkedStaffUid: string;
  linkedStaffUsername: string;
  weeklyAvailability: DoctorAvailabilityBlock[];
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppointmentStatus = 'Scheduled' | 'Completed' | 'Cancelled' | 'No-show';

export const ALL_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'Scheduled',
  'Completed',
  'Cancelled',
  'No-show',
];

export interface AppointmentRecord {
  id: string;
  appointmentNumber: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  doctorDepartment: string;
  doctorStaffUid: string;
  appointmentIsoDate: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM
  status: AppointmentStatus;
  notes: string;
  consultationFeeInr: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppointmentSlotLock {
  id: string;
  doctorId: string;
  doctorStaffUid?: string;
  appointmentIsoDate: string;
  timeSlot: string;
  appointmentId: string;
  status: AppointmentStatus;
  updatedAt?: unknown;
}

// ---------- PHASE 3: BILLING, PHARMACY, INVENTORY, LABORATORY ----------

export type InvoiceItemCategory =
  | 'Consultation'
  | 'Laboratory'
  | 'Medicine'
  | 'Bed'
  | 'Other';

export const ALL_INVOICE_CATEGORIES: InvoiceItemCategory[] = [
  'Consultation',
  'Laboratory',
  'Medicine',
  'Bed',
  'Other',
];

export type PaymentStatus = 'Unpaid' | 'Partial' | 'Paid';

export const ALL_PAYMENT_STATUSES: PaymentStatus[] = ['Unpaid', 'Partial', 'Paid'];

export type PaymentMode = 'Cash' | 'UPI' | 'Card';

export const ALL_PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Card'];

export interface InvoiceLineItem {
  id: string;
  category: InvoiceItemCategory;
  description: string;
  quantity: number;
  unitPriceInr: number;
  amountInr: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  invoiceIsoDate: string; // YYYY-MM-DD
  patientId: string;
  patientUhid: string;
  patientName: string;
  patientPhone: string;
  lineItems: InvoiceLineItem[];
  subtotalInr: number;
  discountInr: number;
  taxableAmountInr: number;
  gstPercent: number;
  gstAmountInr: number;
  totalAmountInr: number;
  amount: number; // synchronized alias for dashboard & blueprint compatibility
  paidAmount: number;
  balanceInr: number;
  paymentStatus: PaymentStatus;
  paymentMode: PaymentMode;
  notes: string;
  createdBy: string;
  createdByUsername: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicineRecord {
  id: string;
  name: string;
  genericName: string;
  batchNumber: string;
  expiryIsoDate: string; // YYYY-MM-DD
  stockQty: number;
  reorderLevel: number;
  unitPriceInr: number;
  manufacturer: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PharmacySaleLineItem {
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  expiryIsoDate: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

export interface PharmacySaleRecord {
  id: string;
  saleNumber: string;
  saleIsoDate: string; // YYYY-MM-DD
  patientId: string;
  patientUhid: string;
  patientName: string;
  items: PharmacySaleLineItem[];
  totalAmountInr: number;
  paymentMode: PaymentMode;
  notes: string;
  createdBy: string;
  createdByUsername: string;
  createdAt?: unknown;
}

export type InventoryCategory =
  | 'Consumables'
  | 'Equipment'
  | 'Surgical'
  | 'Linen & General'
  | 'Other';

export const ALL_INVENTORY_CATEGORIES: InventoryCategory[] = [
  'Consumables',
  'Equipment',
  'Surgical',
  'Linen & General',
  'Other',
];

export const ALL_INVENTORY_UNITS: string[] = [
  'Piece',
  'Box',
  'Pack',
  'Bottle',
  'Set',
  'Unit',
  'Pair',
];

export interface InventoryItemRecord {
  id: string;
  itemCode: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  stockQty: number;
  reorderLevel: number;
  unitCostInr: number;
  location: string;
  supplierName: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InventoryTxnType = 'STOCK_IN' | 'STOCK_OUT';

export interface InventoryTransactionRecord {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  type: InventoryTxnType;
  quantity: number;
  previousStock: number;
  newStock: number;
  txnIsoDate: string; // YYYY-MM-DD
  reference: string;
  performedBy: string;
  performedByUsername: string;
  createdAt?: unknown;
}

export const ALL_LAB_CATEGORIES: string[] = [
  'Hematology',
  'Biochemistry',
  'Microbiology',
  'Serology',
  'Pathology',
  'Clinical Pathology',
  'Other',
];

export const ALL_LAB_SAMPLE_TYPES: string[] = [
  'Whole Blood',
  'Serum',
  'Plasma',
  'Urine',
  'Swab',
  'Stool',
  'Other',
];

export interface LabTestRecord {
  id: string;
  testCode: string;
  name: string;
  category: string;
  sampleType: string;
  normalRange: string;
  unit: string;
  priceInr: number;
  turnaroundHours: number;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LabOrderStatus = 'Ordered' | 'Sample collected' | 'Completed';

export const ALL_LAB_ORDER_STATUSES: LabOrderStatus[] = [
  'Ordered',
  'Sample collected',
  'Completed',
];

export type LabResultFlag = 'Pending' | 'Normal' | 'Abnormal' | 'Critical';

export const ALL_LAB_RESULT_FLAGS: LabResultFlag[] = [
  'Normal',
  'Abnormal',
  'Critical',
  'Pending',
];

export interface LabOrderRecord {
  id: string;
  orderNumber: string;
  orderIsoDate: string; // YYYY-MM-DD
  patientId: string;
  patientUhid: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  doctorName: string;
  testId: string;
  testCode: string;
  testName: string;
  sampleType: string;
  normalRange: string;
  unit: string;
  priceInr: number;
  status: LabOrderStatus;
  sampleCollectedIsoDate: string;
  completedIsoDate: string;
  resultValue: string;
  resultFlag: LabResultFlag;
  remarks: string;
  verifiedByName: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------- PHASE 4: WARDS, BEDS, EMERGENCY, OT, DISCHARGE, AMBULANCE ----------

export type WardType =
  | 'General'
  | 'Semi-Private'
  | 'Private'
  | 'ICU'
  | 'NICU'
  | 'Emergency'
  | 'Maternity';

export const ALL_WARD_TYPES: WardType[] = [
  'General',
  'Semi-Private',
  'Private',
  'ICU',
  'NICU',
  'Emergency',
  'Maternity',
];

export interface WardRecord {
  id: string;
  wardCode: string;
  name: string;
  floor: string;
  wardType: WardType;
  dailyChargeInr: number;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type BedStatus = 'Available' | 'Occupied' | 'Cleaning' | 'Maintenance';

export const ALL_BED_STATUSES: BedStatus[] = [
  'Available',
  'Occupied',
  'Cleaning',
  'Maintenance',
];

export const MANUAL_BED_STATUSES: BedStatus[] = [
  'Available',
  'Cleaning',
  'Maintenance',
];

export interface BedRecord {
  id: string;
  bedNumber: string;
  ward: string;
  wardId: string;
  wardType: string;
  dailyChargeInr: number;
  status: BedStatus;
  currentAdmissionId: string;
  currentPatientId: string;
  currentPatientUhid: string;
  currentPatientName: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BedTransferHistoryItem {
  bedId: string;
  bedNumber: string;
  wardName: string;
  fromIsoDate: string;
  toIsoDate: string;
  notes: string;
}

export type AdmissionStatus = 'Admitted' | 'Discharged';

export type DischargeCondition =
  | 'Stable'
  | 'Improved'
  | 'Recovered'
  | 'Referred'
  | 'Critical'
  | 'LAMA'
  | '';

export const ALL_DISCHARGE_CONDITIONS: Exclude<DischargeCondition, ''>[] = [
  'Stable',
  'Improved',
  'Recovered',
  'Referred',
  'Critical',
  'LAMA',
];

export interface AdmissionRecord {
  id: string;
  admissionNumber: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  patientPhone: string;
  doctorId: string;
  doctorName: string;
  doctorDepartment: string;
  wardId: string;
  wardName: string;
  bedId: string;
  bedNumber: string;
  admissionIsoDate: string; // YYYY-MM-DD
  admissionTime: string; // HH:MM
  admissionReason: string;
  diagnosis: string;
  status: AdmissionStatus;
  bedHistory: BedTransferHistoryItem[];
  dischargeIsoDate: string;
  dischargeTime: string;
  dischargeCondition: DischargeCondition;
  clinicalSummary: string;
  treatmentGiven: string;
  medicationsOnDischarge: string;
  followUpInstructions: string;
  dischargedByUid: string;
  dischargedByName: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TriageLevel = 'Red' | 'Yellow' | 'Green';

export const ALL_TRIAGE_LEVELS: TriageLevel[] = ['Red', 'Yellow', 'Green'];

export type EmergencyStatus =
  | 'Waiting'
  | 'In Treatment'
  | 'Admitted'
  | 'Discharged'
  | 'Referred';

export const ALL_EMERGENCY_STATUSES: EmergencyStatus[] = [
  'Waiting',
  'In Treatment',
  'Admitted',
  'Discharged',
  'Referred',
];

export interface EmergencyCaseRecord {
  id: string;
  emergencyNumber: string;
  arrivalIsoDate: string;
  arrivalTime: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  patientPhone: string;
  triageLevel: TriageLevel;
  chiefComplaint: string;
  vitalsSummary: string;
  assignedDoctorName: string;
  status: EmergencyStatus;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type OTRoomStatus = 'Available' | 'In Use' | 'Cleaning' | 'Maintenance';

export const ALL_OT_ROOM_STATUSES: OTRoomStatus[] = [
  'Available',
  'In Use',
  'Cleaning',
  'Maintenance',
];

export const ALL_OT_TYPES: string[] = [
  'General Surgery',
  'Orthopedic',
  'Cardiac',
  'Neuro',
  'Gynecology',
  'Ophthalmic',
  'Emergency OT',
];

export interface OTRoomRecord {
  id: string;
  roomCode: string;
  name: string;
  floor: string;
  otType: string;
  status: OTRoomStatus;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SurgeryStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';

export const ALL_SURGERY_STATUSES: SurgeryStatus[] = [
  'Scheduled',
  'In Progress',
  'Completed',
  'Cancelled',
];

export interface SurgeryBookingRecord {
  id: string;
  bookingNumber: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  surgeonId: string;
  surgeonName: string;
  surgeonDepartment: string;
  anesthetistName: string;
  otRoomId: string;
  otRoomCode: string;
  otRoomName: string;
  procedureName: string;
  scheduledIsoDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  durationMinutes: number;
  status: SurgeryStatus;
  preOpNotes: string;
  postOpNotes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OTDaySlotEntry {
  bookingId: string;
  bookingNumber: string;
  startTime: string;
  endTime: string;
  status: SurgeryStatus;
}

export type AmbulanceStatus = 'Available' | 'On Trip' | 'Maintenance';

export const ALL_AMBULANCE_STATUSES: AmbulanceStatus[] = [
  'Available',
  'On Trip',
  'Maintenance',
];

export const ALL_AMBULANCE_TYPES: string[] = [
  'Basic Life Support (BLS)',
  'Advanced Life Support (ALS)',
  'ICU Mobile Unit',
  'Patient Transport',
];

export interface AmbulanceVehicleRecord {
  id: string;
  vehicleNumber: string;
  vehicleType: string;
  driverName: string;
  driverPhone: string;
  status: AmbulanceStatus;
  currentTripId: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AmbulanceTripStatus = 'Requested' | 'Dispatched' | 'Completed' | 'Cancelled';

export const ALL_AMBULANCE_TRIP_STATUSES: AmbulanceTripStatus[] = [
  'Requested',
  'Dispatched',
  'Completed',
  'Cancelled',
];

export interface AmbulanceTripRecord {
  id: string;
  tripNumber: string;
  ambulanceId: string;
  vehicleNumber: string;
  driverName: string;
  driverPhone: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  callerPhone: string;
  pickupLocation: string;
  dropLocation: string;
  emergencyNotes: string;
  tripIsoDate: string;
  requestedTime: string;
  dispatchedTime: string;
  completedTime: string;
  distanceKm: number;
  fareInr: number;
  status: AmbulanceTripStatus;
  createdBy: string;
  createdByUsername: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------- PHASE 5: STAFF HR, INSURANCE/TPA, BLOOD BANK, RADIOLOGY, PATIENT FEEDBACK ----------

export type StaffShiftName = 'Morning' | 'Evening' | 'Night' | 'General';

export const ALL_STAFF_SHIFT_NAMES: StaffShiftName[] = [
  'Morning',
  'Evening',
  'Night',
  'General',
];

export type AttendanceStatus = 'Present' | 'Absent' | 'Half-Day' | 'On Leave';

export const ALL_ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'Present',
  'Absent',
  'Half-Day',
  'On Leave',
];

export type LeaveType = 'Casual' | 'Sick' | 'Earned' | 'Emergency' | 'Unpaid';

export const ALL_LEAVE_TYPES: LeaveType[] = [
  'Casual',
  'Sick',
  'Earned',
  'Emergency',
  'Unpaid',
];

export type LeaveRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export const ALL_LEAVE_REQUEST_STATUSES: LeaveRequestStatus[] = [
  'Pending',
  'Approved',
  'Rejected',
];

export interface StaffRecord {
  id: string;
  staffCode: string;
  fullName: string;
  department: string;
  designation: string;
  phone: string;
  email: string;
  joiningIsoDate: string;
  monthlySalaryInr: number;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffShiftRecord {
  id: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  department: string;
  shiftIsoDate: string;
  shiftName: StaffShiftName;
  startTime: string;
  endTime: string;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffAttendanceRecord {
  id: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  department: string;
  attendanceIsoDate: string;
  status: AttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  remarks: string;
  markedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffLeaveRequestRecord {
  id: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  department: string;
  leaveType: LeaveType;
  fromIsoDate: string;
  toIsoDate: string;
  daysCount: number;
  reason: string;
  status: LeaveRequestStatus;
  reviewedByUid: string;
  reviewedByName: string;
  reviewNotes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InsuranceCompanyType = 'Insurance' | 'TPA' | 'Govt Scheme';

export const ALL_INSURANCE_COMPANY_TYPES: InsuranceCompanyType[] = [
  'Insurance',
  'TPA',
  'Govt Scheme',
];

export type PolicyStatus = 'Active' | 'Expired' | 'Suspended';

export const ALL_POLICY_STATUSES: PolicyStatus[] = ['Active', 'Expired', 'Suspended'];

export type ClaimStatus = 'Submitted' | 'Approved' | 'Rejected' | 'Settled';

export const ALL_CLAIM_STATUSES: ClaimStatus[] = [
  'Submitted',
  'Approved',
  'Rejected',
  'Settled',
];

export interface InsuranceCompanyRecord {
  id: string;
  companyCode: string;
  name: string;
  companyType: InsuranceCompanyType;
  tpaName: string;
  contactPerson: string;
  phone: string;
  email: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientPolicyRecord {
  id: string;
  policyNumber: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  companyId: string;
  companyName: string;
  tpaName: string;
  sumInsuredInr: number;
  validFromIsoDate: string;
  validToIsoDate: string;
  status: PolicyStatus;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InsuranceClaimRecord {
  id: string;
  claimNumber: string;
  claimIsoDate: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  policyId: string;
  policyNumber: string;
  companyId: string;
  companyName: string;
  invoiceNumber: string;
  diagnosisOrSummary: string;
  claimAmountInr: number;
  approvedAmountInr: number;
  settledAmountInr: number;
  status: ClaimStatus;
  remarks: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type BloodBankGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export const ALL_BLOOD_BANK_GROUPS: BloodBankGroup[] = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
];

export type BloodComponentType = 'Whole Blood' | 'PRBC' | 'FFP' | 'Platelets';

export const ALL_BLOOD_COMPONENT_TYPES: BloodComponentType[] = [
  'Whole Blood',
  'PRBC',
  'FFP',
  'Platelets',
];

export type BloodUnitStatus = 'Available' | 'Issued' | 'Expired' | 'Quarantined';

export const ALL_BLOOD_UNIT_STATUSES: BloodUnitStatus[] = [
  'Available',
  'Issued',
  'Expired',
  'Quarantined',
];

export interface BloodUnitRecord {
  id: string;
  unitNumber: string;
  bagNumber: string;
  bloodGroup: BloodBankGroup;
  componentType: BloodComponentType;
  volumeMl: number;
  donorName: string;
  donorPhone: string;
  collectionIsoDate: string;
  expiryIsoDate: string;
  status: BloodUnitStatus;
  issuedToPatientId: string;
  issuedToPatientUhid: string;
  issuedToPatientName: string;
  issuedIsoDate: string;
  issuedNotes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BloodIssueLogRecord {
  id: string;
  unitId: string;
  unitNumber: string;
  bagNumber: string;
  bloodGroup: BloodBankGroup;
  componentType: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  doctorName: string;
  issueIsoDate: string;
  crossMatchRef: string;
  notes: string;
  issuedByUid: string;
  issuedByName: string;
  createdAt?: unknown;
}

export type RadiologyModality = 'X-Ray' | 'CT' | 'MRI' | 'USG';

export const ALL_RADIOLOGY_MODALITIES: RadiologyModality[] = [
  'X-Ray',
  'CT',
  'MRI',
  'USG',
];

export type RadiologyPriority = 'Routine' | 'Urgent' | 'STAT';

export const ALL_RADIOLOGY_PRIORITIES: RadiologyPriority[] = [
  'Routine',
  'Urgent',
  'STAT',
];

export type RadiologyOrderStatus = 'Ordered' | 'In Progress' | 'Completed' | 'Cancelled';

export const ALL_RADIOLOGY_ORDER_STATUSES: RadiologyOrderStatus[] = [
  'Ordered',
  'In Progress',
  'Completed',
  'Cancelled',
];

export interface RadiologyOrderRecord {
  id: string;
  orderNumber: string;
  orderIsoDate: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  doctorName: string;
  modality: RadiologyModality;
  studyName: string;
  clinicalIndication: string;
  priority: RadiologyPriority;
  status: RadiologyOrderStatus;
  performedIsoDate: string;
  completedIsoDate: string;
  findingsText: string;
  impressionText: string;
  radiologistName: string;
  priceInr: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientFeedbackRecord {
  id: string;
  patientId: string;
  patientUhid: string;
  patientName: string;
  appointmentId: string;
  appointmentNumber: string;
  doctorName: string;
  visitIsoDate: string;
  rating: number; // 1 to 5
  comment: string;
  submittedByUid: string;
  submittedByUsername: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------- PHASE 6: DEPARTMENTS MANAGEMENT ----------

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
  headOfDepartment: string;
  locationFloor: string;
  phoneExtension: string;
  description: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
