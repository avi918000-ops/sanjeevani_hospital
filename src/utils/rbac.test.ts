import test from 'node:test';
import assert from 'node:assert/strict';
import { HOSPITAL_MODULES } from '../config/modules';
import {
  canAccessModule,
  getDashboardPermissionsForRole,
  getModulesForRole,
  getReportPermissionsForRole,
  isModuleActive,
} from './rbac';

test('contains all 22 hospital modules with Phase 1 to 6 active modules marked accurately', () => {
  assert.equal(HOSPITAL_MODULES.length, 22);
  const activePhase1 = HOSPITAL_MODULES.filter((m) => m.implementedInPhase1).map((m) => m.id);
  assert.deepEqual(activePhase1, ['dashboard', 'admin_settings']);
  const allActive = HOSPITAL_MODULES.filter((m) => isModuleActive(m)).map((m) => m.id);
  assert.deepEqual(allActive, [
    'dashboard',
    'patients',
    'appointments',
    'ipd',
    'beds',
    'emergency',
    'ot',
    'doctors',
    'pharmacy',
    'inventory',
    'laboratory',
    'radiology',
    'blood_bank',
    'billing',
    'insurance',
    'payroll',
    'ambulance',
    'reports',
    'admin_settings',
  ]);
});

test('enforces role-based module visibility across all 6 roles', () => {
  assert.equal(getModulesForRole('Admin').length, 22);
  assert.equal(canAccessModule('Admin', 'admin_settings'), true);

  assert.equal(canAccessModule('Doctor', 'dashboard'), true);
  assert.equal(canAccessModule('Doctor', 'reports'), true);
  assert.equal(canAccessModule('Doctor', 'admin_settings'), false);
  assert.equal(canAccessModule('Doctor', 'accounting'), false);

  assert.equal(canAccessModule('Pharmacist', 'pharmacy'), true);
  assert.equal(canAccessModule('Pharmacist', 'billing'), false);
  assert.equal(canAccessModule('Pharmacist', 'reports'), false);

  assert.equal(canAccessModule('Accountant', 'accounting'), true);
  assert.equal(canAccessModule('Accountant', 'reports'), true);
  assert.equal(canAccessModule('Accountant', 'ot'), false);

  assert.equal(canAccessModule('Lab Technician', 'laboratory'), true);
  assert.equal(canAccessModule('Lab Technician', 'radiology'), true);
  assert.equal(canAccessModule('Lab Technician', 'blood_bank'), true);
  assert.equal(canAccessModule('Lab Technician', 'billing'), false);

  assert.equal(canAccessModule('Receptionist', 'appointments'), true);
  assert.equal(canAccessModule('Receptionist', 'insurance'), true);
  assert.equal(canAccessModule('Receptionist', 'admin_settings'), false);
});

test('scopes dashboard queries to role permissions', () => {
  const pharmacistPerms = getDashboardPermissionsForRole('Pharmacist');
  assert.equal(pharmacistPerms.canReadRevenue, false);
  assert.equal(pharmacistPerms.canReadAppointments, false);
  assert.equal(pharmacistPerms.canReadBeds, false);
  assert.equal(pharmacistPerms.canReadFeedback, false);

  const accountantPerms = getDashboardPermissionsForRole('Accountant');
  assert.equal(accountantPerms.canReadRevenue, true);
  assert.equal(accountantPerms.canReadBeds, false);
  assert.equal(accountantPerms.canReadFeedback, false);

  const doctorPerms = getDashboardPermissionsForRole('Doctor');
  assert.equal(doctorPerms.canReadBeds, true);
  assert.equal(doctorPerms.canReadFeedback, true);
});

test('scopes MIS reports strictly to each role permissions', () => {
  const adminPerms = getReportPermissionsForRole('Admin');
  assert.equal(adminPerms.canAccessReportsModule, true);
  assert.equal(adminPerms.appointmentsScope, 'all');
  assert.equal(adminPerms.canViewRevenueReport, true);
  assert.equal(adminPerms.canViewPharmacySalesReport, true);
  assert.equal(adminPerms.canViewBedOccupancyReport, true);
  assert.equal(adminPerms.canViewLabTestsReport, true);

  const doctorPerms = getReportPermissionsForRole('Doctor');
  assert.equal(doctorPerms.canAccessReportsModule, true);
  assert.equal(doctorPerms.appointmentsScope, 'own');
  assert.equal(doctorPerms.canViewRevenueReport, false);
  assert.equal(doctorPerms.canViewPharmacySalesReport, false);
  assert.equal(doctorPerms.canViewBedOccupancyReport, true);
  assert.equal(doctorPerms.canViewLabTestsReport, true);

  const accountantPerms = getReportPermissionsForRole('Accountant');
  assert.equal(accountantPerms.canAccessReportsModule, true);
  assert.equal(accountantPerms.appointmentsScope, 'none');
  assert.equal(accountantPerms.canViewRevenueReport, true);
  assert.equal(accountantPerms.canViewBedOccupancyReport, false);
  assert.equal(accountantPerms.canViewLabTestsReport, false);

  const receptionistPerms = getReportPermissionsForRole('Receptionist');
  assert.equal(receptionistPerms.canAccessReportsModule, false);
});
