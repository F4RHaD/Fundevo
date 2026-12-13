import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, TrendingDown, TrendingUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { HelpTip } from '../components/HelpTip';
import { WidgetCard } from '../components/WidgetCard';
import { formatMoney, formatNumber, formatPct, toPersianDigits } from '../domain/currency';
import { formatJalaliDateTime } from '../domain/jalali';
import { computeGoldMacroGauge } from '../domain/macroAndFx';

export const GoldCommoditiesPage: React.FC = () => {
  const { data, syncGoldMacro, saveGoldMacroAssumptions } = useApp();
  const macro = data?.goldMacro;

  const [etfFlowInput, setEtfFlowInput] = useState<number>(macro?.goldEtfFlowBillionUsd ?? 4.8);
  const [cbDemandInput, setCbDemandInput] = useState<number>(macro?.centralBankDemandTonnesAnnual ?? 980);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (macro) {
      setEtfFlowInput(macro.goldEtfFlowBillionUsd);
      setCbDemandInput(macro.centralBankDemandTonnesAnnual);
    }
  }, [macro?.goldEtfFlowBillionUsd, macro?.centralBankDemandTonnesAnnual]);

  const gaugeEval = useMemo(() => {
    if (!macro) return null;
    return computeGoldMacroGauge({
      ...macro,
      goldEtfFlowBillionUsd: etfFlowInput,
      centralBankDemandTonnesAnnual: cbDemandInput,
    });
  }, [macro, etfFlowInput, cbDemandInput]);

  const unit = data?.settings.currencyUnit ?? 'TOMAN';
  const freeUsdRial = data?.latestRates.freeUsd?.rateValueRial ?? 0;

  const bubbleRows = useMemo(() => {
    if (!data || !macro?.goldUsdPerOz || !freeUsdRial) return [];
    const ozGrams = 31.1034768;
    const gold18kSeries = data.assetSeries.find((s) => s.id === 'gold_18k');
    const coinSeries = data.assetSeries.find((s) => s.id === 'emami_coin');
    const spot18kRial = gold18kSeries?.points[gold18kSeries.points.length - 1]?.value ?? null;
    const spotCoinRial = coinSeries?.points[coinSeries.points.length - 1]?.value ?? null;

    const intrinsic18kRial = Math.round((macro.goldUsdPerOz / ozGrams) * 0.75 * freeUsdRial);
    const intrinsicCoinRial = Math.round((macro.goldUsdPerOz / ozGrams) * 8.133 * 0.9 * freeUsdRial);

    const calcBubble = (spot: number | null, intrinsic: number) =>
      spot !== null && intrinsic > 0 ? ((spot - intrinsic) / intrinsic) * 100 : null;

    return [
      {
        id: 'gold_18k',
        labelFa: 'هر گرم طلای ۱۸ عیار',
        spotRial: spot18kRial,
        intrinsicRial: intrinsic18kRial,
        bubbleRial: spot18kRial !== null ? spot18kRial - intrinsic18kRial : null,
        bubblePct: calcBubble(spot18kRial, intrinsic18kRial),
        source: gold18kSeries?.source ?? 'Tabloo',
      },
      {
        id: 'emami_coin',
        labelFa: 'سکه تمام بهار آزادی (امامی)',
        spotRial: spotCoinRial,
        intrinsicRial: intrinsicCoinRial,
        bubbleRial: spotCoinRial !== null ? spotCoinRial - intrinsicCoinRial : null,
        bubblePct: calcBubble(spotCoinRial, intrinsicCoinRial),
        source: coinSeries?.source ?? 'Tabloo',
      },
    ];
  }, [data, macro?.goldUsdPerOz, freeUsdRial]);

  if (!data || !macro || !gaugeEval) return null;

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncGoldMacro();
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveAssumptions = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveGoldMacroAssumptions({
        goldEtfFlowBillionUsd: etfFlowInput,
        centralBankDemandTonnesAnnual: cbDemandInput,
      });
    } finally {
      setSaving(false);
    }
  };

  // Semi-circular SVG gauge angle math: score 0 -> left (-180 deg), score 100 -> right (0 deg)
  const clampedScore = Math.max(0, Math.min(100, gaugeEval.score));
  const angleRad = Math.PI - (clampedScore / 100) * Math.PI;
  const cx = 160;
  const cy = 150;
  const radius = 112;
  const needleLen = 96;
  const nx = cx + needleLen * Math.cos(angleRad);
  const ny = cy - needleLen * Math.sin(angleRad);

  const regimeColorClass =
    gaugeEval.regime === 'STRONGLY_BULLISH' || gaugeEval.regime === 'BULLISH'
      ? 'text-emerald-700 dark:text-emerald-400'
      : gaugeEval.regime === 'NEUTRAL'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-rose-700 dark:text-rose-400';

  const arcSegment = (startPct: number, endPct: number, color: string) => {
    const a1 = Math.PI - (startPct / 100) * Math.PI;
    const a2 = Math.PI - (endPct / 100) * Math.PI;
    const x1 = cx + radius * Math.cos(a1);
    const y1 = cy - radius * Math.sin(a1);
    const x2 = cx + radius * Math.cos(a2);
    const y2 = cy - radius * Math.sin(a2);
    return (
      <path
        key={`${startPct}-${endPct}`}
        d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`}
        fill="none"
        stroke={color}
        strokeWidth="22"
        strokeLinecap="butt"
      />
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            رصد جهانی طلا، نقره، مس و گیج چشم‌انداز کلان (Gold Macro Gauge)
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            تحلیل متغیرهای کلیدی تعیین‌کننده قیمت اونس جهانی طلا: نرخ بهره واقعی (DFII10)، شاخص دلار (DXY)، نرخ فدرال‌رزرو، ETFها و بانک‌های مرکزی
          </p>
        </div>
        <div className="flex items-center gap-3">
          <DataFreshnessBadge
            observedAt={macro.updatedAt}
            label="داده‌های کلان طلا"
            source="Yahoo Finance + FRED"
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            بروزرسانی: {formatJalaliDateTime(macro.updatedAt)}
          </span>
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>به‌روزرسانی برخط (Yahoo + FRED)</span>
          </button>
        </div>
      </div>

      {/* Top Grid: Semi-Circular SVG Gauge + Interactive ETF/CB Controls */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <WidgetCard
          widgetId="gold-macro-gauge"
          title="دماسنج کلان طلا و فلزات گرانبها"
          subtitle="گیج چشم‌انداز اونس XAU بر اساس متغیرهای کلان"
          headerExtra={
            <div className="flex items-center gap-1.5">
              <HelpTip
                title="نحوه امتیازدهی گیج طلا"
                description="امتیاز از ۰ (بسیار نزولی) تا ۱۰۰ (بسیار صعودی) از ترکیب وزنی نرخ بهره واقعی ۱۰ ساله آمریکا، شاخص دلار جهانی DXY، شکاف نرخ بهره و تورم آمریکا، اوراق ۱۰ ساله، جریان پول ETF و خرید بانک‌های مرکزی محاسبه می‌شود."
              />
              <span className={`text-xs font-bold ${regimeColorClass}`}>{gaugeEval.regimeLabelFa}</span>
            </div>
          }
          className="lg:col-span-6"
          bodyClassName="flex flex-col items-center justify-between"
        >
          {/* Custom Semi-Circular SVG Gauge */}
          <div className="my-4 w-full max-w-[340px]">
            <svg viewBox="0 0 320 180" className="w-full overflow-visible" role="img" aria-label={`امتیاز چشم‌انداز طلا ${gaugeEval.score} از ۱۰۰`}>
              {/* 5 Regime Arcs */}
              {arcSegment(0, 25, '#be123c')}
              {arcSegment(26, 41, '#d97706')}
              {arcSegment(42, 59, '#64748b')}
              {arcSegment(60, 75, '#0284c7')}
              {arcSegment(76, 100, '#059669')}

              {/* Labels */}
              <text x="48" y="172" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="currentColor" className="text-rose-700 dark:text-rose-400">
                نزولی قوی
              </text>
              <text x="160" y="20" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="currentColor" className="text-slate-500 dark:text-slate-400">
                خنثی
              </text>
              <text x="272" y="172" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="currentColor" className="text-emerald-700 dark:text-emerald-400">
                صعودی قوی
              </text>

              {/* Needle */}
              <line
                x1={cx}
                y1={cy}
                x2={nx.toFixed(1)}
                y2={ny.toFixed(1)}
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                className="text-slate-900 dark:text-slate-100"
              />
              <circle cx={cx} cy={cy} r="7" fill="currentColor" className="text-teal-700 dark:text-teal-400" />
            </svg>

            <div className="mt-2 text-center">
              <div className={`font-mono-num text-3xl font-extrabold ${regimeColorClass}`}>
                {toPersianDigits(gaugeEval.score)} / ۱۰۰
              </div>
              <div className="mt-1 text-xs font-bold text-slate-800 dark:text-slate-200">
                {gaugeEval.regimeLabelFa}
              </div>
            </div>
          </div>

          <p className="w-full rounded-xl bg-white/55 p-3 text-xs leading-6 text-slate-600 dark:bg-slate-950/45 dark:text-slate-300">
            {gaugeEval.summaryFa}
          </p>
        </WidgetCard>

        {/* Interactive Assumptions + Cross-Commodity Signals */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleSaveAssumptions}
            className="glass-panel rounded-2xl border p-5 space-y-4"
          >
            <div className="border-b border-slate-200/70 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                متغیرهای تقاضای نهادی و بانک‌های مرکزی (تنظیم‌پذیر)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                تغییر اعداد زیر بلافاصله گیج چشم‌انداز طلا را بازمحاسبه می‌کند.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div>
                <div className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                  <label htmlFor="gold-etf-flow">خالص ورود ETFهای طلا (میلیارد دلار)</label>
                  <HelpTip
                    title="جریان پول صندوق‌های طلا (ETF)"
                    description="گزارش فصلی شورای جهانی طلا از ورود یا خروج سرمایه نهادی به ETFهای با پشتوانه طلا."
                  />
                </div>
                <input
                  id="gold-etf-flow"
                  type="number"
                  step="0.5"
                  value={etfFlowInput}
                  onChange={(e) => setEtfFlowInput(Number(e.target.value) || 0)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-sm font-semibold dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>

              <div>
                <div className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                  <label htmlFor="gold-cb-demand">خرید سالانه بانک‌های مرکزی (تن)</label>
                  <HelpTip
                    title="تقاضای بانک‌های مرکزی"
                    description="خرید خالص سالانه بانک‌های مرکزی جهان؛ مقادیر بالای ۸۵۰ تن در سال نشان‌دهنده تقاضای ساختاری بسیار قوی است."
                  />
                </div>
                <input
                  id="gold-cb-demand"
                  type="number"
                  min="0"
                  step="25"
                  value={cbDemandInput}
                  onChange={(e) => setCbDemandInput(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-sm font-semibold dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'در حال ذخیره...' : 'ذخیره مفروضات کلان طلا'}</span>
              </button>
            </div>
          </form>

          {/* Cross-Asset Ratios */}
          <div className="glass-panel rounded-2xl border p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              نسبت‌های کلیدی کامودیتی‌ها و ریسک کلان
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                <div className="text-slate-500 dark:text-slate-400">نسبت طلا به نقره (Gold/Silver Ratio)</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                  {gaugeEval.goldSilverRatio !== null ? formatNumber(gaugeEval.goldSilverRatio, 1) : 'ناموجود'}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  محدوده تاریخی متعادل: ۶۵ تا ۸۰
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                <div className="text-slate-500 dark:text-slate-400">تورم ایران (مرکز آمار ایران - کل کشور)</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-teal-700 dark:text-teal-400">
                  سالانه: {macro.iranInflationYoYPct !== null ? formatPct(macro.iranInflationYoYPct, 1) : 'ناموجود'}
                </div>
                <div className="mt-1 font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                  نقطه‌به‌نقطه: {formatPct(macro.iranInflationPointToPointPct ?? 91.0, 1)} · ماهانه: {formatPct(macro.iranInflationMonthlyPct ?? 4.7, 1)}
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/70 bg-white/55 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/45 dark:text-slate-300">
              سیگنال چرخه مس و طلا: <span className="font-semibold">{gaugeEval.copperGoldSignalFa}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Live Spot & Macro Cards */}
      <section aria-label="داده‌های زنده طلا، کامودیتی‌ها و نرخ‌های کلان آمریکا">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="glass-panel rounded-2xl border p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">اونس جهانی طلا (XAU)</div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-50" dir="ltr">
              ${formatNumber(macro.goldUsdPerOz, 1)}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px]">
              <span className={macro.goldChangePct !== null && macro.goldChangePct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                {macro.goldChangePct !== null ? formatPct(macro.goldChangePct, 2, true) : '—'}
              </span>
              <span className="text-slate-400">{macro.sources.gold ?? 'Yahoo GC=F'}</span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">اونس نقره (XAG)</div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-50" dir="ltr">
              ${formatNumber(macro.silverUsdPerOz, 2)}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px]">
              <span className={macro.silverChangePct !== null && macro.silverChangePct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                {macro.silverChangePct !== null ? formatPct(macro.silverChangePct, 2, true) : '—'}
              </span>
              <span className="text-slate-400">{macro.sources.silver ?? 'Yahoo SI=F'}</span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">مس جهانی (HG / lb)</div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-50" dir="ltr">
              ${formatNumber(macro.copperUsdPerLb, 2)}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px]">
              <span className={macro.copperChangePct !== null && macro.copperChangePct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                {macro.copperChangePct !== null ? formatPct(macro.copperChangePct, 2, true) : '—'}
              </span>
              <span className="text-slate-400">{macro.sources.copper ?? 'Yahoo HG=F'}</span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">شاخص دلار (DXY)</div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-50">
              {formatNumber(macro.dxyIndex, 2)}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px]">
              <span className={macro.dxyChangePct !== null && macro.dxyChangePct >= 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                {macro.dxyChangePct !== null ? formatPct(macro.dxyChangePct, 2, true) : '—'}
              </span>
              <span className="text-slate-400">{macro.sources.dxy ?? 'Yahoo DX-Y.NYB'}</span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">بازده اوراق ۱۰ ساله آمریکا (US10Y)</div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-50">
              {formatPct(macro.us10yYieldPct, 2)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">{macro.sources.us10y ?? 'FRED DGS10'}</div>
          </div>

          <div className="glass-panel rounded-2xl border p-4">
            <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <span>نرخ بهره واقعی ۱۰ ساله (DFII10)</span>
              <HelpTip
                title="قوی‌ترین متغیر همبسته معکوس با طلا"
                description="بازده اوراق محافظت‌شده از تورم (TIPS) آمریکا. هرچه این نرخ پایین‌تر باشد، هزینه فرصت نگهداری طلا کمتر و طلا جذاب‌تر می‌شود."
              />
            </div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-teal-700 dark:text-teal-400">
              {formatPct(macro.us10yRealRatePct, 2)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">{macro.sources.dfii10 ?? 'FRED DFII10'}</div>
          </div>

          <div className="glass-panel rounded-2xl border p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">نرخ بهره فدرال‌رزرو (USINTR)</div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-50">
              {formatPct(macro.usFedFundsPct, 2)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">{macro.sources.fedFunds ?? 'FRED FEDFUNDS'}</div>
          </div>

          <div className="glass-panel rounded-2xl border p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">تورم سالانه آمریکا (USIRYY)</div>
            <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-50">
              {formatPct(macro.usCpiYoYPct, 2)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">{macro.sources.usCpi ?? 'FRED CPIAUCSL'}</div>
          </div>
        </div>
      </section>

      {/* Domestic Gold & Coin Intrinsic vs Spot Bubble Table */}
      <WidgetCard
        widgetId="gold-bubble-table"
        title="حباب سکه امامی، طلای ۱۸ عیار و اونس جهانی"
        subtitle={`مبنای ارزش ذاتی: اونس طلا (${macro.goldUsdPerOz ? `$${formatNumber(macro.goldUsdPerOz, 1)}` : '—'}) × دلار آزاد (${freeUsdRial ? formatMoney(freeUsdRial, unit) : '—'})`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 font-medium">دارایی</th>
                <th className="py-2.5 font-medium">قیمت روز بازار</th>
                <th className="py-2.5 font-medium">ارزش ذاتی دلاری (بدون حباب)</th>
                <th className="py-2.5 font-medium">حباب قیمتی</th>
                <th className="py-2.5 font-medium">درصد حباب</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
              {bubbleRows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                  <td className="py-3 font-bold text-slate-900 dark:text-slate-100">{row.labelFa}</td>
                  <td className="py-3 font-mono-num font-semibold">
                    {row.spotRial !== null ? formatMoney(row.spotRial, unit) : 'ناموجود'}
                  </td>
                  <td className="py-3 font-mono-num text-slate-700 dark:text-slate-300">
                    {formatMoney(row.intrinsicRial, unit)}
                  </td>
                  <td className="py-3 font-mono-num">
                    {row.bubbleRial !== null ? formatMoney(row.bubbleRial, unit) : '—'}
                  </td>
                  <td
                    className={`py-3 font-mono-num font-bold ${
                      (row.bubblePct ?? 0) > 10
                        ? 'text-rose-700 dark:text-rose-400'
                        : (row.bubblePct ?? 0) > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {row.bubblePct !== null ? formatPct(row.bubblePct, 1, true) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </WidgetCard>

      {/* Factor-by-Factor Driver Attribution Table */}
      <section className="glass-panel rounded-2xl border p-5">
        <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
          تفکیک وزن و جهت اثرگذاری متغیرها بر گیج چشم‌انداز طلا
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 font-medium">عامل کلان</th>
                <th className="py-2.5 font-medium">مقدار فعلی</th>
                <th className="py-2.5 font-medium">سیگنال برای طلا</th>
                <th className="py-2.5 font-medium">اثر امتیازی</th>
                <th className="py-2.5 font-medium">تفسیر تحلیلی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
              {gaugeEval.drivers.map((drv) => (
                <tr key={drv.key} className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                  <td className="py-3 font-bold text-slate-900 dark:text-slate-100">{drv.labelFa}</td>
                  <td className="py-3 font-mono-num font-semibold" dir="ltr">
                    {toPersianDigits(drv.currentValueLabel)}
                  </td>
                  <td className="py-3">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        drv.signal === 'BULLISH'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : drv.signal === 'BEARISH'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {drv.signal === 'BULLISH' ? (
                        <>
                          <TrendingUp className="h-3.5 w-3.5" />
                          <span>حمایتی (صعودی)</span>
                        </>
                      ) : drv.signal === 'BEARISH' ? (
                        <>
                          <TrendingDown className="h-3.5 w-3.5" />
                          <span>فشار (نزولی)</span>
                        </>
                      ) : (
                        <span>خنثی</span>
                      )}
                    </span>
                  </td>
                  <td
                    className={`py-3 font-mono-num font-bold ${
                      drv.scoreDelta > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : drv.scoreDelta < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {drv.scoreDelta > 0 ? `+${toPersianDigits(drv.scoreDelta)}` : toPersianDigits(drv.scoreDelta)}
                  </td>
                  <td className="py-3 text-slate-600 dark:text-slate-300">{drv.explanationFa}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
