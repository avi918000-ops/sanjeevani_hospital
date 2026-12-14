import React from 'react';
import { X } from 'lucide-react';
import { ThemeStudioPanel } from './ThemeStudioPanel';

export const ThemeDrawerModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Theme Preferences"
    >
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-[20px] border glass-panel p-6">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Personal Theme Preferences
          </h2>
          <button
            type="button"
            aria-label="Close theme dialog"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 soft-btn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <ThemeStudioPanel />
      </div>
    </div>
  );
};
