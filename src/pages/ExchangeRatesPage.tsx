import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, Download, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { SettingsSubNav } from '../components/SettingsSubNav';
import { WidgetCard } from '../components/WidgetCard';
import {
  displayAmountToRial,
  formatMoney,
  rialToDisplayAmount,
  toPersianDigits,
  unitLabelFa,
} from '../domain/currency';
import { formatJalaliDate, formatJalaliDateTime } from '../domain/jalali';
import type { ExchangeRateType } from '../domain/types';
import { exportMetadataHeader, exportRowsToCsv, exportRowsToExcel, moneyExportValue } from '../utils/exporters';

const RATE_TYPE_LABELS: Record<ExchangeRateType, string> = {
  FREE_MARKET_USD: 'دلار آزاد',
  CENTER_REMITTANCE_USD: 'حواله مرکز مبادله (ICE)',
  CENTER_CASH_USD: 'اسکناس مرکز مبادله (ICE)',
  CENTER_BUY_USD: 'نرخ خرید مرکز مبادله',
  CENTER_SELL_USD: 'نرخ فروش مرکز مبادله',
};

export const ExchangeRatesPage: React.FC = () => {
  const { data, addManualFx, syncFxAdapters } = useApp();
  const [rateType, setRateType] = useState<ExchangeRateType>('FREE_MARKET_USD');
  const [displayAmount, setDisplayAmount] = useState<string>('');
  const [sourceInput, setSourceInput] = useState<string>('ورود دستی تحلیلگر');
  const [notesInput, setNotesInput] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  if (!data) return null;
  const unit = data.settings.currencyUnit;
  const { latestRates, exchangeRates, fxAlerts } = data;

  const fxChartRows = useMemo(() => {
    const byDate = new Map<string, { date: string; jalali: string; freeUsd?: number; centerUsd?: number }>();
    const asc = [...exchangeRates].sort((a, b) => a.observedAt.localeCompare(b.observedAt));
    for (const r of asc) {
      const d = r.observedAt.slice(0, 10);
      const row = byDate.get(d) ?? { date: d, jalali: formatJalaliDate(d) };
      if (r.rateType === 'FREE_MARKET_USD') row.freeUsd = Number(rialToDisplayAmount(r.rateValueRial, unit).toFixed(0));
      if (r.rateType === 'CENTER_REMITTANCE_USD') row.centerUsd = Number(rialToDisplayAmount(r.rateValueRial, unit).toFixed(0));
      byDate.set(d, row);
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [exchangeRates, unit]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const num = Number(displayAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError(`لطفاً نرخ معتبر به ${unitLabelFa(unit)} وارد کنید`);
      return;
    }
    const rialVal = displayAmountToRial(num, unit);
    await addManualFx({
      rateType,
      rateValueRial: rialVal,
      observedAt: new Date().toISOString(),
      source: sourceInput,
      notes: notesInput,
    });
    setDisplayAmount('');
    setNotesInput('');
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncFxAdapters();
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    const meta = exportMetadataHeader(unit);
    const rows = exchangeRates.map((r) => ({
      نوع_نرخ: RATE_TYPE_LABELS[r.rateType],
      مقدار: moneyExportValue(r.rateValueRial, unit),
      واحد: meta.واحد_پول,
      منبع: r.source,
      زمان_مشاهده_شمسی: formatJalaliDateTime(r.observedAt),
      نوع_ثبت: r.isManual ? 'دستی' : 'آداپتر',
      وضعیت_اعتبار: r.dataStatus,
      توضیحات: r.notes || '',
    }));
    if (format === 'xlsx') {
      exportRowsToExcel({ filename: 'fundevo-exchange-rates', sheetName: 'نرخ ارز', rows });
    } else {
      exportRowsToCsv({ filename: 'fundevo-exchange-rates', rows });
    }
  };

  return (
    <div className="space-y-6">
      <SettingsSubNav />
      {/* Header & Sync Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            مدیریت نرخ ارز چندگانه (آزاد و مرکز مبادله)
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            تفکیک کامل دلار آزاد (برای ارزش دلاری بازار و مقایسه دارایی‌ها) از نرخ حواله و اسکناس مرکز مبادله (برای مدل‌سازی شرکت‌ها) با حفظ کامل تاریخچه
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>همگام‌سازی آداپترها (Tabloo / Iran-Market / ICE)</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>خروجی Excel</span>
          </button>
        </div>
      </div>

      {/* FX Gap & Alerts */}
      {latestRates.freeUsd && latestRates.centerRemittanceUsd && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
          <span>
            شکاف دلار آزاد با حواله مرکز مبادله (ICE):{' '}
            <strong className="font-mono-num text-slate-900 dark:text-slate-100">
              {formatMoney(latestRates.freeUsd.rateValueRial - latestRates.centerRemittanceUsd.rateValueRial, unit)}
            </strong>{' '}
            (معادل{' '}
            <strong className="font-mono-num text-teal-700 dark:text-teal-400">
              +{toPersianDigits((((latestRates.freeUsd.rateValueRial - latestRates.centerRemittanceUsd.rateValueRial) / latestRates.centerRemittanceUsd.rateValueRial) * 100).toFixed(1))}٪
            </strong>
            )
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            مبنای ارزش دلاری بازار: دلار آزاد · مبنای مدل‌سازی صادرات و واردات: حواله ICE
          </span>
        </div>
      )}

      {fxAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200 space-y-1">
          {fxAlerts.map((a, idx) => (
            <div key={idx}>• {a}</div>
          ))}
        </div>
      )}

      {/* Independent Status Cards wrapped in WidgetCard */}
      <WidgetCard
        widgetId="fx-rates-overview"
        title="نرخ‌های مرجع دلار و شکاف ارزی"
        subtitle="تفکیک دلار آزاد، حواله و اسکناس مرکز مبادله"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                دلار آزاد (Tabloo / Iran-Market)
              </span>
              <DataFreshnessBadge
                observedAt={latestRates.freeUsd?.observedAt}
                label="دلار آزاد"
                source={latestRates.freeUsd?.source}
              />
            </div>
            <div className="mt-2 font-mono-num text-2xl font-bold text-teal-700 dark:text-teal-400">
              {latestRates.freeUsd ? formatMoney(latestRates.freeUsd.rateValueRial, unit) : 'ناموجود'}
            </div>
            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              منبع: {latestRates.freeUsd?.source ?? 'ثبت‌نشده'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              مشاهده: {formatJalaliDateTime(latestRates.freeUsd?.observedAt)} ·{' '}
              {latestRates.freeUsd?.isManual ? 'ثبت دستی' : 'دریافت آداپتر'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                حواله مرکز مبادله ارز و طلا (ICE)
              </span>
              <DataFreshnessBadge
                observedAt={latestRates.centerRemittanceUsd?.observedAt}
                label="حواله مرکز مبادله"
                source={latestRates.centerRemittanceUsd?.source}
              />
            </div>
            <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
              {latestRates.centerRemittanceUsd
                ? formatMoney(latestRates.centerRemittanceUsd.rateValueRial, unit)
                : 'ناموجود'}
            </div>
            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              منبع: {latestRates.centerRemittanceUsd?.source ?? 'ثبت‌نشده'} · مدل‌سازی شرکت‌ها
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              مشاهده: {formatJalaliDateTime(latestRates.centerRemittanceUsd?.observedAt)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                اسکناس مرکز مبادله ارز و طلا (ICE)
              </span>
              <DataFreshnessBadge
                observedAt={latestRates.centerCashUsd?.observedAt}
                label="اسکناس مرکز مبادله"
                source={latestRates.centerCashUsd?.source}
              />
            </div>
            <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
              {latestRates.centerCashUsd
                ? formatMoney(latestRates.centerCashUsd.rateValueRial, unit)
                : 'ناموجود'}
            </div>
            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              منبع: {latestRates.centerCashUsd?.source ?? 'ثبت‌نشده'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              مشاهده: {formatJalaliDateTime(latestRates.centerCashUsd?.observedAt)}
            </div>
          </div>
        </div>
      </WidgetCard>

      {/* FX History Chart Widget */}
      <WidgetCard
        widgetId="fx-history-chart"
        title="نمودار تاریخچه نرخ ارز آزاد و رسمی"
        subtitle={`مقادیر بر حسب ${unitLabelFa(unit)}`}
      >
        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={fxChartRows}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis dataKey="jalali" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => toPersianDigits(String(v))} />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className="glass-tooltip rounded-xl px-3 py-2 text-xs" dir="rtl">
                      <div className="font-bold mb-1">تاریخ: {toPersianDigits(String(label ?? ''))}</div>
                      {payload.map((entry, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-3">
                          <span>{String(entry.name ?? '')}</span>
                          <span className="font-mono-num font-bold">
                            {toPersianDigits(Number(entry.value ?? 0).toLocaleString())} {unitLabelFa(unit)}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Line type="monotone" dataKey="freeUsd" name="دلار آزاد" stroke="#0f766e" strokeWidth={2.5} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
              <Line type="monotone" dataKey="centerUsd" name="حواله مرکز مبادله" stroke="#0284c7" strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </WidgetCard>

      {/* Manual Entry Form + Audit History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleManualSubmit}
          className="glass-panel lg:col-span-4 space-y-4 rounded-2xl border p-5"
        >
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ورود دستی نرخ ارز (حفظ سابقه قبلی)
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              در صورت قطعی منابع اینترنتی، نرخ جدید را ثبت کنید تا کل محاسبات بازار و شرکت‌ها بلافاصله به‌روز شود.
            </p>
          </div>

          <div>
            <label htmlFor="fx-rate-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              نوع نرخ ارز
            </label>
            <select
              id="fx-rate-type"
              value={rateType}
              onChange={(e) => setRateType(e.target.value as ExchangeRateType)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="FREE_MARKET_USD">دلار آزاد</option>
              <option value="CENTER_REMITTANCE_USD">حواله مرکز مبادله (ICE)</option>
              <option value="CENTER_CASH_USD">اسکناس مرکز مبادله (ICE)</option>
            </select>
          </div>

          <div>
            <label htmlFor="fx-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              مبلغ نرخ به {unitLabelFa(unit)}
            </label>
            <input
              id="fx-amount"
              type="number"
              min="1"
              step="1"
              value={displayAmount}
              onChange={(e) => setDisplayAmount(e.target.value)}
              placeholder={
                unit === 'TOMAN'
                  ? `مثلاً ${toPersianDigits(rialToDisplayAmount(2_925_000, 'TOMAN').toString())}`
                  : `مثلاً ${toPersianDigits('2925000')}`
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div>
            <label htmlFor="fx-source" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              منبع مرجع
            </label>
            <input
              id="fx-source"
              type="text"
              value={sourceInput}
              onChange={(e) => setSourceInput(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div>
            <label htmlFor="fx-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              توضیحات
            </label>
            <input
              id="fx-notes"
              type="text"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="علت ثبت یا اصلاح دستی..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          {formError && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {formError}
            </div>
          )}

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <Plus className="h-4 w-4" />
            <span>ثبت نرخ در تاریخچه</span>
          </button>
        </form>

        <div className="glass-panel lg:col-span-8 rounded-2xl border p-5">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              تاریخچه ممیزی‌شده نرخ‌های ارز ({toPersianDigits(exchangeRates.length)} رکورد)
            </h3>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              دانلود CSV
            </button>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 font-medium">نوع نرخ</th>
                  <th className="py-2.5 font-medium">مقدار ({unitLabelFa(unit)})</th>
                  <th className="py-2.5 font-medium">منبع</th>
                  <th className="py-2.5 font-medium">زمان مشاهده</th>
                  <th className="py-2.5 font-medium">نوع ثبت</th>
                  <th className="py-2.5 font-medium">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {exchangeRates.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 font-semibold text-slate-800 dark:text-slate-200">
                      {RATE_TYPE_LABELS[r.rateType]}
                    </td>
                    <td className="py-2.5 font-mono-num font-bold text-slate-900 dark:text-slate-50">
                      {formatMoney(r.rateValueRial, unit, { includeUnit: false })}
                    </td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-400">{r.source}</td>
                    <td className="py-2.5 font-mono-num text-slate-600 dark:text-slate-400">
                      {formatJalaliDateTime(r.observedAt)}
                    </td>
                    <td className="py-2.5">{r.isManual ? 'دستی' : 'آداپتر'}</td>
                    <td className="py-2.5">
                      <span
                        className={`font-medium ${
                          r.dataStatus === 'MANUAL'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {r.dataStatus === 'MANUAL' ? 'دستی معتبر' : 'تأییدشده'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
