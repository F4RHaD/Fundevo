import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookmarkPlus,
  Briefcase,
  Calculator,
  Cpu,
  Download,
  Droplets,
  Factory,
  Flame,
  Landmark,
  Layers,
  Pickaxe,
  Search,
  Shield,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { HelpTip } from '../components/HelpTip';
import { WidgetCard } from '../components/WidgetCard';
import { formatMoney, formatNumber, formatPct, toPersianDigits, unitLabelFa } from '../domain/currency';
import type { IndustryType, QuadrantCategory } from '../domain/types';
import { normalizeFaText } from '../domain/widgets';
import { exportRowsToExcel, moneyExportValue } from '../utils/exporters';

const INDUSTRY_OPTIONS: {
  value: 'ALL' | IndustryType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: 'ALL', label: 'همه صنایع', icon: Layers },
  { value: 'METALS', label: 'فلزات اساسی', icon: Factory },
  { value: 'PETROCHEMICAL', label: 'پتروشیمی', icon: Flame },
  { value: 'REFINING', label: 'پالایشی', icon: Droplets },
  { value: 'MINING', label: 'معدنی', icon: Pickaxe },
  { value: 'BANK', label: 'بانک', icon: Landmark },
  { value: 'INSURANCE', label: 'بیمه', icon: Shield },
  { value: 'HOLDING', label: 'هلدینگ', icon: Briefcase },
  { value: 'MANUFACTURING', label: 'تولیدی', icon: Factory },
  { value: 'SERVICES', label: 'خدمات و فناوری', icon: Cpu },
];

type ScreenerSortField =
  | 'SYMBOL'
  | 'LIQUIDITY'
  | 'QUALITY'
  | 'ROIC_ROE'
  | 'PE'
  | 'DIVIDEND_YIELD'
  | 'PRICE'
  | 'INTRINSIC'
  | 'MOS';

const QUADRANT_OPTIONS: { value: 'ALL' | QuadrantCategory; label: string }[] = [
  { value: 'ALL', label: 'همه دسته‌ها' },
  { value: 'HIGH_QUALITY_UNDERVALUED', label: 'باکیفیت و ارزان' },
  { value: 'HIGH_QUALITY_OVERVALUED', label: 'باکیفیت و گران' },
  { value: 'LOW_QUALITY_UNDERVALUED', label: 'ضعیف و ارزان' },
  { value: 'LOW_QUALITY_OVERVALUED', label: 'ضعیف و گران' },
  { value: 'NEEDS_REVIEW', label: 'نیازمند بررسی بیشتر' },
];

