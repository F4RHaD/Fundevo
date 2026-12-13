import React, { useState } from 'react';
import { AlertOctagon, RefreshCw, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatJalaliDateTime } from '../domain/jalali';

interface SourceHealthBannerProps {
  showNonCritical?: boolean;
  className?: string;
}

export const SourceHealthBanner: React.FC<SourceHealthBannerProps> = ({
  showNonCritical = false,
  className = '',
}) => {
  const { data, syncMarketAdapters, setActiveSection } = useApp();
  const [retrying, setRetrying] = useState(false);

  const statuses = data?.sourceStatuses ?? [];
  const criticalErrors = statuses.filter((s) => s.critical && s.status === 'ERROR');
  const otherErrors = showNonCritical
    ? statuses.filter((s) => !s.critical && s.status === 'ERROR')
    : [];

  const visibleErrors = [...criticalErrors, ...otherErrors];
  if (visibleErrors.length === 0) return null;

  const isCritical = criticalErrors.length > 0;

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await syncMarketAdapters();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="alert"
      className={`rounded-2xl border px-4 py-3.5 text-xs shadow-sm backdrop-blur-md ${
        isCritical
          ? 'border-rose-300/80 bg-rose-50/85 text-rose-950 dark:border-rose-800/80 dark:bg-rose-950/45 dark:text-rose-100'
          : 'border-amber-300/80 bg-amber-50/85 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-100'
      } ${className}`}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {isCritical ? (
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <div className="space-y-1 min-w-0">
            <div className="font-bold">
              {isCritical
                ? 'هشدار اختلال دریافت داده از مراجع اصلی بورس (TSETMC / کدال) — بدون جایگزینی پنهان'
                : 'برخی منابع فرعی داده در همگام‌سازی اخیر با خطا مواجه شدند'}
            </div>
            <ul className="space-y-1">
              {visibleErrors.map((err) => (
                <li key={err.id} className="leading-5">
                  <span className="font-semibold">{err.labelFa}: </span>
                  <span>{err.errorMessage || 'خطای نامشخص در ارتباط با سرور مرجع'}</span>
                  {err.lastSuccessAt && (
                    <span className="mr-1.5 text-[11px] opacity-80">
                      (آخرین دریافت موفق: {formatJalaliDateTime(err.lastSuccessAt)})
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-800 disabled:opacity-60 dark:bg-rose-600 dark:hover:bg-rose-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
            <span>{retrying ? 'در حال تلاش...' : 'تلاش مجدد'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('settings')}
            className="rounded-xl border border-rose-300/80 bg-white/80 px-3 py-1.5 text-xs font-semibold text-rose-800 transition-colors hover:bg-white dark:border-rose-700/70 dark:bg-slate-900/75 dark:text-rose-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            تنظیمات پراکسی و ارتباط
          </button>
        </div>
      </div>
    </div>
  );
};
