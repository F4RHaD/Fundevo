import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Briefcase,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  Cpu,
  Database,
  Download,
  Droplets,
  ExternalLink,
  Factory,
  FileText,
  Filter,
  Flame,
  Globe,
  Landmark,
  Layers,
  Percent,
  Pickaxe,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Shield,
  Square,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp, type ProxyTestResult } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { HelpTip } from '../components/HelpTip';
import { SettingsSubNav } from '../components/SettingsSubNav';
import { SourceHealthBanner } from '../components/SourceHealthBanner';
import { formatJalaliDateTime } from '../domain/jalali';
import { formatMoney, formatNumber, formatPct, toPersianDigits, unitLabelFa } from '../domain/currency';
import type {
  CurrencyUnit,
  IndustryType,
  LiquidityUniverseFilterConfig,
  MarketUniverseStock,
  ProxyConfig,
  ProxyMode,
  UserSettings,
} from '../domain/types';

const UNIVERSE_INDUSTRY_ICONS: {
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
  { value: 'SERVICES', label: 'خدمات', icon: Cpu },
];

type UniverseSortKey = 'SYMBOL' | 'PRICE' | 'CHANGE' | 'VALUE' | 'TRADES' | 'TURNOVER' | 'SPREAD' | 'MCAP';

interface UniverseRowProps {
  stock: MarketUniverseStock;
  inWatch: boolean;
  unit: CurrencyUnit;
  onToggleWatchlist: (insCode: string) => void;
  onOpenCompany: (insCode: string) => void;
}

