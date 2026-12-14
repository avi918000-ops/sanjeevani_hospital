import type {
  AppointmentStatus,
  BloodBankGroup,
  BloodComponentType,
  BloodGroup,
  ClaimStatus,
  DischargeCondition,
  DoctorAvailabilityBlock,
  EmergencyStatus,
  Gender,
  InventoryCategory,
  InvoiceItemCategory,
  LabOrderStatus,
  LabResultFlag,
  LeaveRequestStatus,
  LeaveType,
  NoticeCategory,
  PaymentMode,
  PaymentStatus,
  RadiologyModality,
  RadiologyOrderStatus,
  RadiologyPriority,
  StaffShiftName,
  SurgeryStatus,
  TriageLevel,
  WardType,
} from '../types/hospital';
import { buildSlotLockKey, formatDoctorCode, formatUhid } from './clinicalHelpers';
import {
  computeInvoiceTotals,
  formatInventoryItemCode,
  formatInvoiceNumber,
  formatLabOrderNumber,
  formatPharmacySaleNumber,
} from './phase3Helpers';
import {
  computeEndTimeHHMM,
  formatAdmissionNumber,
  formatAmbulanceTripNumber,
  formatEmergencyNumber,
  formatSurgeryNumber,
} from './phase4Helpers';
import {
  formatBloodUnitNumber,
  formatClaimNumber,
  formatRadiologyOrderNumber,
  formatStaffCode,
  getDefaultShiftTimings,
} from './phase5Helpers';

export const DEMO_COLLECTIONS = [
  'departments',
  'patients',
  'doctors',
  'appointments',
  'appointmentSlots',
  'wards',
  'beds',
  'admissions',
  'invoices',
  'medicines',
  'pharmacySales',
  'inventoryItems',
  'inventoryTransactions',
  'labTests',
  'labOrders',
  'emergencies',
  'otRooms',
  'surgeries',
  'otDaySchedules',
  'ambulances',
  'ambulanceTrips',
  'staffRecords',
  'staffShifts',
  'staffAttendance',
  'staffLeaveRequests',
  'insuranceCompanies',
  'patientPolicies',
  'insuranceClaims',
  'bloodUnits',
  'bloodIssues',
  'radiologyOrders',
  'patientFeedback',
  'notices',
] as const;

export type DemoCollectionName = (typeof DEMO_COLLECTIONS)[number];

export const DEMO_BRANDING_DEFAULTS = {
  tagline: 'Integrated Multi-Specialty Clinical Care & 24x7 Diagnostics',
  aboutText:
    'A modern multi-specialty hospital offering 24x7 emergency care, modular operation theatres, intensive care units, NABL-aligned pathology, digital imaging, and cashless TPA support.',
};

export interface DemoDatasetOffsets {
  patientSeqStart?: number;
  doctorSeqStart?: number;
  invoiceSeqStart?: number;
  saleSeqStart?: number;
  labOrderSeqStart?: number;
  inventoryItemSeqStart?: number;
  admissionSeqStart?: number;
  emergencySeqStart?: number;
  surgerySeqStart?: number;
  tripSeqStart?: number;
  staffSeqStart?: number;
  claimSeqStart?: number;
  bloodUnitSeqStart?: number;
  radiologySeqStart?: number;
}

export function addDaysToIso(baseDate: Date, deltaDays: number): string {
  const dt = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + deltaDays,
  );
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface BuiltDemoDataset {
  departments: Array<{
    id: string;
    code: string;
    name: string;
    headOfDepartment: string;
    locationFloor: string;
    phoneExtension: string;
    description: string;
    active: boolean;
    isDemo: true;
  }>;
  patients: Array<{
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
    registrationIsoDate: string;
    active: boolean;
    isDemo: true;
  }>;
  doctors: Array<{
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
    isDemo: true;
  }>;
  appointments: Array<{
    id: string;
    appointmentNumber: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    doctorId: string;
    doctorName: string;
    doctorDepartment: string;
    doctorStaffUid: string;
    appointmentIsoDate: string;
    timeSlot: string;
    status: AppointmentStatus;
    notes: string;
    consultationFeeInr: number;
    isDemo: true;
  }>;
  appointmentSlots: Array<{
    id: string;
    doctorId: string;
    doctorStaffUid: string;
    appointmentIsoDate: string;
    timeSlot: string;
    appointmentId: string;
    status: AppointmentStatus;
    isDemo: true;
  }>;
  wards: Array<{
    id: string;
    wardCode: string;
    name: string;
    floor: string;
    wardType: WardType;
    dailyChargeInr: number;
    active: boolean;
    isDemo: true;
  }>;
  beds: Array<{
    id: string;
    bedNumber: string;
    ward: string;
    wardId: string;
    wardType: WardType;
    dailyChargeInr: number;
    initialStatus: 'Available' | 'Cleaning' | 'Maintenance';
    targetOccupied?: {
      currentAdmissionId: string;
      currentPatientId: string;
      currentPatientUhid: string;
      currentPatientName: string;
    };
    active: boolean;
    isDemo: true;
  }>;
  admissions: Array<{
    id: string;
    admissionNumber: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    patientAge: number;
    patientGender: Gender;
    patientPhone: string;
    doctorId: string;
    doctorName: string;
    doctorDepartment: string;
    wardId: string;
    wardName: string;
    bedId: string;
    bedNumber: string;
    admissionIsoDate: string;
    admissionTime: string;
    admissionReason: string;
    diagnosis: string;
    bedHistory: Array<{
      bedId: string;
      bedNumber: string;
      wardName: string;
      fromIsoDate: string;
      toIsoDate: string;
      notes: string;
    }>;
    dischargeTarget?: {
      dischargeIsoDate: string;
      dischargeTime: string;
      dischargeCondition: Exclude<DischargeCondition, ''>;
      clinicalSummary: string;
      treatmentGiven: string;
      medicationsOnDischarge: string;
      followUpInstructions: string;
    };
    isDemo: true;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    invoiceIsoDate: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    patientPhone: string;
    lineItems: ReturnType<typeof computeInvoiceTotals>['lineItems'];
    subtotalInr: number;
    discountInr: number;
    taxableAmountInr: number;
    gstPercent: number;
    gstAmountInr: number;
    totalAmountInr: number;
    amount: number;
    paidAmount: number;
    balanceInr: number;
    paymentStatus: PaymentStatus;
    paymentMode: PaymentMode;
    notes: string;
    isDemo: true;
  }>;
  medicines: Array<{
    id: string;
    name: string;
    genericName: string;
    batchNumber: string;
    expiryIsoDate: string;
    stockQty: number;
    reorderLevel: number;
    unitPriceInr: number;
    manufacturer: string;
    active: boolean;
    isDemo: true;
  }>;
  pharmacySales: Array<{
    id: string;
    saleNumber: string;
    saleIsoDate: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    items: Array<{
      medicineId: string;
      medicineName: string;
      batchNumber: string;
      expiryIsoDate: string;
      quantity: number;
      unitPriceInr: number;
      lineTotalInr: number;
    }>;
    totalAmountInr: number;
    paymentMode: PaymentMode;
    notes: string;
    isDemo: true;
  }>;
  inventoryItems: Array<{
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
    isDemo: true;
  }>;
  inventoryTransactions: Array<{
    id: string;
    itemId: string;
    itemCode: string;
    itemName: string;
    type: 'STOCK_IN' | 'STOCK_OUT';
    quantity: number;
    previousStock: number;
    newStock: number;
    txnIsoDate: string;
    reference: string;
    isDemo: true;
  }>;
  labTests: Array<{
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
    isDemo: true;
  }>;
  labOrders: Array<{
    id: string;
    orderNumber: string;
    orderIsoDate: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    patientAge: number;
    patientGender: Gender;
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
    isDemo: true;
  }>;
  emergencies: Array<{
    id: string;
    emergencyNumber: string;
    arrivalIsoDate: string;
    arrivalTime: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    patientAge: number;
    patientGender: Gender;
    patientPhone: string;
    triageLevel: TriageLevel;
    chiefComplaint: string;
    vitalsSummary: string;
    assignedDoctorName: string;
    status: EmergencyStatus;
    notes: string;
    isDemo: true;
  }>;
  otRooms: Array<{
    id: string;
    roomCode: string;
    name: string;
    floor: string;
    otType: string;
    status: 'Available' | 'In Use' | 'Cleaning' | 'Maintenance';
    active: boolean;
    isDemo: true;
  }>;
  surgeries: Array<{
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
    scheduledIsoDate: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    status: SurgeryStatus;
    preOpNotes: string;
    postOpNotes: string;
    isDemo: true;
  }>;
  otDaySchedules: Array<{
    id: string;
    otRoomId: string;
    scheduledIsoDate: string;
    slots: Array<{
      bookingId: string;
      bookingNumber: string;
      startTime: string;
      endTime: string;
      status: SurgeryStatus;
    }>;
    isDemo: true;
  }>;
  ambulances: Array<{
    id: string;
    vehicleNumber: string;
    vehicleType: string;
    driverName: string;
    driverPhone: string;
    status: 'Available' | 'On Trip' | 'Maintenance';
    currentTripId: string;
    active: boolean;
    isDemo: true;
  }>;
  ambulanceTrips: Array<{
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
    status: 'Requested' | 'Dispatched' | 'Completed' | 'Cancelled';
    isDemo: true;
  }>;
  staffRecords: Array<{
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
    isDemo: true;
  }>;
  staffShifts: Array<{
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
    isDemo: true;
  }>;
  staffAttendance: Array<{
    id: string;
    staffId: string;
    staffCode: string;
    staffName: string;
    department: string;
    attendanceIsoDate: string;
    status: 'Present' | 'Absent' | 'Half-Day' | 'On Leave';
    checkInTime: string;
    checkOutTime: string;
    remarks: string;
    isDemo: true;
  }>;
  staffLeaveRequests: Array<{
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
    targetStatus: LeaveRequestStatus;
    reviewNotes: string;
    isDemo: true;
  }>;
  insuranceCompanies: Array<{
    id: string;
    companyCode: string;
    name: string;
    companyType: 'Insurance' | 'TPA' | 'Govt Scheme';
    tpaName: string;
    contactPerson: string;
    phone: string;
    email: string;
    active: boolean;
    isDemo: true;
  }>;
  patientPolicies: Array<{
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
    status: 'Active' | 'Expired' | 'Suspended';
    notes: string;
    isDemo: true;
  }>;
  insuranceClaims: Array<{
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
    isDemo: true;
  }>;
  bloodUnits: Array<{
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
    initialStatus: 'Available' | 'Quarantined';
    targetIssue?: {
      patientId: string;
      patientUhid: string;
      patientName: string;
      issuedIsoDate: string;
      issuedNotes: string;
      doctorName: string;
      crossMatchRef: string;
    };
    isDemo: true;
  }>;
  bloodIssues: Array<{
    id: string;
    unitId: string;
    unitNumber: string;
    bagNumber: string;
    bloodGroup: BloodBankGroup;
    componentType: BloodComponentType;
    patientId: string;
    patientUhid: string;
    patientName: string;
    doctorName: string;
    issueIsoDate: string;
    crossMatchRef: string;
    notes: string;
    isDemo: true;
  }>;
  radiologyOrders: Array<{
    id: string;
    orderNumber: string;
    orderIsoDate: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    patientAge: number;
    patientGender: Gender;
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
    isDemo: true;
  }>;
  patientFeedback: Array<{
    id: string;
    patientId: string;
    patientUhid: string;
    patientName: string;
    appointmentId: string;
    appointmentNumber: string;
    doctorName: string;
    visitIsoDate: string;
    rating: number;
    comment: string;
    isDemo: true;
  }>;
  notices: Array<{
    id: string;
    title: string;
    category: NoticeCategory;
    publishedIsoDate: string;
    linkUrl: string;
    fileName: string;
    fileDataUrl: string;
    fileMimeType: string;
    isDemo: true;
  }>;
  counterMaximums: {
    nextPatientSeq: number;
    nextDoctorSeq: number;
    nextInvoiceSeq: number;
    nextSaleSeq: number;
    nextLabOrderSeq: number;
    nextInventoryItemSeq: number;
    nextAdmissionSeq: number;
    nextEmergencySeq: number;
    nextSurgerySeq: number;
    nextTripSeq: number;
    nextStaffSeq: number;
    nextClaimSeq: number;
    nextBloodUnitSeq: number;
    nextRadiologySeq: number;
  };
}

