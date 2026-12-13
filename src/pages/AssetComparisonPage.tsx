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
import { Calculator, Download, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { WidgetCard } from '../components/WidgetCard';
import { computeAssetComparison } from '../domain/assets';
import {
  displayAmountToRial,
  formatMoney,
  formatNumber,
  formatPct,
  rialToDisplayAmount,
  toPersianDigits,
  unitLabelFa,
} from '../domain/currency';
import { formatJalaliDate } from '../domain/jalali';
import { exportRowsToExcel, moneyExportValue } from '../utils/exporters';
import type { AssetTimeSeries, CurrencyUnit } from '../domain/types';

const LINE_COLORS: Record<string, string> = {
  tedpix: '#0f766e',
  equal_weighted: '#0284c7',
  free_usd: '#16a34a',
  gold_18k: '#d97706',
  emami_coin: '#b45309',
  housing_tehran: '#7c3aed',
  auto_index: '#dc2626',
};

const ASSET_UNIT_DESC: Record<string, string> = {
  tedpix: 'واحد شاخص کل بورس',
  equal_weighted: 'واحد شاخص هم‌وزن',
  free_usd: 'هر ۱ دلار آمریکا (بازار آزاد)',
  gold_18k: 'هر ۱ گرم طلای ۱۸ عیار',
  emami_coin: 'هر ۱ قطعه سکه تمام امامی',
  housing_tehran: 'میانگین هر مترمربع مسکن تهران (دیوار ۱۴۰۵)',
  auto_index: 'شاخص خودرو (مرجع پژو ۲۰۶ تیندکس)',
};

type RangeChoice = '1Y' | '3Y' | '5Y' | '10Y';

interface CustomTooltipPayloadItem {
  dataKey?: string | number;
  name?: string;
  color?: string;
  value?: number;
  payload?: Record<string, number | string>;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
  seriesById: Record<string, AssetTimeSeries>;
  unit: CurrencyUnit;
  mode: 'RETURN_PCT' | 'FINAL_CAPITAL';
}

const AssetGlassTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  label,
  seriesById,
  unit,
  mode,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div
      dir="rtl"
      className="glass-tooltip pointer-events-none min-w-[230px] max-w-[310px] rounded-xl px-3 py-2 text-[11px] text-slate-800 dark:text-slate-100"
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-slate-200/70 pb-1 font-bold text-slate-900 dark:border-slate-700/70 dark:text-slate-50">
        <span>تاریخ: {toPersianDigits(String(label ?? ''))}</span>
        <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">قیمت (بازدهی)</span>
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const dk = String(entry.dataKey ?? '');
          const seriesId = dk.replace(/_(pct|cap|raw)$/, '');
          const meta = seriesById[seriesId];
          const row = entry.payload ?? {};
          const rawVal = Number(row[`${seriesId}_raw`] ?? NaN);
          const pctVal = Number(row[`${seriesId}_pct`] ?? NaN);
          const capVal = Number(row[`${seriesId}_cap`] ?? NaN);

          const rawFormatted = Number.isFinite(rawVal)
            ? meta?.unit === 'RIAL'
              ? formatMoney(rawVal, unit)
              : `${formatNumber(rawVal, 0)} واحد`
            : 'ناموجود';

          const secondaryFormatted =
            mode === 'FINAL_CAPITAL' && Number.isFinite(capVal)
              ? `${formatMoney(capVal, unit, { compact: true })} (${Number.isFinite(pctVal) ? formatPct(pctVal, 1, true) : '-'})`
              : Number.isFinite(pctVal)
              ? `(${formatPct(pctVal, 1, true)})`
              : '';

          return (
            <div key={`${seriesId}-${idx}`} className="flex items-center justify-between gap-2.5 leading-4">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.color || LINE_COLORS[seriesId] || '#0f766e' }}
                />
                <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                  {entry.name || meta?.nameFa || seriesId}
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-1 font-mono-num">
                <span className="font-bold text-slate-900 dark:text-white">{rawFormatted}</span>
                {secondaryFormatted && (
                  <span
                    className={`text-[10px] ${
                      pctVal >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {secondaryFormatted}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AssetComparisonPage: React.FC = () => {
  const { data, setAuditFormulaKey, syncMarketAdapters, syncFxAdapters } = useApp();
  const [range, setRange] = useState<RangeChoice>('5Y');
  const [mode, setMode] = useState<'RETURN_PCT' | 'FINAL_CAPITAL'>('RETURN_PCT');
  const [capitalInputDisplay, setCapitalInputDisplay] = useState<string>('100000000'); // Default 100M Toman
  const [syncing, setSyncing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'tedpix',
    'equal_weighted',
    'free_usd',
    'gold_18k',
    'emami_coin',
    'housing_tehran',
    'auto_index',
  ]);

  const unit = data?.settings.currencyUnit ?? 'TOMAN';
  const assetSeries = data?.assetSeries ?? [];

  const seriesById = useMemo(() => {
    const map: Record<string, AssetTimeSeries> = {};
    for (const s of assetSeries) {
      map[s.id] = s;
    }
    return map;
  }, [assetSeries]);

  const initialCapitalRial = useMemo(() => {
    const raw = Number(capitalInputDisplay);
    if (!Number.isFinite(raw) || raw <= 0) return 1_000_000_000;
    return displayAmountToRial(raw, unit);
  }, [capitalInputDisplay, unit]);

  const { startDate, endDate } = useMemo(() => {
    let maxDate = '2026-12-07';
    for (const s of assetSeries) {
      const lastPt = s.points[s.points.length - 1];
      if (lastPt && lastPt.date > maxDate) maxDate = lastPt.date;
    }
    const startMap: Record<RangeChoice, string> = {
      '1Y': '2025-03-21',
      '3Y': '2023-03-21',
      '5Y': '2021-03-21',
      '10Y': '2017-03-21',
    };
    return { startDate: startMap[range], endDate: maxDate };
  }, [range, assetSeries]);

  const visibleSeries = useMemo(
    () => assetSeries.filter((s) => selectedIds.includes(s.id)),
    [assetSeries, selectedIds]
  );

  const comparison = useMemo(
    () =>
      computeAssetComparison({
        seriesList: visibleSeries,
        startDate,
        endDate,
        initialCapitalRial,
      }),
    [visibleSeries, startDate, endDate, initialCapitalRial]
  );

  const latestBySeriesId = useMemo(() => {
    const map: Record<string, { value: number; date: string }> = {};
    for (const s of assetSeries) {
      const last = s.points[s.points.length - 1];
      if (last) map[s.id] = { value: last.value, date: last.date };
    }
    return map;
  }, [assetSeries]);

  if (!data) return null;

  const toggleAsset = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const handleSyncAssets = async () => {
    setSyncing(true);
    try {
      await syncFxAdapters();
      await syncMarketAdapters();
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = () => {
    const rows = comparison.rows.map((r) => {
      const latest = latestBySeriesId[r.id];
      const seriesObj = assetSeries.find((s) => s.id === r.id);
      return {
        دارایی: r.nameFa,
        قیمت_روز_مبنا: latest
          ? seriesObj?.unit === 'RIAL'
            ? moneyExportValue(latest.value, unit)
            : latest.value
          : null,
        تاریخ_آخرین_مشاهده: latest ? formatJalaliDate(latest.date) : '',
        بازدهی_درصدی: r.returnPct,
        ارزش_نهایی_سرمایه: moneyExportValue(r.finalCapitalRial, unit),
        واحد_پول: unitLabelFa(unit),
        سطح_اعتبار_داده: r.qualityLabelFa,
        منبع: r.source,
      };
    });
    exportRowsToExcel({ filename: 'fundevo-asset-comparison', sheetName: 'مقایسه دارایی‌ها', rows });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            مقایسه بازدهی بازارها و دارایی‌ها
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            ارزیابی عملکرد بلندمدت بورس در برابر دلار آزاد، طلا، سکه، مسکن تهران و خودرو با نمایش قیمت لحظه‌ای تاریخ در نمودار
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSyncAssets}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>به‌روزرسانی برخط از Tabloo / مسکن / تیندکس</span>
          </button>
          <button
            type="button"
            onClick={() => setAuditFormulaKey('ASSET_RETURN')}
            className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>فرمول بازدهی</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>خروجی Excel</span>
          </button>
        </div>
      </div>

      {/* Spot Price Basis Strip ("قیمت روز مبنا") */}
      <div className="glass-panel rounded-2xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            قیمت روز مبنا و واحد مرجع دارایی‌ها (برای راستی‌آزمایی محاسبات بازدهی)
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            نمایش بر حسب {unitLabelFa(unit)} (شاخص‌های بورسی بدون واحد پولی)
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {assetSeries.map((s) => {
            const latest = latestBySeriesId[s.id];
            return (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: LINE_COLORS[s.id] || '#334155' }}
                    />
                    <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">
                      {s.nameFa}
                    </span>
                  </div>
                  <DataFreshnessBadge
                    observedAt={latest?.date}
                    label={s.nameFa}
                    source={s.source}
                  />
                </div>
                <div className="mt-2 font-mono-num text-sm font-bold text-slate-900 dark:text-slate-50">
                  {latest
                    ? s.unit === 'RIAL'
                      ? formatMoney(latest.value, unit)
                      : `${formatNumber(latest.value, 0)} واحد`
                    : 'ناموجود'}
                </div>
                <div className="mt-1 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                  {ASSET_UNIT_DESC[s.id] ?? s.qualityLabelFa}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1 border-t border-slate-200/70 pt-1.5 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span className="font-mono-num">{latest ? formatJalaliDate(latest.date) : '-'}</span>
                  <span className="truncate" title={s.source}>{s.source}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="glass-panel space-y-4 rounded-2xl border p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="initial-capital" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              سرمایه اولیه ({unitLabelFa(unit)})
            </label>
            <input
              id="initial-capital"
              type="number"
              min="1"
              value={capitalInputDisplay}
              onChange={(e) => setCapitalInputDisplay(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-800/80"
            />
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              معادل: {formatMoney(initialCapitalRial, unit, { compact: true })}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">بازه زمانی مقایسه</div>
            <div className="mt-1.5 flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
              {(['1Y', '3Y', '5Y', '10Y'] as RangeChoice[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    range === r
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                  }`}
                >
                  {r === '1Y' ? '۱ سال' : r === '3Y' ? '۳ سال' : r === '5Y' ? '۵ سال' : '۱۰ سال'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">نوع نمایش نمودار</div>
            <div className="mt-1.5 flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setMode('RETURN_PCT')}
                className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  mode === 'RETURN_PCT'
                    ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                }`}
              >
                بازدهی درصدی (٪)
              </button>
              <button
                type="button"
                onClick={() => setMode('FINAL_CAPITAL')}
                className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  mode === 'FINAL_CAPITAL'
                    ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                }`}
              >
                ارزش سرمایه نهایی
              </button>
            </div>
          </div>
        </div>

        {/* Asset Toggle Buttons */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">انتخاب دارایی‌ها:</span>
          {assetSeries.map((s) => {
            const active = selectedIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleAsset(s.id)}
                className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-teal-600 bg-teal-50/90 text-teal-800 hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:bg-teal-900/70'
                    : 'border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
                }`}
              >
                {s.nameFa}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Chart wrapped in WidgetCard */}
      <WidgetCard
        widgetId="assets-comparison-chart"
        title="مقایسه بازدهی دارایی‌های موازی"
        subtitle="با حرکت نشانگر ماوس روی نمودار، قیمت دقیق آن تاریخ به همراه درصد بازدهی نمایش داده می‌شود"
      >
        <div className="h-80 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={comparison.chartSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis dataKey="jalaliDate" tick={{ fontSize: 11 }} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(val) =>
                  mode === 'RETURN_PCT'
                    ? `${toPersianDigits(val)}٪`
                    : `${toPersianDigits(rialToDisplayAmount(Number(val), unit).div(1e6).toFixed(0))}M`
                }
              />
              <Tooltip
                wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                content={<AssetGlassTooltip seriesById={seriesById} unit={unit} mode={mode} />}
              />
              <Legend />
              {visibleSeries.map((s) => (
                <Line
                  key={s.id}
                  type="monotone"
                  dataKey={mode === 'RETURN_PCT' ? `${s.id}_pct` : `${s.id}_cap`}
                  name={s.nameFa}
                  stroke={LINE_COLORS[s.id] || '#334155'}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </WidgetCard>

      {/* Results Table with Data Credibility Provenance */}
      <div className="glass-panel rounded-2xl border p-5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          جدول مقایسه بازدهی و سطح اعتبار داده‌ها
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 font-medium">دارایی</th>
                <th className="py-2.5 font-medium">قیمت روز مبنا (آخرین مشاهده)</th>
                <th className="py-2.5 font-medium">بازدهی قیمتی</th>
                <th className="py-2.5 font-medium">ارزش نهایی سرمایه ({unitLabelFa(unit)})</th>
                <th className="py-2.5 font-medium">بازدهی با احتساب سود نقدی</th>
                <th className="py-2.5 font-medium">سطح اعتبار داده</th>
                <th className="py-2.5 font-medium">منبع</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
              {comparison.rows.map((row) => {
                const latest = latestBySeriesId[row.id];
                const seriesObj = assetSeries.find((s) => s.id === row.id);
                return (
                  <tr key={row.id} className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                    <td className="py-3 font-bold text-slate-900 dark:text-slate-100">{row.nameFa}</td>
                    <td className="py-3 font-mono-num text-slate-800 dark:text-slate-200">
                      {latest ? (
                        <div>
                          <div className="font-semibold">
                            {seriesObj?.unit === 'RIAL'
                              ? formatMoney(latest.value, unit)
                              : `${formatNumber(latest.value, 0)} واحد`}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatJalaliDate(latest.date)}
                          </div>
                        </div>
                      ) : (
                        'ناموجود'
                      )}
                    </td>
                    <td className="py-3 font-mono-num font-bold text-teal-700 dark:text-teal-400">
                      {formatPct(row.returnPct, 1, true)}
                    </td>
                    <td className="py-3 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(row.finalCapitalRial, unit, { compact: true })}
                    </td>
                    <td className="py-3 font-mono-num text-slate-700 dark:text-slate-300">
                      {row.totalReturnPct !== undefined ? formatPct(row.totalReturnPct, 1, true) : 'ندارد'}
                    </td>
                    <td className="py-3">
                      <span
                        className={`font-medium ${
                          row.qualityTier === 'ESTIMATED_LISTING'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {row.qualityLabelFa}
                      </span>
                    </td>
                    <td className="py-3 text-slate-500 dark:text-slate-400">{row.source}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
