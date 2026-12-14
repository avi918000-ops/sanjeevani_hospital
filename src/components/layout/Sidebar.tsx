import React from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import type { HospitalModule, ModuleGroup, StaffRole } from '../../types/hospital';
import { HospitalLogo } from './HospitalLogo';
import { getModuleIcon } from './ModuleIcons';

interface SidebarProps {
  modules: HospitalModule[];
  activeModuleId: string;
  userRole: StaffRole;
  collapsed: boolean;
  mobileOpen: boolean;
  onSelectModule: (moduleId: string) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

const GROUP_ORDER: ModuleGroup[] = [
  'Core Workspace',
  'Clinical & Inpatient',
  'Diagnostics & Pharmacy',
  'Finance & Administration',
];

export const Sidebar: React.FC<SidebarProps> = ({
  modules,
  activeModuleId,
  userRole,
  collapsed,
  mobileOpen,
  onSelectModule,
  onToggleCollapse,
  onCloseMobile,
}) => {
  const { branding } = useBranding();
  const { dict } = useI18n();

  const getModuleLabel = (mod: HospitalModule) =>
    dict.modules[mod.id as keyof typeof dict.modules] ?? mod.label;

  const renderNavContent = (isMobileDrawer: boolean) => {
    const isCollapsed = isMobileDrawer ? false : collapsed;

    return (
      <div
        className="flex h-full flex-col select-none rounded-[20px] soft-sidebar-panel border overflow-hidden"
        style={{
          backgroundColor: 'var(--theme-sidebar)',
          color: 'var(--theme-sidebar-text)',
          borderColor: 'var(--theme-sidebar-border)',
        }}
      >
        <div
          className="flex items-center justify-between gap-2 px-4 py-4 border-b"
          style={{ borderColor: 'var(--theme-sidebar-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <HospitalLogo size="sm" />
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-tight leading-snug truncate">
                  {branding.appName}
                </p>
                <p
                  className="text-[11px] truncate"
                  style={{ color: 'var(--theme-sidebar-muted)' }}
                >
                  {userRole}
                </p>
              </div>
            )}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={onCloseMobile}
              className="p-1.5 rounded-xl sidebar-nav-item transition"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={onToggleCollapse}
              className="hidden lg:inline-flex p-1.5 rounded-xl sidebar-nav-item transition shrink-0"
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <nav
          aria-label="Hospital modules"
          className="flex-1 overflow-y-auto px-3 py-3.5 space-y-5"
        >
          {GROUP_ORDER.map((groupName) => {
            const groupModules = modules.filter((m) => m.group === groupName);
            if (groupModules.length === 0) return null;

            const translatedGroup =
              dict.moduleGroups[groupName as keyof typeof dict.moduleGroups] ?? groupName;

            return (
              <div key={groupName}>
                {!isCollapsed && (
                  <p
                    className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider opacity-75"
                    style={{ color: 'var(--theme-sidebar-muted)' }}
                  >
                    {translatedGroup}
                  </p>
                )}
                <ul className="space-y-1">
                  {groupModules.map((mod) => {
                    const Icon = getModuleIcon(mod.id);
                    const isActive = mod.id === activeModuleId;
                    const label = getModuleLabel(mod);
                    return (
                      <li key={mod.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectModule(mod.id);
                            if (isMobileDrawer) onCloseMobile();
                          }}
                          title={isCollapsed ? label : undefined}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full flex items-center gap-2.5 rounded-2xl px-3.5 py-2 text-start text-xs font-medium transition-all duration-150 ${
                            isActive
                              ? 'bg-gradient-to-r from-blue-600 to-blue-500 text-white font-semibold shadow-md shadow-blue-600/35 ring-1 ring-blue-300/40'
                              : 'opacity-85 hover:opacity-100 sidebar-nav-item'
                          } ${isCollapsed ? 'justify-center px-2' : ''}`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          {!isCollapsed && (
                            <span className="truncate flex-1">{label}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
      </div>
    );
  };

  return (
    <>
      {/* Desktop collapsible floating sidebar panel */}
      <aside
        data-testid="floating-sidebar"
        className={`relative z-20 hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[96px]' : 'w-[280px]'
        }`}
      >
        <div className="sticky top-0 h-screen p-3.5 pe-1.5">
          {renderNavContent(false)}
        </div>
      </aside>

      {/* Mobile floating slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden p-3">
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">
            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
