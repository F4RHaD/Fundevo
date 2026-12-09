import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpLeft, Calculator } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { HelpTip } from '../components/HelpTip';
import {
  computeDollarizedMarketCap,
  formatMoney,
  formatNumber,
  formatPct,
  formatUsd,
  rialToHemmat,
  toPersianDigits,
  unitLabelFa,
} from '../domain/currency';
import { formatJalaliDate, formatJalaliDateTime } from '../domain/jalali';

type ChartMetric = 'MARKET_CAP_USD' | 'MARKET_CAP_LOCAL' | 'MARKET_PE' | 'INDICES' | 'TRADING_FLOW';
type TimeRange = '1Y' | '3Y' | '5Y' | '10Y';

interface DashTooltipItem {
  name?: string;
  color?: string;
  value?: number;
}

const DashGlassTooltip: React.FC<{
  active?: boolean;
  payload?: DashTooltipItem[];
  label?: string;
  valueFormatter: (val: number, name: string) => [string, string];
}> = ({ active, payload, label, valueFormatter }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div
      dir="rtl"
      className="glass-tooltip pointer-events-none min-w-[180px] rounded-xl px-3 py-2 text-[11px] text-slate-800 dark:text-slate-100"
    >
      <div className="mb-1 border-b border-slate-200/70 pb-1 font-bold text-slate-900 dark:border-slate-700/70 dark:text-slate-50">
        تاریخ: {toPersianDigits(String(label ?? ''))}
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const [formattedVal, labelName] = valueFormatter(
            Number(entry.value ?? 0),
            String(entry.name ?? '')
          );
          return (
            <div key={idx} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || '#0f766e' }}
                />
                <span className="text-slate-600 dark:text-slate-300">{labelName}</span>
              </div>
              <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                {formattedVal}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const DashboardPage: React.FC = () => {
  const { data, openCompanyDetail, setAuditFormulaKey, setActiveSection } = useApp();
  const [chartMetric, setChartMetric] = useState<ChartMetric>('MARKET_CAP_USD');
  const [timeRange, setTimeRange] = useState<TimeRange>('10Y');
  const [usdBasis, setUsdBasis] = useState<'FREE' | 'CENTER'>('FREE');

  const marketHistory = data?.marketHistory ?? [];
  const analyzedCompanies = data?.analyzedCompanies ?? [];
  const dividendEvents = data?.dividendEvents ?? [];
  const unit = data?.settings.currencyUnit ?? 'TOMAN';

  const filteredHistory = useMemo(() => {
    const cutoffYears: Record<TimeRange, number> = {
      '1Y': 1,
      '3Y': 3,
      '5Y': 5,
      '10Y': 12,
    };
    const nowYear = 2026;
    const minYear = nowYear - cutoffYears[timeRange];
    return marketHistory
      .filter((pt) => Number(pt.date.slice(0, 4)) >= minYear)
      .map((pt) => {
        const totalCapRial = pt.bourseCapRial + pt.farabourseCapRial;
        const usdRate = usdBasis === 'FREE' ? pt.freeUsdRial : pt.centerUsdRial;
        const usdCapBillions = (computeDollarizedMarketCap(totalCapRial, usdRate) ?? 0) / 1e9;
        return {
          ...pt,
          jalaliLabel: formatJalaliDate(pt.date),
          // 1 همت = 1,000 میلیارد تومان = 10^13 ریال (مستقل از واحد نمایش)
          totalCapHemmat: Number(rialToHemmat(totalCapRial).toFixed(1)),
          usdCapBillions: Number(usdCapBillions.toFixed(1)),
          dailyValHemmat: Number(rialToHemmat(pt.dailyValueRial).toFixed(2)),
          retailFlowHemmat: Number(rialToHemmat(pt.retailNetFlowRial).toFixed(2)),
        };
      });
  }, [marketHistory, timeRange, usdBasis]);

  const watchlist = data?.watchlist ?? [];
  const topOpportunities = useMemo(() => {
    const base =
      watchlist.length > 0
        ? analyzedCompanies.filter((a) => watchlist.includes(a.company.id))
        : analyzedCompanies;
    const list = base.length > 0 ? base : analyzedCompanies;
    return [...list]
      .sort(
        (a, b) =>
          b.quality.qualityScore +
          (b.valuation.marginOfSafetyPct ?? -50) -
          (a.quality.qualityScore + (a.valuation.marginOfSafetyPct ?? -50))
      )
      .slice(0, 6);
  }, [analyzedCompanies, watchlist]);

  const upcomingDividends = useMemo(() => {
    return dividendEvents.filter((d) => d.paymentStatus !== 'PAID').slice(0, 4);
  }, [dividendEvents]);

  if (!data) return null;
  const { marketOverview, latestRates, fxAlerts } = data;

  const peVs10yPct =
    marketOverview.aggregatePE !== null && marketOverview.historical10yAvgPE > 0
      ? ((marketOverview.aggregatePE - marketOverview.historical10yAvgPE) /
          marketOverview.historical10yAvgPE) *
        100
      : 0;
  const peDiscountLabel =
    marketOverview.aggregatePE === null
      ? 'در حال محاسبه'
      : peVs10yPct <= -15
      ? 'ارزنده نسبت به میانگین ۱۰ ساله'
      : peVs10yPct >= 15
      ? 'گران‌تر از میانگین ۱۰ ساله'
      : 'نزدیک به میانگین تاریخی';

  return (
    <div className="space-y-6">
      {/* FX Divergence / Stale Alerts if any */}
      {fxAlerts.length > 0 && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/75 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
          <div>
            <span className="font-bold">هشدار نرخ ارز: </span>
            <span>{fxAlerts[0]}</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('fx')}
            className="whitespace-nowrap font-semibold underline hover:no-underline dark:hover:text-amber-100"
          >
            بررسی در مدیریت نرخ ارز
          </button>
        </div>
      )}

      {/* Primary KPI Row: Market Size & Dollarized Cap */}
      <section aria-label="اندازه و ارزش دلاری بازار">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            اندازه و ارزش دلاری بازار سرمایه
          </h2>
          <button
            type="button"
            onClick={() => setAuditFormulaKey('MARKET_CAP_USD')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>ممیزی فرمول ارزش دلاری</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="glass-panel rounded-2xl border p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ارزش کل بورس و فرابورس
            </div>
            <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatMoney(marketOverview.totalMarketCapRial, unit, { compact: true })}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="whitespace-nowrap">بورس: {formatMoney(marketOverview.bourseCapRial, unit, { compact: true, includeUnit: false })}</span>
              <span>·</span>
              <span className="whitespace-nowrap">فرابورس: {formatMoney(marketOverview.farabourseCapRial, unit, { compact: true, includeUnit: false })}</span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>ارزش دلاری بازار (دلار آزاد)</span>
              <HelpTip
                title="ارزش دلاری بازار سرمایه"
                description="کل ارزش بازار سهام بر نرخ روز دلار تقسیم می‌شود تا اندازه واقعی بورس فارغ از تورم ریالی مقایسه شود."
                directionHint="ارزش دلاری پایین‌تر نسبت به میانگین تاریخی می‌تواند نشانه ارزندگی کل بازار باشد."
              />
            </div>
            <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-teal-700 dark:text-teal-400">
              {formatUsd(marketOverview.dollarizedFreeUsd)}
            </div>
            <div className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
              مبنا: {latestRates.freeUsd ? formatMoney(latestRates.freeUsd.rateValueRial, unit) : 'ناموجود'} · {latestRates.freeUsd?.source ?? 'نامشخص'}
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ارزش دلاری بازار (حواله مرکز مبادله)
            </div>
            <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatUsd(marketOverview.dollarizedCenterUsd)}
            </div>
            <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              مبنا: {latestRates.centerRemittanceUsd ? formatMoney(latestRates.centerRemittanceUsd.rateValueRial, unit) : 'ناموجود'}
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ارزش معاملات روزانه و میانگین ۳۰ روزه
            </div>
            <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatMoney(marketOverview.dailyTradingValueRial, unit, { compact: true })}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="whitespace-nowrap">میانگین ۳۰ روزه: {formatMoney(marketOverview.avg30dTradingValueRial, unit, { compact: true, includeUnit: false })}</span>
              <span>·</span>
              <span className="whitespace-nowrap">{formatNumber(marketOverview.activeSymbolsCount, 0)} نماد فعال</span>
            </div>
          </div>
        </div>
      </section>

      {/* Market Valuation & Trading Breadth Grid */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Market Valuation (5 cols) */}
        <div className="glass-panel lg:col-span-5 rounded-2xl border p-5">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              شاخص‌های ارزش‌گذاری تجمیعی بازار
            </h3>
            <button
              type="button"
              onClick={() => setAuditFormulaKey('MARKET_AGGREGATE_PE')}
              className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
            >
              روش محاسبه P/E
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <span>P/E تجمیعی کل بازار</span>
                <HelpTip
                  title="نسبت قیمت به سود کل بازار (Market P/E)"
                  description="از تقسیم مجموع ارزش بازار کل شرکت‌ها بر مجموع سود خالص دوازده‌ماهه آن‌ها به دست می‌آید."
                  directionHint="عدد پایین‌تر نسبت به میانگین ۵ و ۱۰ ساله نشان‌دهنده ارزندگی عمومی بورس است."
                />
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-50">
                {formatNumber(marketOverview.aggregatePE, 2)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {marketOverview.peSourceNote || 'مجموع ارزش بازار ÷ مجموع سود خالص'}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <span>P/E بدون شرکت‌های زیان‌ده</span>
                <HelpTip
                  title="P/E تعدیل‌شده بدون زیان‌ده‌ها"
                  description="در این شاخص شرکت‌های دارای سود خالص منفی حذف می‌شوند تا P/E کل بازار به‌صورت مصنوعی متورم نشود."
                  directionHint="مقایسه این عدد با P/E کل بازار عمق زیان شرکت‌های مشکل‌دار بازار را نشان می‌دهد."
                />
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-teal-700 dark:text-teal-400">
                {formatNumber(marketOverview.exLossPE, 2)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                P/E فوروارد برآوردی: {formatNumber(marketOverview.forwardMarketPE, 1)}
              </div>
            </div>
          </div>

          {/* 5Y / 10Y Historical Valuation Position Strip */}
          <div className="mt-4 rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                جایگاه فعلی P/E در مقایسه تاریخی
              </span>
              <span
                className={`font-mono-num font-bold ${
                  peVs10yPct <= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {formatPct(peVs10yPct, 1, true)} نسبت به میانگین ۱۰ ساله
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-lg bg-slate-100/80 px-2 py-1.5 dark:bg-slate-900/70">
                <div className="text-slate-500 dark:text-slate-400">فعلی</div>
                <div className="font-mono-num font-bold text-teal-700 dark:text-teal-400">
                  {formatNumber(marketOverview.aggregatePE, 2)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-100/80 px-2 py-1.5 dark:bg-slate-900/70">
                <div className="text-slate-500 dark:text-slate-400">میانگین ۵ ساله</div>
                <div className="font-mono-num font-bold text-slate-800 dark:text-slate-200">
                  {formatNumber(marketOverview.historical5yAvgPE, 2)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-100/80 px-2 py-1.5 dark:bg-slate-900/70">
                <div className="text-slate-500 dark:text-slate-400">میانگین ۱۰ ساله</div>
                <div className="font-mono-num font-bold text-slate-800 dark:text-slate-200">
                  {formatNumber(marketOverview.historical10yAvgPE, 2)}
                </div>
              </div>
            </div>
            <div className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              جمع‌بندی ارزندگی کل بازار: <span className="font-semibold">{peDiscountLabel}</span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-3 text-xs dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <span>نسبت P/S بازار</span>
                <HelpTip
                  title="نسبت قیمت به فروش کل بازار (P/S)"
                  description="حاصل تقسیم مجموع ارزش بازار بورس بر مجموع درآمد فروش سالانه شرکت‌های بورسی است و نسبت به سود حسابداری ثبات بیشتری در شرایط تورمی دارد."
                  directionHint="عدد کمتر نشان‌دهنده ارزان‌تر بودن هر واحد فروش در بورس است."
                />
              </span>
              <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {formatNumber(marketOverview.marketPriceToSales, 2)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <span>ارزش بازار به GDP</span>
                <HelpTip
                  title="شاخص بافت (Market Cap / GDP)"
                  description="نسبت ارزش کل بازار سهام به تولید ناخالص داخلی اسمی کشور؛ معیاری کلان برای سنجش عمق بازار سهام در اقتصاد."
                  directionHint="مقادیر بسیار پایین‌تر از میانگین تاریخی معمولاً به معنای جا ماندن بازار سهام از رشد اسمی اقتصاد است."
                />
              </span>
              <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {formatPct(marketOverview.marketCapToGdpPct, 1)}
              </span>
            </div>
          </div>
        </div>

        {/* Trading Status Indicators + Per-Capita Power Graphic (7 cols) */}
        <div className="glass-panel lg:col-span-7 space-y-4 rounded-2xl border p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              شاخص‌های وضعیت معاملات، ارزش و جریان پول حقیقی
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{formatNumber(marketOverview.listedCompaniesCount, 0)} نماد تابلو</span>
              {marketOverview.lastLiveSyncAt && (
                <>
                  <span>·</span>
                  <span>آخرین همگام‌سازی: {formatJalaliDateTime(marketOverview.lastLiveSyncAt)}</span>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">شاخص کل</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                {formatNumber(marketOverview.tedpix, 0)}
              </div>
              <div
                className={`mt-0.5 font-mono-num text-xs font-semibold ${
                  marketOverview.tedpixDailyChangePct >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatPct(marketOverview.tedpixDailyChangePct, 2, true)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">شاخص کل هم‌وزن</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                {formatNumber(marketOverview.equalWeightedIndex, 0)}
              </div>
              <div
                className={`mt-0.5 font-mono-num text-xs font-semibold ${
                  marketOverview.equalWeightedDailyChangePct >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatPct(marketOverview.equalWeightedDailyChangePct, 2, true)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">ارزش معاملات کل روز</div>
              <div className="mt-1 whitespace-nowrap font-mono-num text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">
                {formatMoney(marketOverview.dailyTradingValueRial, unit, { compact: true })}
              </div>
              <div className="mt-0.5 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                خرید حقیقی: {formatMoney(marketOverview.retailBuyValueRial, unit, { compact: true, includeUnit: false })}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <span>ورود/خروج پول حقیقی</span>
                <HelpTip
                  title="خالص ورود یا خروج پول حقیقی"
                  description="اختلاف ارزش خرید و فروش معامله‌گران حقیقی در کل سهام و حق‌تقدم بازار بدون احتساب اوراق بدهی و صندوق‌های درآمد ثابت."
                  directionHint="عدد مثبت یعنی حقیقی‌ها در حال خرید خالص از حقوقی‌ها بوده‌اند."
                />
              </div>
              <div
                className={`mt-1 whitespace-nowrap font-mono-num text-base font-bold sm:text-lg ${
                  marketOverview.retailNetMoneyFlowRial >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatMoney(marketOverview.retailNetMoneyFlowRial, unit, { compact: true })}
              </div>
              <div className="mt-0.5 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                فروش حقیقی: {formatMoney(marketOverview.retailSellValueRial, unit, { compact: true, includeUnit: false })}
              </div>
            </div>
          </div>

          {/* Buyer vs Seller Per-Capita Power Graphic */}
          {(() => {
            const buyCap = marketOverview.retailBuyPerCapitaRial ?? 0;
            const sellCap = marketOverview.retailSellPerCapitaRial ?? 0;
            const sumCap = buyCap + sellCap;
            const buySharePct = sumCap > 0 ? Math.max(10, Math.min(90, (buyCap / sumCap) * 100)) : 50;
            const sellSharePct = 100 - buySharePct;
            const ratio = marketOverview.buyerToSellerPowerRatio;
            const buyersStronger = ratio !== null && ratio >= 1;
            return (
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3.5 dark:border-slate-800/80 dark:bg-slate-950/45">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                    <span>ترازوی قدرت خریدار به فروشنده و سرانه معاملات حقیقی</span>
                    <HelpTip
                      title="سرانه خرید/فروش و قدرت خریدار"
                      description="سرانه خرید یعنی به‌طور میانگین هر کد حقیقی خریدار چه مبلغی خرید کرده است. تقسیم سرانه خرید بر سرانه فروش، قدرت خریدار به فروشنده را می‌سازد."
                      directionHint="نسبت بالای ۱ نشان می‌دهد در روز مورد بررسی دست خریدار قوی‌تر از فروشنده بوده است."
                    />
                  </div>
                  <div
                    className={`font-mono-num font-bold ${
                      buyersStronger
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    قدرت خریدار به فروشنده: {ratio !== null ? formatNumber(ratio, 2) : 'ناموجود'}{' '}
                    ({ratio !== null ? (buyersStronger ? 'غلبه خریدار' : 'غلبه فروشنده') : 'بدون داده'})
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">سرانه خرید حقیقی: </span>
                    <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                      {marketOverview.retailBuyPerCapitaRial !== null
                        ? formatMoney(marketOverview.retailBuyPerCapitaRial, unit, { compact: true })
                        : 'ناموجود'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">سرانه فروش حقیقی: </span>
                    <span className="font-mono-num font-bold text-rose-700 dark:text-rose-400">
                      {marketOverview.retailSellPerCapitaRial !== null
                        ? formatMoney(marketOverview.retailSellPerCapitaRial, unit, { compact: true })
                        : 'ناموجود'}
                    </span>
                  </div>
                </div>

                {/* Bidirectional Tug-of-War Graphic */}
                <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                  <div
                    className="h-full bg-emerald-600 transition-all dark:bg-emerald-500"
                    style={{ width: `${buySharePct.toFixed(1)}%` }}
                    title={`قدرت خریدار (${formatPct(buySharePct, 0)})`}
                  />
                  <div
                    className="h-full bg-rose-600 transition-all dark:bg-rose-500"
                    style={{ width: `${sellSharePct.toFixed(1)}%` }}
                    title={`قدرت فروشنده (${formatPct(sellSharePct, 0)})`}
                  />
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-3 text-xs sm:grid-cols-4 dark:border-slate-800">
            <div>
              <div className="text-slate-500 dark:text-slate-400">مثبت / منفی</div>
              <div className="mt-1 font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {formatNumber(marketOverview.positiveSymbolsCount, 0)} / {formatNumber(marketOverview.negativeSymbolsCount, 0)}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <span>صف خرید / فروش</span>
                <HelpTip
                  title="شمارش صف خرید و فروش سهام"
                  description="نمادهای بازار اصلی سهام که در آستانه حداکثر یا حداقل قیمت مجاز روز قفل شده‌اند."
                />
              </div>
              <div className="mt-1 font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {formatNumber(marketOverview.buyQueuesCount, 0)} / {formatNumber(marketOverview.sellQueuesCount, 0)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">ارزش صف خرید / فروش</div>
              <div className="mt-1 font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                {formatMoney(marketOverview.buyQueuesValueRial, unit, { compact: true, includeUnit: false })} /{' '}
                <span className="text-rose-700 dark:text-rose-400">
                  {formatMoney(marketOverview.sellQueuesValueRial, unit, { compact: true, includeUnit: false })}
                </span>
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">بالای MA50 / MA200</div>
              <div className="mt-1 font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {formatPct(marketOverview.aboveMa50Pct, 0)} / {formatPct(marketOverview.aboveMa200Pct, 0)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Historical Interactive Market Chart */}
      <section className="glass-panel rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              نمودارهای تاریخی بازار سرمایه
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {chartMetric === 'MARKET_CAP_USD'
                ? `مبنای نرخ ارز محاسبه ارزش دلاری: ${usdBasis === 'FREE' ? 'دلار آزاد' : 'حواله مرکز مبادله'}`
                : chartMetric === 'MARKET_CAP_LOCAL' || chartMetric === 'TRADING_FLOW'
                ? '۱ همت = ۱٬۰۰۰ میلیارد تومان (۱۰^۱۳ ریال)'
                : `واحد نمایش مبالغ: ${unitLabelFa(unit)}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Metric Selector */}
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
              {(
                [
                  ['MARKET_CAP_USD', 'ارزش دلاری'],
                  ['MARKET_CAP_LOCAL', 'ارزش بازار'],
                  ['MARKET_PE', 'P/E بازار'],
                  ['INDICES', 'شاخص کل و هم‌وزن'],
                  ['TRADING_FLOW', 'ارزش معاملات و پول حقیقی'],
                ] as [ChartMetric, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartMetric(key)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    chartMetric === key
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {chartMetric === 'MARKET_CAP_USD' && (
              <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setUsdBasis('FREE')}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    usdBasis === 'FREE'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                  }`}
                >
                  دلار آزاد
                </button>
                <button
                  type="button"
                  onClick={() => setUsdBasis('CENTER')}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    usdBasis === 'CENTER'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                  }`}
                >
                  مرکز مبادله
                </button>
              </div>
            )}

            {/* Timeframe Selector */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
              {(['1Y', '3Y', '5Y', '10Y'] as TimeRange[]).map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => setTimeRange(tr)}
                  className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    timeRange === tr
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                  }`}
                >
                  {tr === '1Y' ? '۱ سال' : tr === '3Y' ? '۳ سال' : tr === '5Y' ? '۵ سال' : '۱۰ سال'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 h-72 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            {chartMetric === 'MARKET_CAP_USD' ? (
              <AreaChart data={filteredHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${toPersianDigits(v)}B$`} />
                <Tooltip
                  wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                  content={
                    <DashGlassTooltip
                      valueFormatter={(value) => [`${formatNumber(value, 1)} میلیارد دلار`, 'ارزش دلاری بازار']}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="usdCapBillions"
                  name="ارزش دلاری بازار"
                  stroke="#0f766e"
                  fill="#0f766e"
                  fillOpacity={0.14}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            ) : chartMetric === 'MARKET_CAP_LOCAL' ? (
              <AreaChart data={filteredHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => toPersianDigits(v)} />
                <Tooltip
                  wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                  content={
                    <DashGlassTooltip
                      valueFormatter={(value) => [`${formatNumber(value, 1)} همت`, 'ارزش کل بازار']}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="totalCapHemmat"
                  name="ارزش کل بازار"
                  stroke="#0284c7"
                  fill="#0284c7"
                  fillOpacity={0.14}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            ) : chartMetric === 'MARKET_PE' ? (
              <LineChart data={filteredHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => toPersianDigits(v)} />
                <Tooltip
                  wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                  content={
                    <DashGlassTooltip
                      valueFormatter={(val, name) => [formatNumber(val, 2), name]}
                    />
                  }
                />
                <Line type="monotone" dataKey="marketPE" name="P/E کل بازار" stroke="#0f766e" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                <Line type="monotone" dataKey="exLossPE" name="P/E بدون زیان‌ده" stroke="#d97706" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
              </LineChart>
            ) : chartMetric === 'INDICES' ? (
              <LineChart data={filteredHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatNumber(Number(v), 0)} />
                <Tooltip
                  wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                  content={
                    <DashGlassTooltip
                      valueFormatter={(val, name) => [formatNumber(val, 0), name]}
                    />
                  }
                />
                <Line type="monotone" dataKey="tedpix" name="شاخص کل" stroke="#0f766e" strokeWidth={2.5} isAnimationActive={false} />
                <Line type="monotone" dataKey="equalWeighted" name="هم‌وزن" stroke="#6366f1" strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            ) : (
              <BarChart data={filteredHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => toPersianDigits(v)} />
                <Tooltip
                  wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                  content={
                    <DashGlassTooltip
                      valueFormatter={(val, name) => [`${formatNumber(val, 2)} همت`, name]}
                    />
                  }
                />
                <Bar dataKey="dailyValHemmat" name="ارزش معاملات (همت)" fill="#0f766e" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>

      {/* Bottom Two-Column Summary: Top Screened Opportunities + Upcoming Dividends */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="glass-panel lg:col-span-7 rounded-2xl border p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {watchlist.length > 0 ? 'منتخب واچ‌لیست و ارزش‌گذاری بنیادی' : 'منتخب تحلیل بنیادی شرکت‌ها'}
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveSection('data-management')}
                className="text-xs font-medium text-slate-600 hover:text-teal-700 hover:underline dark:text-slate-300 dark:hover:text-teal-400"
              >
                انتخاب سهم از کل بورس
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('screener')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
              >
                <span>مشاهده ماتریس چهارگانه</span>
                <ArrowUpLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 font-medium">نماد / شرکت</th>
                  <th className="py-2.5 font-medium">امتیاز کیفیت</th>
                  <th className="py-2.5 font-medium">قیمت ({unitLabelFa(unit)})</th>
                  <th className="py-2.5 font-medium">ارزش ذاتی</th>
                  <th className="py-2.5 font-medium">حاشیه امنیت <HelpTip title="حاشیه امنیت (MOS)" description="درصد تخفیف قیمت فعلی نسبت به ارزش ذاتی برآوردی شرکت است." directionHint="حاشیه امنیت بالاتر از ۲۵٪ معمولاً محدوده ایمن‌تری برای ورود محسوب می‌شود." /></th>
                  <th className="py-2.5 font-medium">وضعیت چهارگانه</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                {topOpportunities.map((item) => (
                  <tr key={item.company.id} className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => openCompanyDetail(item.company.id)}
                        className="text-right font-bold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
                      >
                        {item.company.symbol}
                      </button>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.company.nameFa}</div>
                    </td>
                    <td className="py-2.5 font-mono-num font-semibold">{formatNumber(item.quality.qualityScore, 0)}</td>
                    <td className="py-2.5 font-mono-num">{formatMoney(item.company.currentPriceRial, unit, { includeUnit: false })}</td>
                    <td className="py-2.5 font-mono-num font-semibold">
                      {formatMoney(item.valuation.primaryIntrinsicPerShareRial, unit, { includeUnit: false })}
                    </td>
                    <td
                      className={`py-2.5 font-mono-num font-semibold ${
                        (item.valuation.marginOfSafetyPct ?? 0) >= 25
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : (item.valuation.marginOfSafetyPct ?? 0) < 10
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {formatPct(item.valuation.marginOfSafetyPct, 1, true)}
                    </td>
                    <td className="py-2.5 text-slate-700 dark:text-slate-300">{item.quadrantLabelFa}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-panel lg:col-span-5 rounded-2xl border p-5">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              مجامع و تقسیم سودهای پیش‌رو
            </h3>
            <button
              type="button"
              onClick={() => setActiveSection('calendar')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
            >
              <span>تقویم شمسی</span>
              <ArrowUpLeft className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 divide-y divide-slate-200/60 dark:divide-slate-800/80">
            {upcomingDividends.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {ev.symbol} · {ev.companyNameFa}
                  </div>
                  <div className="mt-1 text-slate-500 dark:text-slate-400">
                    آخرین روز خرید: {formatJalaliDate(ev.lastTradingDateBeforeHalt)} · مجمع: {formatJalaliDate(ev.agmDate)}
                  </div>
                </div>
                <div className="shrink-0 text-left">
                  <div className="font-mono-num font-bold text-teal-700 dark:text-teal-400">
                    DPS: {formatMoney(ev.approvedDpsRial, unit)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    تقسیم: {formatPct(ev.payoutRatioPct, 0)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
