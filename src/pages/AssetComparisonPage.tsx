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
import { Calculator, Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeAssetComparison } from '../domain/assets';
import {
  displayAmountToRial,
  formatMoney,
  formatPct,
  rialToDisplayAmount,
  toPersianDigits,
  unitLabelFa,
} from '../domain/currency';
import { exportRowsToExcel, moneyExportValue } from '../utils/exporters';

const LINE_COLORS: Record<string, string> = {
  tedpix: '#0f766e',
  equal_weighted: '#0284c7',
  free_usd: '#16a34a',
  gold_18k: '#d97706',
  emami_coin: '#b45309',
  housing_tehran: '#7c3aed',
  auto_index: '#dc2626',
};

type RangeChoice = '1Y' | '3Y' | '5Y' | '10Y';

export const AssetComparisonPage: React.FC = () => {
  const { data, setAuditFormulaKey } = useApp();
  const [range, setRange] = useState<RangeChoice>('5Y');
  const [mode, setMode] = useState<'RETURN_PCT' | 'FINAL_CAPITAL'>('RETURN_PCT');
  const [capitalInputDisplay, setCapitalInputDisplay] = useState<string>('100000000'); // Default 100M Toman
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

  const initialCapitalRial = useMemo(() => {
    const raw = Number(capitalInputDisplay);
    if (!Number.isFinite(raw) || raw <= 0) return 1_000_000_000;
    return displayAmountToRial(raw, unit);
  }, [capitalInputDisplay, unit]);

  const { startDate, endDate } = useMemo(() => {
    const end = '2026-12-06';
    const startMap: Record<RangeChoice, string> = {
      '1Y': '2025-03-21',
      '3Y': '2023-03-21',
      '5Y': '2021-03-21',
      '10Y': '2017-03-21',
    };
    return { startDate: startMap[range], endDate: end };
  }, [range]);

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

  if (!data) return null;

  const toggleAsset = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const handleExport = () => {
    const rows = comparison.rows.map((r) => ({
      دارایی: r.nameFa,
      بازدهی_درصدی: r.returnPct,
      ارزش_نهایی_سرمایه: moneyExportValue(r.finalCapitalRial, unit),
      واحد_پول: unitLabelFa(unit),
      سطح_اعتبار_داده: r.qualityLabelFa,
      منبع: r.source,
    }));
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
            ارزیابی عملکرد بلندمدت بورس در برابر دلار آزاد، طلا، سکه، مسکن و خودرو با تفکیک سطح اعتبار داده‌ها
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setAuditFormulaKey('ASSET_RETURN')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>فرمول بازدهی و سرمایه</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>خروجی Excel</span>
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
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
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              معادل: {formatMoney(initialCapitalRial, unit, { compact: true })}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">بازه زمانی مقایسه</div>
            <div className="mt-1.5 flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['1Y', '3Y', '5Y', '10Y'] as RangeChoice[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    range === r
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {r === '1Y' ? '۱ سال' : r === '3Y' ? '۳ سال' : r === '5Y' ? '۵ سال' : '۱۰ سال'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">نوع نمایش نمودار</div>
            <div className="mt-1.5 flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode('RETURN_PCT')}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                  mode === 'RETURN_PCT'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                بازدهی درصدی (٪)
              </button>
              <button
                type="button"
                onClick={() => setMode('FINAL_CAPITAL')}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                  mode === 'FINAL_CAPITAL'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                ارزش سرمایه نهایی
              </button>
            </div>
          </div>
        </div>

        {/* Asset Toggle Buttons */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">انتخاب دارایی‌ها:</span>
          {assetSeries.map((s) => {
            const active = selectedIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleAsset(s.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-300'
                    : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {s.nameFa}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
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
                formatter={(val, name) => {
                  const numVal = Number(val ?? 0);
                  const label = String(name ?? '');
                  return mode === 'RETURN_PCT'
                    ? [formatPct(numVal, 1, true), label]
                    : [formatMoney(numVal, unit, { compact: true }), label];
                }}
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
                  dot={{ r: 2.5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Results Table with Data Credibility Provenance */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          جدول مقایسه بازدهی و سطح اعتبار داده‌ها
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 font-medium">دارایی</th>
                <th className="py-2.5 font-medium">بازدهی قیمتی</th>
                <th className="py-2.5 font-medium">ارزش نهایی سرمایه ({unitLabelFa(unit)})</th>
                <th className="py-2.5 font-medium">بازدهی با احتساب سود نقدی</th>
                <th className="py-2.5 font-medium">سطح اعتبار داده</th>
                <th className="py-2.5 font-medium">منبع</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {comparison.rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-3 font-bold text-slate-900 dark:text-slate-100">{row.nameFa}</td>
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
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
