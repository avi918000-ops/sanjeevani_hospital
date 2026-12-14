import React from 'react';
import { useI18n } from '../../context/I18nContext';
import type { StaffRole } from '../../types/hospital';

export interface RibbonAction {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  allowedRoles?: StaffRole[];
  hideWhenUnauthorized?: boolean;
  disabled?: boolean;
  active?: boolean;
  tone?: 'default' | 'primary' | 'danger';
  title?: string;
}

export interface RibbonGroup {
  id: string;
  title: string;
  actions: RibbonAction[];
}

interface RibbonToolbarProps {
  userRole: StaffRole | undefined | null;
  groups: RibbonGroup[];
  className?: string;
}

export const RibbonToolbar: React.FC<RibbonToolbarProps> = ({
  userRole,
  groups,
  className = '',
}) => {
  const { dict } = useI18n();

  const visibleGroups = groups
    .map((group) => {
      const filteredActions = group.actions.filter((action) => {
        const isAuthorized =
          !action.allowedRoles ||
          (userRole ? action.allowedRoles.includes(userRole) : false);
        if (!isAuthorized && action.hideWhenUnauthorized) {
          return false;
        }
        return true;
      });
      return { ...group, actions: filteredActions };
    })
    .filter((g) => g.actions.length > 0);

  if (visibleGroups.length === 0) return null;

  return (
    <div
      role="toolbar"
      aria-label={dict.ribbon.groupClipboard}
      className={`rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2.5 card-3d overflow-x-auto ${className}`}
    >
      <div className="flex items-stretch gap-3 min-w-max sm:min-w-0 sm:flex-wrap">
        {visibleGroups.map((group, groupIdx) => (
          <div
            key={group.id}
            className={`flex flex-col justify-between gap-1 ${
              groupIdx > 0
                ? 'ps-3 border-s border-slate-200/80 dark:border-slate-800'
                : ''
            }`}
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              {group.actions.map((action) => {
                const Icon = action.icon;
                const isAuthorized =
                  !action.allowedRoles ||
                  (userRole ? action.allowedRoles.includes(userRole) : false);
                const isDisabled = Boolean(action.disabled || !isAuthorized);

                const toneClass =
                  action.tone === 'primary'
                    ? 'border-[#0B4A8B]/25 bg-[#0B4A8B] text-white hover:bg-[#093C72]'
                    : action.tone === 'danger'
                      ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60'
                      : action.active
                        ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 text-[#0B4A8B] dark:text-blue-300'
                        : 'border-slate-200/90 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800 hover:border-blue-300/80';

                return (
                  <button
                    key={action.id}
                    type="button"
                    disabled={isDisabled}
                    title={
                      !isAuthorized
                        ? `${action.label} (${dict.common.restricted})`
                        : action.title || action.label
                    }
                    onClick={action.onClick}
                    className={`inline-flex sm:flex-col items-center justify-center gap-1.5 sm:gap-1 rounded-xl border px-2.5 py-1.5 sm:min-w-[64px] text-[11px] font-semibold soft-btn select-none disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap ${toneClass}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="leading-none">{action.label}</span>
                  </button>
                );
              })}
            </div>
            <span className="hidden sm:block text-center text-[10px] font-medium text-slate-400 dark:text-slate-500 tracking-wide">
              {group.title}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
