/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2, RotateCcw } from 'lucide-react';
import { AdminSettingsView } from './components/admin/AdminSettingsView';
import { AmbulanceView } from './components/ambulance/AmbulanceView';
import { AppointmentsView } from './components/appointments/AppointmentsView';
import { ChangeOwnPasswordModal } from './components/auth/ChangeOwnPasswordModal';
import { ForcePasswordChangeScreen } from './components/auth/ForcePasswordChangeScreen';
import { LoginScreen } from './components/auth/LoginScreen';
import { SetupAdminScreen } from './components/auth/SetupAdminScreen';
import { WardsAndBedsView } from './components/beds/WardsAndBedsView';
import { BillingView } from './components/billing/BillingView';
import { BloodBankView } from './components/bloodbank/BloodBankView';
import { DashboardView } from './components/dashboard/DashboardView';
import { DoctorsView } from './components/doctors/DoctorsView';
import { EmergencyView } from './components/emergency/EmergencyView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StaffHrView } from './components/hr/StaffHrView';
import { InsuranceTpaView } from './components/insurance/InsuranceTpaView';
import { InventoryView } from './components/inventory/InventoryView';
import { AdmissionsDischargeView } from './components/ipd/AdmissionsDischargeView';
import { LaboratoryView } from './components/laboratory/LaboratoryView';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { ComingSoonModuleView } from './components/modules/ComingSoonModuleView';
import { OperationTheatreView } from './components/ot/OperationTheatreView';
import { PatientsView } from './components/patients/PatientsView';
import { PharmacyView } from './components/pharmacy/PharmacyView';
import { PublicHomePage } from './components/public/PublicHomePage';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { RadiologyView } from './components/radiology/RadiologyView';
import { ReportsView } from './components/reports/ReportsView';
import { YourSoulFloatingWidget } from './components/assistant/YourSoulFloatingWidget';
import type { YourSoulUiMessage } from './components/assistant/YourSoulChat';
import { YourSoulView } from './components/assistant/YourSoulView';
import { ThemeDrawerModal } from './components/theme/ThemeDrawerModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BrandingProvider, useBranding } from './context/BrandingContext';
import { I18nProvider, useI18n } from './context/I18nContext';
import { ThemeProvider } from './context/ThemeContext';
import { canAccessModule, getModulesForRole } from './utils/rbac';

