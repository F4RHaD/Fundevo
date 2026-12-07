import React, { useEffect, useState } from 'react';
import { CalendarPlus, Database, Download, RefreshCw, Save, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatJalaliDateTime } from '../domain/jalali';
import { toPersianDigits } from '../domain/currency';
import type { UserSettings } from '../domain/types';

export const SettingsPage: React.FC = () => {
  const {
    data,
    updateSettings,
    addHoliday,
    syncMarketAdapters,
    syncFxAdapters,
    restoreBackup,
    showToast,
  } = useApp();

  const [draft, setDraft] = useState<UserSettings | null>(null);
  const [holDate, setHolDate] = useState('');
  const [holTitle, setHolTitle] = useState('');
  const [holType, setHolType] = useState<'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT'>('OFFICIAL_HOLIDAY');
  const [holError, setHolError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (data?.settings) {
      setDraft(JSON.parse(JSON.stringify(data.settings)) as UserSettings);
    }
  }, [data?.settings]);

  if (!data || !draft) return null;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setHolError(null);
    if (!holDate || !holTitle.trim()) {
      setHolError('لطفاً تاریخ میلادی و عنوان مناسبت/تعطیلی را وارد کنید.');
      return;
    }
    await addHoliday({
      gregorianDate: holDate,
      title: holTitle.trim(),
      type: holType,
    });
    setHolDate('');
    setHolTitle('');
  };

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      await syncFxAdapters();
      await syncMarketAdapters();
    } finally {
      setSyncing(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await restoreBackup(parsed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'فایل پشتیبان JSON معتبر نیست');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            مدیریت داده‌ها، آستانه‌های تحلیلی و تنظیمات سامانه
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            پیکربندی واحد پول، ساعات معاملاتی بورس تهران، آستانه‌های نقدشوندگی و ماتریس چهارگانه، گزارش آداپترها و پشتیبان‌گیری SQLite
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>همگام‌سازی کامل داده‌ها (ارز / طلا / مسکن / تیندکس / بورس)</span>
          </button>

          <a
            href="/api/backup/export"
            download="fundevo-backup.json"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>دانلود پشتیبان JSON</span>
          </a>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Upload className="h-3.5 w-3.5" />
            <span>بازیابی پشتیبان</span>
            <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
          </label>
        </div>
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* General & Display */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              تنظیمات عمومی، نمایش و منابع ارز
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="set-currency" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  واحد پول پیش‌فرض نمایش
                </label>
                <select
                  id="set-currency"
                  value={draft.currencyUnit}
                  onChange={(e) => setDraft({ ...draft, currencyUnit: e.target.value as 'TOMAN' | 'RIAL' })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="TOMAN">تومان (پیش‌فرض)</option>
                  <option value="RIAL">ریال</option>
                </select>
              </div>

              <div>
                <label htmlFor="set-theme" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  پوسته ظاهری (Theme)
                </label>
                <select
                  id="set-theme"
                  value={draft.theme}
                  onChange={(e) => setDraft({ ...draft, theme: e.target.value as 'light' | 'dark' })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="light">حالت روشن (Light)</option>
                  <option value="dark">حالت تاریک (Dark)</option>
                </select>
              </div>

              <div>
                <label htmlFor="set-decimals" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  تعداد اعشار نمایشی نسبت‌ها
                </label>
                <input
                  id="set-decimals"
                  type="number"
                  min="0"
                  max="4"
                  value={draft.decimals}
                  onChange={(e) => setDraft({ ...draft, decimals: Number(e.target.value) || 0 })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-stale" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  آستانه هشدار قدیمی‌شدن نرخ ارز (ساعت)
                </label>
                <input
                  id="set-stale"
                  type="number"
                  min="1"
                  max="720"
                  value={draft.staleDataWarningHours}
                  onChange={(e) => setDraft({ ...draft, staleDataWarningHours: Number(e.target.value) || 24 })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-fx-primary" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  منبع اصلی دلار آزاد
                </label>
                <input
                  id="set-fx-primary"
                  type="text"
                  value={draft.primaryFreeFxSource}
                  onChange={(e) => setDraft({ ...draft, primaryFreeFxSource: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-fx-backup" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  منبع پشتیبان دلار آزاد
                </label>
                <input
                  id="set-fx-backup"
                  type="text"
                  value={draft.backupFreeFxSource}
                  onChange={(e) => setDraft({ ...draft, backupFreeFxSource: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Market Schedule & Thresholds */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              آستانه‌های غربالگری، ماتریس چهارگانه و ساعات معاملات
            </h3>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="set-min-tradable" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  حداقل امتیاز نقدشوندگی (قابل معامله)
                </label>
                <input
                  id="set-min-tradable"
                  type="number"
                  min="0"
                  max="100"
                  value={draft.liquidityThresholds.minTradableScore}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      liquidityThresholds: {
                        ...draft.liquidityThresholds,
                        minTradableScore: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-hq-min" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  آستانه کیفیت بالا (۰ تا ۱۰۰)
                </label>
                <input
                  id="set-hq-min"
                  type="number"
                  min="0"
                  max="100"
                  value={draft.quadrantThresholds.highQualityMin}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quadrantThresholds: {
                        ...draft.quadrantThresholds,
                        highQualityMin: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-mos-min" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  حداقل حاشیه امنیت (MOS٪)
                </label>
                <input
                  id="set-mos-min"
                  type="number"
                  min="0"
                  max="90"
                  value={draft.quadrantThresholds.undervaluedMosMinPct}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quadrantThresholds: {
                        ...draft.quadrantThresholds,
                        undervaluedMosMinPct: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-preopen" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  شروع پیش‌گشایش (تهران)
                </label>
                <input
                  id="set-preopen"
                  type="text"
                  value={draft.marketSchedule.preOpenStart}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      marketSchedule: { ...draft.marketSchedule, preOpenStart: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-tradestart" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  شروع معاملات پیوسته
                </label>
                <input
                  id="set-tradestart"
                  type="text"
                  value={draft.marketSchedule.tradeStart}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      marketSchedule: {
                        ...draft.marketSchedule,
                        preOpenEnd: e.target.value,
                        tradeStart: e.target.value,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="set-tradeend" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  پایان معاملات بورس
                </label>
                <input
                  id="set-tradeend"
                  type="text"
                  value={draft.marketSchedule.tradeEnd}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      marketSchedule: { ...draft.marketSchedule, tradeEnd: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-700"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات و اعمال فوری'}</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Trading Holidays + Sync Logs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              تقویم تعطیلات رسمی و توقف‌های ویژه بورس ({toPersianDigits(data.holidays.length)})
            </h3>
          </div>

          <form onSubmit={handleAddHoliday} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="hol-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  تاریخ (میلادی)
                </label>
                <input
                  id="hol-date"
                  type="date"
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label htmlFor="hol-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  نوع رویداد
                </label>
                <select
                  id="hol-type"
                  value={holType}
                  onChange={(e) => setHolType(e.target.value as 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT')}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="OFFICIAL_HOLIDAY">تعطیل رسمی</option>
                  <option value="SPECIAL_HALT">توقف ویژه بازار</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="hol-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                عنوان مناسبت
              </label>
              <input
                id="hol-title"
                type="text"
                value={holTitle}
                onChange={(e) => setHolTitle(e.target.value)}
                placeholder="مثلاً تعطیلات نوروز یا تعطیلی اضطراری..."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            {holError && (
              <div className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                {holError}
              </div>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>افزودن به تقویم تعطیلات</span>
            </button>
          </form>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100 pt-2 text-xs dark:divide-slate-800 dark:border-slate-800">
            {data.holidays.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{h.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {h.type === 'SPECIAL_HALT' ? 'توقف ویژه' : 'تعطیل رسمی'}
                  </div>
                </div>
                <span className="font-mono-num text-slate-600 dark:text-slate-400">{toPersianDigits(h.jalaliDate)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Database className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>گزارش همگام‌سازی و دریافت داده از منابع (Adapter Sync Logs)</span>
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              پایگاه داده: SQLite محلی
            </span>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 font-medium">منبع</th>
                  <th className="py-2 font-medium">وضعیت</th>
                  <th className="py-2 font-medium">شرح رویداد</th>
                  <th className="py-2 font-medium">زمان (شمسی)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.syncLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 font-semibold text-slate-800 dark:text-slate-200">{log.sourceName}</td>
                    <td className="py-2.5 font-medium">
                      <span
                        className={
                          log.status === 'SUCCESS'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : log.status === 'FALLBACK_OFFLINE'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {log.status === 'SUCCESS'
                          ? 'موفق'
                          : log.status === 'FALLBACK_OFFLINE'
                          ? 'پشتیبان محلی'
                          : 'خطا'}
                      </span>
                    </td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-300">{log.message}</td>
                    <td className="py-2.5 font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatJalaliDateTime(log.executedAt)}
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
