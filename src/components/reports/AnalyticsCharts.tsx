import React from 'react';
import type { ChartBucketItem } from '../../utils/phase6Helpers';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';

const CHART_PALETTE = [
  '#0B4A8B',
  '#0F766E',
  '#C9A227',
  '#2563EB',
  '#7C3AED',
  '#D97706',
  '#DC2626',
  '#475569',
];

interface VerticalBarChartProps {
  title: string;
  subtitle?: string;
  items: ChartBucketItem[];
  formatValue?: (val: number) => string;
  formatLabelAsDate?: boolean;
  emptyText?: string;
  barColor?: string;
}

export const VerticalBarChart: React.FC<VerticalBarChartProps> = ({
  title,
  subtitle,
  items,
  formatValue = (v) => String(v),
  formatLabelAsDate = false,
  emptyText = 'No records in selected date range.',
  barColor = '#0B4A8B',
}) => {
  const displayItems = items.slice(-14);
  const maxVal = Math.max(1, ...displayItems.map((i) => i.value));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>

      {displayItems.length === 0 || displayItems.every((i) => i.value === 0) ? (
        <div className="h-44 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="h-44 flex items-end gap-2 pt-5 pb-1 px-1 border-b border-slate-200 dark:border-slate-800">
            {displayItems.map((item) => {
              const heightPct = Math.max(4, Math.round((item.value / maxVal) * 100));
              const shortLabel = formatLabelAsDate
                ? formatIsoDateToDDMMYYYY(item.label).slice(0, 5)
                : item.label;
              return (
                <div
                  key={item.label}
                  className="flex-1 min-w-0 flex flex-col items-center justify-end h-full group"
                  title={`${formatLabelAsDate ? formatIsoDateToDDMMYYYY(item.label) : item.label}: ${formatValue(item.value)}`}
                >
                  <span className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300 mb-1 truncate max-w-full">
                    {item.value > 0 ? formatValue(item.value) : '0'}
                  </span>
                  <div
                    className="w-full max-w-[36px] rounded-t-md transition-all"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: barColor,
                    }}
                  />
                  <span className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-full text-center">
                    {shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface HorizontalBarChartProps {
  title: string;
  subtitle?: string;
  items: ChartBucketItem[];
  formatValue?: (val: number) => string;
  emptyText?: string;
}

export const HorizontalBarChart: React.FC<HorizontalBarChartProps> = ({
  title,
  subtitle,
  items,
  formatValue = (v) => String(v),
  emptyText = 'No breakdown data in selected range.',
}) => {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((acc, i) => acc + i.value, 0);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>

      {items.length === 0 || total === 0 ? (
        <div className="h-40 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const widthPct = item.value > 0 ? Math.max(3, Math.round((item.value / maxVal) * 100)) : 0;
            const sharePct = total > 0 ? Math.round((item.value / total) * 100) : 0;
            const color = CHART_PALETTE[idx % CHART_PALETTE.length];
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {item.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                    {formatValue(item.value)} ({sharePct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${widthPct}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface DonutChartProps {
  title: string;
  subtitle?: string;
  items: ChartBucketItem[];
  formatValue?: (val: number) => string;
  centerLabel?: string;
  emptyText?: string;
}

export const DonutBreakdownChart: React.FC<DonutChartProps> = ({
  title,
  subtitle,
  items,
  formatValue = (v) => String(v),
  centerLabel,
  emptyText = 'No distribution data available.',
}) => {
  const nonZero = items.filter((i) => i.value > 0);
  const total = nonZero.reduce((sum, i) => sum + i.value, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>

      {total === 0 ? (
        <div className="h-44 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-label={title}>
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="18"
                className="text-slate-100 dark:text-slate-800"
              />
              {nonZero.map((item, idx) => {
                const fraction = item.value / total;
                const dash = fraction * circumference;
                const offset = -cumulativeFraction * circumference;
                cumulativeFraction += fraction;
                const color = CHART_PALETTE[idx % CHART_PALETTE.length];
                return (
                  <circle
                    key={item.label}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth="18"
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={offset}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
              <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {centerLabel ?? formatValue(total)}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">Total</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {items.map((item, idx) => {
              const color = CHART_PALETTE[idx % CHART_PALETTE.length];
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              return (
                <div key={item.label} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-slate-700 dark:text-slate-200 truncate">
                      {item.label}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                    {formatValue(item.value)} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