const UniverseRow: React.FC<UniverseRowProps> = React.memo(
  ({ stock: s, inWatch, unit, onToggleWatchlist, onOpenCompany }) => (
    <tr className="hover:bg-slate-100/60 dark:hover:bg-slate-800/40">
      <td className="py-2.5">
        <button
          type="button"
          onClick={() => onToggleWatchlist(s.insCode)}
          aria-label={`افزودن یا حذف ${s.symbol} در واچ‌لیست`}
          className={`inline-flex items-center gap-1 rounded p-1 transition-colors ${
            inWatch
              ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
              : 'text-slate-300 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Star className="h-4 w-4" fill={inWatch ? 'currentColor' : 'none'} />
        </button>
      </td>
      <td className="py-2.5">
        <button
          type="button"
          onClick={() => onOpenCompany(s.insCode)}
          className="font-bold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
        >
          {s.symbol}
        </button>
        <div className="max-w-[200px] truncate text-[11px] text-slate-500 dark:text-slate-400">{s.nameFa}</div>
      </td>
      <td className="py-2.5">
        <div className="text-slate-700 dark:text-slate-300">{s.marketLabelFa}</div>
        <div className="max-w-[160px] truncate text-[11px] text-slate-500 dark:text-slate-400">{s.sectorNameFa}</div>
      </td>
      <td className="py-2.5 font-mono-num font-semibold">
        {formatMoney(s.closePriceRial || s.lastPriceRial, unit, { includeUnit: false })}
      </td>
      <td
        className={`py-2.5 font-mono-num font-semibold ${
          s.dailyChangePct > 0
            ? 'text-emerald-700 dark:text-emerald-400'
            : s.dailyChangePct < 0
            ? 'text-rose-700 dark:text-rose-400'
            : 'text-slate-500'
        }`}
      >
        {formatPct(s.dailyChangePct, 2, true)}
      </td>
      <td className="py-2.5 font-mono-num">
        {s.dailyValueRial > 0 ? formatMoney(s.dailyValueRial, unit, { compact: true }) : '۰'}
      </td>
      <td className="py-2.5 font-mono-num">{formatNumber(s.tradesCount, 0)}</td>
      <td className="py-2.5 font-mono-num">{formatPct(s.turnoverRatioPct, 2)}</td>
      <td className="py-2.5 font-mono-num">
        {s.bidAskSpreadPct !== null ? formatPct(s.bidAskSpreadPct, 2) : '—'}
      </td>
      <td className="py-2.5">
        <span
          className={
            s.queueStatus === 'NONE'
              ? 'font-medium text-emerald-700 dark:text-emerald-400'
              : s.queueStatus === 'BUY_QUEUE'
              ? 'font-medium text-teal-700 dark:text-teal-400'
              : s.queueStatus === 'SELL_QUEUE'
              ? 'font-medium text-amber-700 dark:text-amber-400'
              : 'text-slate-500 dark:text-slate-400'
          }
        >
          {s.queueStatus === 'NONE'
            ? 'قابل معامله'
            : s.queueStatus === 'BUY_QUEUE'
            ? 'صف خرید'
            : s.queueStatus === 'SELL_QUEUE'
            ? 'صف فروش'
            : 'متوقف امروز'}
        </span>
      </td>
      <td className="py-2.5">
        <button
          type="button"
          onClick={() => onOpenCompany(s.insCode)}
          className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
        >
          <span>مدل و ارزش‌گذاری</span>
          <ExternalLink className="h-3 w-3" />
        </button>
      </td>
    </tr>
  )
);

function normalizeFa(input: string): string {
  return (input || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/‌/g, ' ')
    .trim()
    .toLowerCase();
}

const DEFAULT_UNIVERSE_FILTER: LiquidityUniverseFilterConfig = {
  minDailyValueRial: 1_000_000_000,
  minTradesCount: 50,
  minDailyVolume: 0,
  minTurnoverRatioPct: 0,
  maxSpreadPct: 0,
  excludeHalted: true,
  excludeLockedSellQueue: false,
  excludeLockedBuyQueue: false,
  markets: ['BOURSE', 'FARABOURSE', 'BASE_FARABOURSE'],
};

const NO_LIMIT_UNIVERSE_FILTER: LiquidityUniverseFilterConfig = {
  minDailyValueRial: 0,
  minTradesCount: 0,
  minDailyVolume: 0,
  minTurnoverRatioPct: 0,
  maxSpreadPct: 0,
  excludeHalted: false,
  excludeLockedSellQueue: false,
  excludeLockedBuyQueue: false,
  markets: ['BOURSE', 'FARABOURSE', 'BASE_FARABOURSE'],
};

export const SettingsPage: React.FC<{ view?: 'settings' | 'data-management' }> = ({
  view = 'settings',
}) => {
  const {
    data,
    updateSettings,
    addHoliday,
    syncMarketAdapters,
    syncFxAdapters,
    syncMarketUniverse,
    saveGoldMacroAssumptions,
    toggleWatchlist,
    bulkWatchlistUpdate,
    openUniverseCompany,
    restoreBackup,
    testProxyConnection,
    showToast,
  } = useApp();

  const [draft, setDraft] = useState<UserSettings | null>(null);
  const lastServerSettingsRef = React.useRef<string>('');
  const [holDate, setHolDate] = useState('');
  const [holTitle, setHolTitle] = useState('');
  const [holType, setHolType] = useState<'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT'>('OFFICIAL_HOLIDAY');
  const [holError, setHolError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncingUniverse, setSyncingUniverse] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [proxyTesting, setProxyTesting] = useState(false);
  const [proxyTestResult, setProxyTestResult] = useState<ProxyTestResult | null>(null);

  // SCI Iran Inflation editable state
  const [infAnnual, setInfAnnual] = useState<number>(80.1);
  const [infPointToPoint, setInfPointToPoint] = useState<number>(91.0);
  const [infMonthly, setInfMonthly] = useState<number>(4.7);
  const [savingInf, setSavingInf] = useState(false);

  // Full Market Universe Table & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [industryIconFilter, setIndustryIconFilter] = useState<'ALL' | IndustryType>('ALL');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);
  const [sortBy, setSortBy] = useState<UniverseSortKey>('VALUE');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;

  useEffect(() => {
    if (data?.settings) {
      const serialized = JSON.stringify(data.settings);
      if (serialized !== lastServerSettingsRef.current) {
        lastServerSettingsRef.current = serialized;
        const cloned = JSON.parse(serialized) as UserSettings;
        if (!cloned.universeFilter) {
          cloned.universeFilter = { ...DEFAULT_UNIVERSE_FILTER };
        }
        if (cloned.autoSyncIntervalMinutes === undefined) {
          cloned.autoSyncIntervalMinutes = 5;
        }
        if (!cloned.proxyConfig) {
          cloned.proxyConfig = { mode: 'OFF', url: '' };
        }
        setDraft(cloned);
      }
    }
  }, [data?.settings]);

  useEffect(() => {
    if (data?.goldMacro) {
      setInfAnnual(data.goldMacro.iranInflationYoYPct ?? 80.1);
      setInfPointToPoint(data.goldMacro.iranInflationPointToPointPct ?? 91.0);
      setInfMonthly(data.goldMacro.iranInflationMonthlyPct ?? 4.7);
    }
  }, [
    data?.goldMacro?.iranInflationYoYPct,
    data?.goldMacro?.iranInflationPointToPointPct,
    data?.goldMacro?.iranInflationMonthlyPct,
  ]);

  const universe = data?.marketUniverse ?? [];
  const analyzedCompanies = data?.analyzedCompanies ?? [];
  const watchlist = data?.watchlist ?? [];
  const unit = data?.settings.currencyUnit ?? 'TOMAN';

  const insCodeToCompanyId = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of analyzedCompanies) {
      if (a.company.tsetmcInsCode) {
        map.set(a.company.tsetmcInsCode, a.company.id);
      }
      if (a.company.id.startsWith('uni-')) {
        map.set(a.company.id.slice(4), a.company.id);
      }
    }
    return map;
  }, [analyzedCompanies]);

  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  const isUniverseInWatchlist = (stock: MarketUniverseStock) => {
    const mappedId = insCodeToCompanyId.get(stock.insCode);
    if (mappedId && watchlistSet.has(mappedId)) return true;
    return watchlistSet.has(`uni-${stock.insCode}`);
  };

  const sectorOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of universe) {
      counts.set(s.sectorNameFa, (counts.get(s.sectorNameFa) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, cnt]) => ({ name, cnt }));
  }, [universe]);

  const uf: LiquidityUniverseFilterConfig = draft?.universeFilter ?? DEFAULT_UNIVERSE_FILTER;

  const handleToggleSort = (col: UniverseSortKey) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'SYMBOL' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (col: UniverseSortKey) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="h-3 w-3 text-teal-700 dark:text-teal-400" />
    ) : (
      <ArrowUp className="h-3 w-3 text-teal-700 dark:text-teal-400" />
    );
  };

  const handleRowToggleWatchlist = React.useCallback(
    (insCode: string) => {
      toggleWatchlist({ insCode });
    },
    [toggleWatchlist]
  );

  const handleRowOpenCompany = React.useCallback(
    (insCode: string) => {
      openUniverseCompany(insCode);
    },
    [openUniverseCompany]
  );

  const filteredUniverse = useMemo(() => {
    const q = normalizeFa(searchQuery);
    const filtered = universe.filter((s) => {
      if (!uf.markets.includes(s.market)) return false;
      if (industryIconFilter !== 'ALL' && s.industry !== industryIconFilter) return false;
      if (sectorFilter !== 'ALL' && s.sectorNameFa !== sectorFilter) return false;
      if (onlyWatchlist && !isUniverseInWatchlist(s)) return false;
      if (q) {
        const hay = `${normalizeFa(s.symbol)} ${normalizeFa(s.nameFa)} ${normalizeFa(s.sectorNameFa)}`;
        if (!hay.includes(q)) return false;
      }
      if (uf.minDailyValueRial > 0 && s.dailyValueRial < uf.minDailyValueRial) return false;
      if (uf.minTradesCount > 0 && s.tradesCount < uf.minTradesCount) return false;
      if (uf.minDailyVolume > 0 && s.dailyVolume < uf.minDailyVolume) return false;
      if (uf.minTurnoverRatioPct > 0 && s.turnoverRatioPct < uf.minTurnoverRatioPct) return false;
      if (uf.maxSpreadPct > 0 && s.bidAskSpreadPct !== null && s.bidAskSpreadPct > uf.maxSpreadPct) {
        return false;
      }
      if (uf.excludeHalted && s.queueStatus === 'HALTED') return false;
      if (uf.excludeLockedSellQueue && s.queueStatus === 'SELL_QUEUE') return false;
      if (uf.excludeLockedBuyQueue && s.queueStatus === 'BUY_QUEUE') return false;
      return true;
    });

    const mul = sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'SYMBOL':
          return mul * a.symbol.localeCompare(b.symbol, 'fa');
        case 'PRICE':
          return mul * ((a.closePriceRial || a.lastPriceRial) - (b.closePriceRial || b.lastPriceRial));
        case 'TRADES':
          return mul * (a.tradesCount - b.tradesCount);
        case 'TURNOVER':
          return mul * (a.turnoverRatioPct - b.turnoverRatioPct);
        case 'SPREAD':
          return mul * ((a.bidAskSpreadPct ?? 999) - (b.bidAskSpreadPct ?? 999));
        case 'MCAP':
          return mul * (a.marketCapRial - b.marketCapRial);
        case 'CHANGE':
          return mul * (a.dailyChangePct - b.dailyChangePct);
        case 'VALUE':
        default:
          return mul * (a.dailyValueRial - b.dailyValueRial);
      }
    });
    return filtered;
  }, [universe, uf, industryIconFilter, sectorFilter, onlyWatchlist, searchQuery, sortBy, sortDir, insCodeToCompanyId, watchlistSet]);

  const totalPages = Math.max(1, Math.ceil(filteredUniverse.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => filteredUniverse.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredUniverse, safePage]
  );

  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    industryIconFilter,
    sectorFilter,
    onlyWatchlist,
    uf.minDailyValueRial,
    uf.minTradesCount,
    uf.minDailyVolume,
    uf.minTurnoverRatioPct,
    uf.maxSpreadPct,
    uf.excludeHalted,
    uf.excludeLockedSellQueue,
    uf.excludeLockedBuyQueue,
    uf.markets,
  ]);

  if (!data || !draft) return null;

  const updateFilterField = <K extends keyof LiquidityUniverseFilterConfig>(
    key: K,
    val: LiquidityUniverseFilterConfig[K]
  ) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            universeFilter: { ...(prev.universeFilter ?? DEFAULT_UNIVERSE_FILTER), [key]: val },
          }
        : prev
    );
  };

  const toggleMarketInFilter = (m: 'BOURSE' | 'FARABOURSE' | 'BASE_FARABOURSE') => {
    const exists = uf.markets.includes(m);
    const next = exists ? uf.markets.filter((x) => x !== m) : [...uf.markets, m];
    updateFilterField('markets', next.length > 0 ? next : [m]);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleTestProxy = async () => {
    setProxyTesting(true);
    setProxyTestResult(null);
    try {
      const cfg: ProxyConfig = draft.proxyConfig ?? { mode: 'OFF', url: '' };
      const res = await testProxyConnection(cfg);
      setProxyTestResult(res);
    } catch (err) {
      setProxyTestResult({
        ok: false,
        resolvedProxyUrl: null,
        tsetmcOk: false,
        codalOk: false,
        latencyMs: 0,
        message: err instanceof Error ? err.message : 'خطا در تست اتصال پراکسی',
      });
    } finally {
      setProxyTesting(false);
    }
  };

  const handleSaveFiltersOnly = async () => {
    setSaving(true);
    try {
      await updateSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSciInflation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInf(true);
    try {
      await saveGoldMacroAssumptions({
        goldEtfFlowBillionUsd: data.goldMacro?.goldEtfFlowBillionUsd ?? 4.8,
        centralBankDemandTonnesAnnual: data.goldMacro?.centralBankDemandTonnesAnnual ?? 980,
        iranInflationYoYPct: infAnnual,
        iranInflationPointToPointPct: infPointToPoint,
        iranInflationMonthlyPct: infMonthly,
        syncSettingsInflation: true,
      });
    } finally {
      setSavingInf(false);
    }
  };

  const handleBulkAddFiltered = async () => {
    if (filteredUniverse.length === 0) return;
    setBulkBusy(true);
    try {
      await bulkWatchlistUpdate(
        filteredUniverse.map((s) => s.insCode),
        'ADD'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkRemoveFiltered = async () => {
    if (filteredUniverse.length === 0) return;
    setBulkBusy(true);
    try {
      await bulkWatchlistUpdate(
        filteredUniverse.map((s) => s.insCode),
        'REMOVE'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleClearEntireWatchlist = async () => {
    if (watchlist.length === 0) return;
    setBulkBusy(true);
    try {
      await bulkWatchlistUpdate([], 'REPLACE');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSyncUniverse = async () => {
    setSyncingUniverse(true);
    try {
      await syncMarketUniverse();
    } finally {
      setSyncingUniverse(false);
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
      <SettingsSubNav />

      {view === 'settings' ? (
        <>
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                تنظیمات پایه، آستانه‌های تحلیلی و ساعات بازار
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                تنظیم واحد پول پیش‌فرض، تم، نرخ تورم مرجع (مرکز آمار ایران)، آستانه‌های ماتریس چهارگانه، ساعات معاملات و تعطیلات رسمی بورس
              </p>
            </div>
          </div>

          {/* Main Settings Form */}
          <form onSubmit={handleSaveSettings} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* General & Display */}
              <div className="glass-panel space-y-4 rounded-2xl border p-5">
                <h3 className="border-b border-slate-200/70 pb-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80"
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80"
                    >
                      <option value="light">حالت روشن (Light)</option>
                      <option value="dark">حالت تاریک (Dark)</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <label htmlFor="set-inflation">نرخ تورم سالانه مبنا (٪)</label>
                      <HelpTip
                        title="نرخ تورم برای محاسبه رشد واقعی"
                        description="رشدهای بنیادی ابتدا به صورت اسمی محاسبه می‌شوند و سپس برای نمایش رشد واقعی با این نرخ تعدیل می‌گردند. مرجع پیش‌فرض: آمار رسمی مرکز آمار ایران (کل کشور)."
                      />
                    </div>
                    <input
                      id="set-inflation"
                      type="number"
                      min="0"
                      max="300"
                      step="0.1"
                      value={draft.annualInflationRatePct ?? 80.1}
                      onChange={(e) => setDraft({ ...draft, annualInflationRatePct: Number(e.target.value) || 0 })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          annualInflationRatePct: data.goldMacro?.iranInflationYoYPct ?? 80.1,
                        })
                      }
                      className="mt-1 text-[11px] font-medium text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
                    >
                      اعمال تورم مرکز آمار ایران ({formatPct(data.goldMacro?.iranInflationYoYPct ?? 80.1, 1)})
                    </button>
                  </div>

                  <div>
                    <label htmlFor="set-stale" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      آستانه هشدار قدیمی‌شدن داده (ساعت)
                    </label>
                    <input
                      id="set-stale"
                      type="number"
                      min="1"
                      max="720"
                      value={draft.staleDataWarningHours}
                      onChange={(e) => setDraft({ ...draft, staleDataWarningHours: Number(e.target.value) || 24 })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                    />
                  </div>

                  <div>
                    <div className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <label htmlFor="set-autosync">بازه همگام‌سازی خودکار (دقیقه)</label>
                      <HelpTip
                        title="بازه همگام‌سازی خودکار"
                        description="هر چند دقیقه یک‌بار سامانه به‌طور خودکار وضعیت و قیمت‌های جدید را بررسی و بارگذاری کند. مقدار ۰ یعنی فقط همگام‌سازی دستی."
                      />
                    </div>
                    <input
                      id="set-autosync"
                      type="number"
                      min="0"
                      max="1440"
                      value={draft.autoSyncIntervalMinutes ?? 5}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          autoSyncIntervalMinutes: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                    />
                    <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                      {(draft.autoSyncIntervalMinutes ?? 5) === 0
                        ? 'فقط به‌روزرسانی دستی'
                        : `هر ${toPersianDigits(draft.autoSyncIntervalMinutes ?? 5)} دقیقه یک‌بار`}
                    </span>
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80"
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80"
                    />
                  </div>
                </div>
              </div>

              {/* Market Schedule & Thresholds */}
              <div className="glass-panel space-y-4 rounded-2xl border p-5">
                <h3 className="border-b border-slate-200/70 pb-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
                  آستانه‌های ماتریس چهارگانه، نقدشوندگی تاریخی و ساعات معاملات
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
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
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Network & Proxy Settings Card */}
            <div className="glass-panel space-y-4 rounded-2xl border p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <Globe className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    <span>تنظیمات اتصال شبکه و پراکسی (TSETMC / کدال)</span>
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    به‌صورت پیش‌فرض خاموش است (اتصال مستقیم). در صورت محدودیت دسترسی سرور به TSETMC یا کدال می‌توانید پراکسی HTTP/SOCKS5 یا پراکسی سیستم را فعال کنید.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleTestProxy}
                  disabled={proxyTesting}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-teal-700/30 bg-teal-50/80 px-3.5 py-2 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 disabled:opacity-60 dark:border-teal-500/40 dark:bg-teal-950/50 dark:text-teal-300 dark:hover:bg-teal-900/70 dark:hover:text-white"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${proxyTesting ? 'animate-spin' : ''}`} />
                  <span>{proxyTesting ? 'در حال تست اتصال...' : 'تست اتصال با پراکسی'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12 items-start">
                <div className="md:col-span-4">
                  <label htmlFor="set-proxy-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    وضعیت پراکسی
                  </label>
                  <select
                    id="set-proxy-mode"
                    value={draft.proxyConfig?.mode ?? 'OFF'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        proxyConfig: {
                          mode: e.target.value as ProxyMode,
                          url: draft.proxyConfig?.url ?? '',
                        },
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80"
                  >
                    <option value="OFF">خاموش — اتصال مستقیم (پیش‌فرض)</option>
                    <option value="MANUAL">پراکسی دستی (HTTP / HTTPS / SOCKS5)</option>
                    <option value="SYSTEM">استفاده از پراکسی سیستم (HTTP_PROXY / HTTPS_PROXY)</option>
                  </select>
                </div>

                <div className="md:col-span-8">
                  <label htmlFor="set-proxy-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    نشانی پراکسی دستی (Proxy URL)
                  </label>
                  <input
                    id="set-proxy-url"
                    type="text"
                    dir="ltr"
                    disabled={(draft.proxyConfig?.mode ?? 'OFF') !== 'MANUAL'}
                    value={draft.proxyConfig?.url ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        proxyConfig: {
                          mode: draft.proxyConfig?.mode ?? 'MANUAL',
                          url: e.target.value,
                        },
                      })
                    }
                    placeholder="http://127.0.0.1:10808  or  socks5://127.0.0.1:1080"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-left font-mono text-xs disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/80"
                  />
                  <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                    {(draft.proxyConfig?.mode ?? 'OFF') === 'OFF'
                      ? 'پراکسی غیرفعال است و درخواست‌ها مستقیماً ارسال می‌شوند.'
                      : draft.proxyConfig?.mode === 'SYSTEM'
                      ? 'آدرس پراکسی به‌صورت خودکار از متغیرهای محیطی سیستم (HTTP_PROXY / HTTPS_PROXY) خوانده می‌شود.'
                      : 'مثال: http://127.0.0.1:10808 یا socks5://127.0.0.1:1080'}
                  </span>
                </div>
              </div>

              {proxyTestResult && (
                <div
                  className={`rounded-xl border px-4 py-3 text-xs ${
                    proxyTestResult.ok
                      ? 'border-emerald-300/80 bg-emerald-50/75 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-300/80 bg-rose-50/75 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold">
                      {proxyTestResult.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      )}
                      <span>{proxyTestResult.message}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px]">
                      <span className={proxyTestResult.tsetmcOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                        TSETMC: {proxyTestResult.tsetmcOk ? 'متصل' : 'خطا'}
                      </span>
                      <span className={proxyTestResult.codalOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                        کدال: {proxyTestResult.codalOk ? 'متصل' : 'خطا'}
                      </span>
                      <span>زمان پاسخ: {toPersianDigits(proxyTestResult.latencyMs)} ms</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end border-t border-slate-200/70 pt-3 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات و اعمال فوری'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Trading Holidays */}
          <div className="glass-panel space-y-4 rounded-2xl border p-5">
            <div className="border-b border-slate-200/70 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                تقویم تعطیلات رسمی و توقف‌های ویژه بورس ({toPersianDigits(data.holidays.length)})
              </h3>
            </div>

            <form onSubmit={handleAddHoliday} className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
              <div className="md:col-span-3">
                <label htmlFor="hol-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  تاریخ (میلادی)
                </label>
                <input
                  id="hol-date"
                  type="date"
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="hol-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  نوع رویداد
                </label>
                <select
                  id="hol-type"
                  value={holType}
                  onChange={(e) => setHolType(e.target.value as 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT')}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800/80"
                >
                  <option value="OFFICIAL_HOLIDAY">تعطیل رسمی</option>
                  <option value="SPECIAL_HALT">توقف ویژه بازار</option>
                </select>
              </div>

              <div className="md:col-span-4">
                <label htmlFor="hol-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  عنوان مناسبت
                </label>
                <input
                  id="hol-title"
                  type="text"
                  value={holTitle}
                  onChange={(e) => setHolTitle(e.target.value)}
                  placeholder="مثلاً تعطیلات نوروز یا تعطیلی اضطراری..."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  <span>افزودن</span>
                </button>
              </div>
            </form>

            {holError && (
              <div className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                {holError}
              </div>
            )}

            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto border-t border-slate-200/70 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800">
              {data.holidays.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-white/55 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/45"
                >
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
        </>
      ) : (
        <>
          {/* DATA MANAGEMENT VIEW */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                مدیریت داده‌ها، نرخ تورم رسمی (مرکز آمار) و انتخاب سهام کل بورس
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                مدیریت فهرست کامل {toPersianDigits(universe.length)} نماد بازار، ویرایش نرخ تورم مرکز آمار ایران، پشتیبان‌گیری و گزارش همگام‌سازی
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSyncAll}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>همگام‌سازی کامل داده‌ها (ارز / طلا / مسکن / بورس)</span>
              </button>

              <a
                href="/api/backup/export"
                download="fundevo-backup.json"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>دانلود پشتیبان JSON</span>
              </a>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white">
                <Upload className="h-3.5 w-3.5" />
                <span>بازیابی پشتیبان</span>
                <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
              </label>
            </div>
          </div>

          <SourceHealthBanner showNonCritical />

          {/* Live Data Sources Health Matrix */}
          <section className="glass-panel space-y-4 rounded-2xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Server className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>وضعیت لحظه‌ای مراجع دریافت داده (TSETMC، کدال، ارز و طلا)</span>
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                در صورت خطای TSETMC یا کدال هیچ داده جعلی یا قدیمی جایگزین نمی‌شود و خطا مستقیماً نمایش داده می‌شود.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {(data.sourceStatuses ?? []).map((src) => (
                <div
                  key={src.id}
                  className={`rounded-xl border p-3.5 text-xs ${
                    src.status === 'ERROR'
                      ? 'border-rose-300/80 bg-rose-50/70 dark:border-rose-800/70 dark:bg-rose-950/35'
                      : src.status === 'OK'
                      ? 'border-emerald-300/70 bg-emerald-50/50 dark:border-emerald-800/60 dark:bg-emerald-950/25'
                      : 'border-slate-200/70 bg-white/55 dark:border-slate-800 dark:bg-slate-950/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">{src.labelFa}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {src.critical ? 'منبع حیاتی بازار' : 'منبع تکمیلی'}
                        {typeof src.recordsCount === 'number' && src.recordsCount > 0
                          ? ` · ${toPersianDigits(src.recordsCount)} رکورد`
                          : ''}
                      </div>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        src.status === 'OK'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                          : src.status === 'ERROR'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {src.status === 'OK' ? 'متصل و سالم' : src.status === 'ERROR' ? 'خطا در اتصال' : 'آماده همگام‌سازی'}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span>
                      آخرین دریافت موفق:{' '}
                      <span className="font-mono-num font-semibold">
                        {src.lastSuccessAt ? formatJalaliDateTime(src.lastSuccessAt) : 'ثبت نشده'}
                      </span>
                    </span>
                    <DataFreshnessBadge observedAt={src.lastSuccessAt} label={src.labelFa} />
                  </div>

                  {src.status === 'ERROR' && src.errorMessage && (
                    <div className="mt-2 rounded-lg bg-rose-100/80 px-2.5 py-1.5 text-[11px] text-rose-800 dark:bg-rose-950/70 dark:text-rose-200">
                      {src.errorMessage}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Latest Codal Announcements */}
          {(data.codalAnnouncements ?? []).length > 0 && (
            <section className="glass-panel space-y-3 rounded-2xl border p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <FileText className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>آخرین اطلاعیه‌های زنده سامانه کدال ({toPersianDigits((data.codalAnnouncements ?? []).length)})</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {(data.codalAnnouncements ?? []).slice(0, 8).map((item, idx) => (
                  <div
                    key={item.tracingNo ?? `${item.symbol}-${idx}`}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/55 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/45"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {item.symbol} · <span className="font-normal text-slate-500 dark:text-slate-400">{item.companyName}</span>
                      </div>
                      <div className="mt-1 line-clamp-2 text-[11px] text-slate-700 dark:text-slate-300">{item.title}</div>
                      <div className="mt-1 font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                        {toPersianDigits(item.publishDateTime)}
                      </div>
                    </div>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 rounded-lg border border-slate-200 bg-white/80 p-1.5 text-teal-700 transition-colors hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-400 dark:hover:bg-slate-700 dark:hover:text-white"
                        aria-label={`مشاهده اطلاعیه ${item.symbol} در کدال`}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* SCI Iran Inflation Data Management Card */}
          <form onSubmit={handleSaveSciInflation} className="glass-panel space-y-4 rounded-2xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Percent className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>مدیریت نرخ تورم ایران — آمار مرکز آمار ایران (کل کشور)</span>
                  <HelpTip
                    title="منبع نرخ تورم داخلی"
                    description="به دلیل خطای برآوردهای قدیمی بانک جهانی، منبع نرخ تورم به آمار رسمی مرکز آمار ایران (کل کشور) تغییر داده شده است و مستقیماً در تعدیل رشد واقعی و محاسبات کلان استفاده می‌شود."
                  />
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  مقادیر رسمی پیش‌فرض: سالانه ۸۰٫۱٪ · نقطه‌به‌نقطه ۹۱٫۰٪ · ماهانه ۴٫۷٪
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInfAnnual(80.1);
                  setInfPointToPoint(91.0);
                  setInfMonthly(4.7);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/85 px-3 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                <span>مقادیر رسمی مرکز آمار (۸۰٫۱ / ۹۱٫۰ / ۴٫۷)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 items-end text-xs">
              <div>
                <label htmlFor="sci-inf-yoy" className="block font-medium text-slate-700 dark:text-slate-300">
                  تورم سالانه (٪)
                </label>
                <input
                  id="sci-inf-yoy"
                  type="number"
                  min="0"
                  max="500"
                  step="0.1"
                  value={infAnnual}
                  onChange={(e) => setInfAnnual(Number(e.target.value) || 0)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-sm font-bold dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>

              <div>
                <label htmlFor="sci-inf-p2p" className="block font-medium text-slate-700 dark:text-slate-300">
                  تورم نقطه‌به‌نقطه (٪)
                </label>
                <input
                  id="sci-inf-p2p"
                  type="number"
                  min="0"
                  max="500"
                  step="0.1"
                  value={infPointToPoint}
                  onChange={(e) => setInfPointToPoint(Number(e.target.value) || 0)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-sm font-bold dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>

              <div>
                <label htmlFor="sci-inf-mo" className="block font-medium text-slate-700 dark:text-slate-300">
                  تورم ماهانه (٪)
                </label>
                <input
                  id="sci-inf-mo"
                  type="number"
                  min="-20"
                  max="100"
                  step="0.1"
                  value={infMonthly}
                  onChange={(e) => setInfMonthly(Number(e.target.value) || 0)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-3 py-2 font-mono-num text-sm font-bold dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>

              <div>
                <button
                  type="submit"
                  disabled={savingInf}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingInf ? 'در حال ذخیره...' : 'ذخیره و اعمال در محاسبات'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* SECTION 1: Full Stock Market Universe & User-Defined Liquidity Filter -> Watchlist */}
          <section className="glass-panel space-y-4 rounded-2xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3 dark:border-slate-800">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Filter className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>
                    فهرست کل نمادهای بورس و فرابورس ({toPersianDigits(universe.length)} نماد) — فیلتر نقدشوندگی و انتخاب واچ‌لیست
                  </span>
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  اعداد نقدشوندگی دلخواه خود را تنظیم کنید و به‌صورت تک‌کلیک کل یا بخشی از سهام فیلترشده را به واچ‌لیست اضافه یا از آن حذف نمایید.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncUniverse}
                  disabled={syncingUniverse}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-teal-700/30 bg-teal-50/75 px-3 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 disabled:opacity-60 dark:border-teal-500/40 dark:bg-teal-950/45 dark:text-teal-300 dark:hover:bg-teal-900/70 dark:hover:text-teal-100"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingUniverse ? 'animate-spin' : ''}`} />
                  <span>به‌روزرسانی لحظه‌ای کل تابلو (TSETMC)</span>
                </button>
              </div>
            </div>

            {/* User-Editable Numeric Liquidity Filters */}
            <div className="space-y-4 rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="flex flex-col justify-between">
                  <label htmlFor="uf-min-val" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    حداقل ارزش معاملات (میلیون تومان)
                  </label>
                  <input
                    id="uf-min-val"
                    type="number"
                    min="0"
                    step="10"
                    value={Math.round(uf.minDailyValueRial / 10_000_000)}
                    onChange={(e) =>
                      updateFilterField('minDailyValueRial', Math.max(0, Number(e.target.value) || 0) * 10_000_000)
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                  />
                </div>

                <div className="flex flex-col justify-between">
                  <label htmlFor="uf-min-trades" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    حداقل تعداد معاملات روز
                  </label>
                  <input
                    id="uf-min-trades"
                    type="number"
                    min="0"
                    step="10"
                    value={uf.minTradesCount}
                    onChange={(e) => updateFilterField('minTradesCount', Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                  />
                </div>

                <div className="flex flex-col justify-between">
                  <label htmlFor="uf-min-vol" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    حداقل حجم معاملات (هزار سهم)
                  </label>
                  <input
                    id="uf-min-vol"
                    type="number"
                    min="0"
                    step="100"
                    value={Math.round(uf.minDailyVolume / 1000)}
                    onChange={(e) =>
                      updateFilterField('minDailyVolume', Math.max(0, Number(e.target.value) || 0) * 1000)
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                  />
                </div>

                <div className="flex flex-col justify-between">
                  <label htmlFor="uf-min-turn" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    حداقل گردش سهام روزانه (٪)
                  </label>
                  <input
                    id="uf-min-turn"
                    type="number"
                    min="0"
                    step="0.01"
                    value={uf.minTurnoverRatioPct}
                    onChange={(e) => updateFilterField('minTurnoverRatioPct', Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                  />
                </div>

                <div className="flex flex-col justify-between">
                  <label htmlFor="uf-max-spread" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    حداکثر اسپرد ٪ (۰ = آزاد)
                  </label>
                  <input
                    id="uf-max-spread"
                    type="number"
                    min="0"
                    step="0.5"
                    value={uf.maxSpreadPct}
                    onChange={(e) => updateFilterField('maxSpreadPct', Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800/80"
                  />
                </div>
              </div>

              {/* Markets, Queue Toggles & Presets */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3 text-xs dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">بازار:</span>
                    {(
                      [
                        ['BOURSE', 'بورس'],
                        ['FARABOURSE', 'فرابورس'],
                        ['BASE_FARABOURSE', 'پایه فرابورس'],
                      ] as const
                    ).map(([mKey, mLabel]) => (
                      <label key={mKey} className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={uf.markets.includes(mKey)}
                          onChange={() => toggleMarketInFilter(mKey)}
                          className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                        />
                        <span className="text-slate-700 dark:text-slate-300">{mLabel}</span>
                      </label>
                    ))}
                  </div>

                  <span className="text-slate-300 dark:text-slate-700">|</span>

                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={uf.excludeHalted}
                      onChange={(e) => updateFilterField('excludeHalted', e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span className="text-slate-700 dark:text-slate-300">حذف نمادهای متوقف</span>
                  </label>

                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={uf.excludeLockedSellQueue}
                      onChange={(e) => updateFilterField('excludeLockedSellQueue', e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span className="text-slate-700 dark:text-slate-300">حذف صف فروش قفل</span>
                  </label>

                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={uf.excludeLockedBuyQueue}
                      onChange={(e) => updateFilterField('excludeLockedBuyQueue', e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span className="text-slate-700 dark:text-slate-300">حذف صف خرید قفل</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, universeFilter: { ...NO_LIMIT_UNIVERSE_FILTER } })}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>نمایش همه نمادها (بدون فیلتر)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, universeFilter: { ...DEFAULT_UNIVERSE_FILTER } })}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    <span>فیلتر پایه نقدشوندگی</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveFiltersOnly}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <Save className="h-3 w-3" />
                    <span>ذخیره فیلترها</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Industry Icons Quick Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {UNIVERSE_INDUSTRY_ICONS.map((opt) => {
                const Icon = opt.icon;
                const active = industryIconFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setIndustryIconFilter(opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                        : 'border-slate-200 bg-white/75 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Search, Sector Filter, Sort & Bulk Watchlist Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجوی نماد، نام شرکت یا صنعت..."
                    className="w-60 rounded-xl border border-slate-200 bg-white/85 py-1.5 pr-8 pl-3 text-xs dark:border-slate-700 dark:bg-slate-800/80"
                  />
                </div>

                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  aria-label="فیلتر زیرگروه دقیق صنعت"
                  className="max-w-[200px] rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800/80"
                >
                  <option value="ALL">همه زیرگروه‌ها ({toPersianDigits(universe.length)})</option>
                  {sectorOptions.map((sec) => (
                    <option key={sec.name} value={sec.name}>
                      {sec.name} ({toPersianDigits(sec.cnt)})
                    </option>
                  ))}
                </select>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={onlyWatchlist}
                    onChange={(e) => setOnlyWatchlist(e.target.checked)}
                    className="rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                  />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    فقط واچ‌لیست من ({toPersianDigits(watchlist.length)})
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {toPersianDigits(filteredUniverse.length)} نماد مطابق فیلتر
                </span>
                <button
                  type="button"
                  onClick={handleBulkAddFiltered}
                  disabled={bulkBusy || filteredUniverse.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 dark:hover:bg-emerald-600 disabled:opacity-50"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>
                    {bulkBusy
                      ? 'در حال پردازش...'
                      : `افزودن ${toPersianDigits(filteredUniverse.length)} نماد به واچ‌لیست`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkRemoveFiltered}
                  disabled={bulkBusy || filteredUniverse.length === 0}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>حذف فیلترشده‌ها</span>
                </button>
                {watchlist.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearEntireWatchlist}
                    disabled={bulkBusy}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/60 dark:hover:text-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>حذف کل واچ‌لیست ({toPersianDigits(watchlist.length)})</span>
                  </button>
                )}
              </div>
            </div>

            {/* Universe Data Table */}
            <div className="overflow-x-auto border-t border-slate-200/70 pt-2 dark:border-slate-800">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2.5 font-medium">واچ‌لیست</th>
                    <th className="py-2.5 font-medium">
                      <button type="button" onClick={() => handleToggleSort('SYMBOL')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                        <span>نماد و شرکت</span>
                        {renderSortIcon('SYMBOL')}
                      </button>
                    </th>
                    <th className="py-2.5 font-medium">بازار / صنعت</th>
                    <th className="py-2.5 font-medium">
                      <button type="button" onClick={() => handleToggleSort('PRICE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                        <span>قیمت ({unitLabelFa(unit)})</span>
                        {renderSortIcon('PRICE')}
                      </button>
                    </th>
                    <th className="py-2.5 font-medium">
                      <button type="button" onClick={() => handleToggleSort('CHANGE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                        <span>تغییر روز</span>
                        {renderSortIcon('CHANGE')}
                      </button>
                    </th>
                    <th className="py-2.5 font-medium">
                      <button type="button" onClick={() => handleToggleSort('VALUE')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                        <span>ارزش معاملات روز</span>
                        {renderSortIcon('VALUE')}
                      </button>
                    </th>
                    <th className="py-2.5 font-medium">
                      <button type="button" onClick={() => handleToggleSort('TRADES')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                        <span>تعداد معامله</span>
                        {renderSortIcon('TRADES')}
                      </button>
                    </th>
                    <th className="py-2.5 font-medium">
                      <button type="button" onClick={() => handleToggleSort('TURNOVER')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                        <span>گردش٪</span>
                        {renderSortIcon('TURNOVER')}
                      </button>
                    </th>
                    <th className="py-2.5 font-medium">
                      <button type="button" onClick={() => handleToggleSort('SPREAD')} className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200">
                        <span>اسپرد٪</span>
                        {renderSortIcon('SPREAD')}
                      </button>
                    </th>
                    <th className="py-2.5 font-medium">
                      <div className="inline-flex items-center gap-1">
                        <span>وضعیت تابلو</span>
                        <HelpTip
                          title="وضعیت معاملاتی امروز"
                          description="توقف یک‌روزه (مثلاً برای مجمع یا شفاف‌سازی) به معنای غیرنقدشوندگی سهم نیست و امتیازی از نقدشوندگی تاریخی کسر نمی‌کند."
                        />
                      </div>
                    </th>
                    <th className="py-2.5 font-medium">تحلیل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {pageItems.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        هیچ نمادی با فیلترهای نقدشوندگی فعلی یافت نشد. روی «نمایش همه نمادها (بدون فیلتر)» کلیک کنید یا اعداد را کاهش دهید.
                      </td>
                    </tr>
                  ) : (
                    pageItems.map((s) => (
                      <UniverseRow
                        key={s.insCode}
                        stock={s}
                        inWatch={isUniverseInWatchlist(s)}
                        unit={unit}
                        onToggleWatchlist={handleRowToggleWatchlist}
                        onOpenCompany={handleRowOpenCompany}
                      />
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3 text-xs dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  صفحه {toPersianDigits(safePage)} از {toPersianDigits(totalPages)} (نمایش {toPersianDigits(pageItems.length)} از {toPersianDigits(filteredUniverse.length)} نماد)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    صفحه قبل
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    صفحه بعد
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Adapter Sync Logs */}
          <div className="glass-panel rounded-2xl border p-5">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-slate-800">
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
                  <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-medium">منبع</th>
                    <th className="py-2 font-medium">وضعیت</th>
                    <th className="py-2 font-medium">شرح رویداد</th>
                    <th className="py-2 font-medium">زمان (شمسی)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {data.syncLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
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
                      <td className="whitespace-nowrap py-2.5 font-mono-num text-slate-500 dark:text-slate-400">
                        {formatJalaliDateTime(log.executedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
