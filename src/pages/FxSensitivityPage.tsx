import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDown, ArrowUp, ArrowUpDown, Flame, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { HelpTip } from '../components/HelpTip';
import { WidgetCard } from '../components/WidgetCard';
import {
  displayAmountToRial,
  formatMoney,
  formatNumber,
  formatPct,
  rialToDisplayAmount,
  toPersianDigits,
  unitLabelFa,
} from '../domain/currency';
import { simulateFxIndustrySensitivity } from '../domain/macroAndFx';

type FxSortCol =
  | 'PROFIT_IMPACT'
  | 'REVENUE_IMPACT'
  | 'VALUATION_IMPACT'
  | 'EXPORT_SHARE'
  | 'IMPORT_SHARE'
  | 'FX_DEBT'
  | 'MCAP';

export const FxSensitivityPage: React.FC = () => {
  const { data } = useApp();
  const unit = data?.settings.currencyUnit ?? 'TOMAN';

  const freeUsdRial = data?.latestRates.freeUsd?.rateValueRial ?? 2_940_000;
  const centerUsdRial = data?.latestRates.centerRemittanceUsd?.rateValueRial ?? 1_995_239;

  const [baseBasis, setBaseBasis] = useState<'CENTER' | 'FREE'>('CENTER');
  const activeBaseRial = baseBasis === 'FREE' ? freeUsdRial : centerUsdRial;

  // Default simulation: 20% shock above active base (or Free USD vs Center)
  const [simulatedUsdRial, setSimulatedUsdRial] = useState<number>(() => Math.round(centerUsdRial * 1.2));
  const [customInputDisplay, setCustomInputDisplay] = useState<string>(() =>
    rialToDisplayAmount(Math.round(centerUsdRial * 1.2), unit).toFixed(0)
  );
  const [sortCol, setSortCol] = useState<FxSortCol>('PROFIT_IMPACT');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setCustomInputDisplay(rialToDisplayAmount(simulatedUsdRial, unit).toFixed(0));
  }, [unit, simulatedUsdRial]);

  const results = useMemo(() => {
    if (!data) return [];
    const list = simulateFxIndustrySensitivity({
      baseUsdRial: activeBaseRial,
      simulatedUsdRial,
      marketUniverse: data.marketUniverse,
      analyzedCompanies: data.analyzedCompanies,
    });
    const mul = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortCol) {
        case 'REVENUE_IMPACT':
          return mul * (a.estimatedRevenueImpactPct - b.estimatedRevenueImpactPct);
        case 'VALUATION_IMPACT':
          return mul * (a.estimatedValuationImpactPct - b.estimatedValuationImpactPct);
        case 'EXPORT_SHARE':
          return mul * (a.exportRevenueSharePct - b.exportRevenueSharePct);
        case 'IMPORT_SHARE':
          return mul * (a.importedInputSharePct - b.importedInputSharePct);
        case 'FX_DEBT':
          return mul * (a.fxDebtExposurePct - b.fxDebtExposurePct);
        case 'MCAP':
          return mul * (a.universeMarketCapRial - b.universeMarketCapRial);
        case 'PROFIT_IMPACT':
        default:
          return mul * (a.estimatedProfitImpactPct - b.estimatedProfitImpactPct);
      }
    });
  }, [data, activeBaseRial, simulatedUsdRial, sortCol, sortDir]);

  if (!data) return null;

  const fxGapPct = centerUsdRial > 0 ? ((freeUsdRial - centerUsdRial) / centerUsdRial) * 100 : 0;
  const shockPct = activeBaseRial > 0 ? ((simulatedUsdRial - activeBaseRial) / activeBaseRial) * 100 : 0;
  const dollarLeaders = results.filter((r) => r.isDollarCommodityLeader);

  const handleApplyShockPreset = (pct: number) => {
    const nextRial = Math.round(activeBaseRial * (1 + pct / 100));
    setSimulatedUsdRial(nextRial);
  };

  const handleCustomRateChange = (valStr: string) => {
    setCustomInputDisplay(valStr);
    const num = Number(valStr);
    if (Number.isFinite(num) && num > 0) {
      setSimulatedUsdRial(displayAmountToRial(num, unit));
    }
  };

  const toggleSort = (col: FxSortCol) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(col);
      setSortDir('desc');
    }
  };

  const renderSortIcon = (col: FxSortCol) => {
    if (sortCol !== col) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="h-3 w-3 text-teal-700 dark:text-teal-400" />
    ) : (
      <ArrowUp className="h-3 w-3 text-teal-700 dark:text-teal-400" />
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            تحلیل حساسیت ارزی صنایع و شبیه‌ساز شوک دلار
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            ارزیابی اثر تغییر نرخ دلار (آزاد و حواله مرکز مبادله) بر درآمد صادراتی، بهای مواد وارداتی، بدهی ارزی و سودآوری صنایع بورس
          </p>
        </div>
      </div>

      {/* Live Benchmark FX Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="glass-panel rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">نرخ روز دلار آزاد</span>
            <DataFreshnessBadge
              observedAt={data.latestRates.freeUsd?.observedAt}
              label="دلار آزاد"
              source={data.latestRates.freeUsd?.source}
            />
          </div>
          <div className="mt-2 font-mono-num text-xl font-bold text-teal-700 dark:text-teal-400">
            {formatMoney(freeUsdRial, unit)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            منبع: {data.latestRates.freeUsd?.source ?? 'پایش بازار آزاد'}
          </div>
        </div>

        <div className="glass-panel rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">نرخ حواله مرکز مبادله (مبنای تسعیر شرکت‌ها)</span>
            <DataFreshnessBadge
              observedAt={data.latestRates.centerRemittanceUsd?.observedAt}
              label="حواله مرکز مبادله"
              source={data.latestRates.centerRemittanceUsd?.source}
            />
          </div>
          <div className="mt-2 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
            {formatMoney(centerUsdRial, unit)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            منبع: {data.latestRates.centerRemittanceUsd?.source ?? 'مرکز مبادله ارز و طلا'}
          </div>
        </div>

        <div className="glass-panel rounded-2xl border p-5">
          <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <span>شکاف دلار آزاد و مرکز مبادله</span>
            <HelpTip
              title="شکاف دو نرخ ارز"
              description="فاصله درصدی دلار بازار آزاد با نرخ رسمی حواله مرکز مبادله. کاهش این شکاف (تک‌نرخی‌شدن یا رشد حواله) محرک اصلی جهش سود اسمی شرکت‌های دلاری است."
            />
          </div>
          <div className="mt-2 font-mono-num text-xl font-bold text-amber-700 dark:text-amber-400">
            {formatPct(fxGapPct, 1, true)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            تعدیل سناریوی شبیه‌سازی: {formatPct(shockPct, 1, true)}
          </div>
        </div>
      </div>

      {/* Interactive FX Shock Simulator */}
      <section className="glass-panel rounded-2xl border p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              تنظیم سناریوی نرخ دلار شبیه‌سازی
            </h3>
            <HelpTip
              title="نحوه کار شبیه‌ساز ارزی"
              description="نرخ مبنای فعلی (حواله یا آزاد) را با نرخ هدف مقایسه می‌کند و اثر خالص آن را با توجه به سهم فروش صادراتی، سهم نهاده وارداتی و قدرت قیمت‌گذاری هر صنعت تخمین می‌زند."
            />
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100/80 p-1 text-xs dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setBaseBasis('CENTER');
                setSimulatedUsdRial(Math.round(centerUsdRial * 1.2));
              }}
              className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                baseBasis === 'CENTER'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
              }`}
            >
              مبنای حواله مرکز مبادله
            </button>
            <button
              type="button"
              onClick={() => {
                setBaseBasis('FREE');
                setSimulatedUsdRial(Math.round(freeUsdRial * 1.2));
              }}
              className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                baseBasis === 'FREE'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
              }`}
            >
              مبنای دلار آزاد
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-end">
          <div className="lg:col-span-4">
            <label htmlFor="sim-fx-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              نرخ دلار شبیه‌سازی‌شده ({unitLabelFa(unit)})
            </label>
            <input
              id="sim-fx-input"
              type="number"
              min="1000"
              step={unit === 'TOMAN' ? 1000 : 10000}
              value={customInputDisplay}
              onChange={(e) => handleCustomRateChange(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="lg:col-span-8 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSimulatedUsdRial(freeUsdRial)}
              className="rounded-xl border border-teal-700/30 bg-teal-50/75 px-3 py-2 font-semibold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-900/60 dark:hover:text-teal-200"
            >
              هم‌سطح‌سازی با دلار آزاد ({formatMoney(freeUsdRial, unit, { includeUnit: false })})
            </button>
            {[10, 20, 35, 50, -10].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => handleApplyShockPreset(pct)}
                className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 font-mono-num font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                {pct > 0 ? `+${toPersianDigits(pct)}٪` : `${toPersianDigits(pct)}٪`}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleApplyShockPreset(0)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>بازنشانی (۰٪)</span>
            </button>
          </div>
        </div>
      </section>

      {/* Spotlight: Dollar & Commodity Sensitive Leaders */}
      <section aria-label="صنایع پیشرو دلاری و کامودیتی‌محور">
        <div className="mb-3 flex items-center gap-2">
          <Flame className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            صنایع پیشرو دلاری و کامودیتی‌محور (سپر تورمی اصلی بورس)
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {dollarLeaders.map((sec) => (
            <div
              key={sec.industry}
              className="glass-panel rounded-2xl border p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{sec.labelFa}</div>
                <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
                  {toPersianDigits(sec.companiesCount)} نماد
                </span>
              </div>
              <div className="flex items-baseline justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">تغییر برآوردی سودآوری:</span>
                <span
                  className={`font-mono-num text-base font-bold ${
                    sec.estimatedProfitImpactPct >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatPct(sec.estimatedProfitImpactPct, 1, true)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                <span>فروش دلاری/صادراتی: {formatPct(sec.exportRevenueSharePct, 0)}</span>
                <span>ارزیابی DCF: {formatPct(sec.estimatedValuationImpactPct, 1, true)}</span>
              </div>
              <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">{sec.rateBasisFa}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Comparative Industry FX Sensitivity Chart wrapped in WidgetCard */}
      <WidgetCard
        widgetId="fx-sensitivity-chart"
        title={`مقایسه اثر شوک نرخ ارز (${formatPct(shockPct, 1, true)}) بر فروش و سود خالص صنایع`}
        subtitle="بر حسب درصد تغییر برآوردی"
      >
        <div className="h-80 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={results} margin={{ top: 10, right: 20, left: 10, bottom: 35 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis
                dataKey="labelFa"
                tick={{ fontSize: 10 }}
                interval={0}
                angle={-15}
                textAnchor="end"
                height={60}
              />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${toPersianDigits(v)}٪`} />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className="glass-tooltip rounded-xl px-3 py-2 text-[11px]" dir="rtl">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{String(label ?? '')}</div>
                      <div className="mt-1 space-y-0.5">
                        {payload.map((entry, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-3">
                            <span className="text-slate-600 dark:text-slate-300">{String(entry.name ?? '')}</span>
                            <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                              {formatPct(Number(entry.value ?? 0), 1, true)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar
                dataKey="estimatedProfitImpactPct"
                name="اثر بر سود خالص (٪)"
                fill="#0f766e"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="estimatedRevenueImpactPct"
                name="اثر بر درآمد فروش (٪)"
                fill="#0284c7"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </WidgetCard>

      {/* Sortable Industry Matrix Table */}
      <section className="glass-panel rounded-2xl border p-5">
        <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
          ماتریس کامل ضرایب حساسیت ارزی به تفکیک صنعت
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 font-medium">صنعت</th>
                <th className="py-2.5 font-medium">ماهیت ارزی</th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('EXPORT_SHARE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>فروش ارزی٪</span>
                    {renderSortIcon('EXPORT_SHARE')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('IMPORT_SHARE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>نهاده وارداتی٪</span>
                    {renderSortIcon('IMPORT_SHARE')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('FX_DEBT')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>بدهی ارزی٪</span>
                    {renderSortIcon('FX_DEBT')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('REVENUE_IMPACT')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>اثر فروش</span>
                    {renderSortIcon('REVENUE_IMPACT')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('PROFIT_IMPACT')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>اثر سود خالص</span>
                    {renderSortIcon('PROFIT_IMPACT')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('VALUATION_IMPACT')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>اثر ارزش ذاتی</span>
                    {renderSortIcon('VALUATION_IMPACT')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('MCAP')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>ارزش بازار صنعت</span>
                    {renderSortIcon('MCAP')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {results.map((r) => (
                <tr key={r.industry} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3">
                    <div className="font-bold text-slate-900 dark:text-slate-100">{r.labelFa}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.rateBasisFa}</div>
                  </td>
                  <td className="py-3 text-slate-600 dark:text-slate-300">{r.categoryFa}</td>
                  <td className="py-3 font-mono-num">{formatPct(r.exportRevenueSharePct, 0)}</td>
                  <td className="py-3 font-mono-num">{formatPct(r.importedInputSharePct, 0)}</td>
                  <td className="py-3 font-mono-num">{formatPct(r.fxDebtExposurePct, 0)}</td>
                  <td className="py-3 font-mono-num">{formatPct(r.estimatedRevenueImpactPct, 1, true)}</td>
                  <td
                    className={`py-3 font-mono-num font-bold ${
                      r.estimatedProfitImpactPct >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatPct(r.estimatedProfitImpactPct, 1, true)}
                  </td>
                  <td className="py-3 font-mono-num font-semibold">{formatPct(r.estimatedValuationImpactPct, 1, true)}</td>
                  <td className="py-3 font-mono-num">
                    {r.universeMarketCapRial > 0 ? formatMoney(r.universeMarketCapRial, unit, { compact: true }) : `${formatNumber(r.companiesCount, 0)} شرکت`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