export const ScreenerPage: React.FC = () => {
  const { data, openCompanyDetail, toggleWatchlist, saveScreenerFilter, setAuditFormulaKey, setActiveSection } =
    useApp();
  const [scope, setScope] = useState<'WATCHLIST' | 'ALL_MODELS'>('WATCHLIST');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [industry, setIndustry] = useState<'ALL' | IndustryType>('ALL');
  const [quadrant, setQuadrant] = useState<'ALL' | QuadrantCategory>('ALL');
  // Stage 2 quality/MOS filters
  const [minQuality, setMinQuality] = useState<number>(0);
  const [minMos, setMinMos] = useState<number>(-100);
  // Stage 1 fundamental growth & balance-sheet filters
  const [minRevGrowth3y, setMinRevGrowth3y] = useState<number>(-100);
  const [minOpIncomeGrowth3y, setMinOpIncomeGrowth3y] = useState<number>(-100);
  const [minNetIncomeGrowth3y, setMinNetIncomeGrowth3y] = useState<number>(-100);
  const [minEpsGrowth3y, setMinEpsGrowth3y] = useState<number>(-100);
  const [requirePositiveCfoGrowth, setRequirePositiveCfoGrowth] = useState(false);
  const [requireStableMargin, setRequireStableMargin] = useState(false);
  const [requireReducingDebt, setRequireReducingDebt] = useState(false);
  const [requireCleanReceivables, setRequireCleanReceivables] = useState(false);
  const [filterNameInput, setFilterNameInput] = useState('');

  const [sortField, setSortField] = useState<ScreenerSortField>('MOS');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const unit = data?.settings.currencyUnit ?? 'TOMAN';
  const analyzedCompanies = data?.analyzedCompanies ?? [];
  const watchlist = data?.watchlist ?? [];
  const screenerFilters = data?.screenerFilters ?? [];
  const totalUniverseCount = data?.marketUniverse?.length ?? 773;

  const watchlistCompanies = useMemo(
    () => analyzedCompanies.filter((a) => watchlist.includes(a.company.id)),
    [analyzedCompanies, watchlist]
  );

  const effectiveScopeList = useMemo(() => {
    if (scope === 'WATCHLIST' && watchlistCompanies.length > 0) {
      return watchlistCompanies;
    }
    return analyzedCompanies;
  }, [scope, watchlistCompanies, analyzedCompanies]);

  const toggleSort = (field: ScreenerSortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(field === 'SYMBOL' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: ScreenerSortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="h-3 w-3 text-teal-700 dark:text-teal-400" />
    ) : (
      <ArrowUp className="h-3 w-3 text-teal-700 dark:text-teal-400" />
    );
  };

  const filteredList = useMemo(() => {
    const q = normalizeFaText(searchQuery).toLowerCase();
    const items = effectiveScopeList.filter((a) => {
      if (q) {
        const hay = `${normalizeFaText(a.company.symbol)} ${normalizeFaText(
          a.company.nameFa
        )} ${normalizeFaText(a.company.industryLabelFa)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (industry !== 'ALL' && a.company.industry !== industry) return false;
      if (quadrant !== 'ALL' && a.quadrant !== quadrant) return false;
      if (a.quality.qualityScore < minQuality) return false;
      if (minMos > -100 && (a.valuation.marginOfSafetyPct ?? -999) < minMos) return false;
      if (minRevGrowth3y > -100 && (a.ratios.revenueCagr3yPct ?? -999) < minRevGrowth3y) return false;
      if (minOpIncomeGrowth3y > -100 && (a.ratios.operatingIncomeCagr3yPct ?? -999) < minOpIncomeGrowth3y) {
        return false;
      }
      if (minNetIncomeGrowth3y > -100 && (a.ratios.netIncomeCagr3yPct ?? -999) < minNetIncomeGrowth3y) {
        return false;
      }
      if (minEpsGrowth3y > -100 && (a.ratios.epsGrowth3yPct ?? -999) < minEpsGrowth3y) return false;
      if (requirePositiveCfoGrowth && (a.ratios.cfoGrowth3yPct ?? -999) <= 0) return false;
      if (requireStableMargin && (a.ratios.netMarginDeltaPct ?? -999) < -1) return false;
      if (requireReducingDebt && (a.ratios.debtRatioDeltaPct ?? 999) > 0) return false;
      if (requireCleanReceivables && a.company.auditReport.doubtfulReceivablesFlag) return false;
      return true;
    });

    items.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      switch (sortField) {
        case 'SYMBOL':
          return mul * a.company.symbol.localeCompare(b.company.symbol, 'fa');
        case 'LIQUIDITY':
          return mul * (a.liquidity.score - b.liquidity.score);
        case 'QUALITY':
          return mul * (a.quality.qualityScore - b.quality.qualityScore);
        case 'ROIC_ROE':
          return mul * ((a.ratios.roicPct ?? a.ratios.roePct ?? -999) - (b.ratios.roicPct ?? b.ratios.roePct ?? -999));
        case 'PE':
          return mul * ((a.valuation.trailingPE ?? a.valuation.normalizedPE ?? 9999) - (b.valuation.trailingPE ?? b.valuation.normalizedPE ?? 9999));
        case 'DIVIDEND_YIELD':
          return mul * ((a.valuation.dividendYieldPct ?? -999) - (b.valuation.dividendYieldPct ?? -999));
        case 'PRICE':
          return mul * (a.company.currentPriceRial - b.company.currentPriceRial);
        case 'INTRINSIC':
          return mul * ((a.valuation.primaryIntrinsicPerShareRial ?? 0) - (b.valuation.primaryIntrinsicPerShareRial ?? 0));
        case 'MOS':
        default:
          return mul * ((a.valuation.marginOfSafetyPct ?? -999) - (b.valuation.marginOfSafetyPct ?? -999));
      }
    });
    return items;
  }, [
    effectiveScopeList,
    searchQuery,
    industry,
    quadrant,
    minQuality,
    minMos,
    minRevGrowth3y,
    minOpIncomeGrowth3y,
    minNetIncomeGrowth3y,
    minEpsGrowth3y,
    requirePositiveCfoGrowth,
    requireStableMargin,
    requireReducingDebt,
    requireCleanReceivables,
    sortField,
    sortDir,
  ]);

  const scatterData = useMemo(() => {
    return filteredList.map((a) => ({
      id: a.company.id,
      symbol: a.company.symbol,
      nameFa: a.company.nameFa,
      mos: Math.max(-50, Math.min(70, a.valuation.marginOfSafetyPct ?? 0)),
      rawMos: a.valuation.marginOfSafetyPct ?? 0,
      quality: a.quality.qualityScore,
      liq: a.liquidity.score,
      quadrantLabelFa: a.quadrantLabelFa,
    }));
  }, [filteredList]);

  const quadrantCounts = useMemo(() => {
    const counts: Record<QuadrantCategory, number> = {
      HIGH_QUALITY_UNDERVALUED: 0,
      HIGH_QUALITY_OVERVALUED: 0,
      LOW_QUALITY_UNDERVALUED: 0,
      LOW_QUALITY_OVERVALUED: 0,
      NEEDS_REVIEW: 0,
    };
    for (const a of effectiveScopeList) counts[a.quadrant]++;
    return counts;
  }, [effectiveScopeList]);

  if (!data) return null;

  const handleSaveFilter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filterNameInput.trim()) return;
    await saveScreenerFilter({
      name: filterNameInput.trim(),
      industry,
      quadrant,
      minQualityScore: minQuality,
      minMosPct: minMos,
      includeIlliquid: true,
    });
    setFilterNameInput('');
  };

  const handleExport = () => {
    const rows = filteredList.map((a) => ({
      نماد: a.company.symbol,
      نام_شرکت: a.company.nameFa,
      صنعت: a.company.industryLabelFa,
      در_واچ‌لیست: watchlist.includes(a.company.id) ? 'بله' : 'خیر',
      امتیاز_نقدشوندگی: a.liquidity.score,
      امتیاز_کیفیت: a.quality.qualityScore,
      PE_تحلیلی: a.valuation.trailingPE ?? a.valuation.normalizedPE ?? 'ناموجود',
      بازده_سود_نقدی_درصد: a.valuation.dividendYieldPct ?? 'ناموجود',
      قیمت_بازار: moneyExportValue(a.company.currentPriceRial, unit),
      ارزش_ذاتی: moneyExportValue(a.valuation.primaryIntrinsicPerShareRial, unit),
      واحد_پول: unitLabelFa(unit),
      حاشیه_امنیت_درصد: a.valuation.marginOfSafetyPct ?? 'ناموجود',
      دسته‌بندی_چهارگانه: a.quadrantLabelFa,
    }));
    exportRowsToExcel({ filename: 'fundevo-screener', sheetName: 'غربالگری بنیادی', rows });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            تحلیل و غربالگری بنیادی و ماتریس چهارگانه ارزش‌گذاری
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            هیچ نمادی به صورت اجباری حذف نمی‌شود؛ می‌توانید هر یک از {toPersianDigits(totalUniverseCount)} نماد بورس و فرابورس را در تنظیمات بر اساس شاخص نقدشوندگی دلخواه فیلتر و به واچ‌لیست اضافه کنید.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('data-management')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>انتخاب سهم از {toPersianDigits(totalUniverseCount)} نماد کل بورس</span>
          </button>
          <button
            type="button"
            onClick={() => setAuditFormulaKey('LIQUIDITY_SCORE')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400 px-2"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>ممیزی فرمول‌ها</span>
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

      {/* 4-Quadrant Summary Strip wrapped in WidgetCard */}
      <WidgetCard
        widgetId="screener-quadrants"
        title="خلاصه ماتریس چهارگانه غربالگری"
        subtitle="فیلتر سریع شرکت‌ها بر اساس کیفیت کسب‌وکار و تخفیف ارزش ذاتی"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => setQuadrant(quadrant === 'HIGH_QUALITY_UNDERVALUED' ? 'ALL' : 'HIGH_QUALITY_UNDERVALUED')}
            className={`rounded-2xl border p-4 text-right backdrop-blur-md transition-colors ${
              quadrant === 'HIGH_QUALITY_UNDERVALUED'
                ? 'border-emerald-600 bg-emerald-50/90 dark:bg-emerald-950/60'
                : 'border-emerald-200/80 bg-emerald-50/60 hover:bg-emerald-100/70 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/45'
            }`}
          >
            <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">باکیفیت و ارزان</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-emerald-900 dark:text-emerald-200">
              {toPersianDigits(quadrantCounts.HIGH_QUALITY_UNDERVALUED)}
            </div>
            <div className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">کاندیدای سرمایه‌گذاری</div>
          </button>

          <button
            type="button"
            onClick={() => setQuadrant(quadrant === 'HIGH_QUALITY_OVERVALUED' ? 'ALL' : 'HIGH_QUALITY_OVERVALUED')}
            className={`rounded-2xl border p-4 text-right backdrop-blur-md transition-colors ${
              quadrant === 'HIGH_QUALITY_OVERVALUED'
                ? 'border-sky-600 bg-sky-50/90 dark:bg-sky-950/60'
                : 'border-sky-200/80 bg-sky-50/60 hover:bg-sky-100/70 dark:border-sky-900/60 dark:bg-sky-950/25 dark:hover:bg-sky-950/45'
            }`}
          >
            <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">باکیفیت و گران</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-sky-900 dark:text-sky-200">
              {toPersianDigits(quadrantCounts.HIGH_QUALITY_OVERVALUED)}
            </div>
            <div className="mt-1 text-[11px] text-sky-700 dark:text-sky-400">نگهداری در Watchlist</div>
          </button>

          <button
            type="button"
            onClick={() => setQuadrant(quadrant === 'LOW_QUALITY_UNDERVALUED' ? 'ALL' : 'LOW_QUALITY_UNDERVALUED')}
            className={`rounded-2xl border p-4 text-right backdrop-blur-md transition-colors ${
              quadrant === 'LOW_QUALITY_UNDERVALUED'
                ? 'border-amber-600 bg-amber-50/90 dark:bg-amber-950/60'
                : 'border-amber-200/80 bg-amber-50/60 hover:bg-amber-100/70 dark:border-amber-900/60 dark:bg-amber-950/25 dark:hover:bg-amber-950/45'
            }`}
          >
            <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">ضعیف و ارزان</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-amber-900 dark:text-amber-200">
              {toPersianDigits(quadrantCounts.LOW_QUALITY_UNDERVALUED)}
            </div>
            <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">هشدار تله ارزش</div>
          </button>

          <button
            type="button"
            onClick={() => setQuadrant(quadrant === 'LOW_QUALITY_OVERVALUED' ? 'ALL' : 'LOW_QUALITY_OVERVALUED')}
            className={`rounded-2xl border p-4 text-right backdrop-blur-md transition-colors ${
              quadrant === 'LOW_QUALITY_OVERVALUED'
                ? 'border-rose-600 bg-rose-50/90 dark:bg-rose-950/60'
                : 'border-rose-200/80 bg-rose-50/60 hover:bg-rose-100/70 dark:border-rose-900/60 dark:bg-rose-950/25 dark:hover:bg-rose-950/45'
            }`}
          >
            <div className="text-xs font-semibold text-rose-800 dark:text-rose-300">ضعیف و گران</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-rose-900 dark:text-rose-200">
              {toPersianDigits(quadrantCounts.LOW_QUALITY_OVERVALUED)}
            </div>
            <div className="mt-1 text-[11px] text-rose-700 dark:text-rose-400">کم‌اولویت‌ترین گروه</div>
          </button>

          <button
            type="button"
            onClick={() => setQuadrant(quadrant === 'NEEDS_REVIEW' ? 'ALL' : 'NEEDS_REVIEW')}
            className={`rounded-2xl border p-4 text-right backdrop-blur-md transition-colors ${
              quadrant === 'NEEDS_REVIEW'
                ? 'border-slate-600 bg-slate-100/90 dark:bg-slate-800'
                : 'border-slate-200/80 bg-white/75 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/65 dark:hover:bg-slate-800/80 dark:hover:text-white'
            }`}
          >
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">نیازمند بررسی بیشتر</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
              {toPersianDigits(quadrantCounts.NEEDS_REVIEW)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">ناحیه میانی / احتیاط</div>
          </button>
        </div>
      </WidgetCard>

      {/* Clickable Industry Icons + 2-Stage Filters */}
      <div className="glass-panel rounded-2xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
            جستجو و انتخاب صنعت:
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              id="screener-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی نماد، نام شرکت یا صنعت..."
              className="w-full rounded-xl border border-slate-200 bg-white/85 py-1.5 pr-8 pl-7 text-xs dark:border-slate-700 dark:bg-slate-800/85"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="پاک کردن جستجوی نماد"
                className="absolute left-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {INDUSTRY_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = industry === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setIndustry(opt.value)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                    : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Stage 1 Fundamental & Growth Filters */}
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
            <span>مرحله ۱: فیلتر بنیادی و رشد (۳ ساله)</span>
            <HelpTip
              title="فیلترهای بنیادی مرحله اول"
              description="شرکت‌هایی که رشد اسمی فروش، سود عملیاتی، سود خالص و سود هر سهم (EPS) مناسبی دارند و هم‌زمان جریان نقد عملیاتی رو به رشد و بدهی کاهشی دارند غربال می‌شوند."
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div>
              <label htmlFor="s1-rev" className="block text-[11px] text-slate-600 dark:text-slate-400">
                حداقل رشد ۳ ساله فروش (٪)
              </label>
              <input
                id="s1-rev"
                type="number"
                value={minRevGrowth3y}
                onChange={(e) => setMinRevGrowth3y(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="s1-op" className="block text-[11px] text-slate-600 dark:text-slate-400">
                حداقل رشد سود عملیاتی (٪)
              </label>
              <input
                id="s1-op"
                type="number"
                value={minOpIncomeGrowth3y}
                onChange={(e) => setMinOpIncomeGrowth3y(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="s1-ni" className="block text-[11px] text-slate-600 dark:text-slate-400">
                حداقل رشد سود خالص (٪)
              </label>
              <input
                id="s1-ni"
                type="number"
                value={minNetIncomeGrowth3y}
                onChange={(e) => setMinNetIncomeGrowth3y(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="s1-eps" className="block text-[11px] text-slate-600 dark:text-slate-400">
                حداقل رشد EPS ۳ ساله (٪)
              </label>
              <input
                id="s1-eps"
                type="number"
                value={minEpsGrowth3y}
                onChange={(e) => setMinEpsGrowth3y(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={requirePositiveCfoGrowth}
                onChange={(e) => setRequirePositiveCfoGrowth(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>رشد مثبت جریان نقد عملیاتی (CFO)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={requireStableMargin}
                onChange={(e) => setRequireStableMargin(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>بهبود یا ثبات حاشیه سود خالص</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={requireReducingDebt}
                onChange={(e) => setRequireReducingDebt(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>کاهش نسبت بدهی</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={requireCleanReceivables}
                onChange={(e) => setRequireCleanReceivables(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>مطالبات سالم (بدون بند مشکوک‌الوصول)</span>
            </label>
          </div>
        </div>

        {/* Stage 2: Quality, Quadrant, MOS & Save */}
        <div>
          <div className="mb-2 text-xs font-bold text-slate-800 dark:text-slate-200">
            مرحله ۲: فیلتر کیفیت کسب‌وکار، ماتریس و حاشیه امنیت (MOS)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={quadrant}
              onChange={(e) => setQuadrant(e.target.value as 'ALL' | QuadrantCategory)}
              aria-label="فیلتر دسته‌بندی چهارگانه"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              {QUADRANT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="min-quality" className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                حداقل کیفیت:
              </label>
              <input
                id="min-quality"
                type="number"
                min="0"
                max="100"
                value={minQuality}
                onChange={(e) => setMinQuality(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="min-mos" className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                حداقل MOS٪:
              </label>
              <input
                id="min-mos"
                type="number"
                min="-100"
                max="100"
                value={minMos}
                onChange={(e) => setMinMos(Number(e.target.value) || -100)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <form onSubmit={handleSaveFilter} className="flex items-center gap-1.5">
              <input
                type="text"
                value={filterNameInput}
                onChange={(e) => setFilterNameInput(e.target.value)}
                placeholder="نام فیلتر برای ذخیره..."
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                aria-label="ذخیره فیلتر شخصی"
                className="rounded-lg bg-slate-900 p-2 text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 shrink-0"
              >
                <BookmarkPlus className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>

        {screenerFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">فیلترهای ذخیره‌شده:</span>
            {screenerFilters.map((flt) => (
              <button
                key={flt.id}
                type="button"
                onClick={() => {
                  setIndustry(flt.industry as 'ALL' | IndustryType);
                  setQuadrant(flt.quadrant as 'ALL' | QuadrantCategory);
                  setMinQuality(flt.minQualityScore);
                  setMinMos(flt.minMosPct);
                }}
                className="rounded-md border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                {flt.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quality vs Margin of Safety Quadrant Chart wrapped in WidgetCard */}
      <WidgetCard
        widgetId="screener-scatter"
        title="نمودار ماتریس کیفیت کسب‌وکار در برابر حاشیه امنیت (MOS٪)"
        subtitle="محور افقی: حاشیه امنیت (٪) · محور عمودی: امتیاز کیفیت (۰ تا ۱۰۰)"
      >
        <div className="h-72 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 15, right: 20, bottom: 15, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis
                type="number"
                dataKey="mos"
                name="Margin of Safety"
                domain={[-50, 70]}
                tick={{ fontSize: 11 }}
                tickFormatter={(v) => `${toPersianDigits(v)}٪`}
              />
              <YAxis
                type="number"
                dataKey="quality"
                name="Quality Score"
                domain={[0, 100]}
                tick={{ fontSize: 11 }}
                tickFormatter={(v) => toPersianDigits(v)}
              />
              <ZAxis type="number" dataKey="liq" range={[80, 260]} />
              <ReferenceLine x={25} stroke="#0f766e" strokeDasharray="4 4" />
              <ReferenceLine y={70} stroke="#0f766e" strokeDasharray="4 4" />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload;
                  return (
                    <div
                      className="glass-tooltip rounded-xl p-2.5 text-xs"
                      dir="rtl"
                    >
                      <div className="font-bold">
                        {p.symbol} — {p.nameFa}
                      </div>
                      <div className="mt-1">امتیاز کیفیت: {formatNumber(p.quality, 0)}</div>
                      <div>حاشیه امنیت: {formatPct(p.rawMos, 1, true)}</div>
                      <div className="mt-1 font-semibold text-teal-700 dark:text-teal-400">{p.quadrantLabelFa}</div>
                    </div>
                  );
                }}
              />
              <Scatter
                data={scatterData}
                fill="#0f766e"
                onClick={(pt) => {
                  const item = pt as unknown as { id?: string; payload?: { id?: string } };
                  const targetId = item?.payload?.id ?? item?.id;
                  if (targetId) openCompanyDetail(targetId);
                }}
                className="cursor-pointer"
                isAnimationActive={false}
              />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </WidgetCard>

      {/* Watchlist vs All Modeled Companies Table wrapped in WidgetCard */}
      <WidgetCard
        widgetId="screener-table"
        title="جدول رتبه‌بندی بنیادی و بازده سود نقدی"
        subtitle={`نمایش ${toPersianDigits(filteredList.length)} نماد`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100/80 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setScope('WATCHLIST')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                scope === 'WATCHLIST'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
              }`}
            >
              واچ‌لیست انتخاب‌شده من ({toPersianDigits(watchlistCompanies.length)})
            </button>
            <button
              type="button"
              onClick={() => setScope('ALL_MODELS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                scope === 'ALL_MODELS'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
              }`}
            >
              همه شرکت‌های دارای مدل مالی ({toPersianDigits(analyzedCompanies.length)})
            </button>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400">
            برای افزودن هر نماد از کل بورس به بخش «مدیریت داده و انتخاب سهام» زیر تنظیمات بروید
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 font-medium">واچ‌لیست</th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('SYMBOL')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>نماد / شرکت</span>
                    {renderSortIcon('SYMBOL')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">صنعت</th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('LIQUIDITY')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>نقدشوندگی</span>
                    {renderSortIcon('LIQUIDITY')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => toggleSort('QUALITY')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                      <span>کیفیت</span>
                      {renderSortIcon('QUALITY')}
                    </button>
                    <HelpTip title="امتیاز کیفیت کسب‌وکار" description="ترکیبی از سودآوری، بازده سرمایه، جریان نقد، سلامت بدهی، مزیت رقابتی و گزارش حسابرس از ۰ تا ۱۰۰." />
                  </div>
                </th>
                <th className="py-2.5 font-medium">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => toggleSort('ROIC_ROE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                      <span>ROIC / ROE</span>
                      {renderSortIcon('ROIC_ROE')}
                    </button>
                    <HelpTip title="بازده سرمایه به‌کاررفته و حقوق مالکانه" description="نشان می‌دهد شرکت به ازای هر ۱۰۰ تومان سرمایه چه میزان سود می‌سازد." />
                  </div>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('PE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>P/E</span>
                    {renderSortIcon('PE')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => toggleSort('DIVIDEND_YIELD')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                      <span>بازده سود نقدی</span>
                      {renderSortIcon('DIVIDEND_YIELD')}
                    </button>
                    <HelpTip title="بازده سود نقدی (Dividend Yield)" description="نسبت سود نقدی تقسیم‌شده هر سهم (DPS) به قیمت روز سهم (به درصد)." />
                  </div>
                </th>
                <th className="py-2.5 font-medium">
                  <button type="button" onClick={() => toggleSort('PRICE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                    <span>قیمت ({unitLabelFa(unit)})</span>
                    {renderSortIcon('PRICE')}
                  </button>
                </th>
                <th className="py-2.5 font-medium">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => toggleSort('INTRINSIC')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                      <span>ارزش ذاتی (DCF / P/E / NAV)</span>
                      {renderSortIcon('INTRINSIC')}
                    </button>
                    <HelpTip title="سه‌گانه ارزش‌گذاری" description="مقایسه هم‌زمان ارزش ذاتی تنزیل جریان نقد (DCF)، ارزش بر مبنای P/E نسبی صنعت و ارزش دارایی خالص/دفتری (NAV)." />
                  </div>
                </th>
                <th className="py-2.5 font-medium">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => toggleSort('MOS')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                      <span>حاشیه امنیت</span>
                      {renderSortIcon('MOS')}
                    </button>
                    <HelpTip title="حاشیه امنیت (MOS)" description="اختلاف درصدی ارزش ذاتی با قیمت فعلی سهم." directionHint="عدد مثبت و بزرگ‌تر به معنای ارزانی بیشتر سهم است." />
                  </div>
                </th>
                <th className="py-2.5 font-medium">دسته‌بندی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredList.map((item) => {
                const inWatch = watchlist.includes(item.company.id);
                const peDisplay = item.valuation.trailingPE ?? item.valuation.normalizedPE;
                return (
                  <tr key={item.company.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => toggleWatchlist(item.company.id)}
                        aria-label={`تغییر وضعیت پیگیری ${item.company.symbol}`}
                        className={`p-1 rounded ${
                          inWatch ? 'text-amber-500' : 'text-slate-300 hover:text-slate-500 dark:text-slate-600'
                        }`}
                      >
                        <Star className="h-4 w-4" fill={inWatch ? 'currentColor' : 'none'} />
                      </button>
                    </td>
                    <td className="py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCompanyDetail(item.company.id)}
                          className="font-bold text-teal-700 hover:underline dark:text-teal-400"
                        >
                          {item.company.symbol}
                        </button>
                        <DataFreshnessBadge
                          observedAt={item.company.epsUpdatedAt ?? item.company.provenance.observedAt}
                          label={`داده ${item.company.symbol}`}
                          source={item.company.provenance.source}
                        />
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.company.nameFa}</div>
                    </td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{item.company.industryLabelFa}</td>
                    <td className="py-3 font-mono-num">
                      <span
                        className={
                          item.liquidity.status === 'TRADABLE'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.liquidity.status === 'CAUTION'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {toPersianDigits(item.liquidity.score)} · {item.liquidity.statusLabelFa}
                      </span>
                    </td>
                    <td className="py-3 font-mono-num font-bold">{toPersianDigits(item.quality.qualityScore)}</td>
                    <td className="py-3 font-mono-num">
                      {item.ratios.roicPct !== null
                        ? formatPct(item.ratios.roicPct, 1)
                        : `ROE ${item.ratios.roePct !== null ? formatPct(item.ratios.roePct, 1) : 'ناموجود'}`}
                    </td>
                    <td className="py-3 font-mono-num">{formatNumber(peDisplay, 1)}</td>
                    <td className="py-3 font-mono-num font-semibold text-teal-700 dark:text-teal-400">
                      {item.valuation.dividendYieldPct !== null
                        ? formatPct(item.valuation.dividendYieldPct, 1)
                        : '—'}
                    </td>
                    <td className="py-3 font-mono-num">
                      {formatMoney(item.company.currentPriceRial, unit, { includeUnit: false })}
                    </td>
                    <td className="py-3 font-mono-num">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {formatMoney(item.valuation.primaryIntrinsicPerShareRial, unit, { includeUnit: false })}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        DCF: {formatMoney(item.valuation.dcfIntrinsicPerShareRial, unit, { includeUnit: false })} · P/E: {formatMoney(item.valuation.peRelativePerShareRial, unit, { includeUnit: false })} · NAV: {formatMoney(item.valuation.navPerShareRial ?? item.valuation.bookValuePerShareRial, unit, { includeUnit: false })}
                      </div>
                    </td>
                    <td
                      className={`py-3 font-mono-num font-bold ${
                        (item.valuation.marginOfSafetyPct ?? 0) >= 25
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : (item.valuation.marginOfSafetyPct ?? 0) < 10
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {formatPct(item.valuation.marginOfSafetyPct, 1, true)}
                    </td>
                    <td className="py-3 font-medium text-slate-800 dark:text-slate-200">{item.quadrantLabelFa}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </WidgetCard>
    </div>
  );
};
