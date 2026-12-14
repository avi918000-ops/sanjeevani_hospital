import type {
  AdmissionRecord,
  AppointmentRecord,
  BedRecord,
  InvoiceRecord,
  LabOrderRecord,
  PatientRecord,
  PharmacySaleRecord,
} from '../types/hospital';
import { fetchAppointments } from './appointmentsService';
import { logAuditEvent } from './auditLog';
import { fetchAdmissions, fetchBeds } from './bedsAdmissionsService';
import { fetchInvoices } from './billingService';
import { fetchLabOrders } from './labService';
import { fetchPatients, type ActorInfo } from './patientsService';
import { fetchPharmacySales } from './pharmacyService';
import type { ReportPermissions } from './rbac';

export interface RoleScopedReportDataset {
  patients: PatientRecord[];
  appointments: AppointmentRecord[];
  invoices: InvoiceRecord[];
  pharmacySales: PharmacySaleRecord[];
  beds: BedRecord[];
  admissions: AdmissionRecord[];
  labOrders: LabOrderRecord[];
}

export async function fetchRoleScopedReportsData(
  actor: ActorInfo,
  perms: ReportPermissions,
): Promise<RoleScopedReportDataset> {
  const result: RoleScopedReportDataset = {
    patients: [],
    appointments: [],
    invoices: [],
    pharmacySales: [],
    beds: [],
    admissions: [],
    labOrders: [],
  };

  const tasks: Promise<void>[] = [];

  if (perms.canViewPatientsReport) {
    tasks.push(
      fetchPatients(500).then((list) => {
        result.patients = list;
      }),
    );
  }

  if (perms.canViewAppointmentsReport && perms.appointmentsScope !== 'none') {
    tasks.push(
      fetchAppointments(actor, 500).then((list) => {
        result.appointments = list;
      }),
    );
  }

  if (perms.canViewRevenueReport) {
    tasks.push(
      fetchInvoices(500).then((list) => {
        result.invoices = list;
      }),
    );
  }

  if (perms.canViewPharmacySalesReport) {
    tasks.push(
      fetchPharmacySales(500).then((list) => {
        result.pharmacySales = list;
      }),
    );
  }

  if (perms.canViewBedOccupancyReport) {
    tasks.push(
      Promise.all([fetchBeds(400), fetchAdmissions(400)]).then(([b, a]) => {
        result.beds = b;
        result.admissions = a;
      }),
    );
  }

  if (perms.canViewLabTestsReport) {
    tasks.push(
      fetchLabOrders(500).then((list) => {
        result.labOrders = list;
      }),
    );
  }

  await Promise.all(tasks);
  return result;
}

export async function logReportExportEvent(
  actor: ActorInfo,
  format: 'CSV' | 'PDF',
  details: string,
): Promise<void> {
  await logAuditEvent({
    userId: actor.uid,
    username: actor.username,
    action: format === 'CSV' ? 'MIS_REPORT_EXPORTED_CSV' : 'MIS_REPORT_EXPORTED_PDF',
    module: 'Reports & Analytics',
    details,
  });
}
