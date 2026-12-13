import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calculator, Download, Printer, Save, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { HelpTip } from '../components/HelpTip';
import { SymbolSearchSelect } from '../components/SymbolSearchSelect';
import { WidgetCard } from '../components/WidgetCard';
import { formatMoney, formatNumber, formatPct, toPersianDigits, unitLabelFa } from '../domain/currency';
import { formatJalaliDateTime } from '../domain/jalali';
import { buildThreeStatementForecast } from '../domain/modeling';
import { analyzeDilution, computeSensitivityMatrix, computeValuation, solveReverseDCF } from '../domain/valuation';
import type { OperationalDriverAssumptions, ScenarioAssumptionOverrides } from '../domain/types';
import { exportRowsToExcel, moneyExportValue } from '../utils/exporters';

type DetailTab = 'LIQUIDITY' | 'STATEMENTS' | 'QUALITY' | 'MODEL' | 'VALUATION' | 'PEERS';

export const CompanyDetailPage: React.FC = () => {
  const {
    data,
    selectedCompanyId,
    setSelectedCompanyId,
    toggleWatchlist,
    saveCompanyModel,
    setAuditFormulaKey,
    setActiveSection,
  } = useApp();

  const [activeTab, setActiveTab] = useState<DetailTab>('VALUATION');
  const [draftAssumptions, setDraftAssumptions] = useState<OperationalDriverAssumptions | null>(null);
  const [draftWacc, setDraftWacc] = useState<number>(34);
  const [draftTerminalG, setDraftTerminalG] = useState<number>(20);
  const [draftScenarios, setDraftScenarios] = useState<ScenarioAssumptionOverrides[]>([]);
  const [snapshots, setSnapshots] = useState<{ id: string; created_at: string; summary: string }[]>([]);
  const [savingModel, setSavingModel] = useState(false);

  // Dilution Calculator local state
  const [newSharesPct, setNewSharesPct] = useState<number>(50);
  const [raiseMethod, setRaiseMethod] = useState<'RETAINED' | 'CASH'>('RETAINED');

  const analyzed = useMemo(() => {
    if (!data) return null;
    return (
      data.analyzedCompanies.find((a) => a.company.id === selectedCompanyId) ??
      data.analyzedCompanies[0] ??
      null
    );
  }, [data, selectedCompanyId]);

  useEffect(() => {
    if (!analyzed) return;
    setDraftAssumptions({ ...analyzed.company.modelAssumptions });
    setDraftWacc(analyzed.company.valuationParams.waccPct);
    setDraftTerminalG(analyzed.company.valuationParams.terminalGrowthPct);
    setDraftScenarios(analyzed.company.scenarios.map((s) => ({ ...s })));

    fetch(`/api/companies/${analyzed.company.id}/snapshots`)
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.snapshots)) setSnapshots(j.snapshots);
      })
      .catch(() => setSnapshots([]));
  }, [analyzed?.company.id]);

  const unit = data?.settings.currencyUnit ?? 'TOMAN';
  const baseFxRial = data?.latestRates.centerRemittanceUsd?.rateValueRial ?? 1_995_239;
  const company = analyzed?.company ?? null;
  const latestStmt = company ? company.statements[company.statements.length - 1] : null;
  const inWatchlist = company && data ? data.watchlist.includes(company.id) : false;

  // Live reactive forecast & valuation from user-edited draft assumptions
  const liveForecast = useMemo(() => {
    if (!company || !latestStmt || !draftAssumptions) return [];
    return buildThreeStatementForecast({
      latestStatement: latestStmt,
      industry: company.industry,
      assumptions: draftAssumptions,
      baseFxRateRial: baseFxRial,
    });
  }, [latestStmt, company, draftAssumptions, baseFxRial]);

  const liveValuation = useMemo(() => {
    if (!company || !latestStmt || !analyzed) return null;
    const navTotalRial =
      latestStmt.listedPortfolioFairValueRial !== undefined ||
      latestStmt.unlistedInvestmentsFairValueRial !== undefined
        ? (latestStmt.listedPortfolioFairValueRial ?? 0) +
          (latestStmt.unlistedInvestmentsFairValueRial ?? 0) +
          latestStmt.cashAndEquivalents -
          latestStmt.totalLiabilities
        : undefined;

    return computeValuation({
      industry: company.industry,
      forecastRows: liveForecast,
      inputs: {
        currentPriceRial: company.currentPriceRial,
        sharesOutstanding: company.sharesOutstanding,
        netDebtRial: analyzed.ratios.netDebtRial,
        minorityInterestRial: latestStmt.minorityInterest,
        preferredEquityRial: latestStmt.preferredEquity,
        waccPct: draftWacc,
        terminalGrowthPct: draftTerminalG,
        costOfEquityPct: company.valuationParams.costOfEquityPct,
        requiredMarginOfSafetyPct: company.valuationParams.requiredMosPct,
        peerMedianPE: company.valuationParams.peerMedianPE,
        peerMedianPB: company.valuationParams.peerMedianPB,
        peerMedianEvEbitda: company.valuationParams.peerMedianEvEbitda,
        forwardNetIncomeRial: liveForecast[0]?.netIncomeRial ?? latestStmt.netIncomeAttributableToParent,
        normalizedNetIncomeRial: analyzed.ratios.normalizedNetIncomeRial,
        commonEquityRial: latestStmt.commonEquity,
        revenueRial: latestStmt.revenue,
        ebitdaRial: latestStmt.operatingIncome + latestStmt.depreciationAmortization,
        latestDpsRial:
          company.sharesOutstanding > 0 ? Math.round(latestStmt.dividendsPaid / company.sharesOutstanding) : 0,
        fcffForecastsRial: liveForecast.map((r) => r.fcffRial),
        combinedRatioPct: analyzed.ratios.combinedRatioPct,
        solvencyMarginPct: latestStmt.solvencyMarginPct ?? null,
        navTotalRial,
        holdingDiscountPct: latestStmt.holdingDiscountPct,
        sotpSegments: company.valuationParams.sotpSegments,
        liveTtmEpsRial: company.liveTtmEpsRial,
        liveTsetmcPE: company.liveTsetmcPE,
      },
    });
  }, [company, latestStmt, analyzed, liveForecast, draftWacc, draftTerminalG]);

  const symbolOptions = useMemo(
    () =>
      (data?.analyzedCompanies ?? []).map((a) => ({
        id: a.company.id,
        symbol: a.company.symbol,
        nameFa: a.company.nameFa,
        industryLabelFa: a.company.industryLabelFa,
        inWatchlist: (data?.watchlist ?? []).includes(a.company.id),
      })),
    [data?.analyzedCompanies, data?.watchlist]
  );

  const footballFieldData = useMemo(() => {
    if (!company || !liveValuation || !analyzed) return [];
    return [
      { method: 'قیمت فعلی بازار', value: company.currentPriceRial },
      ...(liveValuation.dcfIntrinsicPerShareRial !== null
        ? [{ method: 'DCF (تنزیل جریان نقد)', value: liveValuation.dcfIntrinsicPerShareRial }]
        : []),
      ...(liveValuation.peRelativePerShareRial !== null
        ? [{ method: 'P/E نسبی صنعت', value: liveValuation.peRelativePerShareRial }]
        : []),
      ...(liveValuation.navPerShareRial !== null || liveValuation.bookValuePerShareRial !== null
        ? [
            {
              method: liveValuation.navPerShareRial !== null ? 'NAV هر سهم' : 'ارزش دفتری (BVPS)',
              value: (liveValuation.navPerShareRial ?? liveValuation.bookValuePerShareRial) || 0,
            },
          ]
        : []),
      ...(analyzed.scenarioValues.bearPerShareRial !== null
        ? [{ method: 'سناریوی بدبینانه (Bear)', value: analyzed.scenarioValues.bearPerShareRial }]
        : []),
      ...(analyzed.scenarioValues.basePerShareRial !== null
        ? [{ method: 'سناریوی پایه (Base)', value: analyzed.scenarioValues.basePerShareRial }]
        : []),
      ...(analyzed.scenarioValues.bullPerShareRial !== null
        ? [{ method: 'سناریوی خوش‌بینانه (Bull)', value: analyzed.scenarioValues.bullPerShareRial }]
        : []),
    ];
  }, [company, liveValuation, analyzed]);

  const liveReverseDcf = useMemo(() => {
    if (!company || !draftAssumptions) return null;
    return solveReverseDCF({
      company: {
        ...company,
        modelAssumptions: draftAssumptions,
        valuationParams: { ...company.valuationParams, waccPct: draftWacc, terminalGrowthPct: draftTerminalG },
      },
      baseFxRateRial: baseFxRial,
    });
  }, [company, draftAssumptions, draftWacc, draftTerminalG, baseFxRial]);

  const sensitivityMatrix = useMemo(() => {
    if (!company || !draftAssumptions) return [];
    return computeSensitivityMatrix({
      company: {
        ...company,
        modelAssumptions: draftAssumptions,
      },
      baseFxRateRial: baseFxRial,
      waccValuesPct: [draftWacc - 4, draftWacc - 2, draftWacc, draftWacc + 2, draftWacc + 4],
      terminalGrowthValuesPct: [draftTerminalG - 3, draftTerminalG - 1.5, draftTerminalG, draftTerminalG + 1.5],
    });
  }, [company, draftAssumptions, baseFxRial, draftWacc, draftTerminalG]);

  const peerCompanies = useMemo(() => {
    if (!data || !company) return [];
    return data.analyzedCompanies.filter(
      (a) => a.company.industry === company.industry || a.company.id === company.id
    );
  }, [data, company]);

  const dilutionResult = useMemo(() => {
    if (!company || !latestStmt || !liveValuation) {
      return {
        newTotalShares: 0,
        dilutionPct: 0,
        oldEpsRial: 0,
        newEpsRial: 0,
        oldValuePerShareRial: 0,
        theoreticalExRightValuePerShareRial: 0,
      };
    }
    const added = Math.round(company.sharesOutstanding * (newSharesPct / 100));
    const cashRaised = raiseMethod === 'CASH' ? added * 1000 : 0; // Nominal 1000 Rial par value
    return analyzeDilution({
      oldShares: company.sharesOutstanding,
      newSharesAdded: added,
      netIncomeRial: latestStmt.netIncomeAttributableToParent,
      equityValueBeforeRial: (liveValuation.primaryIntrinsicPerShareRial ?? company.currentPriceRial) * company.sharesOutstanding,
      cashRaisedRial: cashRaised,
    });
  }, [company, latestStmt, liveValuation, newSharesPct, raiseMethod]);

  if (!data || !analyzed || !company || !latestStmt || !draftAssumptions || !liveValuation) return null;
  const { liquidity, ratios, quality, scenarioValues } = analyzed;

  const handleSaveModel = async () => {
    setSavingModel(true);
    try {
      await saveCompanyModel(company.id, {
        modelAssumptions: draftAssumptions,
        scenarios: draftScenarios,
        valuationParams: {
          ...company.valuationParams,
          waccPct: draftWacc,
          terminalGrowthPct: draftTerminalG,
        },
        snapshotSummary: `به‌روزرسانی مدل (رشد فروش ${draftAssumptions.sellingPriceGrowthPct}٪ · WACC ${draftWacc}٪)`,
      });
    } finally {
      setSavingModel(false);
    }
  };

  const handleExportStatements = () => {
    const rows = liveForecast.map((r) => ({
      سال: r.yearLabel,
      درآمد_عملیاتی: moneyExportValue(r.revenueRial, unit),
      سود_ناخالص: moneyExportValue(r.grossProfitRial, unit),
      سود_عملیاتی_EBIT: moneyExportValue(r.ebitRial, unit),
      سود_خالص: moneyExportValue(r.netIncomeRial, unit),
      جریان_نقد_آزاد_FCFF: moneyExportValue(r.fcffRial, unit),
      CAPEX: moneyExportValue(r.capexRial, unit),
      واحد_پول: unitLabelFa(unit),
    }));
    exportRowsToExcel({ filename: `fundevo-${company.symbol}-model`, sheetName: company.symbol, rows });
  };

  return (
    <div className="space-y-6">
      {/* Top Selection & Action Bar */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="whitespace-nowrap text-base font-bold text-slate-900 dark:text-slate-100">
            {company.symbol} — {company.nameFa}
          </h2>
          <DataFreshnessBadge
            observedAt={company.epsUpdatedAt ?? company.provenance.observedAt}
            label={`داده ${company.symbol}`}
            source={company.provenance.source}
          />
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <label htmlFor="company-selector" className="text-xs font-medium text-slate-500 dark:text-slate-400">
            تغییر نماد:
          </label>
          <SymbolSearchSelect
            id="company-selector"
            options={symbolOptions}
            value={company.id}
            onChange={setSelectedCompanyId}
            className="min-w-[240px]"
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            بازار: {company.market === 'BOURSE' ? 'بورس' : 'فرابورس'} · شناسه TSETMC: {toPersianDigits(company.tsetmcInsCode)}
          </span>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('data-management')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-700/30 bg-teal-50/75 px-3 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/45 dark:text-teal-300 dark:hover:bg-teal-900/70 dark:hover:text-teal-100"
          >
            <span>انتخاب از کل نمادهای بورس</span>
          </button>
          <button
            type="button"
            onClick={() => toggleWatchlist(company.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              inWatchlist
                ? 'border-amber-300 bg-amber-50/85 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/45 dark:text-amber-300 dark:hover:bg-amber-900/60 dark:hover:text-amber-100'
                : 'border-slate-200 bg-white/85 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white'
            }`}
          >
            <Star className="h-3.5 w-3.5" fill={inWatchlist ? 'currentColor' : 'none'} />
            <span>{inWatchlist ? 'در Watchlist' : 'افزودن به Watchlist'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportStatements}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel مدل</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>گزارش PDF</span>
          </button>
        </div>
      </div>

      {/* Executive Scorecard (Section 16 of Doc 2) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="glass-panel rounded-2xl border p-4">
          <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <span>نقدشوندگی (مرحله اول)</span>
            <HelpTip
              title="امتیاز نقدشوندگی تاریخی"
              description="بر اساس میانگین و میانه ارزش معاملات، گردش سهام شناور، روزهای صف قفل و اسپرد قیمتی در بازه‌های ۲۰ تا ۹۰ روزه محاسبه می‌شود. توقف یک‌روزه به تنهایی سهم را غیرنقدشونده نمی‌کند."
            />
          </div>
          <div className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
            {toPersianDigits(liquidity.score)} / ۱۰۰
          </div>
          <div
            className={`mt-1 text-xs font-semibold ${
              liquidity.status === 'TRADABLE'
                ? 'text-emerald-700 dark:text-emerald-400'
                : liquidity.status === 'CAUTION'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {liquidity.statusLabelFa}
          </div>
        </div>

        <div className="glass-panel rounded-2xl border p-4">
          <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <span>امتیاز کیفیت کسب‌وکار</span>
            <HelpTip
              title="کیفیت بنیادی ۷ محوره"
              description="میانگین وزنی بازده سرمایه (ROIC/ROE)، رشد، کیفیت سود و FCF، ترازنامه، مزیت رقابتی، تخصیص سرمایه و گزارش حسابرس."
            />
          </div>
          <div className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
            {toPersianDigits(quality.qualityScore)} / ۱۰۰
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            اطمینان داده: {toPersianDigits(quality.dataConfidencePct)}٪
          </div>
        </div>

        <div className="glass-panel rounded-2xl border p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">قیمت بازار و ارزش ذاتی</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-teal-700 dark:text-teal-400">
            {formatMoney(liveValuation.primaryIntrinsicPerShareRial, unit)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            قیمت فعلی: {formatMoney(company.currentPriceRial, unit)}
          </div>
        </div>

        <div className="glass-panel rounded-2xl border p-4">
          <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <span>حاشیه امنیت (MOS)</span>
            <HelpTip
              title="حاشیه امنیت (Margin of Safety)"
              description="درصد فاصله قیمت روز سهم تا ارزش ذاتی مدل‌شده."
              directionHint="هرچه درصد مثبت و بالاتر باشد، سپر ایمنی سرمایه‌گذار بزرگ‌تر است."
            />
          </div>
          <div
            className={`mt-1 font-mono-num text-xl font-bold ${
              (liveValuation.marginOfSafetyPct ?? 0) >= 25
                ? 'text-emerald-700 dark:text-emerald-400'
                : (liveValuation.marginOfSafetyPct ?? 0) < 10
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {formatPct(liveValuation.marginOfSafetyPct, 1, true)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            خرید جذاب ≤ {formatMoney(liveValuation.buyPriceThresholdRial, unit)}
          </div>
        </div>

        <div className="glass-panel rounded-2xl border p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">دسته‌بندی چهارگانه</div>
          <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-50">
            {analyzed.quadrantLabelFa}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            روش اصلی: {liveValuation.primaryMethodUsed}
          </div>
        </div>
      </div>

      {/* Strengths & Red Flags */}
      {(quality.strengths.length > 0 || quality.redFlags.length > 0 || liquidity.hardFilterFailures.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div className="font-bold text-emerald-900 dark:text-emerald-300">نقاط قوت کلیدی</div>
            <ul className="mt-2 space-y-1 text-emerald-800 dark:text-emerald-200">
              {quality.strengths.length > 0 ? (
                quality.strengths.map((s, i) => <li key={i}>• {s}</li>)
              ) : (
                <li>• مزیت برجسته عملیاتی ثبت نشده است</li>
              )}
            </ul>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 text-xs dark:border-rose-900/50 dark:bg-rose-950/20">
            <div className="font-bold text-rose-900 dark:text-rose-300">هشدارها و ریسک‌های بنیادی (Red Flags)</div>
            <ul className="mt-2 space-y-1 text-rose-800 dark:text-rose-200">
              {[...liquidity.hardFilterFailures, ...quality.redFlags].length > 0 ? (
                [...liquidity.hardFilterFailures, ...quality.redFlags].map((r, i) => <li key={i}>• {r}</li>)
              ) : (
                <li>• هشدار بحرانی حسابرسی یا نقدینگی مشاهده نشد</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {/* Detail Tabs */}
      <div className="glass-panel flex flex-wrap items-center gap-1 rounded-2xl border p-1.5">
        {(
          [
            ['VALUATION', 'ارزش‌گذاری، سناریوها و Reverse DCF'],
            ['MODEL', 'مدل مالی ۵ ساله (سه صورت مالی)'],
            ['STATEMENTS', 'صورت‌های مالی و کیفیت سود'],
            ['QUALITY', 'کیفیت کسب‌وکار، Moat و حسابرسی'],
            ['LIQUIDITY', 'نقدشوندگی و صف‌های معاملاتی'],
            ['PEERS', 'مقایسه رقبا، رقیق‌شدن و تاریخچه مدل'],
          ] as [DetailTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === key
                ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/80 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: VALUATION + SCENARIOS + SENSITIVITY + REVERSE DCF */}
      {activeTab === 'VALUATION' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Multi-Method Valuation Table */}
            <WidgetCard
              widgetId="company-valuation-summary"
              title={`خلاصه ارزش‌گذاری ${company.symbol}`}
              subtitle="مضارب کلیدی، P/E تابلو و روش‌های متناسب با صنعت"
              badge={
                <DataFreshnessBadge
                  observedAt={company.epsUpdatedAt ?? company.provenance.observedAt}
                  label={`داده ${company.symbol}`}
                  source={company.provenance.source}
                />
              }
              headerExtra={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAuditFormulaKey('DCF_FCFF')}
                    className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline dark:text-teal-400"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    <span>فرمول DCF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuditFormulaKey('MARGIN_OF_SAFETY')}
                    className="text-xs text-teal-700 hover:underline dark:text-teal-400"
                  >
                    فرمول MOS
                  </button>
                </div>
              }
              className="lg:col-span-6"
              bodyClassName="space-y-4"
            >
              {/* Valuation Trio Side-by-Side: DCF, Relative P/E, NAV/Book */}
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-xl border border-teal-200/80 bg-teal-50/55 p-3 dark:border-teal-900/50 dark:bg-teal-950/30">
                  <div className="flex items-center gap-1 font-semibold text-teal-800 dark:text-teal-300">
                    <span>ارزش ذاتی DCF</span>
                    <HelpTip title="تنزیل جریان نقد آزاد (DCF)" description="ارزش فعلی جریان‌های نقدی آزاد ۵ سال آینده به علاوه ارزش پایانی پس از کسر بدهی خالص." />
                  </div>
                  <div className="mt-1 font-mono-num text-base font-bold text-teal-900 dark:text-teal-200">
                    {formatMoney(liveValuation.dcfIntrinsicPerShareRial, unit)}
                  </div>
                </div>
                <div className="rounded-xl border border-sky-200/80 bg-sky-50/55 p-3 dark:border-sky-900/50 dark:bg-sky-950/30">
                  <div className="flex items-center gap-1 font-semibold text-sky-800 dark:text-sky-300">
                    <span>ارزش P/E نسبی</span>
                    <HelpTip title="ارزش‌گذاری P/E نسبی صنعت" description="حاصل‌ضرب سود نرمال‌شده هر سهم در میانه P/E شرکت‌های هم‌صنعت." />
                  </div>
                  <div className="mt-1 font-mono-num text-base font-bold text-sky-900 dark:text-sky-200">
                    {formatMoney(liveValuation.peRelativePerShareRial, unit)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                  <div className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                    <span>{liveValuation.navPerShareRial !== null ? 'NAV هر سهم' : 'ارزش دفتری (BVPS)'}</span>
                    <HelpTip title="خالص ارزش دارایی‌ها (NAV / دفتری)" description="برای هلدینگ‌ها و سرمایه‌گذاری‌ها ارزش روز پرتفوی منهای بدهی با تخفیف؛ و برای تولیدی‌ها حقوق صاحبان سهام تقسیم بر تعداد سهام." />
                  </div>
                  <div className="mt-1 font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                    {formatMoney(liveValuation.navPerShareRial ?? liveValuation.bookValuePerShareRial, unit)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                  <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span>ارزش بازار (Market Cap)</span>
                    <HelpTip
                      title="ارزش بازار (Market Cap)"
                      description="حاصل‌ضرب قیمت روز هر سهم در تعداد کل سهام شرکت؛ نشان‌دهنده کل قیمتی است که بازار برای مالکیت کل سهام شرکت می‌پردازد."
                    />
                  </div>
                  <div className="mt-1 font-mono-num font-bold">{formatMoney(liveValuation.marketCapRial, unit, { compact: true })}</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                  <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span>ارزش کل شرکت (EV)</span>
                    <HelpTip
                      title="ارزش کل شرکت (Enterprise Value)"
                      description="ارزش بازار سهام به‌اضافه کل بدهی‌های بهره-دار و سهم اقلیت پس از کسر وجه نقد و سرمایه‌گذاری‌های کوتاه‌مدت. معیار واقعی هزینه خرید کل کسب‌وکار (بدون اثر ساختار سرمایه) است."
                    />
                  </div>
                  <div className="mt-1 font-mono-num font-bold">{formatMoney(liveValuation.enterpriseValueRial, unit, { compact: true })}</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                  <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span>P/E تابلو (TTM) / نرمال</span>
                    <HelpTip
                      title="P/E تابلو (TTM) و P/E نرمال‌شده"
                      description="P/E تابلو بر اساس آخرین EPS دوازده‌ماهه (TTM) متناسب با تعداد سهام جدید پس از افزایش سرمایه است؛ P/E نرمال‌شده بدون اقلام غیرتکرارشونده محاسبه می‌شود."
                    />
                  </div>
                  <div className="mt-1 font-mono-num font-bold text-teal-700 dark:text-teal-400">
                    {formatNumber(liveValuation.trailingPE, 2)}{' '}
                    <span className="text-slate-500 dark:text-slate-400">/ {formatNumber(liveValuation.normalizedPE, 2)}</span>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                  <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span>P/E فوروارد / P/B و P/S</span>
                    <HelpTip
                      title="نسبت‌های P/B و P/S و P/E پیش‌رو"
                      description="P/E فوروارد بر اساس پیش‌بینی سال اول مدل؛ P/B نسبت قیمت به ارزش دفتری و P/S نسبت ارزش بازار به کل فروش سالانه است."
                    />
                  </div>
                  <div className="mt-1 font-mono-num font-bold">
                    {formatNumber(liveValuation.forwardPE, 2)} · {formatNumber(liveValuation.priceToBook, 2)} / {formatNumber(liveValuation.priceToSales, 2)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                  <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span>EV / EBITDA</span>
                    <HelpTip
                      title="نسبت ارزش کل به سود عملیاتی قبل از استهلاک (EV / EBITDA)"
                      description="ارزش کل شرکت (EV = ارزش بازار + بدهی خالص) تقسیم بر EBITDA (سود عملیاتی + استهلاک). این شاخص اثر بدهی، استهلاک و مالیات را خنثی کرده و برای مقایسه شرکت‌های صنعتی، فولادی، پتروشیمی و پالایشی ایده‌آل است."
                      directionHint="عدد پایین‌تر نسبت به رقبای هم‌صنعت (معمولاً زیر ۶ تا ۸) نشان‌دهنده ارزندگی عملیاتی بیشتر است."
                    />
                  </div>
                  <div className="mt-1 font-mono-num font-bold">{formatNumber(liveValuation.evToEbitda, 2)}</div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                  <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span>بازده نقدی / بازده سود (EY)</span>
                    <HelpTip
                      title="بازده سود نقدی (Dividend Yield) و بازده سود (Earnings Yield)"
                      description="بازده نقدی = DPS تقسیم بر قیمت سهم (درصد بازگشت نقدی سالانه). بازده سود (EY) = معکوس P/E (سود هر سهم تقسیم بر قیمت)، برای مقایسه مستقیم جذابیت سهم با نرخ بهره بدون ریسک و تورم."
                    />
                  </div>
                  <div className="mt-1 font-mono-num font-bold">
                    {formatPct(liveValuation.dividendYieldPct, 1)} / {formatPct(liveValuation.earningsYieldPct, 1)}
                  </div>
                </div>
                {liveValuation.sotpPerShareRial !== null && (
                  <div className="col-span-2 rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
                    <div className="text-slate-500 dark:text-slate-400">ارزش‌گذاری مجموع اجزا (SOTP) هر سهم</div>
                    <div className="mt-1 font-mono-num font-bold">{formatMoney(liveValuation.sotpPerShareRial, unit)}</div>
                  </div>
                )}
              </div>

              {(liveValuation.isEconomicallyDistressed || liveValuation.warnings.length > 0) && (
                <div className="space-y-2">
                  {liveValuation.isEconomicallyDistressed && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                      هشدار بحرانی ارزش ویژه: ارزش حقوق صاحبان سهام در مدل کمتر از صفر است (فشار بدهی یا جریان نقد آزاد منفی)
                    </div>
                  )}
                  {liveValuation.warnings.length > 0 && (
                    <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                      {liveValuation.warnings.join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </WidgetCard>

            {/* Bear / Base / Bull Scenarios + Reverse DCF */}
            <div className="glass-panel lg:col-span-6 space-y-4 rounded-2xl border p-5">
              <div className="border-b border-slate-200/70 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-bold">سناریوهای سه گانه و Reverse DCF</h3>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-xl border border-rose-200/80 bg-rose-50/45 p-3 dark:border-rose-900/50 dark:bg-rose-950/25">
                  <div className="text-rose-700 dark:text-rose-300">بدبینانه (Bear)</div>
                  <div className="mt-1 font-mono-num font-bold">{formatMoney(scenarioValues.bearPerShareRial, unit)}</div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                  <div className="text-slate-600 dark:text-slate-300">پایه (Base)</div>
                  <div className="mt-1 font-mono-num font-bold">{formatMoney(scenarioValues.basePerShareRial, unit)}</div>
                </div>
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/25">
                  <div className="text-emerald-700 dark:text-emerald-300">خوش‌بینانه (Bull)</div>
                  <div className="mt-1 font-mono-num font-bold">{formatMoney(scenarioValues.bullPerShareRial, unit)}</div>
                </div>
                <div className="rounded-xl border border-teal-200/80 bg-teal-50/55 p-3 dark:border-teal-900/50 dark:bg-teal-950/35">
                  <div className="font-semibold text-teal-800 dark:text-teal-300">ارزش مورد انتظار</div>
                  <div className="mt-1 font-mono-num font-bold text-teal-900 dark:text-teal-200">
                    {formatMoney(scenarioValues.expectedValuePerShareRial, unit)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/45">
                <div className="font-bold text-slate-900 dark:text-slate-100">تحلیل معکوس بازار (Reverse DCF)</div>
                <p className="mt-1.5 leading-6 text-slate-600 dark:text-slate-300">
                  {liveReverseDcf !== null
                    ? `برای توجیه قیمت فعلی بازار (${formatMoney(company.currentPriceRial, unit)})، نرخ رشد سالانه فروش باید حدود ${formatPct(liveReverseDcf, 1)} باشد؛ در حالی که فرضیه سناریوی پایه شما ${formatPct(draftAssumptions.sellingPriceGrowthPct, 1)} است.`
                    : 'برای بانک‌ها، بیمه‌ها و هلدینگ‌ها به‌جای Reverse DCF سنتی از مدل درآمد باقیمانده و P/NAV استفاده می‌شود.'}
                </p>
              </div>
            </div>
          </div>

          {/* Football Field Valuation Comparison Chart */}
          <WidgetCard
            widgetId="company-football-field"
            title={`مقایسه روش‌های ارزش‌گذاری ${company.symbol} (Football Field)`}
            subtitle={`قیمت روز بازار در برابر روش‌های DCF، P/E نسبی، NAV و سناریوها (${unitLabelFa(unit)})`}
          >
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart layout="vertical" data={footballFieldData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => formatMoney(Number(v), unit, { includeUnit: false })}
                  />
                  <YAxis type="category" dataKey="method" width={140} tick={{ fontSize: 11 }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as { method?: string; value?: number } | undefined;
                      return (
                        <div className="glass-tooltip rounded-xl px-3 py-1.5 text-xs" dir="rtl">
                          <span className="font-semibold">{pt?.method}: </span>
                          <span className="font-mono-num font-bold text-teal-700 dark:text-teal-400">
                            {formatMoney(pt?.value ?? 0, unit)}
                          </span>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="value" fill="#0f766e" radius={[0, 6, 6, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>

          {/* 2D Sensitivity Matrix */}
          <WidgetCard
            widgetId="company-sensitivity-matrix"
            title="ماتریس تحلیل حساسیت دومتغیره (WACC در برابر نرخ رشد پایانی g)"
            subtitle={`ارزش ذاتی هر سهم بر حسب ${unitLabelFa(unit)}`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-medium text-right">WACC \ رشد پایانی (g)</th>
                    {sensitivityMatrix[0]?.cells.map((c) => (
                      <th key={c.g} className="py-2 font-mono-num font-semibold">
                        {formatPct(c.g, 1)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sensitivityMatrix.map((row) => (
                    <tr key={row.wacc}>
                      <td className="py-2.5 text-right font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                        {formatPct(row.wacc, 1)}
                      </td>
                      {row.cells.map((cell) => {
                        const isUnder = (cell.valuePerShareRial ?? 0) > company.currentPriceRial * 1.25;
                        return (
                          <td
                            key={cell.g}
                            className={`py-2.5 font-mono-num font-semibold ${
                              isUnder
                                ? 'bg-emerald-50/70 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {formatMoney(cell.valuePerShareRial, unit, { includeUnit: false })}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WidgetCard>
        </div>
      )}

      {/* TAB 2: 5-YEAR LINKED 3-STATEMENT MODEL */}
      {activeTab === 'MODEL' && (
        <div className="space-y-6">
          <div className="glass-panel rounded-2xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold">مفروضات عملیاتی مدل ۵ ساله و نرخ تنزیل</h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  تغییر هر متغیر بلافاصله صورت سود و زیان، ترازنامه، جریان نقد و ارزش ذاتی را به‌روز می‌کند.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveModel}
                disabled={savingModel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>ذخیره و ثبت نسخه جدید</span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400">نرخ بهره‌برداری (٪)</label>
                <input
                  type="number"
                  value={draftAssumptions.utilizationRatePct}
                  onChange={(e) => setDraftAssumptions({ ...draftAssumptions, utilizationRatePct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400">رشد سالانه نرخ فروش (٪)</label>
                <input
                  type="number"
                  value={draftAssumptions.sellingPriceGrowthPct}
                  onChange={(e) => setDraftAssumptions({ ...draftAssumptions, sellingPriceGrowthPct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400">نسبت مواد اولیه (٪ فروش)</label>
                <input
                  type="number"
                  value={draftAssumptions.rawMaterialCostPctOfRev}
                  onChange={(e) => setDraftAssumptions({ ...draftAssumptions, rawMaterialCostPctOfRev: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400">CAPEX (٪ فروش)</label>
                <input
                  type="number"
                  value={draftAssumptions.capexPctOfRevenue}
                  onChange={(e) => setDraftAssumptions({ ...draftAssumptions, capexPctOfRevenue: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400">WACC (٪)</label>
                <input
                  type="number"
                  value={draftWacc}
                  onChange={(e) => setDraftWacc(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400">رشد پایانی g (٪)</label>
                <input
                  type="number"
                  value={draftTerminalG}
                  onChange={(e) => setDraftTerminalG(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-5">
            <h3 className="text-sm font-bold">پیش‌بینی ۵ ساله صورت‌های مالی مرتبط ({unitLabelFa(unit)})</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-medium">سال</th>
                    <th className="py-2 font-medium">درآمد عملیاتی</th>
                    <th className="py-2 font-medium">سود ناخالص</th>
                    <th className="py-2 font-medium">EBIT</th>
                    <th className="py-2 font-medium">سود خالص</th>
                    <th className="py-2 font-medium">جریان نقد عملیاتی (CFO)</th>
                    <th className="py-2 font-medium">CAPEX</th>
                    <th className="py-2 font-medium">جریان نقد آزاد (FCFF)</th>
                    <th className="py-2 font-medium">حقوق صاحبان سهام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {liveForecast.map((row) => (
                    <tr key={row.yearLabel}>
                      <td className="py-2.5 font-mono-num font-bold">{toPersianDigits(row.yearLabel)}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.revenueRial, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.grossProfitRial, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.ebitRial, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num font-semibold">{formatMoney(row.netIncomeRial, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.cfoRial, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.capexRial, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num font-bold text-teal-700 dark:text-teal-400">
                        {formatMoney(row.fcffRial, unit, { compact: true, includeUnit: false })}
                      </td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.endingEquityRial, unit, { compact: true, includeUnit: false })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: STATEMENTS & EARNINGS QUALITY */}
      {activeTab === 'STATEMENTS' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="glass-panel rounded-2xl border p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">رشد ۳ ساله فروش (اسمی)</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                {formatPct(ratios.revenueCagr3yPct, 1, true)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                تعدیل با تورم: {formatPct(ratios.realRevenueGrowthPct, 1, true)}
              </div>
            </div>

            <div className="glass-panel rounded-2xl border p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">رشد ۳ ساله سود عملیاتی</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                {formatPct(ratios.operatingIncomeCagr3yPct, 1, true)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                حاشیه خالص تغییر: {formatPct(ratios.netMarginDeltaPct, 1, true)}
              </div>
            </div>

            <div className="glass-panel rounded-2xl border p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">رشد ۳ ساله سود خالص (اسمی)</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                {formatPct(ratios.netIncomeCagr3yPct, 1, true)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                تعدیل با تورم: {formatPct(ratios.realNetIncomeGrowthPct, 1, true)}
              </div>
            </div>

            <div className="glass-panel rounded-2xl border p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">رشد ۳ ساله EPS / CFO</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                {formatPct(ratios.epsGrowth3yPct, 1, true)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                رشد CFO: {formatPct(ratios.cfoGrowth3yPct, 1, true)}
              </div>
            </div>

            <div className="glass-panel rounded-2xl border p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">ROIC / ROE</div>
              <div className="mt-1 font-mono-num text-lg font-bold">
                {ratios.roicPct !== null ? formatPct(ratios.roicPct, 1) : 'ناموجود'} / {ratios.roePct !== null ? formatPct(ratios.roePct, 1) : 'ناموجود'}
              </div>
              <button type="button" onClick={() => setAuditFormulaKey('ROIC')} className="mt-1 text-[11px] text-teal-700 hover:underline dark:text-teal-400">
                ممیزی فرمول ROIC
              </button>
            </div>

            <div className="glass-panel rounded-2xl border p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">کیفیت سود و بدهی</div>
              <div className="mt-1 font-mono-num text-lg font-bold">{formatNumber(ratios.cfoToNetIncome, 2)}</div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                تغییر نسبت بدهی: {formatPct(ratios.debtRatioDeltaPct, 1, true)}
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold">نسبت‌های کلیدی سودآوری، نقدینگی و سلامت ترازنامه</h3>
                <HelpTip
                  title="نسبت‌های کیفیت و سلامت مالی"
                  description="ترکیب حاشیه سود ناخالص/عملیاتی/خالص، بازده دارایی (ROA)، نسبت جاری، دوره وصول مطالبات (DSO) و پوشش هزینه مالی برای سنجش سلامت واقعی کسب‌وکار."
                />
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">آخرین دوره گزارش‌شده</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">حاشیه سود ناخالص</div>
                <div className="mt-1 font-mono-num font-bold">{formatPct(ratios.grossMarginPct, 1)}</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">حاشیه سود عملیاتی / خالص</div>
                <div className="mt-1 font-mono-num font-bold">
                  {formatPct(ratios.operatingMarginPct, 1)} / {formatPct(ratios.netMarginPct, 1)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">بازده دارایی‌ها (ROA)</div>
                <div className="mt-1 font-mono-num font-bold">{formatPct(ratios.roaPct, 1)}</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">نسبت جاری / وصول مطالبات</div>
                <div className="mt-1 font-mono-num font-bold">
                  {formatNumber(ratios.currentRatio, 2)} · {ratios.dsoDays !== null ? `${formatNumber(ratios.dsoDays, 0)} روز` : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">نسبت بدهی / D/E</div>
                <div className="mt-1 font-mono-num font-bold">
                  {formatPct(ratios.debtRatioPct, 1)} / {formatNumber(ratios.debtToEquity, 2)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">پوشش هزینه مالی</div>
                <div className="mt-1 font-mono-num font-bold">
                  {ratios.interestCoverage !== null ? `${formatNumber(ratios.interestCoverage, 1)}x` : 'بدون بدهی/هزینه'}
                </div>
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border p-5">
            <h3 className="text-sm font-bold">صورت‌های مالی تاریخی و سود نرمال‌شده ({unitLabelFa(unit)})</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-medium">دوره</th>
                    <th className="py-2 font-medium">فروش</th>
                    <th className="py-2 font-medium">سود عملیاتی</th>
                    <th className="py-2 font-medium">سود خالص</th>
                    <th className="py-2 font-medium">CFO</th>
                    <th className="py-2 font-medium">FCF</th>
                    <th className="py-2 font-medium">دارایی کل</th>
                    <th className="py-2 font-medium">حقوق صاحبان سهام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {company.statements.map((st) => (
                    <tr key={st.periodLabel}>
                      <td className="py-2.5 font-mono-num font-bold">{toPersianDigits(st.periodLabel)} {st.isRestated ? '(تجدید ارائه‌شده)' : ''}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(st.revenue, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(st.operatingIncome, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num font-semibold">{formatMoney(st.netIncomeAttributableToParent, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(st.cfo, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(st.cfo - st.capex, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(st.totalAssets, unit, { compact: true, includeUnit: false })}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(st.commonEquity, unit, { compact: true, includeUnit: false })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: QUALITY, MOAT & AUDIT */}
      {activeTab === 'QUALITY' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <WidgetCard
            widgetId="company-quality-pillars"
            title={`تفکیک ۷ محور امتیاز کیفیت کسب‌وکار ${company.symbol}`}
            subtitle={`امتیاز کل: ${toPersianDigits(quality.qualityScore)} / ۱۰۰`}
            className="lg:col-span-6"
          >
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={[
                    { name: 'بازده سرمایه', val: quality.pillarScores.profitability },
                    { name: 'رشد و پایداری', val: quality.pillarScores.growthStability },
                    { name: 'FCF و کیفیت سود', val: quality.pillarScores.fcfAndEarningsQuality },
                    { name: 'سلامت ترازنامه', val: quality.pillarScores.balanceSheetHealth },
                    { name: 'مزیت رقابتی (Moat)', val: quality.pillarScores.economicMoat },
                    { name: 'تخصیص سرمایه', val: quality.pillarScores.capitalAllocation },
                    { name: 'کیفیت حسابرسی', val: quality.pillarScores.auditQuality },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={(v) => toPersianDigits(v)} />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11 }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0];
                      return (
                        <div className="glass-tooltip rounded-xl px-3 py-1.5 text-xs" dir="rtl">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{String(pt?.payload?.name ?? '')}: </span>
                          <span className="font-mono-num font-bold text-teal-700 dark:text-teal-400">
                            {formatNumber(Number(pt?.value ?? 0), 0)} / ۱۰۰
                          </span>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="val" fill="#0f766e" radius={[0, 4, 4, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>

          <div className="lg:col-span-6 space-y-4">
            <div className="glass-panel rounded-2xl border p-5">
              <h3 className="text-sm font-bold">ارزیابی مزیت رقابتی (Economic Moat)</h3>
              <div className="mt-3 space-y-3 text-xs">
                {company.moatProfile.map((m, idx) => (
                  <div key={idx} className="border-b border-slate-100 pb-2.5 last:border-0 dark:border-slate-800">
                    <div className="flex items-center justify-between font-bold">
                      <span>{m.labelFa}</span>
                      <span className="font-mono-num text-teal-700 dark:text-teal-400">شدت: {toPersianDigits(m.strength)}/۱۰ · دوام: {toPersianDigits(m.durabilityYears)} سال</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{m.evidence}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">تهدید: {m.threats} · منبع: {m.source}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel rounded-2xl border p-5 text-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">گزارش حسابرس مستقل و کنترل ریسک گزارشگری</h3>
                <span className="font-mono-num text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                  اعتماد داده: {toPersianDigits(quality.dataConfidencePct)}٪
                </span>
              </div>
              <div className="font-semibold">
                اظهارنظر حسابرس: {company.auditReport.opinionLabelFa} · بند شرط: {toPersianDigits(company.auditReport.qualifiedClausesCount)} · بند تأکید: {toPersianDigits(company.auditReport.emphasisOfMatterCount)}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 pt-1">
                {(
                  [
                    ['تداوم فعالیت', company.auditReport.goingConcernFlag],
                    ['اشخاص وابسته', company.auditReport.relatedPartyTransactionsFlag],
                    ['مطالبات مشکوک‌الوصول', company.auditReport.doubtfulReceivablesFlag],
                    ['تجدید ارائه', company.auditReport.restatementFlag],
                    ['محدودیت رسیدگی', company.auditReport.scopeLimitationFlag],
                    ['بدهی احتمالی', Boolean(company.auditReport.contingentLiabilitiesNote && !company.auditReport.contingentLiabilitiesNote.includes('ندارد') && !company.auditReport.contingentLiabilitiesNote.includes('در انتظار'))],
                  ] as [string, boolean][]
                ).map(([label, flagged]) => (
                  <div
                    key={label}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                      flagged
                        ? 'border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300'
                        : 'border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300'
                    }`}
                  >
                    <span>{label}</span>
                    <span className="font-bold">{flagged ? 'هشدار' : 'پاک'}</span>
                  </div>
                ))}
              </div>
              {company.auditReport.contingentLiabilitiesNote && (
                <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                  یادداشت بدهی‌های احتمالی: {company.auditReport.contingentLiabilitiesNote}
                </div>
              )}
              <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                {company.auditReport.summaryNotes.map((n, i) => (
                  <li key={i}>• {n}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: STAGE 1 LIQUIDITY */}
      {activeTab === 'LIQUIDITY' && (
        <WidgetCard
          widgetId="company-liquidity-summary"
          title={`نقدشوندگی و صف‌های معاملاتی ${company.symbol}`}
          subtitle="پنجره ۲۰، ۶۰ و ۹۰ روزه"
          headerExtra={
            <span className="font-mono-num text-xs font-bold text-teal-700 dark:text-teal-400">
              امتیاز: {toPersianDigits(liquidity.score)} / ۱۰۰ ({liquidity.statusLabelFa})
            </span>
          }
        >
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
            <div>
              <div className="text-slate-500">میانگین ارزش ۲۰ روزه</div>
              <div className="mt-1 font-mono-num font-bold">{formatMoney(liquidity.avgValue20dRial, unit, { compact: true })}</div>
            </div>
            <div>
              <div className="text-slate-500">میانه ارزش ۲۰ روزه</div>
              <div className="mt-1 font-mono-num font-bold">{formatMoney(liquidity.medianValue20dRial, unit, { compact: true })}</div>
            </div>
            <div>
              <div className="text-slate-500">گردش سهام شناور ۶۰ روزه</div>
              <div className="mt-1 font-mono-num font-bold">{formatPct(liquidity.freeFloatTurnover60d, 2)}</div>
            </div>
            <div>
              <div className="text-slate-500">روزهای فعال / توقف (۶۰ روزه)</div>
              <div className="mt-1 font-mono-num font-bold">{formatPct(liquidity.activeDaysRatio60d, 1)} · {toPersianDigits(liquidity.haltDaysCount60d)} روز توقف</div>
            </div>
            <div>
              <div className="text-slate-500">روزهای صف فروش قفل‌شده</div>
              <div className="mt-1 font-mono-num font-bold">{toPersianDigits(liquidity.lockedSellQueueDays60d)} روز ({formatPct(liquidity.lockedSellRatio60d, 1)})</div>
            </div>
            <div>
              <div className="text-slate-500">روزهای صف خرید قفل‌شده</div>
              <div className="mt-1 font-mono-num font-bold">{toPersianDigits(liquidity.lockedBuyQueueDays60d)} روز ({formatPct(liquidity.lockedBuyRatio60d, 1)})</div>
            </div>
            <div>
              <div className="text-slate-500">Bid-Ask Spread</div>
              <div className="mt-1 font-mono-num font-bold">{formatPct(liquidity.bidAskSpreadPct, 2)}</div>
            </div>
            <div>
              <div className="text-slate-500">ضریب پراکندگی ارزش معاملات (CV)</div>
              <div className="mt-1 font-mono-num font-bold">{formatNumber(liquidity.valueCV20d, 2)}</div>
            </div>
          </div>
        </WidgetCard>
      )}

      {/* TAB 6: PEERS, DILUTION & MODEL SNAPSHOTS */}
      {activeTab === 'PEERS' && (
        <div className="space-y-6">
          <div className="glass-panel rounded-2xl border p-5">
            <h3 className="text-sm font-bold">مقایسه با رقبای هم‌صنعت</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-medium">نماد</th>
                    <th className="py-2 font-medium">کیفیت</th>
                    <th className="py-2 font-medium">ROIC / ROE</th>
                    <th className="py-2 font-medium">P/E نرمال</th>
                    <th className="py-2 font-medium">
                      <span className="inline-flex items-center gap-1">
                        <span>P/B</span>
                        <HelpTip
                          title="نسبت قیمت به ارزش دفتری (P/B)"
                          description="قیمت روز سهم تقسیم بر ارزش دفتری هر سهم (حقوق صاحبان سهام ÷ تعداد سهام)."
                        />
                      </span>
                    </th>
                    <th className="py-2 font-medium">
                      <span className="inline-flex items-center gap-1">
                        <span>EV/EBITDA</span>
                        <HelpTip
                          title="نسبت ارزش کل به سود عملیاتی قبل از استهلاک"
                          description="ارزش کل شرکت (ارزش بازار + بدهی خالص) تقسیم بر EBITDA برای مقایسه عملیاتی هم‌گروه‌ها."
                        />
                      </span>
                    </th>
                    <th className="py-2 font-medium">حاشیه امنیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {peerCompanies.map((p) => (
                    <tr key={p.company.id}>
                      <td className="py-2.5 font-bold">{p.company.symbol}</td>
                      <td className="py-2.5 font-mono-num">{toPersianDigits(p.quality.qualityScore)}</td>
                      <td className="py-2.5 font-mono-num">{formatPct(p.ratios.roicPct ?? p.ratios.roePct, 1)}</td>
                      <td className="py-2.5 font-mono-num">{formatNumber(p.valuation.normalizedPE, 2)}</td>
                      <td className="py-2.5 font-mono-num">{formatNumber(p.valuation.priceToBook, 2)}</td>
                      <td className="py-2.5 font-mono-num">{formatNumber(p.valuation.evToEbitda, 2)}</td>
                      <td className="py-2.5 font-mono-num font-bold">{formatPct(p.valuation.marginOfSafetyPct, 1, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="glass-panel rounded-2xl border p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold">شبیه‌ساز رقیق‌شدن و افزایش سرمایه</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500">درصد افزایش سرمایه (٪)</label>
                  <input
                    type="number"
                    min="5"
                    max="500"
                    value={newSharesPct}
                    onChange={(e) => setNewSharesPct(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-500">محل افزایش سرمایه</label>
                  <select
                    value={raiseMethod}
                    onChange={(e) => setRaiseMethod(e.target.value as 'RETAINED' | 'CASH')}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="RETAINED">سود انباشته / تجدید ارزیابی</option>
                    <option value="CASH">آورده نقدی</option>
                  </select>
                </div>
              </div>
              <div className="rounded-lg bg-slate-50/80 p-3 dark:bg-slate-950/60 space-y-1">
                <div>درصد رقیق‌شدن سهام: <span className="font-mono-num font-bold">{formatPct(dilutionResult.dilutionPct, 1)}</span></div>
                <div>EPS قبل / بعد: <span className="font-mono-num">{formatMoney(dilutionResult.oldEpsRial, unit)} → {formatMoney(dilutionResult.newEpsRial, unit)}</span></div>
                <div>ارزش ذاتی تئوریک پس از تعدیل: <span className="font-mono-num font-bold text-teal-700 dark:text-teal-400">{formatMoney(dilutionResult.theoreticalExRightValuePerShareRial, unit)}</span></div>
              </div>
            </div>

            <div className="glass-panel rounded-2xl border p-5 text-xs">
              <h3 className="text-sm font-bold">تاریخچه نسخه‌های ذخیره‌شده مدل</h3>
              {snapshots.length === 0 ? (
                <p className="mt-3 text-slate-500">هنوز ویرایش ذخیره‌شده‌ای برای این شرکت ثبت نشده است.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {snapshots.map((s) => (
                    <li key={s.id} className="border-b border-slate-100 pb-2 dark:border-slate-800">
                      <div className="font-semibold">{s.summary}</div>
                      <div className="text-[11px] text-slate-500">{formatJalaliDateTime(s.created_at)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
