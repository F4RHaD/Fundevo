import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatJalaliDateTime } from '../domain/jalali';
import { isDataStale } from '../domain/widgets';

interface DataFreshnessBadgeProps {
  observedAt?: string | null;
  label?: string;
  source?: string;
  staleHours?: number;
  className?: string;
}

export const DataFreshnessBadge: React.FC<DataFreshnessBadgeProps> = ({
  observedAt,
  label = 'تاریخ بروزرسانی داده',
  source,
  staleHours,
  className = '',
}) => {
  const { data } = useApp();
  const [open, setOpen] = useState(false);

  const thresholdHours = staleHours ?? data?.settings.staleDataWarningHours ?? 24;
  const stale = isDataStale(observedAt, thresholdHours);

  if (!stale) return null;

  const jalaliText = observedAt ? formatJalaliDateTime(observedAt) : 'ثبت‌نشده / نامشخص';

  return (
    <span
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
        aria-label={`هشدار قدیمی‌بودن داده (${label}): ${jalaliText}`}
        className="inline-flex items-center gap-1 rounded-md border border-amber-300/70 bg-amber-50/85 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/70 dark:hover:text-amber-100"
      >
        <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>داده قدیمی</span>
      </button>

      {open && (
        <div
          role="tooltip"
          dir="rtl"
          className="glass-popover absolute right-0 top-full z-50 mt-1.5 w-60 rounded-xl p-2.5 text-right text-[11px] leading-5 text-slate-700 dark:text-slate-200"
        >
          <div className="font-bold text-amber-700 dark:text-amber-400">
            هشدار قدیمی‌بودن {label}
          </div>
          <div className="mt-1">
            آخرین زمان مشاهده:{' '}
            <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
              {jalaliText}
            </span>
          </div>
          {source && (
            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
              منبع: {source}
            </div>
          )}
        </div>
      )}
    </span>
  );
};
