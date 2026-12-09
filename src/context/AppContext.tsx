import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { BootstrapPayload, NavSection, SavedScreenerFilter } from '../types/api';
import type {
  CompanyEntity,
  DividendCalendarEvent,
  ExchangeRateRecord,
  PortfolioHolding,
  UserSettings,
} from '../domain/types';

interface AppContextValue {
  data: BootstrapPayload | null;
  loading: boolean;
  error: string | null;
  activeSection: NavSection;
  setActiveSection: (s: NavSection) => void;
  selectedCompanyId: string;
  setSelectedCompanyId: (id: string) => void;
  openCompanyDetail: (id: string) => void;
  auditFormulaKey: string | null;
  setAuditFormulaKey: (key: string | null) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  refreshData: () => Promise<void>;
  updateSettings: (next: UserSettings) => Promise<void>;
  addManualFx: (payload: {
    rateType: ExchangeRateRecord['rateType'];
    rateValueRial: number;
    observedAt?: string;
    source?: string;
    notes?: string;
  }) => Promise<void>;
  syncFxAdapters: () => Promise<string>;
  syncMarketAdapters: () => Promise<string>;
  syncMarketUniverse: () => Promise<number>;
  saveCompanyModel: (
    id: string,
    payload: Partial<CompanyEntity> & { snapshotSummary?: string }
  ) => Promise<void>;
  addCalendarEvent: (ev: Omit<DividendCalendarEvent, 'id' | 'eventType' | 'isManual'>) => Promise<void>;
  toggleWatchlist: (target: string | { companyId?: string; insCode?: string }) => Promise<void>;
  bulkWatchlistUpdate: (insCodes: string[], action: 'ADD' | 'REMOVE' | 'REPLACE') => Promise<void>;
  openUniverseCompany: (insCode: string) => Promise<void>;
  savePortfolioHolding: (holding: Omit<PortfolioHolding, 'id'> & { id?: string }) => Promise<void>;
  deletePortfolioHolding: (id: string) => Promise<void>;
  saveScreenerFilter: (filter: Omit<SavedScreenerFilter, 'id' | 'createdAt'>) => Promise<void>;
  addHoliday: (payload: {
    gregorianDate: string;
    title: string;
    type: 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT';
  }) => Promise<void>;
  restoreBackup: (backupObj: unknown) => Promise<void>;
  syncGoldMacro: () => Promise<void>;
  saveGoldMacroAssumptions: (payload: {
    goldEtfFlowBillionUsd?: number;
    centralBankDemandTonnesAnnual?: number;
    iranInflationYoYPct?: number;
    iranInflationPointToPointPct?: number;
    iranInflationMonthlyPct?: number;
    syncSettingsInflation?: boolean;
  }) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('foolad');
  const [auditFormulaKey, setAuditFormulaKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3800);
  }, []);

  const applyTheme = useCallback((theme: 'light' | 'dark') => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const refreshData = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/bootstrap');
      if (!res.ok) throw new Error('خطا در دریافت داده‌های سامانه');
      const payload = (await res.json()) as BootstrapPayload;
      setData(payload);
      applyTheme(payload.settings.theme);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطای ارتباط با سرور محلی');
    } finally {
      setLoading(false);
    }
  }, [applyTheme]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const openCompanyDetail = useCallback((id: string) => {
    setSelectedCompanyId(id);
    setActiveSection('company');
  }, []);

  const postAndSync = useCallback(
    async (url: string, method: 'POST' | 'DELETE', body?: unknown, successMsg?: string) => {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'خطا در ثبت تغییرات');
      }
      if (json.data) {
        setData(json.data);
        applyTheme(json.data.settings.theme);
      }
      if (successMsg) showToast(successMsg);
      return json;
    },
    [applyTheme, showToast]
  );

  const updateSettings = useCallback(
    async (next: UserSettings) => {
      applyTheme(next.theme);
      await postAndSync('/api/settings', 'POST', next, 'تنظیمات با موفقیت ذخیره شد');
    },
    [applyTheme, postAndSync]
  );

  const addManualFx = useCallback(
    async (payload: {
      rateType: ExchangeRateRecord['rateType'];
      rateValueRial: number;
      observedAt?: string;
      source?: string;
      notes?: string;
    }) => {
      await postAndSync('/api/fx/manual', 'POST', payload, 'نرخ ارز جدید در تاریخچه ثبت و محاسبات به‌روزرسانی شد');
    },
    [postAndSync]
  );

  const syncFxAdapters = useCallback(async () => {
    const json = await postAndSync('/api/fx/sync', 'POST');
    const msg = json.syncResult?.message || 'بررسی نرخ ارز انجام شد';
    showToast(msg);
    return msg;
  }, [postAndSync, showToast]);

  const syncMarketAdapters = useCallback(async () => {
    await postAndSync('/api/market/sync', 'POST');
    const msg = 'همگام‌سازی داده‌های بورس، طلا، مسکن تهران و شاخص ۲۰۶ تیندکس انجام شد';
    showToast(msg);
    return msg;
  }, [postAndSync, showToast]);

  const syncMarketUniverse = useCallback(async () => {
    const json = await postAndSync('/api/universe/sync', 'POST');
    const count = Number(json.result?.syncedCount ?? json.data?.marketUniverse?.length ?? 0);
    showToast(`فهرست ${count} نماد بورس و فرابورس به‌روزرسانی شد`);
    return count;
  }, [postAndSync, showToast]);

  const saveCompanyModel = useCallback(
    async (id: string, payload: Partial<CompanyEntity> & { snapshotSummary?: string }) => {
      await postAndSync(`/api/companies/${id}/model`, 'POST', payload, 'مدل مالی و ارزش‌گذاری شرکت ذخیره و نسخه جدید ثبت شد');
    },
    [postAndSync]
  );

  const addCalendarEvent = useCallback(
    async (ev: Omit<DividendCalendarEvent, 'id' | 'eventType' | 'isManual'>) => {
      await postAndSync('/api/calendar/events', 'POST', ev, 'رویداد مجمع در تقویم مالی ثبت شد');
    },
    [postAndSync]
  );

  const toggleWatchlist = useCallback(
    async (target: string | { companyId?: string; insCode?: string }) => {
      const payload = typeof target === 'string' ? { companyId: target } : target;
      const res = await fetch('/api/watchlist/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'خطا در به‌روزرسانی واچ‌لیست');
      }
      setData((prev) => {
        if (!prev) return prev;
        const nextWatchlist = Array.isArray(json.watchlist) ? json.watchlist : prev.watchlist;
        let nextAnalyzed = prev.analyzedCompanies;
        if (
          json.addedAnalyzedCompany &&
          !prev.analyzedCompanies.some((a) => a.company.id === json.addedAnalyzedCompany.company.id)
        ) {
          nextAnalyzed = [...prev.analyzedCompanies, json.addedAnalyzedCompany];
        }
        return {
          ...prev,
          watchlist: nextWatchlist,
          analyzedCompanies: nextAnalyzed,
        };
      });
      showToast('فهرست پیگیری (Watchlist) به‌روزرسانی شد');
    },
    [showToast]
  );

  const bulkWatchlistUpdate = useCallback(
    async (insCodes: string[], action: 'ADD' | 'REMOVE' | 'REPLACE') => {
      const res = await fetch('/api/watchlist/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ insCodes, action }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'خطا در به‌روزرسانی گروهی واچ‌لیست');
      }
      setData((prev) => {
        if (!prev) return prev;
        const nextWatchlist = Array.isArray(json.watchlist) ? json.watchlist : prev.watchlist;
        let nextAnalyzed = prev.analyzedCompanies;
        if (Array.isArray(json.addedAnalyzedCompanies) && json.addedAnalyzedCompanies.length > 0) {
          const existingIds = new Set(prev.analyzedCompanies.map((a) => a.company.id));
          const mergedAdded = json.addedAnalyzedCompanies.filter(
            (a: { company: { id: string } }) => !existingIds.has(a.company.id)
          );
          if (mergedAdded.length > 0) {
            nextAnalyzed = [...prev.analyzedCompanies, ...mergedAdded];
          }
        }
        return {
          ...prev,
          watchlist: nextWatchlist,
          analyzedCompanies: nextAnalyzed,
        };
      });
      showToast(
        action === 'ADD'
          ? 'نمادهای انتخاب‌شده به واچ‌لیست اضافه شدند'
          : action === 'REMOVE' || (action === 'REPLACE' && insCodes.length === 0)
          ? 'نمادهای انتخاب‌شده از واچ‌لیست حذف شدند'
          : 'واچ‌لیست به‌روزرسانی شد'
      );
    },
    [showToast]
  );

  const openUniverseCompany = useCallback(
    async (insCode: string) => {
      const json = await postAndSync('/api/companies/open-universe', 'POST', { insCode });
      if (json.companyId) {
        setSelectedCompanyId(json.companyId);
        setActiveSection('company');
      }
    },
    [postAndSync]
  );

  const savePortfolioHolding = useCallback(
    async (holding: Omit<PortfolioHolding, 'id'> & { id?: string }) => {
      await postAndSync('/api/portfolio', 'POST', holding, 'دارایی در پرتفوی ثبت شد');
    },
    [postAndSync]
  );

  const deletePortfolioHolding = useCallback(
    async (id: string) => {
      await postAndSync(`/api/portfolio/${id}`, 'DELETE', undefined, 'رکورد از پرتفوی حذف شد');
    },
    [postAndSync]
  );

  const saveScreenerFilter = useCallback(
    async (filter: Omit<SavedScreenerFilter, 'id' | 'createdAt'>) => {
      await postAndSync('/api/screener/filters', 'POST', filter, 'فیلتر شخصی غربالگری ذخیره شد');
    },
    [postAndSync]
  );

  const addHoliday = useCallback(
    async (payload: { gregorianDate: string; title: string; type: 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT' }) => {
      await postAndSync('/api/holidays', 'POST', payload, 'روز تعطیل/توقف به تقویم معاملاتی اضافه شد');
    },
    [postAndSync]
  );

  const restoreBackup = useCallback(
    async (backupObj: unknown) => {
      await postAndSync('/api/backup/restore', 'POST', backupObj, 'نسخه پشتیبان با موفقیت بازیابی شد');
    },
    [postAndSync]
  );

  const syncGoldMacro = useCallback(async () => {
    await postAndSync('/api/gold-macro/sync', 'POST', undefined, 'داده‌های جهانی طلا، نقره، مس، DXY و نرخ بهره آمریکا به‌روزرسانی شد');
  }, [postAndSync]);

  const saveGoldMacroAssumptions = useCallback(
    async (payload: {
      goldEtfFlowBillionUsd?: number;
      centralBankDemandTonnesAnnual?: number;
      iranInflationYoYPct?: number;
      iranInflationPointToPointPct?: number;
      iranInflationMonthlyPct?: number;
      syncSettingsInflation?: boolean;
    }) => {
      const res = await fetch('/api/gold-macro/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'خطا در ذخیره مفروضات کلان');
      }
      if (json.goldMacro) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                goldMacro: json.goldMacro,
                settings: json.settings ?? prev.settings,
              }
            : prev
        );
      }
      showToast(
        typeof payload.iranInflationYoYPct === 'number'
          ? 'شاخص تورم مرکز آمار ایران ذخیره و اعمال شد'
          : 'مفروضات جریان ETF و تقاضای بانک‌های مرکزی ذخیره شد'
      );
    },
    [showToast]
  );

  return (
    <AppContext.Provider
      value={{
        data,
        loading,
        error,
        activeSection,
        setActiveSection,
        selectedCompanyId,
        setSelectedCompanyId,
        openCompanyDetail,
        auditFormulaKey,
        setAuditFormulaKey,
        toastMessage,
        showToast,
        refreshData,
        updateSettings,
        addManualFx,
        syncFxAdapters,
        syncMarketAdapters,
        syncMarketUniverse,
        saveCompanyModel,
        addCalendarEvent,
        toggleWatchlist,
        bulkWatchlistUpdate,
        openUniverseCompany,
        savePortfolioHolding,
        deletePortfolioHolding,
        saveScreenerFilter,
        addHoliday,
        restoreBackup,
        syncGoldMacro,
        saveGoldMacroAssumptions,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