const PATIENT_FIRST_NAMES_MALE = [
  'Aarav', 'Ramesh', 'Arjun', 'Harpreet', 'Devendra', 'Suresh', 'Vikram', 'Karthik',
  'Siddharth', 'Rajesh', 'Manish', 'Prashant', 'Nikhil', 'Santosh', 'Deepak', 'Gaurav',
  'Rohan', 'Aditya', 'Kunal', 'Mayank', 'Vivek', 'Tarun', 'Ashwin', 'Pankaj',
  'Mohammed', 'Irfan', 'Chetan', 'Yashwant', 'Pranav', 'Subhash',
];

const PATIENT_FIRST_NAMES_FEMALE = [
  'Kavita', 'Priya', 'Nandini', 'Aisha', 'Anjali', 'Meenakshi', 'Sunita', 'Rekha',
  'Sneha', 'Pooja', 'Divya', 'Shruti', 'Swati', 'Ananya', 'Lakshmi', 'Bhavna',
  'Neha', 'Ritu', 'Kalyani', 'Pallavi', 'Archana', 'Fatima', 'Jasleen', 'Roshni',
  'Varsha', 'Madhuri', 'Smita', 'Geeta',
];

const PATIENT_FIRST_NAMES_OTHER = ['Kiran', 'Samar'];

const PATIENT_LAST_NAMES = [
  'Verma', 'Deshpande', 'Nair', 'Chatterjee', 'Gill', 'Reddy', 'Patel', 'Siddiqui',
  'Gowda', 'Sharma', 'Kulkarni', 'Iyer', 'Mukherjee', 'Bhatia', 'Joshi', 'Agarwal',
  'Rao', 'Menon', 'Chauhan', 'Bhattacharya', 'Saxena', 'Desai', 'Tiwari', 'Kaur',
  'Prasad', 'Banerjee', 'Shetty', 'Malhotra', 'Chopra', 'Hegde',
];

const DEMO_CITIES = [
  'New Delhi', 'Pune', 'Kochi', 'Kolkata', 'Ludhiana', 'Hyderabad', 'Ahmedabad',
  'Lucknow', 'Bengaluru', 'Jaipur', 'Chennai', 'Mumbai', 'Bhopal', 'Chandigarh',
  'Indore', 'Nagpur',
];

const DEMO_STREETS = [
  'Sector 4, Civic Lines', 'Park View Colony', 'Lake Garden Lane', 'Salt Lake Block B',
  'Model Town Extension', 'Jubilee Road', 'Satellite Avenue', 'Hazratganj Enclave',
  'Indiranagar 2nd Stage', 'Malviya Nagar', 'Adyar Crescent', 'Bandra West Cross Road',
];

const DEMO_ALLERGIES = [
  'None known', 'Penicillin', 'Sulfa drugs', 'Dust mites', 'Peanuts',
  'Ibuprofen', 'Latex', 'Aspirin', 'None known', 'Cephalosporins',
];

const DEMO_BLOOD_GROUPS: BloodGroup[] = ['A+', 'O+', 'B+', 'AB+', 'A-', 'O-', 'B-', 'AB-'];

const DEMO_PATIENT_AGES = [
  1, 4, 7, 11, 15, 19, 22, 24, 26, 28,
  30, 31, 33, 35, 36, 38, 40, 42, 44, 45,
  47, 49, 51, 53, 54, 56, 58, 60, 61, 63,
  65, 67, 69, 71, 73, 75, 78, 81, 83, 85,
  2, 9, 17, 25, 29, 34, 39, 46, 52, 57,
  62, 66, 70, 74, 79, 84, 13, 21, 37, 48,
];

