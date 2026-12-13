import React, { useMemo, useState } from 'react';
import { CalendarDays, Download, ExternalLink, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WidgetCard } from '../components/WidgetCard';
import { evaluateDividendEligibility } from '../domain/assets';
import { displayAmountToRial, formatMoney, formatPct, toPersianDigits, unitLabelFa } from '../domain/currency';
import {
  formatJalaliDate,
  getJalaliMonthName,
  jalaaliMonthLength,
  jalaliToGregorianIso,
  toJalali,
} from '../domain/jalali';
import type { DividendCalendarEvent } from '../domain/types';
import { exportRowsToExcel, moneyExportValue } from '../utils/exporters';

const PAYMENT_STATUS_FA: Record<DividendCalendarEvent['paymentStatus'], string> = {
  SCHEDULED: 'مجمع در پیش‌رو',
  ANNOUNCED: 'برنامه پرداخت اعلام‌شده',
  PAYING: 'در حال پرداخت',
  PAID: 'پرداخت‌شده',
};

export const FinancialCalendarPage: React.FC = () => {
  const { data, addCalendarEvent } = useApp();
  const [viewMode, setViewMode] = useState<'MONTH' | 'LIST'>('MONTH');
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [checkBuyDateIso, setCheckBuyDateIso] = useState<string>('2026-12-18');
  const [showAddForm, setShowAddForm] = useState(false);

  // Manual Add State
  const [mSymbol, setMSymbol] = useState('');
  const [mName, setMName] = useState('');
  const [mAgmDate, setMAgmDate] = useState('2027-01-10');
  const [mLastTradeDate, setMLastTradeDate] = useState('2027-01-07');
  const [mDpsDisplay, setMDpsDisplay] = useState('500');
  const [mEpsDisplay, setMEpsDisplay] = useState('1000');

  const todayJalali = useMemo(() => toJalali('2026-12-06'), []);
  const [jYear, setJYear] = useState(todayJalali.jy);
  const [jMonth, setJMonth] = useState(todayJalali.jm);

  const unit = data?.settings.currencyUnit ?? 'TOMAN';
  const dividendEvents = data?.dividendEvents ?? [];
  const watchlist = data?.watchlist ?? [];

  const filteredEvents = useMemo(() => {
    return dividendEvents.filter((ev) => {
      if (symbolFilter && !ev.symbol.includes(symbolFilter) && !ev.companyNameFa.includes(symbolFilter)) {
        return false;
      }
      if (statusFilter !== 'ALL' && ev.paymentStatus !== statusFilter) return false;
      if (watchlistOnly && !watchlist.includes(ev.companyId)) return false;
      return true;
    });
  }, [dividendEvents, watchlist, symbolFilter, statusFilter, watchlistOnly]);

  const activeEvent = useMemo(() => {
    return (
      filteredEvents.find((e) => e.id === selectedEventId) ??
      filteredEvents[0] ??
      dividendEvents[0] ??
      null
    );
  }, [filteredEvents, selectedEventId, dividendEvents]);

  const eligibility = useMemo(() => {
    if (!activeEvent) return null;
    return evaluateDividendEligibility(activeEvent, checkBuyDateIso);
  }, [activeEvent, checkBuyDateIso]);

  const monthDays = useMemo(() => {
    const len = jalaaliMonthLength(jYear, jMonth);
    return Array.from({ length: len }, (_, i) => {
      const jd = i + 1;
      const iso = jalaliToGregorianIso(jYear, jMonth, jd);
      const eventsOnDay = filteredEvents.filter(
        (ev) => ev.agmDate === iso || ev.lastTradingDateBeforeHalt === iso
      );
      return { jd, iso, eventsOnDay };
    });
  }, [jYear, jMonth, filteredEvents]);

  if (!data) return null;

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mSymbol.trim() || !mAgmDate || !mLastTradeDate) return;
    const dpsRial = displayAmountToRial(Number(mDpsDisplay) || 0, unit);
    const epsRial = displayAmountToRial(Number(mEpsDisplay) || 1, unit);
    await addCalendarEvent({
      companyId: mSymbol.trim(),
      symbol: mSymbol.trim(),
      companyNameFa: mName.trim() || mSymbol.trim(),
      agmDate: mAgmDate,
      lastTradingDateBeforeHalt: mLastTradeDate,
      haltDate: mLastTradeDate,
      reopenDate: mAgmDate,
      approvedDpsRial: dpsRial,
      epsRial,
      payoutRatioPct: epsRial > 0 ? Number(((dpsRial / epsRial) * 100).toFixed(1)) : 0,
      paymentStatus: 'SCHEDULED',
      codalUrl: 'https://codal.ir',
      source: 'ورود دستی کاربر',
      notes: 'ثبت دستی در تقویم مالی',
    });
    setShowAddForm(false);
    setMSymbol('');
    setMName('');
  };

  const handleExport = () => {
    const rows = filteredEvents.map((ev) => ({
      نماد: ev.symbol,
      شرکت: ev.companyNameFa,
      آخرین_روز_معاملاتی_قبل_توقف: formatJalaliDate(ev.lastTradingDateBeforeHalt),
      تاریخ_مجمع_سالیانه: formatJalaliDate(ev.agmDate),
      تاریخ_بازگشایی: formatJalaliDate(ev.reopenDate),
      DPS: moneyExportValue(ev.approvedDpsRial, unit),
      EPS: moneyExportValue(ev.epsRial, unit),
      واحد_پول: unitLabelFa(unit),
      وضعیت_پرداخت: PAYMENT_STATUS_FA[ev.paymentStatus],
    }));
    exportRowsToExcel({ filename: 'fundevo-financial-calendar', sheetName: 'تقویم مالی', rows });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            تقویم مالی شمسی — مجامع سالیانه و سود نقدی (DPS)
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            تفکیک دقیق آخرین روز معاملاتی پیش از توقف نماد، تاریخ مجمع، بازگشایی و زمان‌بندی پرداخت سود نقدی
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100/80 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setViewMode('MONTH')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'MONTH'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
              }`}
            >
              تقویم ماهانه شمسی
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LIST')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'LIST'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
              }`}
            >
              فهرست رویدادها
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>ثبت رویداد جدید</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>خروجی Excel</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-panel flex flex-wrap items-center gap-3 rounded-2xl border p-4">
        <input
          type="text"
          value={symbolFilter}
          onChange={(e) => setSymbolFilter(e.target.value)}
          placeholder="جستجوی نماد یا نام شرکت..."
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="فیلتر وضعیت پرداخت"
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">همه وضعیت‌های پرداخت</option>
          <option value="SCHEDULED">مجمع در پیش‌رو</option>
          <option value="ANNOUNCED">برنامه پرداخت اعلام‌شده</option>
          <option value="PAYING">در حال پرداخت</option>
          <option value="PAID">پرداخت‌شده</option>
        </select>
        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={watchlistOnly}
            onChange={(e) => setWatchlistOnly(e.target.checked)}
            className="rounded border-slate-300"
          />
          <span>فقط شرکت‌های Watchlist</span>
        </label>
      </div>

      {/* Optional Manual Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateEvent}
          className="glass-panel grid grid-cols-1 gap-4 rounded-2xl border border-teal-200/80 p-5 sm:grid-cols-3 dark:border-teal-900/70"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">نماد</label>
            <input
              type="text"
              required
              value={mSymbol}
              onChange={(e) => setMSymbol(e.target.value)}
              placeholder="مثلاً فولاد"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">نام شرکت</label>
            <input
              type="text"
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder="نام کامل شرکت"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">آخرین روز معاملاتی قبل مجمع (میلادی)</label>
            <input
              type="date"
              required
              value={mLastTradeDate}
              onChange={(e) => setMLastTradeDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">تاریخ مجمع سالیانه (میلادی)</label>
            <input
              type="date"
              required
              value={mAgmDate}
              onChange={(e) => setMAgmDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">DPS ({unitLabelFa(unit)})</label>
            <input
              type="number"
              value={mDpsDisplay}
              onChange={(e) => setMDpsDisplay(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600">
              ذخیره رویداد
            </button>
            <button type="button" onClick={() => setShowAddForm(false)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white">
              انصراف
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Calendar/List + Selected Event Eligibility Detail */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <WidgetCard
          widgetId="calendar-agm-timeline"
          title="تقویم مجامع و پرداخت سود نقدی"
          subtitle={`${toPersianDigits(filteredEvents.length)} رویداد ثبت‌شده`}
          className="lg:col-span-7"
        >
          {viewMode === 'MONTH' ? (
            <div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <CalendarDays className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>{getJalaliMonthName(jMonth)} {toPersianDigits(jYear)}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      if (jMonth === 1) {
                        setJMonth(12);
                        setJYear((y) => y - 1);
                      } else {
                        setJMonth((m) => m - 1);
                      }
                    }}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    ماه قبل
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (jMonth === 12) {
                        setJMonth(1);
                        setJYear((y) => y + 1);
                      } else {
                        setJMonth((m) => m + 1);
                      }
                    }}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    ماه بعد
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-5 sm:grid-cols-7 gap-2">
                {monthDays.map((day) => (
                  <div
                    key={day.jd}
                    className={`min-h-[76px] rounded-lg border p-2 text-xs ${
                      day.eventsOnDay.length > 0
                        ? 'border-teal-300 bg-teal-50/40 dark:border-teal-800 dark:bg-teal-950/30'
                        : 'border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="font-mono-num font-semibold text-slate-600 dark:text-slate-400">{toPersianDigits(day.jd)}</div>
                    <div className="mt-1 space-y-1">
                      {day.eventsOnDay.map((ev) => {
                        const isCutoff = ev.lastTradingDateBeforeHalt === day.iso;
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => setSelectedEventId(ev.id)}
                            className={`block w-full truncate rounded px-1.5 py-0.5 text-right text-[10px] font-semibold ${
                              isCutoff
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                                : 'bg-teal-700 text-white'
                            }`}
                            title={isCutoff ? `آخرین روز خرید ${ev.symbol}` : `مجمع ${ev.symbol}`}
                          >
                            {isCutoff ? `خرید ${ev.symbol}` : `مجمع ${ev.symbol}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                <span>نشانگر تیره: تاریخ برگزاری مجمع سالیانه</span>
                <span>·</span>
                <span>نشانگر کهربایی: آخرین روز معاملاتی پیش از توقف نماد برای تعلق سود</span>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-medium">نماد</th>
                    <th className="py-2 font-medium">آخرین روز خرید</th>
                    <th className="py-2 font-medium">تاریخ مجمع</th>
                    <th className="py-2 font-medium">DPS ({unitLabelFa(unit)})</th>
                    <th className="py-2 font-medium">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredEvents.map((ev) => (
                    <tr
                      key={ev.id}
                      onClick={() => setSelectedEventId(ev.id)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 font-bold text-teal-700 dark:text-teal-400">{ev.symbol}</td>
                      <td className="py-2.5 font-mono-num">{formatJalaliDate(ev.lastTradingDateBeforeHalt)}</td>
                      <td className="py-2.5 font-mono-num">{formatJalaliDate(ev.agmDate)}</td>
                      <td className="py-2.5 font-mono-num font-semibold">{formatMoney(ev.approvedDpsRial, unit, { includeUnit: false })}</td>
                      <td className="py-2.5">{PAYMENT_STATUS_FA[ev.paymentStatus]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </WidgetCard>

        {/* Event Detail & Dividend Eligibility Logic */}
        <div className="glass-panel lg:col-span-5 rounded-2xl border p-5 space-y-4">
          {activeEvent && eligibility ? (
            <>
              <div className="flex items-start justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {activeEvent.symbol} — {activeEvent.companyNameFa}
                  </h3>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {PAYMENT_STATUS_FA[activeEvent.paymentStatus]} · {activeEvent.source}
                  </div>
                </div>
                <a
                  href={activeEvent.codalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                >
                  <span>کدال</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                  <div className="text-slate-500 dark:text-slate-400">آخرین روز خرید پیش از توقف</div>
                  <div className="mt-1 font-mono-num font-bold text-amber-700 dark:text-amber-400">
                    {formatJalaliDate(activeEvent.lastTradingDateBeforeHalt, true)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                  <div className="text-slate-500 dark:text-slate-400">تاریخ مجمع عمومی سالیانه</div>
                  <div className="mt-1 font-mono-num font-bold text-slate-900 dark:text-slate-100">
                    {formatJalaliDate(activeEvent.agmDate, true)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                  <div className="text-slate-500 dark:text-slate-400">توقف / بازگشایی نماد</div>
                  <div className="mt-1 font-mono-num text-slate-800 dark:text-slate-200">
                    {formatJalaliDate(activeEvent.haltDate)} تا {formatJalaliDate(activeEvent.reopenDate)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                  <div className="text-slate-500 dark:text-slate-400">بازه پرداخت سود نقدی</div>
                  <div className="mt-1 font-mono-num text-slate-800 dark:text-slate-200">
                    {activeEvent.paymentWindowStart ? formatJalaliDate(activeEvent.paymentWindowStart) : 'در انتظار اعلام'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 border-y border-slate-100 py-3 text-xs dark:border-slate-800">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">DPS مصوب</div>
                  <div className="mt-1 font-mono-num font-bold text-teal-700 dark:text-teal-400">
                    {formatMoney(activeEvent.approvedDpsRial, unit)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">EPS دوره</div>
                  <div className="mt-1 font-mono-num font-semibold">
                    {formatMoney(activeEvent.epsRial, unit)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">درصد تقسیم</div>
                  <div className="mt-1 font-mono-num font-semibold">
                    {formatPct(activeEvent.payoutRatioPct, 1)}
                  </div>
                </div>
              </div>

              {/* Interactive Dividend Eligibility Tester */}
              <div className="space-y-2">
                <label htmlFor="check-buy-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  بررسی تاریخ خرید سهم برای تعلق سود نقدی:
                </label>
                <input
                  id="check-buy-date"
                  type="date"
                  value={checkBuyDateIso}
                  onChange={(e) => setCheckBuyDateIso(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <div
                  className={`rounded-lg p-3 text-xs leading-6 ${
                    eligibility.isEligible
                      ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  {eligibility.reasonFa}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-6 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                <div className="font-bold text-slate-900 dark:text-slate-100">راهنمای تعلق سود نقدی:</div>
                <p className="mt-1">{eligibility.guideTextFa}</p>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500">رویدادی انتخاب نشده است.</div>
          )}
        </div>
      </div>
    </div>
  );
};
