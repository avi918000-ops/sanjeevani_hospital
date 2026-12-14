import React, { useEffect, useId, useState } from 'react';
import { Lock } from 'lucide-react';
import {
  buildSmoothSvgCurvePath,
  type DailyTrendPoint,
  type DepartmentPatientItem,
  type DonutSegment,
} from '../../utils/dashboardHelpers';
import { useCountUp } from '../../utils/useCountUp';

interface DonutChartProps {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
  emptyText?: string;
  restricted?: boolean;
  loading?: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const SvgDonutChart: React.FC<DonutChartProps> = ({
  segments,
  centerValue,
  centerLabel,
  emptyText = 'No data yet',
  restricted = false,
  loading = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const [revealed, setRevealed] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (prefersReducedMotion()) {
      setRevealed(true);
      return;
    }
    setRevealed(false);
    const raf = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(raf);
  }, [segments]);

  const numericMatch = centerValue.match(/^(\d+(?:\.\d+)?)(.*)$/);
  const parsedCenterNum = numericMatch ? Number(numericMatch[1]) : null;
  const centerSuffix = numericMatch ? numericMatch[2] : '';
  const animatedCenterNum = useCountUp(parsedCenterNum, 460);
  const displayCenterValue =
    parsedCenterNum !== null && animatedCenterNum !== null
      ? `${animatedCenterNum}${centerSuffix}`
      : centerValue;

  if (loading) {
    return (
      <div className="flex flex-col sm:flex-row items-center gap-6 py-4">
        <div className="w-36 h-36 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse shrink-0" />
        <div className="flex-1 space-y-2.5 w-full">
          <div className="h-4 w-3/4 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-2/3 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-1/2 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
      </div>
    );
  }

