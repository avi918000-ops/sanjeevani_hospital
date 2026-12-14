import React, { useMemo } from 'react';
import {
  BrainCircuit,
  Download,
  Printer,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { getAiAssistantPermissions } from '../../utils/aiAssistantHelpers';
import { formatDateTimeDDMMYYYY } from '../../utils/formatters';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';
import { YourSoulChat, type YourSoulUiMessage } from './YourSoulChat';

interface YourSoulViewProps {
  messages: YourSoulUiMessage[];
  onAddMessages: (newMessages: YourSoulUiMessage[]) => void;
  onClearChat: () => void;
}

export const YourSoulView: React.FC<YourSoulViewProps> = ({
  messages,
  onAddMessages,
  onClearChat,
}) => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict, languageMeta } = useI18n();

  const perms = useMemo(
    () => getAiAssistantPermissions(profile?.role),
    [profile?.role],
  );

  const exportTranscript = () => {
    if (messages.length === 0) return;
    const header = [
      `${branding.hospitalName} (${branding.appName})`,
      `${dict.aiAssistant.assistantName} — Conversation Transcript`,
      `Staff: ${profile?.fullName ?? 'Unknown'} (${profile?.role ?? 'Staff'})`,
      `Language: ${languageMeta.englishName} (${languageMeta.nativeName})`,
      `Exported: ${formatDateTimeDDMMYYYY(new Date().toISOString())}`,
      '------------------------------------------------------------',
      '',
    ].join('\n');

    const body = messages
      .map(
        (m) =>
          `[${formatDateTimeDDMMYYYY(m.timestampIso)}] ${
            m.role === 'user' ? profile?.fullName || 'User' : dict.aiAssistant.assistantName
          }:\n${m.text}\n`,
      )
      .join('\n');

    const footer = `\n------------------------------------------------------------\n${dict.aiAssistant.disclaimer}\n${dict.aiAssistant.medicalGuardrailNote}\n`;

    const blob = new Blob([header + body + footer], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `your-soul-transcript-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'session',
      title: dict.aiAssistant.assistantName,
      actions: [
        {
          id: 'new-chat',
          label: dict.aiAssistant.clearChat,
          icon: RotateCcw,
          onClick: onClearChat,
          disabled: messages.length === 0,
        },
      ],
    },
    {
      id: 'export',
      title: dict.ribbon.groupTools,
      actions: [
        {
          id: 'print-chat',
          label: dict.common.print,
          icon: Printer,
          onClick: () => window.print(),
          disabled: messages.length === 0,
        },
        {
          id: 'export-txt',
          label: dict.common.export,
          icon: Download,
          onClick: exportTranscript,
          disabled: messages.length === 0,
          tone: 'primary',
        },
      ],
    },
  ];

  const allowedScopeLabels = [
    perms.appointmentsScope !== 'none'
      ? `Appointments (${perms.appointmentsScope})`
      : null,
    perms.canViewRevenue ? 'Billing & Revenue' : null,
    perms.canViewPharmacyAlerts ? 'Pharmacy Alerts' : null,
    perms.canViewInventory ? 'Inventory Analysis' : null,
    perms.canViewReportSummaries ? 'MIS Summaries' : null,
    perms.canSearchPatients ? 'Patient Search (Audited)' : null,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <BrainCircuit className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              {dict.aiAssistant.assistantName} &middot; {branding.hospitalName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {dict.aiAssistant.subtitle}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400 shrink-0" />
          <span>
            {profile?.role}:{' '}
            {allowedScopeLabels.length > 0
              ? allowedScopeLabels.join(' · ')
              : 'General Operations Only'}
          </span>
        </div>
      </div>

      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <YourSoulChat
        mode="fullscreen"
        messages={messages}
        onAddMessages={onAddMessages}
        onClearChat={onClearChat}
      />
    </div>
  );
};