export function buildSyntheticDemoDataset(
  referenceDate: Date = new Date(),
  offsets: DemoDatasetOffsets = {},
): BuiltDemoDataset {
  const year = referenceDate.getFullYear();
  const todayIso = addDaysToIso(referenceDate, 0);

  const patientSeqStart = Math.max(0, offsets.patientSeqStart ?? 0);
  const doctorSeqStart = Math.max(0, offsets.doctorSeqStart ?? 0);
  const invoiceSeqStart = Math.max(0, offsets.invoiceSeqStart ?? 0);
  const saleSeqStart = Math.max(0, offsets.saleSeqStart ?? 0);
  const labOrderSeqStart = Math.max(0, offsets.labOrderSeqStart ?? 0);
  const inventoryItemSeqStart = Math.max(0, offsets.inventoryItemSeqStart ?? 0);
  const admissionSeqStart = Math.max(0, offsets.admissionSeqStart ?? 0);
  const emergencySeqStart = Math.max(0, offsets.emergencySeqStart ?? 0);
  const surgerySeqStart = Math.max(0, offsets.surgerySeqStart ?? 0);
  const tripSeqStart = Math.max(0, offsets.tripSeqStart ?? 0);
  const staffSeqStart = Math.max(0, offsets.staffSeqStart ?? 0);
  const claimSeqStart = Math.max(0, offsets.claimSeqStart ?? 0);
  const bloodUnitSeqStart = Math.max(0, offsets.bloodUnitSeqStart ?? 0);
  const radiologySeqStart = Math.max(0, offsets.radiologySeqStart ?? 0);

  // 1. Departments (8)
  const departments: BuiltDemoDataset['departments'] = [
    {
      id: 'demo_dept_01',
      code: 'CARD',
      name: 'Cardiology',
      headOfDepartment: 'Dr. Aarav Kulkarni',
      locationFloor: '2nd Floor, Block A',
      phoneExtension: 'Ext 201',
      description: 'Interventional cardiology, ECG/Echo diagnostics, and coronary care.',
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_dept_02',
      code: 'PEDS',
      name: 'Pediatrics',
      headOfDepartment: 'Dr. Meera Iyer',
      locationFloor: '3rd Floor, Block A',
      phoneExtension: 'Ext 301',
      description: 'Child health, immunization clinic, and neonatal care.',
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_dept_03',
      code: 'ORTHO',
      name: 'Orthopedics',
      headOfDepartment: 'Dr. Rohan Malhotra',
      locationFloor: '2nd Floor, Block B',
      phoneExtension: 'Ext 204',
      description: 'Joint replacement, sports injury, and spine care.',
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_dept_04',
      code: 'GENMED',
      name: 'General Medicine',
      headOfDepartment: 'Dr. Farah Siddiqui',
      locationFloor: '1st Floor, Block A',
      phoneExtension: 'Ext 101',
      description: 'Outpatient & inpatient internal medicine and metabolic clinic.',
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_dept_05',
      code: 'NEURO',
      name: 'Neurology',
      headOfDepartment: 'Dr. Vivek Deshmukh',
      locationFloor: '4th Floor, Block A',
      phoneExtension: 'Ext 402',
      description: 'Stroke unit, neurophysiology, and headache clinic.',
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_dept_06',
      code: 'GYNAE',
      name: 'Obstetrics & Gynecology',
      headOfDepartment: 'Dr. Shalini Nambiar',
      locationFloor: '3rd Floor, Block B',
      phoneExtension: 'Ext 305',
      description: 'Maternity, high-risk obstetrics, and gynecological surgery.',
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_dept_07',
      code: 'SURG',
      name: 'General Surgery',
      headOfDepartment: 'Dr. Rajeshwar Sengupta',
      locationFloor: '4th Floor, OT Wing',
      phoneExtension: 'Ext 401',
      description: 'Laparoscopic, trauma, and elective surgical procedures.',
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_dept_08',
      code: 'DERM',
      name: 'Dermatology',
      headOfDepartment: 'Dr. Niharika Kapoor',
      locationFloor: '1st Floor, Block B',
      phoneExtension: 'Ext 108',
      description: 'Clinical dermatology and allergic skin disorders.',
      active: true,
      isDemo: true,
    },
  ];

  // 2. Patients (60)
  const patients: BuiltDemoDataset['patients'] = [];
  for (let i = 0; i < 60; i++) {
    const seq = patientSeqStart + i + 1;
    const uhid = formatUhid(seq, year);
    let gender: Gender = 'Male';
    let firstName = '';
    if (i >= 58) {
      gender = 'Other';
      firstName = PATIENT_FIRST_NAMES_OTHER[i - 58];
    } else if (i % 2 === 1) {
      gender = 'Female';
      firstName = PATIENT_FIRST_NAMES_FEMALE[(i >> 1) % PATIENT_FIRST_NAMES_FEMALE.length];
    } else {
      gender = 'Male';
      firstName = PATIENT_FIRST_NAMES_MALE[(i >> 1) % PATIENT_FIRST_NAMES_MALE.length];
    }
    const lastName = PATIENT_LAST_NAMES[i % PATIENT_LAST_NAMES.length];
    const age = DEMO_PATIENT_AGES[i];
    const bloodGroup = DEMO_BLOOD_GROUPS[i % DEMO_BLOOD_GROUPS.length];
    const street = DEMO_STREETS[i % DEMO_STREETS.length];
    const city = DEMO_CITIES[i % DEMO_CITIES.length];
    const guardianLast = lastName;
    const guardianFirst = gender === 'Male' ? 'Sunita' : 'Rajesh';
    // Spread ~28 patients across last 7 days (-6..0) and 32 across earlier days (-28..-7)
    const regOffsetDays = i < 28 ? -(i % 7) : -(7 + (i % 21));

    patients.push({
      id: `demo_pat_${String(i + 1).padStart(3, '0')}`,
      uhid,
      patientCode: uhid,
      fullName: `${firstName} ${lastName}`,
      age,
      gender,
      phone: `+91 90000 ${String(1001 + i).padStart(5, '0')}`,
      address: `${10 + i}, ${street}, ${city} (Sample)`,
      bloodGroup,
      emergencyContact: `${guardianFirst} ${guardianLast} (+91 90000 ${String(2001 + i).padStart(5, '0')})`,
      allergies: DEMO_ALLERGIES[i % DEMO_ALLERGIES.length],
      registrationIsoDate: addDaysToIso(referenceDate, regOffsetDays),
      active: true,
      isDemo: true,
    });
  }

  // 3. Doctors (10 across 8 departments)
  const FULL_WEEK_BLOCKS: DoctorAvailabilityBlock[] = [
    { day: 'Mon', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
    { day: 'Tue', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
    { day: 'Wed', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
    { day: 'Thu', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
    { day: 'Fri', startTime: '14:00', endTime: '18:00', slotMinutes: 30 },
    { day: 'Sat', startTime: '09:00', endTime: '12:30', slotMinutes: 30 },
    { day: 'Sun', startTime: '10:00', endTime: '12:00', slotMinutes: 30 },
  ];

  const doctorsRaw: Array<{
    fullName: string;
    specialization: string;
    department: string;
    qualification: string;
    consultationFeeInr: number;
    weeklyAvailability: DoctorAvailabilityBlock[];
  }> = [
    {
      fullName: 'Dr. Aarav Kulkarni',
      specialization: 'Interventional Cardiology',
      department: 'Cardiology',
      qualification: 'MBBS, MD, DM (Cardiology)',
      consultationFeeInr: 1100,
      weeklyAvailability: FULL_WEEK_BLOCKS.slice(0, 6),
    },
    {
      fullName: 'Dr. Meera Iyer',
      specialization: 'Pediatrics & Neonatology',
      department: 'Pediatrics',
      qualification: 'MBBS, MD (Pediatrics)',
      consultationFeeInr: 700,
      weeklyAvailability: FULL_WEEK_BLOCKS.slice(0, 6),
    },
    {
      fullName: 'Dr. Rohan Malhotra',
      specialization: 'Joint Replacement & Spine',
      department: 'Orthopedics',
      qualification: 'MBBS, MS (Orthopedics)',
      consultationFeeInr: 900,
      weeklyAvailability: [
        { day: 'Mon', startTime: '10:00', endTime: '14:00', slotMinutes: 30 },
        { day: 'Tue', startTime: '10:00', endTime: '14:00', slotMinutes: 30 },
        { day: 'Thu', startTime: '10:00', endTime: '14:00', slotMinutes: 30 },
        { day: 'Fri', startTime: '10:00', endTime: '14:00', slotMinutes: 30 },
        { day: 'Sun', startTime: '10:00', endTime: '12:00', slotMinutes: 30 },
      ],
    },
    {
      fullName: 'Dr. Farah Siddiqui',
      specialization: 'Internal Medicine & Diabetology',
      department: 'General Medicine',
      qualification: 'MBBS, DNB (General Medicine)',
      consultationFeeInr: 600,
      weeklyAvailability: FULL_WEEK_BLOCKS,
    },
    {
      fullName: 'Dr. Vivek Deshmukh',
      specialization: 'Neurology & Stroke Care',
      department: 'Neurology',
      qualification: 'MBBS, MD, DM (Neurology)',
      consultationFeeInr: 1200,
      weeklyAvailability: [
        { day: 'Mon', startTime: '11:00', endTime: '15:00', slotMinutes: 30 },
        { day: 'Wed', startTime: '11:00', endTime: '15:00', slotMinutes: 30 },
        { day: 'Fri', startTime: '11:00', endTime: '15:00', slotMinutes: 30 },
        { day: 'Sat', startTime: '10:00', endTime: '13:00', slotMinutes: 30 },
      ],
    },
    {
      fullName: 'Dr. Shalini Nambiar',
      specialization: 'Obstetrics & High-Risk Pregnancy',
      department: 'Obstetrics & Gynecology',
      qualification: 'MBBS, MS (OBG)',
      consultationFeeInr: 850,
      weeklyAvailability: FULL_WEEK_BLOCKS.slice(0, 6),
    },
    {
      fullName: 'Dr. Rajeshwar Sengupta',
      specialization: 'Laparoscopic & GI Surgery',
      department: 'General Surgery',
      qualification: 'MBBS, MS (General Surgery), FMAS',
      consultationFeeInr: 950,
      weeklyAvailability: [
        { day: 'Tue', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
        { day: 'Wed', startTime: '14:00', endTime: '17:00', slotMinutes: 30 },
        { day: 'Thu', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
        { day: 'Sat', startTime: '09:30', endTime: '13:00', slotMinutes: 30 },
      ],
    },
    {
      fullName: 'Dr. Niharika Kapoor',
      specialization: 'Clinical Dermatology',
      department: 'Dermatology',
      qualification: 'MBBS, MD (DVL)',
      consultationFeeInr: 750,
      weeklyAvailability: [
        { day: 'Mon', startTime: '14:00', endTime: '17:30', slotMinutes: 20 },
        { day: 'Wed', startTime: '10:00', endTime: '13:00', slotMinutes: 20 },
        { day: 'Thu', startTime: '14:00', endTime: '17:30', slotMinutes: 20 },
        { day: 'Sat', startTime: '10:00', endTime: '13:00', slotMinutes: 20 },
      ],
    },
    {
      fullName: 'Dr. Arvind Krishnan',
      specialization: 'Non-Invasive Cardiology',
      department: 'Cardiology',
      qualification: 'MBBS, MD, DNB (Cardiology)',
      consultationFeeInr: 1000,
      weeklyAvailability: [
        { day: 'Tue', startTime: '14:00', endTime: '18:00', slotMinutes: 30 },
        { day: 'Thu', startTime: '14:00', endTime: '18:00', slotMinutes: 30 },
        { day: 'Fri', startTime: '09:00', endTime: '13:00', slotMinutes: 30 },
        { day: 'Sun', startTime: '09:30', endTime: '12:30', slotMinutes: 30 },
      ],
    },
    {
      fullName: 'Dr. Sneha Joshi',
      specialization: 'General & Geriatric Medicine',
      department: 'General Medicine',
      qualification: 'MBBS, MD (Internal Medicine)',
      consultationFeeInr: 550,
      weeklyAvailability: FULL_WEEK_BLOCKS,
    },
  ];

  const doctors: BuiltDemoDataset['doctors'] = doctorsRaw.map((doc, idx) => ({
    id: `demo_doc_${String(idx + 1).padStart(3, '0')}`,
    doctorCode: formatDoctorCode(doctorSeqStart + idx + 1),
    fullName: doc.fullName,
    specialization: doc.specialization,
    department: doc.department,
    qualification: doc.qualification,
    consultationFeeInr: doc.consultationFeeInr,
    linkedStaffUid: '',
    linkedStaffUsername: '',
    weeklyAvailability: doc.weeklyAvailability,
    active: true,
    isDemo: true,
  }));

  // 4. Appointments (40 across last 7 days [-7..-1], today [0], next 7 days [+1..+7])
  const dayOffsets = [
    -7, -6, -6, -5, -5, -4, -4, -3, -3, -2, -2, -1, -1, -1, // 14 past
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // 10 today
    1, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 7, 7, // 16 upcoming
  ];
  const candidateTimes = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '14:30', '15:00', '15:30'];
  const usedDoctorDateSlots = new Set<string>();
  const appointments: BuiltDemoDataset['appointments'] = [];
  const appointmentSlots: BuiltDemoDataset['appointmentSlots'] = [];

  for (let i = 0; i < 40; i++) {
    const dayOffset = dayOffsets[i];
    const apptIsoDate = addDaysToIso(referenceDate, dayOffset);
    const patient = patients[(i * 3) % patients.length];
    let docIndex = i % doctors.length;
    let chosenSlot = '';

    // Guarantee unique (doctorId, apptIsoDate, timeSlot) across all 40 appointments
    outer: for (let dShift = 0; dShift < doctors.length; dShift++) {
      const tryDoc = doctors[(docIndex + dShift) % doctors.length];
      for (const t of candidateTimes) {
        const key = `${tryDoc.id}|${apptIsoDate}|${t}`;
        if (!usedDoctorDateSlots.has(key)) {
          docIndex = (docIndex + dShift) % doctors.length;
          chosenSlot = t;
          usedDoctorDateSlots.add(key);
          break outer;
        }
      }
    }

    const doctor = doctors[docIndex];
    let status: AppointmentStatus = 'Scheduled';
    if (dayOffset < 0) {
      if (i % 7 === 0) status = 'Cancelled';
      else if (i % 9 === 0) status = 'No-show';
      else status = 'Completed';
    } else if (dayOffset === 0) {
      if (i % 4 === 0) status = 'Completed';
      else if (i % 9 === 0) status = 'Cancelled';
      else if (i % 10 === 0) status = 'No-show';
      else status = 'Scheduled';
    } else {
      status = i % 8 === 0 ? 'Cancelled' : 'Scheduled';
    }

    const apptId = `demo_appt_${String(i + 1).padStart(3, '0')}`;
    const apptNum = `APT-${apptIsoDate.replaceAll('-', '')}-D${String(i + 1).padStart(3, '0')}`;
    appointments.push({
      id: apptId,
      appointmentNumber: apptNum,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      doctorId: doctor.id,
      doctorName: doctor.fullName,
      doctorDepartment: doctor.department,
      doctorStaffUid: '',
      appointmentIsoDate: apptIsoDate,
      timeSlot: chosenSlot,
      status,
      notes: `${doctor.department} OPD consultation (${status})`,
      consultationFeeInr: doctor.consultationFeeInr,
      isDemo: true,
    });

    appointmentSlots.push({
      id: buildSlotLockKey(doctor.id, apptIsoDate, chosenSlot),
      doctorId: doctor.id,
      doctorStaffUid: '',
      appointmentIsoDate: apptIsoDate,
      timeSlot: chosenSlot,
      appointmentId: apptId,
      status,
      isDemo: true,
    });
  }

  // 5. Wards (4), Beds (20), Admissions (8 Admitted + 6 Discharged = 14)
  const wards: BuiltDemoDataset['wards'] = [
    {
      id: 'demo_ward_01',
      wardCode: 'WARD-GENM',
      name: 'General Male Ward',
      floor: '1st Floor',
      wardType: 'General',
      dailyChargeInr: 1500,
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_ward_02',
      wardCode: 'WARD-GENF',
      name: 'General Female Ward',
      floor: '1st Floor',
      wardType: 'General',
      dailyChargeInr: 1500,
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_ward_03',
      wardCode: 'WARD-ICU',
      name: 'Critical Care ICU',
      floor: '2nd Floor',
      wardType: 'ICU',
      dailyChargeInr: 6500,
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_ward_04',
      wardCode: 'WARD-PVT',
      name: 'Private Deluxe Suite',
      floor: '3rd Floor',
      wardType: 'Private',
      dailyChargeInr: 4200,
      active: true,
      isDemo: true,
    },
  ];

  const bedSpecs: Array<{ bedNumber: string; wardIdx: number }> = [
    { bedNumber: 'GM-101', wardIdx: 0 },
    { bedNumber: 'GM-102', wardIdx: 0 },
    { bedNumber: 'GF-101', wardIdx: 1 },
    { bedNumber: 'GF-102', wardIdx: 1 },
    { bedNumber: 'ICU-201', wardIdx: 2 },
    { bedNumber: 'ICU-202', wardIdx: 2 },
    { bedNumber: 'PVT-301', wardIdx: 3 },
    { bedNumber: 'PVT-302', wardIdx: 3 },
    { bedNumber: 'GM-103', wardIdx: 0 },
    { bedNumber: 'GM-104', wardIdx: 0 },
    { bedNumber: 'GM-105', wardIdx: 0 },
    { bedNumber: 'GF-103', wardIdx: 1 },
    { bedNumber: 'GF-104', wardIdx: 1 },
    { bedNumber: 'GF-105', wardIdx: 1 },
    { bedNumber: 'ICU-203', wardIdx: 2 },
    { bedNumber: 'ICU-204', wardIdx: 2 },
    { bedNumber: 'PVT-303', wardIdx: 3 },
    { bedNumber: 'PVT-304', wardIdx: 3 },
    { bedNumber: 'GM-106', wardIdx: 0 },
    { bedNumber: 'PVT-305', wardIdx: 3 },
  ];

  const admissionReasons = [
    'Acute chest discomfort under observation',
    'High-grade dengue fever with thrombocytopenia',
    'Post-operative orthopedic monitoring',
    'Uncontrolled hypertension and dizziness',
    'Severe community-acquired pneumonia',
    'Elective laparoscopic cholecystectomy recovery',
    'Post-stroke neuro stabilization',
    'Acute gastroenteritis with dehydration',
    'Accelerated angina evaluation',
    'Fracture femur closed reduction recovery',
    'Viral pyrexia inpatient management',
    'Diabetic ketoacidosis stabilization',
    'Asthma exacerbation nebulization support',
    'Appendectomy post-op care',
  ];

  const dischargeConditions: Array<Exclude<DischargeCondition, ''>> = [
    'Recovered',
    'Improved',
    'Stable',
    'Recovered',
    'Improved',
    'Stable',
  ];

  const admissions: BuiltDemoDataset['admissions'] = [];
  const beds: BuiltDemoDataset['beds'] = bedSpecs.map((spec, idx) => {
    const ward = wards[spec.wardIdx];
    const bedId = `demo_bed_${String(idx + 1).padStart(2, '0')}`;
    const isOccupied = idx < 8;
    const isCleaning = idx === 18;
    const isMaintenance = idx === 19;

    let targetOccupied: BuiltDemoDataset['beds'][number]['targetOccupied'];
    if (isOccupied) {
      const patient = patients[idx];
      const doctor = doctors[idx % doctors.length];
      const admId = `demo_adm_${String(idx + 1).padStart(2, '0')}`;
      const admDate = addDaysToIso(referenceDate, -(idx % 5) - 1);
      admissions.push({
        id: admId,
        admissionNumber: formatAdmissionNumber(admissionSeqStart + idx + 1, year),
        patientId: patient.id,
        patientUhid: patient.uhid,
        patientName: patient.fullName,
        patientAge: patient.age,
        patientGender: patient.gender,
        patientPhone: patient.phone,
        doctorId: doctor.id,
        doctorName: doctor.fullName,
        doctorDepartment: doctor.department,
        wardId: ward.id,
        wardName: ward.name,
        bedId,
        bedNumber: spec.bedNumber,
        admissionIsoDate: admDate,
        admissionTime: `0${8 + (idx % 4)}:30`.slice(-5),
        admissionReason: admissionReasons[idx],
        diagnosis: `${doctor.department} inpatient care`,
        bedHistory: [
          {
            bedId,
            bedNumber: spec.bedNumber,
            wardName: ward.name,
            fromIsoDate: admDate,
            toIsoDate: '',
            notes: 'Initial IPD bed allocation',
          },
        ],
        isDemo: true,
      });

      targetOccupied = {
        currentAdmissionId: admId,
        currentPatientId: patient.id,
        currentPatientUhid: patient.uhid,
        currentPatientName: patient.fullName,
      };
    }

    return {
      id: bedId,
      bedNumber: spec.bedNumber,
      ward: ward.name,
      wardId: ward.id,
      wardType: ward.wardType,
      dailyChargeInr: ward.dailyChargeInr,
      initialStatus: isCleaning ? 'Cleaning' : isMaintenance ? 'Maintenance' : 'Available',
      targetOccupied,
      active: true,
      isDemo: true,
    };
  });

  // 6 Discharged admissions (idx 8..13) using beds 8..13 historically (beds stay Available)
  for (let dIdx = 0; dIdx < 6; dIdx++) {
    const admIdx = 8 + dIdx;
    const patient = patients[admIdx];
    const doctor = doctors[admIdx % doctors.length];
    const bed = beds[admIdx];
    const admDate = addDaysToIso(referenceDate, -(8 + dIdx));
    const dischDate = addDaysToIso(referenceDate, -(dIdx + 1));

    admissions.push({
      id: `demo_adm_${String(admIdx + 1).padStart(2, '0')}`,
      admissionNumber: formatAdmissionNumber(admissionSeqStart + admIdx + 1, year),
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      patientAge: patient.age,
      patientGender: patient.gender,
      patientPhone: patient.phone,
      doctorId: doctor.id,
      doctorName: doctor.fullName,
      doctorDepartment: doctor.department,
      wardId: bed.wardId,
      wardName: bed.ward,
      bedId: bed.id,
      bedNumber: bed.bedNumber,
      admissionIsoDate: admDate,
      admissionTime: '10:15',
      admissionReason: admissionReasons[admIdx],
      diagnosis: `${doctor.department} resolved clinical admission`,
      bedHistory: [
        {
          bedId: bed.id,
          bedNumber: bed.bedNumber,
          wardName: bed.ward,
          fromIsoDate: admDate,
          toIsoDate: dischDate,
          notes: 'Discharged in stable condition',
        },
      ],
      dischargeTarget: {
        dischargeIsoDate: dischDate,
        dischargeTime: '11:45',
        dischargeCondition: dischargeConditions[dIdx],
        clinicalSummary: `Patient ${patient.fullName} responded satisfactorily to inpatient management under ${doctor.fullName} and is fit for discharge.`,
        treatmentGiven: 'IV hydration, targeted antimicrobials, vitals monitoring, and specialist review.',
        medicationsOnDischarge: 'Tab. Pantoprazole 40mg OD x 7 days; Tab. Paracetamol 500mg SOS.',
        followUpInstructions: `Review in ${doctor.department} OPD after 7 days with repeat labs.`,
      },
      isDemo: true,
    });
  }

  // 6. Invoices (15)
  const invoices: BuiltDemoDataset['invoices'] = [];
  const invoiceLineTemplates: Array<
    Array<{ category: InvoiceItemCategory; description: string; quantity: number; unitPriceInr: number }>
  > = [
    [
      { category: 'Consultation', description: 'Cardiology OPD Consultation', quantity: 1, unitPriceInr: 1100 },
      { category: 'Laboratory', description: 'Lipid Profile & ECG', quantity: 1, unitPriceInr: 1450 },
    ],
    [
      { category: 'Bed', description: 'ICU Bed Charges (2 Days)', quantity: 2, unitPriceInr: 6500 },
      { category: 'Medicine', description: 'IV Antibiotics & Consumables', quantity: 1, unitPriceInr: 3200 },
    ],
    [
      { category: 'Consultation', description: 'Orthopedic Specialist Visit', quantity: 1, unitPriceInr: 900 },
      { category: 'Laboratory', description: 'Digital X-Ray Knee AP/Lat', quantity: 1, unitPriceInr: 850 },
    ],
    [
      { category: 'Consultation', description: 'General Medicine Review', quantity: 1, unitPriceInr: 600 },
      { category: 'Medicine', description: 'Dispensed Outpatient Prescriptions', quantity: 1, unitPriceInr: 780 },
    ],
    [
      { category: 'Bed', description: 'Private Deluxe Suite (3 Days)', quantity: 3, unitPriceInr: 4200 },
      { category: 'Laboratory', description: 'Comprehensive Fever Panel', quantity: 1, unitPriceInr: 2200 },
    ],
  ];

  const paymentStatuses: PaymentStatus[] = [
    'Paid', 'Paid', 'Partial', 'Paid', 'Unpaid',
    'Paid', 'Partial', 'Paid', 'Paid', 'Unpaid',
    'Partial', 'Paid', 'Paid', 'Partial', 'Unpaid',
  ];
  const paymentModes: PaymentMode[] = ['UPI', 'Card', 'Cash'];

  for (let i = 0; i < 15; i++) {
    const patient = patients[(i * 2) % patients.length];
    const invDate = addDaysToIso(referenceDate, -(i % 7));
    const template = invoiceLineTemplates[i % invoiceLineTemplates.length];
    const status = paymentStatuses[i];
    const mode = paymentModes[i % paymentModes.length];
    const discountInr = i % 3 === 0 ? 150 : 0;
    const gstPercent = i % 2 === 0 ? 5 : 12;

    const prelim = computeInvoiceTotals({
      lineItems: template,
      discountInr,
      gstPercent,
      paymentStatus: status,
      paidAmountInput: status === 'Partial' ? 1000 : undefined,
    });

    invoices.push({
      id: `demo_inv_${String(i + 1).padStart(3, '0')}`,
      invoiceNumber: formatInvoiceNumber(invoiceSeqStart + i + 1, year),
      invoiceIsoDate: invDate,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      patientPhone: patient.phone,
      lineItems: prelim.lineItems,
      subtotalInr: prelim.subtotalInr,
      discountInr: prelim.discountInr,
      taxableAmountInr: prelim.taxableAmountInr,
      gstPercent: prelim.gstPercent,
      gstAmountInr: prelim.gstAmountInr,
      totalAmountInr: prelim.totalAmountInr,
      amount: prelim.totalAmountInr,
      paidAmount: prelim.paidAmount,
      balanceInr: prelim.balanceInr,
      paymentStatus: prelim.paymentStatus,
      paymentMode: mode,
      notes: `Synthetic hospital invoice (${prelim.paymentStatus})`,
      isDemo: true,
    });
  }

  // 7. Pharmacy Medicines (25, with low-stock and near-expiry items) & Pharmacy Sales (6)
  const medicineDefs: Array<{
    name: string;
    genericName: string;
    stockQty: number;
    reorderLevel: number;
    unitPriceInr: number;
    manufacturer: string;
    expiryDays: number;
  }> = [
    { name: 'Paracetamol 500mg Tablet', genericName: 'Acetaminophen', stockQty: 420, reorderLevel: 100, unitPriceInr: 3.5, manufacturer: 'Cipla Health', expiryDays: 360 },
    { name: 'Amoxicillin + Clavulanate 625mg', genericName: 'Co-Amoxiclav', stockQty: 14, reorderLevel: 40, unitPriceInr: 24, manufacturer: 'Sun Pharma', expiryDays: 240 }, // low-stock
    { name: 'Azithromycin 500mg Tablet', genericName: 'Azithromycin', stockQty: 180, reorderLevel: 50, unitPriceInr: 28, manufacturer: 'Lupin Ltd', expiryDays: 20 }, // near-expiry
    { name: 'Pantoprazole 40mg Gastro-Resistant', genericName: 'Pantoprazole', stockQty: 310, reorderLevel: 80, unitPriceInr: 11, manufacturer: 'Alkem Labs', expiryDays: 400 },
    { name: 'Metformin 500mg SR', genericName: 'Metformin HCl', stockQty: 260, reorderLevel: 60, unitPriceInr: 6, manufacturer: 'USV Private', expiryDays: 320 },
    { name: 'Atorvastatin 20mg Tablet', genericName: 'Atorvastatin', stockQty: 8, reorderLevel: 30, unitPriceInr: 16, manufacturer: 'Dr. Reddys', expiryDays: 280 }, // low-stock
    { name: 'Amlodipine 5mg Tablet', genericName: 'Amlodipine Besilate', stockQty: 220, reorderLevel: 50, unitPriceInr: 7, manufacturer: 'Torrent Pharma', expiryDays: 350 },
    { name: 'Ceftriaxone 1g IV Injection', genericName: 'Ceftriaxone Sodium', stockQty: 45, reorderLevel: 20, unitPriceInr: 82, manufacturer: 'Aristo Pharma', expiryDays: 14 }, // near-expiry
    { name: 'Ondansetron 4mg Tablet', genericName: 'Ondansetron', stockQty: 140, reorderLevel: 40, unitPriceInr: 9, manufacturer: 'Ipca Labs', expiryDays: 290 },
    { name: 'Cetirizine 10mg Tablet', genericName: 'Cetirizine HCl', stockQty: 380, reorderLevel: 75, unitPriceInr: 4, manufacturer: 'GSK India', expiryDays: 410 },
    { name: 'Salbutamol Nebulizer Solution 2.5ml', genericName: 'Salbutamol Sulphate', stockQty: 5, reorderLevel: 25, unitPriceInr: 18, manufacturer: 'Cipla Health', expiryDays: 180 }, // low-stock
    { name: 'Insulin Glargine 100 IU Pen', genericName: 'Insulin Glargine', stockQty: 36, reorderLevel: 15, unitPriceInr: 640, manufacturer: 'Biocon Biologics', expiryDays: 35 }, // near-expiry
    { name: 'Enoxaparin 40mg Prefilled Syringe', genericName: 'Enoxaparin Sodium', stockQty: 28, reorderLevel: 12, unitPriceInr: 485, manufacturer: 'Sanofi India', expiryDays: 210 },
    { name: 'Telmisartan 40mg Tablet', genericName: 'Telmisartan', stockQty: 240, reorderLevel: 60, unitPriceInr: 14, manufacturer: 'Glenmark', expiryDays: 330 },
    { name: 'Clopidogrel 75mg Tablet', genericName: 'Clopidogrel Bisulphate', stockQty: 165, reorderLevel: 45, unitPriceInr: 12, manufacturer: 'Sun Pharma', expiryDays: 300 },
    { name: 'Cefixime 200mg Dispersible', genericName: 'Cefixime', stockQty: 95, reorderLevel: 30, unitPriceInr: 19, manufacturer: 'Mankind Pharma', expiryDays: 250 },
    { name: 'Ibuprofen 400mg Tablet', genericName: 'Ibuprofen', stockQty: 0, reorderLevel: 40, unitPriceInr: 5, manufacturer: 'Abbott India', expiryDays: 290 }, // out-of-stock / low-stock
    { name: 'Levocetirizine + Montelukast', genericName: 'Montelukast Combo', stockQty: 150, reorderLevel: 40, unitPriceInr: 22, manufacturer: 'Hetero Health', expiryDays: 310 },
    { name: 'WHO ORS Hydration Sachet 21.8g', genericName: 'Oral Rehydration Salts', stockQty: 280, reorderLevel: 80, unitPriceInr: 21, manufacturer: 'FDC Limited', expiryDays: 42 }, // near-expiry
    { name: 'Zinc Sulphate 20mg Syrup 100ml', genericName: 'Zinc Sulphate', stockQty: 64, reorderLevel: 20, unitPriceInr: 78, manufacturer: 'Zuventus', expiryDays: 270 },
    { name: 'Diclofenac Gel 30g Tube', genericName: 'Diclofenac Diethylamine', stockQty: 88, reorderLevel: 25, unitPriceInr: 95, manufacturer: 'Novartis India', expiryDays: 340 },
    { name: 'Losartan 50mg Tablet', genericName: 'Losartan Potassium', stockQty: 175, reorderLevel: 40, unitPriceInr: 10, manufacturer: 'Intas Pharma', expiryDays: 315 },
    { name: 'Budesonide Respules 0.5mg', genericName: 'Budesonide', stockQty: 10, reorderLevel: 25, unitPriceInr: 36, manufacturer: 'Cipla Health', expiryDays: 195 }, // low-stock
    { name: 'Normal Saline 0.9% IV 500ml', genericName: 'Sodium Chloride IV', stockQty: 190, reorderLevel: 60, unitPriceInr: 44, manufacturer: 'Otsuka India', expiryDays: 390 },
    { name: 'Vitamin B-Complex + B12 Capsule', genericName: 'Multivitamin Complex', stockQty: 260, reorderLevel: 50, unitPriceInr: 8.5, manufacturer: 'Pfizer India', expiryDays: 365 },
  ];

  const medicines: BuiltDemoDataset['medicines'] = medicineDefs.map((m, idx) => ({
    id: `demo_med_${String(idx + 1).padStart(3, '0')}`,
    name: m.name,
    genericName: m.genericName,
    batchNumber: `B26${String(idx + 1).padStart(3, '0')}`,
    expiryIsoDate: addDaysToIso(referenceDate, m.expiryDays),
    stockQty: m.stockQty,
    reorderLevel: m.reorderLevel,
    unitPriceInr: m.unitPriceInr,
    manufacturer: m.manufacturer,
    active: true,
    isDemo: true,
  }));

  const pharmacySales: BuiltDemoDataset['pharmacySales'] = [];
  for (let i = 0; i < 6; i++) {
    const patient = patients[(i * 4) % patients.length];
    const medA = medicines[i % 10];
    const medB = medicines[(i + 3) % 10];
    const qtyA = 2 + (i % 3);
    const qtyB = 1 + (i % 2);
    const lineA = Math.round(medA.unitPriceInr * qtyA * 100) / 100;
    const lineB = Math.round(medB.unitPriceInr * qtyB * 100) / 100;
    const totalAmountInr = Math.round((lineA + lineB) * 100) / 100;

    pharmacySales.push({
      id: `demo_sale_${String(i + 1).padStart(3, '0')}`,
      saleNumber: formatPharmacySaleNumber(saleSeqStart + i + 1, year),
      saleIsoDate: addDaysToIso(referenceDate, -i),
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      items: [
        {
          medicineId: medA.id,
          medicineName: medA.name,
          batchNumber: medA.batchNumber,
          expiryIsoDate: medA.expiryIsoDate,
          quantity: qtyA,
          unitPriceInr: medA.unitPriceInr,
          lineTotalInr: lineA,
        },
        {
          medicineId: medB.id,
          medicineName: medB.name,
          batchNumber: medB.batchNumber,
          expiryIsoDate: medB.expiryIsoDate,
          quantity: qtyB,
          unitPriceInr: medB.unitPriceInr,
          lineTotalInr: lineB,
        },
      ],
      totalAmountInr,
      paymentMode: paymentModes[i % paymentModes.length],
      notes: 'OPD Pharmacy Counter Dispensing (Demo)',
      isDemo: true,
    });
  }

  // 8. General Inventory Items (8) & Transactions (6)
  const inventoryDefs: Array<{
    name: string;
    category: InventoryCategory;
    unit: string;
    stockQty: number;
    reorderLevel: number;
    unitCostInr: number;
    location: string;
    supplierName: string;
  }> = [
    { name: 'Nitrile Examination Gloves (Medium)', category: 'Consumables', unit: 'Box', stockQty: 65, reorderLevel: 20, unitCostInr: 340, location: 'Central Store Rack A1', supplierName: 'Medline India' },
    { name: '3-Ply Surgical Face Masks', category: 'Consumables', unit: 'Box', stockQty: 90, reorderLevel: 25, unitCostInr: 180, location: 'Central Store Rack A2', supplierName: 'ShieldCare Surgicals' },
    { name: '20G IV Cannula with Wings', category: 'Surgical', unit: 'Pack', stockQty: 8, reorderLevel: 20, unitCostInr: 420, location: 'OT Store Shelf B1', supplierName: 'Romsons Medical' }, // low stock
    { name: 'Multiparameter Patient Monitor', category: 'Equipment', unit: 'Unit', stockQty: 6, reorderLevel: 2, unitCostInr: 48500, location: 'ICU Equipment Bay', supplierName: 'BPL Medical Tech' },
    { name: 'Pulse Oximeter Fingertip Probe', category: 'Equipment', unit: 'Piece', stockQty: 14, reorderLevel: 5, unitCostInr: 1650, location: 'Emergency Supply', supplierName: 'Dr. Trust Healthcare' },
    { name: 'Sterile Surgical Gown Disposable', category: 'Surgical', unit: 'Piece', stockQty: 12, reorderLevel: 30, unitCostInr: 290, location: 'OT Store Shelf B3', supplierName: 'Apex Disposables' }, // low stock
    { name: 'Hospital Cotton Bed Sheet Set', category: 'Linen & General', unit: 'Set', stockQty: 85, reorderLevel: 20, unitCostInr: 680, location: 'Linen & Laundry Room', supplierName: 'TexCare Institutional' },
    { name: 'Alcohol Hand Rub Dispenser 500ml', category: 'Consumables', unit: 'Bottle', stockQty: 110, reorderLevel: 30, unitCostInr: 245, location: 'Central Store Rack C2', supplierName: 'Microgen Hygiene' },
  ];

  const inventoryItems: BuiltDemoDataset['inventoryItems'] = inventoryDefs.map((item, idx) => ({
    id: `demo_invitem_${String(idx + 1).padStart(2, '0')}`,
    itemCode: formatInventoryItemCode(inventoryItemSeqStart + idx + 1),
    name: item.name,
    category: item.category,
    unit: item.unit,
    stockQty: item.stockQty,
    reorderLevel: item.reorderLevel,
    unitCostInr: item.unitCostInr,
    location: item.location,
    supplierName: item.supplierName,
    active: true,
    isDemo: true,
  }));

  const inventoryTransactions: BuiltDemoDataset['inventoryTransactions'] = [0, 1, 2, 3, 4, 5].map((i) => {
    const item = inventoryItems[i];
    const isIn = i % 2 === 0;
    const qty = isIn ? 10 : 4;
    const prev = isIn ? Math.max(0, item.stockQty - qty) : item.stockQty + qty;
    return {
      id: `demo_invtxn_${String(i + 1).padStart(2, '0')}`,
      itemId: item.id,
      itemCode: item.itemCode,
      itemName: item.name,
      type: isIn ? 'STOCK_IN' : 'STOCK_OUT',
      quantity: qty,
      previousStock: prev,
      newStock: item.stockQty,
      txnIsoDate: addDaysToIso(referenceDate, -i),
      reference: isIn ? `PO-2026-D0${i + 1}` : `WARD-REQ-D0${i + 1}`,
      isDemo: true,
    };
  });

  // 9. Lab Tests (8) & Lab Orders (15)
  const labTests: BuiltDemoDataset['labTests'] = [
    { id: 'demo_labtest_01', testCode: 'CBC', name: 'Complete Blood Count (CBC)', category: 'Hematology', sampleType: 'Whole Blood', normalRange: 'Hb 12.0 - 16.5', unit: 'g/dL', priceInr: 450, turnaroundHours: 4, active: true, isDemo: true },
    { id: 'demo_labtest_02', testCode: 'LFT', name: 'Liver Function Test (LFT)', category: 'Biochemistry', sampleType: 'Serum', normalRange: 'Bilirubin 0.2 - 1.2', unit: 'mg/dL', priceInr: 850, turnaroundHours: 6, active: true, isDemo: true },
    { id: 'demo_labtest_03', testCode: 'KFT', name: 'Kidney Function Test (KFT)', category: 'Biochemistry', sampleType: 'Serum', normalRange: 'Creatinine 0.6 - 1.3', unit: 'mg/dL', priceInr: 800, turnaroundHours: 6, active: true, isDemo: true },
    { id: 'demo_labtest_04', testCode: 'LIPID', name: 'Lipid Profile Panel', category: 'Biochemistry', sampleType: 'Serum', normalRange: 'Total Chol < 200', unit: 'mg/dL', priceInr: 950, turnaroundHours: 8, active: true, isDemo: true },
    { id: 'demo_labtest_05', testCode: 'HBA1C', name: 'Glycated Hemoglobin (HbA1c)', category: 'Biochemistry', sampleType: 'Whole Blood', normalRange: '4.0 - 5.6', unit: '%', priceInr: 650, turnaroundHours: 6, active: true, isDemo: true },
    { id: 'demo_labtest_06', testCode: 'TSH', name: 'Thyroid Stimulating Hormone', category: 'Serology', sampleType: 'Serum', normalRange: '0.4 - 4.2', unit: 'uIU/mL', priceInr: 550, turnaroundHours: 8, active: true, isDemo: true },
    { id: 'demo_labtest_07', testCode: 'URINE', name: 'Urine Routine & Microscopy', category: 'Clinical Pathology', sampleType: 'Urine', normalRange: 'Negative / Clear', unit: 'HPF', priceInr: 300, turnaroundHours: 3, active: true, isDemo: true },
    { id: 'demo_labtest_08', testCode: 'CRP', name: 'C-Reactive Protein Quantitative', category: 'Serology', sampleType: 'Serum', normalRange: '< 6.0', unit: 'mg/L', priceInr: 600, turnaroundHours: 4, active: true, isDemo: true },
  ];

  const sampleLabResults = [
    { val: '13.8', flag: 'Normal' as LabResultFlag },
    { val: '1.9 (Elevated)', flag: 'Abnormal' as LabResultFlag },
    { val: '1.05', flag: 'Normal' as LabResultFlag },
    { val: '248 (Borderline High)', flag: 'Abnormal' as LabResultFlag },
    { val: '8.4 (Diabetic Range)', flag: 'Critical' as LabResultFlag },
    { val: '2.4', flag: 'Normal' as LabResultFlag },
  ];

  const labOrders: BuiltDemoDataset['labOrders'] = [];
  for (let i = 0; i < 15; i++) {
    const patient = patients[(i * 3) % patients.length];
    const doctor = doctors[i % doctors.length];
    const test = labTests[i % labTests.length];
    const orderDate = addDaysToIso(referenceDate, -(i % 6));

    let status: LabOrderStatus = 'Ordered';
    let sampleCollectedIsoDate = '';
    let completedIsoDate = '';
    let resultValue = '';
    let resultFlag: LabResultFlag = 'Pending';
    let verifiedByName = '';

    if (i < 6) {
      status = 'Completed';
      sampleCollectedIsoDate = orderDate;
      completedIsoDate = orderDate;
      const sampleRes = sampleLabResults[i];
      resultValue = sampleRes.val;
      resultFlag = sampleRes.flag;
      verifiedByName = 'Chief Pathologist (Demo)';
    } else if (i < 10) {
      status = 'Sample collected';
      sampleCollectedIsoDate = orderDate;
    }

    labOrders.push({
      id: `demo_laborder_${String(i + 1).padStart(3, '0')}`,
      orderNumber: formatLabOrderNumber(labOrderSeqStart + i + 1, year),
      orderIsoDate: orderDate,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      patientAge: patient.age,
      patientGender: patient.gender,
      doctorName: doctor.fullName,
      testId: test.id,
      testCode: test.testCode,
      testName: test.name,
      sampleType: test.sampleType,
      normalRange: test.normalRange,
      unit: test.unit,
      priceInr: test.priceInr,
      status,
      sampleCollectedIsoDate,
      completedIsoDate,
      resultValue,
      resultFlag,
      remarks: status === 'Completed' ? 'Verified analyzer reading' : 'Priority clinical panel',
      verifiedByName,
      isDemo: true,
    });
  }

  // 10. Emergency Cases (6)
  const emergencyTemplates: Array<{
    triageLevel: TriageLevel;
    chiefComplaint: string;
    vitalsSummary: string;
    status: EmergencyStatus;
    time: string;
  }> = [
    { triageLevel: 'Red', chiefComplaint: 'Acute retrosternal chest pain with diaphoresis', vitalsSummary: 'BP 92/60, HR 118, SpO2 93%', status: 'In Treatment', time: '08:15' },
    { triageLevel: 'Red', chiefComplaint: 'Road traffic accident with right femur trauma', vitalsSummary: 'BP 98/64, HR 112, SpO2 95%', status: 'Admitted', time: '09:05' },
    { triageLevel: 'Yellow', chiefComplaint: 'High-grade fever 103F with persistent vomiting', vitalsSummary: 'BP 110/74, HR 104, SpO2 97%', status: 'Waiting', time: '09:40' },
    { triageLevel: 'Yellow', chiefComplaint: 'Acute bronchial asthma wheezing episode', vitalsSummary: 'BP 124/80, HR 98, SpO2 92%', status: 'In Treatment', time: '10:20' },
    { triageLevel: 'Green', chiefComplaint: 'Minor forearm laceration requiring suturing', vitalsSummary: 'BP 120/78, HR 78, SpO2 99%', status: 'Discharged', time: '10:50' },
    { triageLevel: 'Green', chiefComplaint: 'Ankle sprain after domestic fall', vitalsSummary: 'BP 118/76, HR 76, SpO2 99%', status: 'Waiting', time: '11:15' },
  ];

  const emergencies: BuiltDemoDataset['emergencies'] = emergencyTemplates.map((emg, idx) => {
    const patient = patients[15 + idx];
    const doctor = doctors[idx % doctors.length];
    return {
      id: `demo_emg_${String(idx + 1).padStart(2, '0')}`,
      emergencyNumber: formatEmergencyNumber(emergencySeqStart + idx + 1, year),
      arrivalIsoDate: idx < 4 ? todayIso : addDaysToIso(referenceDate, -1),
      arrivalTime: emg.time,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      patientAge: patient.age,
      patientGender: patient.gender,
      patientPhone: patient.phone,
      triageLevel: emg.triageLevel,
      chiefComplaint: emg.chiefComplaint,
      vitalsSummary: emg.vitalsSummary,
      assignedDoctorName: doctor.fullName,
      status: emg.status,
      notes: 'Synthetic casualty triage entry',
      isDemo: true,
    };
  });

  // 11. OT Rooms (3), Surgeries (6), OT Day Schedules
  const otRooms: BuiltDemoDataset['otRooms'] = [
    { id: 'demo_otroom_01', roomCode: 'OT-1', name: 'Modular OT Suite 1', floor: '4th Floor', otType: 'General Surgery', status: 'Available', active: true, isDemo: true },
    { id: 'demo_otroom_02', roomCode: 'OT-2', name: 'Orthopedic Laminar OT 2', floor: '4th Floor', otType: 'Orthopedic', status: 'In Use', active: true, isDemo: true },
    { id: 'demo_otroom_03', roomCode: 'OT-3', name: 'Cardiac & Neuro OT 3', floor: '4th Floor', otType: 'Cardiac', status: 'Available', active: true, isDemo: true },
  ];

  const surgerySpecs: Array<{
    otIdx: number;
    docIdx: number;
    dayOffset: number;
    startTime: string;
    durationMinutes: number;
    procedureName: string;
    status: SurgeryStatus;
  }> = [
    { otIdx: 0, docIdx: 6, dayOffset: 0, startTime: '09:00', durationMinutes: 90, procedureName: 'Laparoscopic Cholecystectomy', status: 'Completed' },
    { otIdx: 0, docIdx: 5, dayOffset: 0, startTime: '11:30', durationMinutes: 90, procedureName: 'Lower Segment Cesarean Section', status: 'Scheduled' },
    { otIdx: 1, docIdx: 2, dayOffset: 0, startTime: '10:00', durationMinutes: 120, procedureName: 'Total Knee Replacement (Right)', status: 'In Progress' },
    { otIdx: 1, docIdx: 2, dayOffset: 1, startTime: '09:30', durationMinutes: 90, procedureName: 'Arthroscopic ACL Reconstruction', status: 'Scheduled' },
    { otIdx: 2, docIdx: 0, dayOffset: 1, startTime: '11:00', durationMinutes: 150, procedureName: 'Coronary Angioplasty & Stent Placement', status: 'Scheduled' },
    { otIdx: 2, docIdx: 4, dayOffset: 2, startTime: '09:00', durationMinutes: 120, procedureName: 'Microsurgical Lumbar Discectomy', status: 'Scheduled' },
  ];

  const surgeries: BuiltDemoDataset['surgeries'] = [];
  const otScheduleMap = new Map<
    string,
    {
      id: string;
      otRoomId: string;
      scheduledIsoDate: string;
      slots: BuiltDemoDataset['otDaySchedules'][number]['slots'];
    }
  >();

  surgerySpecs.forEach((spec, idx) => {
    const otRoom = otRooms[spec.otIdx];
    const surgeon = doctors[spec.docIdx];
    const patient = patients[21 + idx];
    const schedIso = addDaysToIso(referenceDate, spec.dayOffset);
    const endTime = computeEndTimeHHMM(spec.startTime, spec.durationMinutes) ?? '12:00';
    const bookingId = `demo_surg_${String(idx + 1).padStart(2, '0')}`;
    const bookingNumber = formatSurgeryNumber(surgerySeqStart + idx + 1, year);

    surgeries.push({
      id: bookingId,
      bookingNumber,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      surgeonId: surgeon.id,
      surgeonName: surgeon.fullName,
      surgeonDepartment: surgeon.department,
      anesthetistName: 'Dr. Kavita Rao (Anesthesia)',
      otRoomId: otRoom.id,
      otRoomCode: otRoom.roomCode,
      otRoomName: otRoom.name,
      procedureName: spec.procedureName,
      scheduledIsoDate: schedIso,
      startTime: spec.startTime,
      endTime,
      durationMinutes: spec.durationMinutes,
      status: spec.status,
      preOpNotes: 'Pre-anesthesia clearance & consent verified.',
      postOpNotes: spec.status === 'Completed' ? 'Procedure uneventful; shifted to recovery.' : '',
      isDemo: true,
    });

    const lockId = `${otRoom.id}_${schedIso}`;
    if (!otScheduleMap.has(lockId)) {
      otScheduleMap.set(lockId, {
        id: lockId,
        otRoomId: otRoom.id,
        scheduledIsoDate: schedIso,
        slots: [],
      });
    }
    otScheduleMap.get(lockId)!.slots.push({
      bookingId,
      bookingNumber,
      startTime: spec.startTime,
      endTime,
      status: spec.status,
    });
  });

  const otDaySchedules: BuiltDemoDataset['otDaySchedules'] = Array.from(otScheduleMap.values()).map((entry) => ({
    ...entry,
    isDemo: true,
  }));

  // 12. Ambulances (4) & Ambulance Trips (6)
  const ambulances: BuiltDemoDataset['ambulances'] = [
    { id: 'demo_amb_01', vehicleNumber: 'DL-01-AMB-1001', vehicleType: 'Advanced Life Support (ALS)', driverName: 'Ramesh Yadav', driverPhone: '+91 90000 03001', status: 'Available', currentTripId: '', active: true, isDemo: true },
    { id: 'demo_amb_02', vehicleNumber: 'DL-01-AMB-1002', vehicleType: 'ICU Mobile Unit', driverName: 'Suresh Tiwari', driverPhone: '+91 90000 03002', status: 'On Trip', currentTripId: 'demo_trip_02', active: true, isDemo: true },
    { id: 'demo_amb_03', vehicleNumber: 'DL-01-AMB-1003', vehicleType: 'Basic Life Support (BLS)', driverName: 'Mahesh Chauhan', driverPhone: '+91 90000 03003', status: 'Available', currentTripId: '', active: true, isDemo: true },
    { id: 'demo_amb_04', vehicleNumber: 'DL-01-AMB-1004', vehicleType: 'Patient Transport', driverName: 'Anil Solanki', driverPhone: '+91 90000 03004', status: 'Available', currentTripId: '', active: true, isDemo: true },
  ];

  const tripStatuses: Array<'Requested' | 'Dispatched' | 'Completed' | 'Cancelled'> = [
    'Completed',
    'Dispatched',
    'Requested',
    'Completed',
    'Completed',
    'Cancelled',
  ];

  const ambulanceTrips: BuiltDemoDataset['ambulanceTrips'] = tripStatuses.map((status, idx) => {
    const amb = idx === 1 ? ambulances[1] : ambulances[idx % ambulances.length];
    const patient = patients[27 + idx];
    const tripDate = addDaysToIso(referenceDate, idx < 3 ? 0 : -(idx - 2));
    return {
      id: `demo_trip_${String(idx + 1).padStart(2, '0')}`,
      tripNumber: formatAmbulanceTripNumber(tripSeqStart + idx + 1, year),
      ambulanceId: amb.id,
      vehicleNumber: amb.vehicleNumber,
      driverName: amb.driverName,
      driverPhone: amb.driverPhone,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      callerPhone: patient.phone,
      pickupLocation: `${DEMO_STREETS[idx % DEMO_STREETS.length]}, ${DEMO_CITIES[idx % DEMO_CITIES.length]}`,
      dropLocation: 'Emergency Casualty Bay, Main Block',
      emergencyNotes: status === 'Dispatched' ? 'En-route with paramedic oxygen support' : 'Routine emergency dispatch log',
      tripIsoDate: tripDate,
      requestedTime: `0${8 + idx}:10`.slice(-5),
      dispatchedTime: status === 'Requested' || status === 'Cancelled' ? '' : `0${8 + idx}:15`.slice(-5),
      completedTime: status === 'Completed' ? `0${8 + idx}:45`.slice(-5) : '',
      distanceKm: status === 'Completed' ? 8 + idx * 3 : 10,
      fareInr: status === 'Completed' ? 1200 + idx * 250 : status === 'Cancelled' ? 0 : 1500,
      status,
      isDemo: true,
    };
  });

  // 13. Staff & HR (8 staff, 8 shifts, 8 attendance, 6 leave requests)
  const staffSeeds: Array<{
    fullName: string;
    department: string;
    designation: string;
    monthlySalaryInr: number;
    shiftName: StaffShiftName;
    attendanceStatus: 'Present' | 'Absent' | 'Half-Day' | 'On Leave';
  }> = [
    { fullName: 'Sister Priya Nair', department: 'Nursing & ICU', designation: 'Senior Nursing Supervisor', monthlySalaryInr: 52000, shiftName: 'Morning', attendanceStatus: 'Present' },
    { fullName: 'Sister Anitha Thomas', department: 'Nursing & Ward', designation: 'Staff Nurse Grade I', monthlySalaryInr: 41000, shiftName: 'Evening', attendanceStatus: 'Present' },
    { fullName: 'Rajeshwari Menon', department: 'Pathology & Lab', designation: 'Senior Lab Technologist', monthlySalaryInr: 44000, shiftName: 'Morning', attendanceStatus: 'Present' },
    { fullName: 'Deepak Kulkarni', department: 'Pharmacy', designation: 'Dispensing Pharmacist', monthlySalaryInr: 39000, shiftName: 'General', attendanceStatus: 'Present' },
    { fullName: 'Sunil Verma', department: 'Billing & TPA', designation: 'Billing Coordinator', monthlySalaryInr: 34000, shiftName: 'General', attendanceStatus: 'Half-Day' },
    { fullName: 'Neha Deshmukh', department: 'Radiology', designation: 'CT/MRI Technician', monthlySalaryInr: 46000, shiftName: 'Morning', attendanceStatus: 'Present' },
    { fullName: 'Manoj Kumar', department: 'Emergency & OT', designation: 'OT Scrub Assistant', monthlySalaryInr: 32000, shiftName: 'Night', attendanceStatus: 'On Leave' },
    { fullName: 'Rekha Sharma', department: 'Front Desk', designation: 'OPD Reception Coordinator', monthlySalaryInr: 31000, shiftName: 'Morning', attendanceStatus: 'Present' },
  ];

  const staffRecords: BuiltDemoDataset['staffRecords'] = [];
  const staffShifts: BuiltDemoDataset['staffShifts'] = [];
  const staffAttendance: BuiltDemoDataset['staffAttendance'] = [];

  staffSeeds.forEach((s, idx) => {
    const staffId = `demo_staff_${String(idx + 1).padStart(2, '0')}`;
    const staffCode = formatStaffCode(staffSeqStart + idx + 1);
    const timings = getDefaultShiftTimings(s.shiftName);

    staffRecords.push({
      id: staffId,
      staffCode,
      fullName: s.fullName,
      department: s.department,
      designation: s.designation,
      phone: `+91 90000 ${String(4001 + idx).padStart(5, '0')}`,
      email: `staff${idx + 1}@demo-hospital.example`,
      joiningIsoDate: '2025-04-01',
      monthlySalaryInr: s.monthlySalaryInr,
      active: true,
      isDemo: true,
    });

    staffShifts.push({
      id: `demo_shift_${String(idx + 1).padStart(2, '0')}`,
      staffId,
      staffCode,
      staffName: s.fullName,
      department: s.department,
      shiftIsoDate: todayIso,
      shiftName: s.shiftName,
      startTime: timings.startTime,
      endTime: timings.endTime,
      notes: 'Standard rotational duty roster',
      isDemo: true,
    });

    staffAttendance.push({
      id: `${staffId}_${todayIso}`,
      staffId,
      staffCode,
      staffName: s.fullName,
      department: s.department,
      attendanceIsoDate: todayIso,
      status: s.attendanceStatus,
      checkInTime: s.attendanceStatus === 'On Leave' || s.attendanceStatus === 'Absent' ? '' : timings.startTime,
      checkOutTime: s.attendanceStatus === 'Present' ? timings.endTime : '',
      remarks: `Marked ${s.attendanceStatus}`,
      isDemo: true,
    });
  });

  const leaveDefs: Array<{
    staffIdx: number;
    leaveType: LeaveType;
    fromOffset: number;
    daysCount: number;
    reason: string;
    targetStatus: LeaveRequestStatus;
  }> = [
    { staffIdx: 6, leaveType: 'Casual', fromOffset: 0, daysCount: 2, reason: 'Family function outstation travel', targetStatus: 'Approved' },
    { staffIdx: 1, leaveType: 'Sick', fromOffset: -3, daysCount: 1, reason: 'Acute viral fever recovery', targetStatus: 'Approved' },
    { staffIdx: 3, leaveType: 'Earned', fromOffset: 4, daysCount: 3, reason: 'Planned annual family leave', targetStatus: 'Pending' },
    { staffIdx: 4, leaveType: 'Casual', fromOffset: 2, daysCount: 1, reason: 'Personal bank work', targetStatus: 'Pending' },
    { staffIdx: 5, leaveType: 'Emergency', fromOffset: -5, daysCount: 2, reason: 'Home medical emergency', targetStatus: 'Rejected' },
    { staffIdx: 7, leaveType: 'Casual', fromOffset: 6, daysCount: 2, reason: 'Scheduled personal travel', targetStatus: 'Pending' },
  ];

  const staffLeaveRequests: BuiltDemoDataset['staffLeaveRequests'] = leaveDefs.map((lv, idx) => {
    const st = staffRecords[lv.staffIdx];
    return {
      id: `demo_leave_${String(idx + 1).padStart(2, '0')}`,
      staffId: st.id,
      staffCode: st.staffCode,
      staffName: st.fullName,
      department: st.department,
      leaveType: lv.leaveType,
      fromIsoDate: addDaysToIso(referenceDate, lv.fromOffset),
      toIsoDate: addDaysToIso(referenceDate, lv.fromOffset + lv.daysCount - 1),
      daysCount: lv.daysCount,
      reason: lv.reason,
      targetStatus: lv.targetStatus,
      reviewNotes: lv.targetStatus === 'Pending' ? '' : `Reviewed in HR demo (${lv.targetStatus})`,
      isDemo: true,
    };
  });

  // 14. Insurance & TPA (4 companies, 6 policies, 6 claims)
  const insuranceCompanies: BuiltDemoDataset['insuranceCompanies'] = [
    { id: 'demo_insco_01', companyCode: 'INS-STAR', name: 'Star Health & Allied Insurance (Demo)', companyType: 'Insurance', tpaName: 'In-House Star TPA', contactPerson: 'Rakesh Bansal', phone: '+91 90000 05001', email: 'tpa.star@demo.example', active: true, isDemo: true },
    { id: 'demo_insco_02', companyCode: 'TPA-MEDI', name: 'Medi Assist TPA Services (Demo)', companyType: 'TPA', tpaName: 'Medi Assist India', contactPerson: 'Ananya Kulkarni', phone: '+91 90000 05002', email: 'desk@mediassist-demo.example', active: true, isDemo: true },
    { id: 'demo_insco_03', companyCode: 'INS-HDFC', name: 'HDFC ERGO Health Assurance (Demo)', companyType: 'Insurance', tpaName: 'FHPL TPA', contactPerson: 'Siddharth Rao', phone: '+91 90000 05003', email: 'claims@hdfc-demo.example', active: true, isDemo: true },
    { id: 'demo_insco_04', companyCode: 'GOV-PMJAY', name: 'Ayushman Bharat PM-JAY Scheme (Demo)', companyType: 'Govt Scheme', tpaName: 'State Health Authority', contactPerson: 'Nodal Officer', phone: '+91 90000 05004', email: 'pmjay@demo.example', active: true, isDemo: true },
  ];

  const patientPolicies: BuiltDemoDataset['patientPolicies'] = [0, 1, 2, 3, 4, 5].map((idx) => {
    const patient = patients[idx];
    const co = insuranceCompanies[idx % insuranceCompanies.length];
    return {
      id: `demo_policy_${String(idx + 1).padStart(2, '0')}`,
      policyNumber: `POL-2026-D${String(idx + 1).padStart(4, '0')}`,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      companyId: co.id,
      companyName: co.name,
      tpaName: co.tpaName,
      sumInsuredInr: 500000 + idx * 100000,
      validFromIsoDate: '2026-01-01',
      validToIsoDate: '2027-12-31',
      status: 'Active',
      notes: 'Cashless empanelled mediclaim policy',
      isDemo: true,
    };
  });

  const claimStatuses: ClaimStatus[] = ['Settled', 'Approved', 'Submitted', 'Submitted', 'Settled', 'Rejected'];
  const insuranceClaims: BuiltDemoDataset['insuranceClaims'] = claimStatuses.map((status, idx) => {
    const policy = patientPolicies[idx];
    const inv = invoices[idx];
    const claimAmt = 45000 + idx * 12000;
    const approvedAmt = status === 'Approved' || status === 'Settled' ? Math.round(claimAmt * 0.9) : 0;
    const settledAmt = status === 'Settled' ? approvedAmt : 0;
    return {
      id: `demo_claim_${String(idx + 1).padStart(2, '0')}`,
      claimNumber: formatClaimNumber(claimSeqStart + idx + 1, year),
      claimIsoDate: addDaysToIso(referenceDate, -(idx % 5)),
      patientId: policy.patientId,
      patientUhid: policy.patientUhid,
      patientName: policy.patientName,
      policyId: policy.id,
      policyNumber: policy.policyNumber,
      companyId: policy.companyId,
      companyName: policy.companyName,
      invoiceNumber: inv.invoiceNumber,
      diagnosisOrSummary: 'Inpatient hospitalization & diagnostic package claim',
      claimAmountInr: claimAmt,
      approvedAmountInr: approvedAmt,
      settledAmountInr: settledAmt,
      status,
      remarks: status === 'Rejected' ? 'Excluded pre-existing waiting period' : `TPA Claim (${status})`,
      isDemo: true,
    };
  });

  // 15. Blood Bank Units (10 across all 8 groups, 2 issued + 2 bloodIssues logs)
  const bloodSpecs: Array<{
    bloodGroup: BloodBankGroup;
    componentType: BloodComponentType;
    volumeMl: number;
    donorName: string;
    expiryDays: number;
    initialStatus: 'Available' | 'Quarantined';
    issueToIdx?: number;
  }> = [
    { bloodGroup: 'O+', componentType: 'PRBC', volumeMl: 350, donorName: 'Rahul Sen (Donor)', expiryDays: 28, initialStatus: 'Available' },
    { bloodGroup: 'O+', componentType: 'Whole Blood', volumeMl: 450, donorName: 'Vikash Kumar (Donor)', expiryDays: 22, initialStatus: 'Available', issueToIdx: 0 },
    { bloodGroup: 'A+', componentType: 'PRBC', volumeMl: 350, donorName: 'Meena Patel (Donor)', expiryDays: 30, initialStatus: 'Available' },
    { bloodGroup: 'B+', componentType: 'FFP', volumeMl: 220, donorName: 'Karan Arora (Donor)', expiryDays: 60, initialStatus: 'Available', issueToIdx: 1 },
    { bloodGroup: 'B+', componentType: 'Platelets', volumeMl: 250, donorName: 'Snehal Joshi (Donor)', expiryDays: 4, initialStatus: 'Available' },
    { bloodGroup: 'AB+', componentType: 'PRBC', volumeMl: 350, donorName: 'Imran Khan (Donor)', expiryDays: 25, initialStatus: 'Available' },
    { bloodGroup: 'O-', componentType: 'PRBC', volumeMl: 350, donorName: 'Arvind Nair (Donor)', expiryDays: 19, initialStatus: 'Available' },
    { bloodGroup: 'A-', componentType: 'Whole Blood', volumeMl: 450, donorName: 'Priyanka Das (Donor)', expiryDays: 27, initialStatus: 'Available' },
    { bloodGroup: 'B-', componentType: 'FFP', volumeMl: 220, donorName: 'Harish Bhat (Donor)', expiryDays: 45, initialStatus: 'Available' },
    { bloodGroup: 'AB-', componentType: 'Platelets', volumeMl: 250, donorName: 'Ritu Verma (Donor)', expiryDays: 5, initialStatus: 'Quarantined' },
  ];

  const bloodIssues: BuiltDemoDataset['bloodIssues'] = [];
  const bloodUnits: BuiltDemoDataset['bloodUnits'] = bloodSpecs.map((b, idx) => {
    const unitId = `demo_blood_${String(idx + 1).padStart(2, '0')}`;
    const unitNumber = formatBloodUnitNumber(bloodUnitSeqStart + idx + 1, year);
    const bagNumber = `BAG-D${String(101 + idx)}`;
    let targetIssue: BuiltDemoDataset['bloodUnits'][number]['targetIssue'];

    if (b.issueToIdx !== undefined) {
      const patient = patients[b.issueToIdx];
      const doctor = doctors[b.issueToIdx];
      const crossMatchRef = `XM-2026-D0${b.issueToIdx + 1}`;
      targetIssue = {
        patientId: patient.id,
        patientUhid: patient.uhid,
        patientName: patient.fullName,
        issuedIsoDate: todayIso,
        issuedNotes: 'Cross-matched compatible; issued for inpatient transfusion.',
        doctorName: doctor.fullName,
        crossMatchRef,
      };
      bloodIssues.push({
        id: `demo_bissue_${String(bloodIssues.length + 1).padStart(2, '0')}`,
        unitId,
        unitNumber,
        bagNumber,
        bloodGroup: b.bloodGroup,
        componentType: b.componentType,
        patientId: patient.id,
        patientUhid: patient.uhid,
        patientName: patient.fullName,
        doctorName: doctor.fullName,
        issueIsoDate: todayIso,
        crossMatchRef,
        notes: 'Issued after compatibility verification',
        isDemo: true,
      });
    }

    return {
      id: unitId,
      unitNumber,
      bagNumber,
      bloodGroup: b.bloodGroup,
      componentType: b.componentType,
      volumeMl: b.volumeMl,
      donorName: b.donorName,
      donorPhone: `+91 90000 ${String(6001 + idx).padStart(5, '0')}`,
      collectionIsoDate: addDaysToIso(referenceDate, -5),
      expiryIsoDate: addDaysToIso(referenceDate, b.expiryDays),
      initialStatus: b.initialStatus,
      targetIssue,
      isDemo: true,
    };
  });

  // 16. Radiology Orders (6)
  const radiologyDefs: Array<{
    modality: RadiologyModality;
    studyName: string;
    clinicalIndication: string;
    priority: RadiologyPriority;
    status: RadiologyOrderStatus;
    priceInr: number;
    findingsText: string;
    impressionText: string;
  }> = [
    { modality: 'X-Ray', studyName: 'Chest X-Ray PA View', clinicalIndication: 'Persistent cough and fever', priority: 'Routine', status: 'Completed', priceInr: 650, findingsText: 'Bilateral lung fields clear. Costophrenic angles sharp. Normal cardiothoracic ratio.', impressionText: 'Normal chest radiograph.' },
    { modality: 'CT', studyName: 'CT Brain Plain', clinicalIndication: 'Acute severe headache & vertigo', priority: 'STAT', status: 'Completed', priceInr: 3200, findingsText: 'No acute intracranial hemorrhage or midline shift seen. Ventricles normal in caliber.', impressionText: 'Unremarkable non-contrast CT head.' },
    { modality: 'MRI', studyName: 'MRI Lumbosacral Spine', clinicalIndication: 'Low back pain with radiculopathy', priority: 'Urgent', status: 'In Progress', priceInr: 6800, findingsText: '', impressionText: '' },
    { modality: 'USG', studyName: 'USG Whole Abdomen & Pelvis', clinicalIndication: 'Right hypochondrial pain', priority: 'Routine', status: 'Completed', priceInr: 1400, findingsText: 'Gallbladder distended with solitary 9mm calculus. Liver normal in size and echotexture.', impressionText: 'Cholelithiasis without acute cholecystitis.' },
    { modality: 'X-Ray', studyName: 'Right Knee AP & Lateral', clinicalIndication: 'Osteoarthritis pre-op workup', priority: 'Routine', status: 'Ordered', priceInr: 850, findingsText: '', impressionText: '' },
    { modality: 'CT', studyName: 'HRCT Thorax', clinicalIndication: 'Post-viral interstitial evaluation', priority: 'Urgent', status: 'Ordered', priceInr: 4200, findingsText: '', impressionText: '' },
  ];

  const radiologyOrders: BuiltDemoDataset['radiologyOrders'] = radiologyDefs.map((rad, idx) => {
    const patient = patients[34 + idx];
    const doctor = doctors[idx % doctors.length];
    const orderDate = addDaysToIso(referenceDate, -(idx % 4));
    return {
      id: `demo_rad_${String(idx + 1).padStart(2, '0')}`,
      orderNumber: formatRadiologyOrderNumber(radiologySeqStart + idx + 1, year),
      orderIsoDate: orderDate,
      patientId: patient.id,
      patientUhid: patient.uhid,
      patientName: patient.fullName,
      patientAge: patient.age,
      patientGender: patient.gender,
      doctorName: doctor.fullName,
      modality: rad.modality,
      studyName: rad.studyName,
      clinicalIndication: rad.clinicalIndication,
      priority: rad.priority,
      status: rad.status,
      performedIsoDate: rad.status === 'Ordered' ? '' : orderDate,
      completedIsoDate: rad.status === 'Completed' ? orderDate : '',
      findingsText: rad.findingsText,
      impressionText: rad.impressionText,
      radiologistName: rad.status === 'Completed' ? 'Dr. S. Subramanian (Radiology)' : '',
      priceInr: rad.priceInr,
      isDemo: true,
    };
  });

  // 17. Patient Feedback (6)
  const feedbackComments = [
    { rating: 5, comment: 'Very attentive cardiology consultation and smooth UHID registration.' },
    { rating: 5, comment: 'Lab report was ready quickly and explained clearly by the doctor.' },
    { rating: 4, comment: 'Clean ICU waiting lounge and courteous nursing staff.' },
    { rating: 5, comment: 'Transparent GST billing receipt and fast UPI checkout.' },
    { rating: 3, comment: 'Good clinical diagnosis, morning OPD queue wait was slightly long.' },
    { rating: 5, comment: 'Pediatrician was gentle and helpful with vaccination guidance.' },
  ];

  const patientFeedback: BuiltDemoDataset['patientFeedback'] = feedbackComments.map((fb, idx) => {
    const appt = appointments[idx];
    return {
      id: `demo_fb_${String(idx + 1).padStart(2, '0')}`,
      patientId: appt.patientId,
      patientUhid: appt.patientUhid,
      patientName: appt.patientName,
      appointmentId: appt.id,
      appointmentNumber: appt.appointmentNumber,
      doctorName: appt.doctorName,
      visitIsoDate: addDaysToIso(referenceDate, -idx),
      rating: fb.rating,
      comment: fb.comment,
      isDemo: true,
    };
  });

  // 18. Notices (6)
  const notices: BuiltDemoDataset['notices'] = [
    {
      id: 'demo_notice_01',
      title: '24x7 Cardiac & Trauma Emergency Wing Operational With Dedicated ICU Ambulance',
      category: 'important_notices',
      publishedIsoDate: todayIso,
      linkUrl: '',
      fileName: '',
      fileDataUrl: '',
      fileMimeType: '',
      isDemo: true,
    },
    {
      id: 'demo_notice_02',
      title: 'Preventive Cardiology & Lipid Screening Camp Schedule — Sunday 09:00 AM to 01:00 PM',
      category: 'results_announcements',
      publishedIsoDate: addDaysToIso(referenceDate, -1),
      linkUrl: '',
      fileName: '',
      fileDataUrl: '',
      fileMimeType: '',
      isDemo: true,
    },
    {
      id: 'demo_notice_03',
      title: 'Revised OPD Consultation & Cashless TPA Helpdesk Desk Timings (Mon - Sat)',
      category: 'important_notices',
      publishedIsoDate: addDaysToIso(referenceDate, -2),
      linkUrl: '',
      fileName: '',
      fileDataUrl: '',
      fileMimeType: '',
      isDemo: true,
    },
    {
      id: 'demo_notice_04',
      title: 'NABL-Aligned Digital Pathology & Same-Day HbA1c / CBC Report Portal Active',
      category: 'results_announcements',
      publishedIsoDate: addDaysToIso(referenceDate, -3),
      linkUrl: '',
      fileName: '',
      fileDataUrl: '',
      fileMimeType: '',
      isDemo: true,
    },
    {
      id: 'demo_notice_05',
      title: 'Voluntary Blood Donation Drive & Component Bank Availability Notice',
      category: 'important_notices',
      publishedIsoDate: addDaysToIso(referenceDate, -4),
      linkUrl: '',
      fileName: '',
      fileDataUrl: '',
      fileMimeType: '',
      isDemo: true,
    },
    {
      id: 'demo_notice_06',
      title: 'Pediatric Immunization & Seasonal Influenza Clinic Announcements',
      category: 'results_announcements',
      publishedIsoDate: addDaysToIso(referenceDate, -5),
      linkUrl: '',
      fileName: '',
      fileDataUrl: '',
      fileMimeType: '',
      isDemo: true,
    },
  ];

  return {
    departments,
    patients,
    doctors,
    appointments,
    appointmentSlots,
    wards,
    beds,
    admissions,
    invoices,
    medicines,
    pharmacySales,
    inventoryItems,
    inventoryTransactions,
    labTests,
    labOrders,
    emergencies,
    otRooms,
    surgeries,
    otDaySchedules,
    ambulances,
    ambulanceTrips,
    staffRecords,
    staffShifts,
    staffAttendance,
    staffLeaveRequests,
    insuranceCompanies,
    patientPolicies,
    insuranceClaims,
    bloodUnits,
    bloodIssues,
    radiologyOrders,
    patientFeedback,
    notices,
    counterMaximums: {
      nextPatientSeq: patientSeqStart + patients.length,
      nextDoctorSeq: doctorSeqStart + doctors.length,
      nextInvoiceSeq: invoiceSeqStart + invoices.length,
      nextSaleSeq: saleSeqStart + pharmacySales.length,
      nextLabOrderSeq: labOrderSeqStart + labOrders.length,
      nextInventoryItemSeq: inventoryItemSeqStart + inventoryItems.length,
      nextAdmissionSeq: admissionSeqStart + admissions.length,
      nextEmergencySeq: emergencySeqStart + emergencies.length,
      nextSurgerySeq: surgerySeqStart + surgeries.length,
      nextTripSeq: tripSeqStart + ambulanceTrips.length,
      nextStaffSeq: staffSeqStart + staffRecords.length,
      nextClaimSeq: claimSeqStart + insuranceClaims.length,
      nextBloodUnitSeq: bloodUnitSeqStart + bloodUnits.length,
      nextRadiologySeq: radiologySeqStart + radiologyOrders.length,
    },
  };
}
