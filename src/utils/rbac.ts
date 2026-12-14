import { HOSPITAL_MODULES } from '../config/modules';
import type { HospitalModule, StaffRole } from '../types/hospital';

export function getModulesForRole(role: StaffRole | undefined | null): HospitalModule[] {
  if (!role) return [];
  return HOSPITAL_MODULES.filter((mod) => mod.allowedRoles.includes(role));
}

export function canAccessModule(role: StaffRole | undefined | null, moduleId: string): boolean {
  if (!role) return false;
  const mod = HOSPITAL_MODULES.find((m) => m.id === moduleId);
  if (!mod) return false;
  return mod.allowedRoles.includes(role);
}

export function isModuleActive(mod: HospitalModule): boolean {
  return Boolean(
    mod.implementedInPhase1 ||
      mod.implementedInPhase2 ||
      mod.implementedInPhase3 ||
      mod.implementedInPhase4 ||
      mod.implementedInPhase5 ||
      mod.implementedInPhase6,
  );
}

export interface DashboardQueryPermissions {
  canReadPatients: boolean;
  canReadDoctors: boolean;
  canReadAppointments: boolean;
  canReadBeds: boolean;
  canReadRevenue: boolean;
  canReadFeedback: boolean;
}

export function getDashboardPermissionsForRole(
  role: StaffRole | undefined | null,
): DashboardQueryPermissions {
  if (!role) {
    return {
      canReadPatients: false,
      canReadDoctors: false,
      canReadAppointments: false,
      canReadBeds: false,
      canReadRevenue: false,
      canReadFeedback: false,
    };
  }
  return {
    canReadPatients: true,
    canReadDoctors: true,
    canReadAppointments: role === 'Admin' || role === 'Doctor' || role === 'Receptionist',
    canReadBeds: role === 'Admin' || role === 'Doctor' || role === 'Receptionist',
    canReadRevenue: role === 'Admin' || role === 'Accountant' || role === 'Receptionist',
    canReadFeedback: role === 'Admin' || role === 'Doctor' || role === 'Receptionist',
  };
}

export interface ReportPermissions {
  canAccessReportsModule: boolean;
  canViewPatientsReport: boolean;
  canViewAppointmentsReport: boolean;
  appointmentsScope: 'all' | 'own' | 'none';
  canViewRevenueReport: boolean;
  canViewPharmacySalesReport: boolean;
  canViewBedOccupancyReport: boolean;
  canViewLabTestsReport: boolean;
}

export function getReportPermissionsForRole(
  role: StaffRole | undefined | null,
): ReportPermissions {
  if (role === 'Admin') {
    return {
      canAccessReportsModule: true,
      canViewPatientsReport: true,
      canViewAppointmentsReport: true,
      appointmentsScope: 'all',
      canViewRevenueReport: true,
      canViewPharmacySalesReport: true,
      canViewBedOccupancyReport: true,
      canViewLabTestsReport: true,
    };
  }
  if (role === 'Doctor') {
    return {
      canAccessReportsModule: true,
      canViewPatientsReport: true,
      canViewAppointmentsReport: true,
      appointmentsScope: 'own',
      canViewRevenueReport: false,
      canViewPharmacySalesReport: false,
      canViewBedOccupancyReport: true,
      canViewLabTestsReport: true,
    };
  }
  if (role === 'Accountant') {
    return {
      canAccessReportsModule: true,
      canViewPatientsReport: true,
      canViewAppointmentsReport: false,
      appointmentsScope: 'none',
      canViewRevenueReport: true,
      canViewPharmacySalesReport: false,
      canViewBedOccupancyReport: false,
      canViewLabTestsReport: false,
    };
  }
  return {
    canAccessReportsModule: false,
    canViewPatientsReport: false,
    canViewAppointmentsReport: false,
    appointmentsScope: 'none',
    canViewRevenueReport: false,
    canViewPharmacySalesReport: false,
    canViewBedOccupancyReport: false,
    canViewLabTestsReport: false,
  };
}
