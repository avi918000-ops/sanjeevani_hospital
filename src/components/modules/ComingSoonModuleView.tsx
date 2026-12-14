import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  LayoutDashboard,
  Printer,
} from 'lucide-react';
import { HOSPITAL_MODULES } from '../../config/modules';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../context/I18nContext';
import type { HospitalModule } from '../../types/hospital';
import { canAccessModule } from '../../utils/rbac';
import { getModuleIcon } from '../layout/ModuleIcons';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

interface ComingSoonModuleViewProps {
  module: HospitalModule;
  onNavigateModule: (moduleId: string) => void;
  onReturnToDashboard: () => void;
}

const HUB_TARGETS: Record<string, string[]> = {
  opd: ['appointments', 'patients', 'doctors', 'laboratory', 'pharmacy'],
  nursing: ['ipd', 'beds', 'emergency', 'blood_bank'],
  accounting: ['billing', 'insurance', 'reports', 'payroll'],
};

export const ComingSoonModuleView: React.FC<ComingSoonModuleViewProps> = ({
  module,
  onNavigateModule,
  onReturnToDashboard,
}) => {
  const { profile } = useAuth();
  const { dict } = useI18n();
  const Icon = getModuleIcon(module.id);

  const moduleTitle =
    dict.modules[module.id as keyof typeof dict.modules] ?? module.label;
  const moduleGroupTitle =
    dict.moduleGroups[module.group as keyof typeof dict.moduleGroups] ??
    module.group;

  const targetIds = HUB_TARGETS[module.id] ?? ['dashboard'];
  const accessibleTargets = targetIds
    .map((id) => HOSPITAL_MODULES.find((m) => m.id === id))
    .filter(
      (mod): mod is HospitalModule =>
        Boolean(mod) && canAccessModule(profile?.role, mod!.id),
    );

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'workspace',
      title: dict.ribbon.groupClipboard,
      actions: [
        {
          id: 'dashboard',
          label: dict.modules.dashboard,
          icon: LayoutDashboard,
          onClick: onReturnToDashboard,
        },
        ...accessibleTargets.slice(0, 3).map((target) => ({
          id: `open-${target.id}`,
          label: dict.modules[target.id as keyof typeof dict.modules] ?? target.label,
          icon: getModuleIcon(target.id),
          onClick: () => onNavigateModule(target.id),
        })),
      ],
    },
    {
      id: 'tools',
      title: dict.ribbon.groupTools,
      actions: [
        {
          id: 'print',
          label: dict.ribbon.print,
          icon: Printer,
          onClick: () => window.print(),
        },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="max-w-4xl mx-auto py-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
          <div className="flex items-start gap-4">
            <div
              className="h-12 w-12 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <Icon className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{moduleGroupTitle}</span>
                <span aria-hidden="true">&middot;</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <Compass className="w-3.5 h-3.5" />
                  Workflow Hub
                </span>
              </div>
              <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                {moduleTitle}
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {module.description} Launch an integrated clinical or financial workspace below to record and manage live hospital transactions.
              </p>
            </div>
          </div>

          {accessibleTargets.length > 0 && (
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {accessibleTargets.map((target) => {
                const TargetIcon = getModuleIcon(target.id);
                const targetTitle =
                  dict.modules[target.id as keyof typeof dict.modules] ?? target.label;
                return (
                  <button
                    key={target.id}
                    type="button"
                    data-testid={`hub-launch-${target.id}`}
                    onClick={() => onNavigateModule(target.id)}
                    className="text-start rounded-xl border border-slate-200 dark:border-slate-800 p-4 hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-xs transition flex items-start gap-3"
                  >
                    <div className="p-2 rounded-lg bg-blue-50 dark:bg-slate-800 text-[#0B4A8B] dark:text-blue-300 shrink-0">
                      <TargetIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {targetTitle}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {target.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {dict.comingSoon.authorizedRoles}:{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {module.allowedRoles.join(' · ')}
              </span>
            </div>

            <button
              type="button"
              onClick={onReturnToDashboard}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {dict.comingSoon.returnToDashboard}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