const AuthenticatedWorkspace: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();
  const [activeModuleId, setActiveModuleId] = useState<string>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [preselectedPatientId, setPreselectedPatientId] = useState<string | null>(null);
  const [preselectedDoctorId, setPreselectedDoctorId] = useState<string | null>(null);
  const [yourSoulMessages, setYourSoulMessages] = useState<YourSoulUiMessage[]>([]);

  const accessibleModules = useMemo(
    () => getModulesForRole(profile?.role),
    [profile?.role],
  );

  useEffect(() => {
    setYourSoulMessages([]);
  }, [profile?.uid]);

  useEffect(() => {
    if (
      activeModuleId !== 'your_soul' &&
      !canAccessModule(profile?.role, activeModuleId)
    ) {
      setActiveModuleId('dashboard');
    }
  }, [activeModuleId, profile?.role]);

  const handleSelectModule = (moduleId: string) => {
    if (moduleId !== 'appointments') {
      setPreselectedPatientId(null);
      setPreselectedDoctorId(null);
    }
    setActiveModuleId(moduleId);
  };

  const handleAddYourSoulMessages = (newMsgs: YourSoulUiMessage[]) => {
    setYourSoulMessages((prev) => [...prev, ...newMsgs]);
  };

  const handleClearYourSoulChat = () => {
    setYourSoulMessages([]);
  };

  const activeModule = useMemo(() => {
    if (activeModuleId === 'your_soul') {
      return {
        id: 'your_soul',
        label: dict.aiAssistant.assistantName,
        group: 'Core Workspace' as const,
        description: dict.aiAssistant.subtitle,
        allowedRoles: [],
        implementedInPhase1: true,
      };
    }
    return (
      accessibleModules.find((m) => m.id === activeModuleId) ??
      accessibleModules[0] ?? {
        id: 'dashboard',
        label: 'Dashboard',
        group: 'Core Workspace',
        description: '',
        allowedRoles: [],
        implementedInPhase1: true,
      }
    );
  }, [accessibleModules, activeModuleId, dict.aiAssistant]);

  return (
    <div
      className="soft-3d-workspace relative min-h-screen w-full flex overflow-x-clip transition-colors"
      style={{ backgroundColor: 'var(--theme-bg)' }}
    >
      {/* Subtle hospital banner / ambient pastel layer visible softly behind frosted glass panels */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        {branding.bannerDataUrl ? (
          <img
            src={branding.bannerDataUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-[0.12] dark:opacity-[0.10] scale-105 blur-[1px]"
          />
        ) : (
          <div
            className="h-full w-full opacity-55 dark:opacity-35"
            style={{
              background:
                'radial-gradient(circle at 15% 15%, rgba(56, 189, 248, 0.20), transparent 45%), radial-gradient(circle at 85% 12%, rgba(167, 139, 250, 0.18), transparent 42%), radial-gradient(circle at 75% 85%, rgba(52, 211, 153, 0.15), transparent 45%)',
            }}
          />
        )}
      </div>

      <Sidebar
        modules={accessibleModules}
        activeModuleId={activeModule.id}
        userRole={profile!.role}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onSelectModule={handleSelectModule}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        <TopBar
          activeModule={activeModule}
          accessibleModules={accessibleModules}
          onNavigateModule={handleSelectModule}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenThemeDrawer={() => setThemeDrawerOpen(true)}
          onOpenChangePassword={() => setChangePasswordOpen(true)}
        />

        <main className="flex-1 w-full min-w-0 p-3 sm:p-4 lg:p-5">
          <div key={activeModule.id} className="w-full min-w-0 page-transition-enter">
            {activeModule.id === 'dashboard' ? (
            <DashboardView
              accessibleModules={accessibleModules}
              onNavigateModule={handleSelectModule}
            />
          ) : activeModule.id === 'patients' ? (
            <PatientsView
              onBookAppointmentForPatient={(patientId) => {
                setPreselectedPatientId(patientId);
                setPreselectedDoctorId(null);
                setActiveModuleId('appointments');
              }}
            />
          ) : activeModule.id === 'doctors' ? (
            <DoctorsView
              onBookWithDoctor={(doctorId) => {
                setPreselectedDoctorId(doctorId);
                setPreselectedPatientId(null);
                setActiveModuleId('appointments');
              }}
            />
          ) : activeModule.id === 'appointments' ? (
            <AppointmentsView
              preselectedPatientId={preselectedPatientId}
              preselectedDoctorId={preselectedDoctorId}
              onClearPreselection={() => {
                setPreselectedPatientId(null);
                setPreselectedDoctorId(null);
              }}
            />
          ) : activeModule.id === 'ipd' ? (
            <AdmissionsDischargeView />
          ) : activeModule.id === 'beds' ? (
            <WardsAndBedsView />
          ) : activeModule.id === 'emergency' ? (
            <EmergencyView />
          ) : activeModule.id === 'ot' ? (
            <OperationTheatreView />
          ) : activeModule.id === 'pharmacy' ? (
            <PharmacyView />
          ) : activeModule.id === 'inventory' ? (
            <InventoryView />
          ) : activeModule.id === 'laboratory' ? (
            <LaboratoryView />
          ) : activeModule.id === 'radiology' ? (
            <RadiologyView />
          ) : activeModule.id === 'blood_bank' ? (
            <BloodBankView />
          ) : activeModule.id === 'billing' ? (
            <BillingView />
          ) : activeModule.id === 'insurance' ? (
            <InsuranceTpaView />
          ) : activeModule.id === 'payroll' ? (
            <StaffHrView />
          ) : activeModule.id === 'ambulance' ? (
            <AmbulanceView />
          ) : activeModule.id === 'reports' ? (
            <ReportsView />
          ) : activeModule.id === 'admin_settings' && profile?.role === 'Admin' ? (
            <AdminSettingsView />
          ) : activeModule.id === 'your_soul' ? (
            <YourSoulView
              messages={yourSoulMessages}
              onAddMessages={handleAddYourSoulMessages}
              onClearChat={handleClearYourSoulChat}
            />
          ) : (
            <ComingSoonModuleView
              module={activeModule}
              onNavigateModule={handleSelectModule}
              onReturnToDashboard={() => setActiveModuleId('dashboard')}
            />
          )}
          </div>
        </main>
      </div>

      {activeModule.id !== 'your_soul' && (
        <YourSoulFloatingWidget
          messages={yourSoulMessages}
          onAddMessages={handleAddYourSoulMessages}
          onClearChat={handleClearYourSoulChat}
          onExpandFullScreen={() => handleSelectModule('your_soul')}
        />
      )}

      <ThemeDrawerModal
        open={themeDrawerOpen}
        onClose={() => setThemeDrawerOpen(false)}
      />
      <ChangeOwnPasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />
    </div>
  );
};

const AppRouter: React.FC = () => {
  const { status, profile, setupError, recheckSetup } = useAuth();
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [showAdminSetup, setShowAdminSetup] = useState(false);

  useEffect(() => {
    if (status === 'authenticated') {
      setShowLoginScreen(false);
      setShowAdminSetup(false);
    }
  }, [status]);

  return (
    <ThemeProvider
      activeUserId={profile?.uid ?? null}
      activeUsername={profile?.username ?? null}
      initialThemePreference={profile?.themePreference}
    >
      <BrandingProvider isAuthenticatedStaff={status === 'authenticated'}>
        <I18nProvider
          activeUserId={profile?.uid ?? null}
          initialUserLanguage={profile?.language}
        >
          {status === 'loading' && (
            <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] dark:bg-slate-950 p-6">
              <div className="flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                <Loader2 className="w-5 h-5 animate-spin text-[#0B4A8B]" />
                <span>Connecting to hospital workspace...</span>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] dark:bg-slate-950 p-6">
              <div className="w-full max-w-md rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 p-6 shadow-sm">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Unable to verify system state
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {setupError ?? 'Check your Firestore rules and network connectivity.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void recheckSetup()}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0B4A8B] px-4 py-2 text-sm font-medium text-white"
                >
                  <RotateCcw className="w-4 h-4" />
                  Retry Connection
                </button>
              </div>
            </div>
          )}

          {status === 'needs_admin_setup' && <SetupAdminScreen />}

          {status === 'unauthenticated' &&
            (showAdminSetup ? (
              <SetupAdminScreen onBackToLogin={() => setShowAdminSetup(false)} />
            ) : showLoginScreen ? (
              <LoginScreen
                onBackToHome={() => setShowLoginScreen(false)}
                onOpenAdminSetup={() => setShowAdminSetup(true)}
              />
            ) : (
              <PublicHomePage onOpenLogin={() => setShowLoginScreen(true)} />
            ))}

          {status === 'must_change_password' && <ForcePasswordChangeScreen />}
          {status === 'authenticated' && profile && <AuthenticatedWorkspace />}

          <OfflineIndicator />
        </I18nProvider>
      </BrandingProvider>
    </ThemeProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
