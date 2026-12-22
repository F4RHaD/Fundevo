import React from 'react';
import { Check, Info, RotateCcw } from 'lucide-react';
import { formatNumber, toPersianDigits } from '../domain/currency';
import {
  DEFAULT_TRADING_VALUE_CATEGORIES,
  TRADING_VALUE_CATEGORIES,
  TRADING_VALUE_CATEGORY_KEYS,
  formatCompactVolumeFa,
  type TradingValueCategoryKey,
  type TradingValueRangeSummary,
} from '../domain/tradingValueCategories';

const STORAGE_KEY = 'fundevo.tradingValueCategories.v2';

export function loadStoredTradingValueCategories(): TradingValueCategoryKey[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...DEFAULT_TRADING_VALUE_CATEGORIES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_TRADING_VALUE_CATEGORIES];
    const validSet = new Set<string>(TRADING_VALUE_CATEGORY_KEYS);
    const cleaned = parsed.filter(
      (k): k is TradingValueCategoryKey => typeof k === 'string' && validSet.has(k)
    );
    return TRADING_VALUE_CATEGORY_KEYS.filter((k) => cleaned.includes(k));
  } catch {
    return [...DEFAULT_TRADING_VALUE_CATEGORIES];
  }
}

export function saveStoredTradingValueCategories(categories: TradingValueCategoryKey[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(categories));
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

interface TradingValueCategoryPanelProps {
  selectedCategories: TradingValueCategoryKey[];
  onChangeCategories: (next: TradingValueCategoryKey[]) => void;
  summary: TradingValueRangeSummary | null;
  isDaily: boolean;
  loading?: boolean;
  error?: string | null;
  tradingDaysCount?: number;
  updatedAt?: string | null;
}

export const TradingValueCategoryPanel: React.FC<TradingValueCategoryPanelProps> = ({
  selectedCategories,
  onChangeCategories,
  summary,
  isDaily,
  loading = false,
  error = null,
  tradingDaysCount,
}) => {
  const selectedSet = new Set(selectedCategories);
  const isDefaultSelection =
    selectedCategories.length === DEFAULT_TRADING_VALUE_CATEGORIES.length &&
    DEFAULT_TRADING_VALUE_CATEGORIES.every((k) => selectedSet.has(k));
  const isAllSelected = selectedCategories.length === TRADING_VALUE_CATEGORY_KEYS.length;

  const toggleCategory = (key: TradingValueCategoryKey) => {
    const next = new Set(selectedCategories);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChangeCategories(TRADING_VALUE_CATEGORY_KEYS.filter((k) => next.has(k)));
  };

  return (
    <div
      dir="rtl"
      className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3 dark:border-slate-800 dark:bg-slate-950/45"
    >
      {/* Compact KPI summary strip for currently checked categories */}
      {summary && (
        <div className="mb-3 grid grid-cols-2 gap-2 border-b border-slate-200/70 pb-3 sm:grid-cols-4 dark:border-slate-800/80">
          <div className="rounded-lg bg-white/80 px-2.5 py-1.5 dark:bg-slate-900/70">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {isDaily ? 'میانگین ارزش روز' : 'میانگین روزانه بازه'}
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-teal-700 dark:text-teal-400">
              {summary.activeDaysCount > 0
                ? `${formatNumber(summary.avgDailyValHemmat, 2)} همت`
                : '۰ همت'}
            </div>
          </div>

          <div className="rounded-lg bg-white/80 px-2.5 py-1.5 dark:bg-slate-900/70">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">جمع کل بازه</div>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
              {summary.totalValHemmat > 0
                ? `${formatNumber(summary.totalValHemmat, summary.totalValHemmat >= 1000 ? 0 : 1)} همت`
                : '۰ همت'}
            </div>
          </div>

          <div className="rounded-lg bg-white/80 px-2.5 py-1.5 dark:bg-slate-900/70">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              میانگین حجم روزانه
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
              {summary.avgDailyVolume > 0
                ? `${formatCompactVolumeFa(summary.avgDailyVolume)} برگه`
                : '۰'}
            </div>
          </div>

          <div className="rounded-lg bg-white/80 px-2.5 py-1.5 dark:bg-slate-900/70">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              روزهای فعال / اوج بازه
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 font-mono-num text-xs font-bold text-slate-800 dark:text-slate-200">
              <span>{formatNumber(summary.activeDaysCount, 0)} روز</span>
              {summary.peakHemmat > 0 && summary.peakLabelFa && (
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  (اوج: {formatNumber(summary.peakHemmat, 1)} در {summary.peakLabelFa})
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Header + quick actions */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          <span>دسته‌های محاسباتی ارزش معاملات</span>
          <span className="font-normal text-slate-500 dark:text-slate-400">
            ({toPersianDigits(selectedCategories.length)} از{' '}
            {toPersianDigits(TRADING_VALUE_CATEGORY_KEYS.length)} فعال
            {tradingDaysCount
              ? ` · ذخیره محلی ${formatNumber(tradingDaysCount, 0)} روز`
              : ''}
            {' · اعداد هر دسته: میانگین روزانه (همت)'})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            disabled={isDefaultSelection}
            onClick={() => onChangeCategories([...DEFAULT_TRADING_VALUE_CATEGORIES])}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
              isDefaultSelection
                ? 'cursor-default text-slate-400 dark:text-slate-600'
                : 'text-teal-700 hover:bg-teal-100/70 dark:text-teal-400 dark:hover:bg-teal-950/60'
            }`}
          >
            <RotateCcw className="h-3 w-3" />
            <span>پیش‌فرض</span>
          </button>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <button
            type="button"
            disabled={isAllSelected}
            onClick={() => onChangeCategories([...TRADING_VALUE_CATEGORY_KEYS])}
            className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
              isAllSelected
                ? 'cursor-default text-slate-400 dark:text-slate-600'
                : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            انتخاب همه
          </button>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <button
            type="button"
            disabled={selectedCategories.length === 0}
            onClick={() => onChangeCategories([])}
            className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
              selectedCategories.length === 0
                ? 'cursor-default text-slate-400 dark:text-slate-600'
                : 'text-rose-700 hover:bg-rose-100/70 dark:text-rose-400 dark:hover:bg-rose-950/60'
            }`}
          >
            پاک کردن
          </button>
        </div>
      </div>

      {loading && (
        <div className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
          در حال بارگذاری تاریخچه ۱۰ ساله ارزش معاملات...
        </div>
      )}

      {error && (
        <div className="mb-2 rounded-lg border border-rose-300/70 bg-rose-50/80 px-2.5 py-1.5 text-[11px] text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* 12 primary mutually-exclusive category checkboxes in a symmetric 4×3 grid */}
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {TRADING_VALUE_CATEGORIES.filter((c) => c.key !== 'un').map((cat) => {
          const checked = selectedSet.has(cat.key);
          const avgHemmat = summary?.categoryAvgDailyHemmat[cat.key] ?? 0;
          return (
            <label
              key={cat.key}
              title={cat.noteFa ? `${cat.shortDescFa} — ${cat.noteFa}` : cat.shortDescFa}
              className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors select-none ${
                checked
                  ? 'border-teal-500/50 bg-white text-slate-900 shadow-xs dark:border-teal-600/60 dark:bg-slate-900 dark:text-slate-100'
                  : 'border-slate-200/70 bg-transparent text-slate-600 hover:border-slate-300 hover:bg-white/60 dark:border-slate-800 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-900/40'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCategory(cat.key)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                    checked
                      ? 'border-transparent text-white'
                      : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'
                  }`}
                  style={checked ? { backgroundColor: cat.color } : undefined}
                >
                  {checked && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: cat.color, opacity: checked ? 1 : 0.45 }}
                />
                <span className="truncate font-medium">{cat.labelFa}</span>
              </span>

              <span className="shrink-0 font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                {avgHemmat > 0
                  ? `${formatNumber(avgHemmat, avgHemmat >= 100 ? 0 : avgHemmat >= 10 ? 1 : 2)}`
                  : '۰'}
              </span>
            </label>
          );
        })}
      </div>

      {/* Subtle full-width residual bucket (`un`) to keep the 12 main cards symmetric */}
      {(() => {
        const unCat = TRADING_VALUE_CATEGORIES.find((c) => c.key === 'un');
        if (!unCat) return null;
        const checked = selectedSet.has('un');
        const avgHemmat = summary?.categoryAvgDailyHemmat.un ?? 0;
        return (
          <label
            title={unCat.shortDescFa}
            className={`mt-1.5 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed px-2.5 py-1 text-[10px] transition-colors select-none ${
              checked
                ? 'border-slate-400 bg-white text-slate-900 dark:border-slate-500 dark:bg-slate-900 dark:text-slate-100'
                : 'border-slate-200/80 text-slate-500 hover:border-slate-300 hover:bg-white/50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-900/40'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleCategory('un')}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition-colors ${
                  checked
                    ? 'border-transparent text-white'
                    : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'
                }`}
                style={checked ? { backgroundColor: unCat.color } : undefined}
              >
                {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
              </span>
              <span className="font-medium">{unCat.labelFa}</span>
              <span className="hidden truncate text-slate-400 sm:inline dark:text-slate-500">
                — {unCat.shortDescFa}
              </span>
            </span>
            <span className="shrink-0 font-mono-num text-[10px]">
              {avgHemmat > 0 ? formatNumber(avgHemmat, 2) : '۰'}
            </span>
          </label>
        );
      })()}

      {/* Concise methodology footnote when debt bonds or none selected */}
      {selectedSet.has('db') && (
        <div className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-amber-800 dark:text-amber-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            اوراق بدهی شامل معاملات عمده دولتی و توافق بازخرید (ریپو) است که در برخی ماه‌ها حجم بسیار بالایی دارد و مقیاس محور عمودی نمودار را افزایش می‌دهد.
          </span>
        </div>
      )}
    </div>
  );
};