  if (restricted) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center">
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-2">
          <Lock className="w-5 h-5" />
        </div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Restricted for current role
        </p>
      </div>
    );
  }

  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 52;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  if (total === 0) {
    return (
      <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
        <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-hidden="true">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeWidth}
              className="text-slate-200 dark:text-slate-800"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-lg font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              0
            </span>
            <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
              {emptyText}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-2">
          {segments.map((seg) => (
            <div key={seg.id} className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span className={`w-2.5 h-2.5 rounded-full ${seg.dotClass}`} />
                {seg.label}
              </span>
              <span className="font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                0
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const activeSegments = segments.filter((s) => s.value > 0);
  const gapPx = activeSegments.length > 1 ? 4 : 0;
  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label={centerLabel}>
          <defs>
            {activeSegments.map((seg) => (
              <linearGradient
                key={`grad-${seg.id}`}
                id={`donut-${uid}-${seg.id}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor={seg.color} stopOpacity="0.82" />
                <stop offset="100%" stopColor={seg.color} stopOpacity="1" />
              </linearGradient>
            ))}
          </defs>
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-100 dark:text-slate-800"
          />
          {activeSegments.map((seg) => {
            const fraction = seg.value / total;
            const rawDashLength = fraction * circumference;
            const visibleDash = Math.max(4, rawDashLength - gapPx);
            const dashLength = revealed ? visibleDash : 0;
            const dashOffset = -(cumulativeOffset + gapPx / 2);
            cumulativeOffset += rawDashLength;
            return (
              <circle
                key={seg.id}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={`url(#donut-${uid}-${seg.id})`}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap={activeSegments.length > 1 ? 'round' : 'butt'}
                style={{
                  transition:
                    'stroke-dasharray 650ms cubic-bezier(0.16, 1, 0.3, 1), stroke-dashoffset 650ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <title>{`${seg.label}: ${seg.value}`}</title>
              </circle>
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
            {displayCenterValue}
          </span>
          <span className="mt-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div key={seg.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 truncate">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.dotClass}`} />
                <span className="truncate">{seg.label}</span>
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                {seg.value}{' '}
                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  ({pct}%)
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface HorizontalDepartmentBarsProps {
  items: DepartmentPatientItem[];
  restricted?: boolean;
  loading?: boolean;
}

const BAR_GRADIENTS = [
  'from-sky-400 via-blue-500 to-blue-600',
  'from-violet-400 via-purple-500 to-indigo-600',
  'from-emerald-400 via-teal-500 to-emerald-600',
  'from-pink-400 via-rose-500 to-fuchsia-600',
  'from-amber-400 via-orange-500 to-orange-600',
  'from-cyan-400 via-sky-500 to-blue-500',
  'from-indigo-400 via-violet-500 to-purple-600',
];

export const HorizontalDepartmentBars: React.FC<HorizontalDepartmentBarsProps> = ({
  items,
  restricted = false,
  loading = false,
}) => {
  if (loading) {
    return (
      <div className="space-y-3 py-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-1.5">
            <div className="h-3 w-1/3 rounded-md bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="h-3 w-full rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  if (restricted) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center">
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-2">
          <Lock className="w-5 h-5" />
        </div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Restricted for current role
        </p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center">
        <p className="text-lg font-bold text-slate-400 dark:text-slate-500 tabular-nums">0</p>
        <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
          No data yet
        </p>
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((i) => i.count));

  return (
    <div className="space-y-3">
      {items.map((item, idx) => {
        const widthPct = Math.max(8, Math.round((item.count / maxVal) * 100));
        const gradient = BAR_GRADIENTS[idx % BAR_GRADIENTS.length];
        return (
          <div key={item.department} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                {item.department}
              </span>
              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                {item.count}
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-slate-100/95 dark:bg-slate-800/90 shadow-inner overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${gradient} chart-bar-animate transition-all duration-500`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface PatientTrendAreaChartProps {
  points: DailyTrendPoint[];
  totalInWindow: number;
  loading?: boolean;
}

export const PatientTrendAreaChart: React.FC<PatientTrendAreaChartProps> = ({
  points,
  totalInWindow,
  loading = false,
}) => {
  const uid = useId().replace(/:/g, '');

  if (loading) {
    return <div className="h-48 w-full rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />;
  }

  const width = 520;
  const height = 180;
  const padX = 28;
  const padTop = 18;
  const padBottom = 32;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const maxCount = Math.max(4, ...points.map((p) => p.count));
  const stepX = points.length > 1 ? plotW / (points.length - 1) : plotW;

  const coords = points.map((p, idx) => {
    const x = padX + idx * stepX;
    const y = baselineY - (p.count / maxCount) * plotH;
    return { ...p, x, y };
  });

  const linePath = buildSmoothSvgCurvePath(coords, baselineY);
  const areaPath =
    coords.length > 0 && linePath
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : '';

  const gradAreaId = `patientTrendArea-${uid}`;
  const gradStrokeId = `patientTrendStroke-${uid}`;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48 overflow-visible"
        role="img"
        aria-label="Patient registrations over the last 7 days"
      >
        <defs>
          <linearGradient id={gradAreaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.36" />
            <stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={gradStrokeId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0EA5E9" />
            <stop offset="50%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padTop + plotH * (1 - ratio);
          const tickVal = Math.round(maxCount * ratio);
          return (
            <g key={idx}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                strokeDasharray="3 3"
                className="text-slate-200 dark:text-slate-800"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] tabular-nums"
              >
                {tickVal}
              </text>
            </g>
          );
        })}

        {areaPath && (
          <path
            d={areaPath}
            fill={`url(#${gradAreaId})`}
            className="chart-area-animate"
          />
        )}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={`url(#${gradStrokeId})`}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="chart-curve-animate"
          />
        )}

        {coords.map((pt) => (
          <g key={pt.isoDate}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r="4.5"
              fill="#ffffff"
              stroke="#2563EB"
              strokeWidth="2.5"
            >
              <title>{`${pt.fullLabel}: ${pt.count} patient(s)`}</title>
            </circle>
            <text
              x={pt.x}
              y={height - 8}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium tabular-nums"
            >
              {pt.shortLabel}
            </text>
          </g>
        ))}
      </svg>

      {totalInWindow === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-5">
          <span className="rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 shadow-xs">
            0 registrations in last 7 days · No data yet
          </span>
        </div>
      )}
    </div>
  );
};
