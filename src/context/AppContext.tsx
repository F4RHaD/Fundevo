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
  saveCompanyModel: (
    id: string,
    payload: Partial<CompanyEntity> & { snapshotSummary?: string }
  ) => Promise<void>;
  addCalendarEvent: (ev: Omit<DividendCalendarEvent, 'id' | 'eventType' | 'isManual'>) => Promise<void>;
  toggleWatchlist: (companyId: string) => Promise<void>;
  savePortfolioHolding: (holding: Omit<PortfolioHolding, 'id'> & { id?: string }) => Promise<void>;
  deletePortfolioHolding: (id: string) => Promise<void>;
  saveScreenerFilter: (filter: Omit<SavedScreenerFilter, 'id' | 'createdAt'>) => Promise<void>;
  addHoliday: (payload: {
    gregorianDate: string;
    title: string;
    type: 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT';
  }) => Promise<void>;
  restoreBackup: (backupObj: unknown) => Promise<void>;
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
    const msg = 'بررسی آداپترهای TSETMC و کدال انجام شد (گزارش در بخش مدیریت داده‌ها ثبت شد)';
    showToast(msg);
    return msg;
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
    async (companyId: string) => {
      await postAndSync('/api/watchlist/toggle', 'POST', { companyId }, 'فهرست پیگیری (Watchlist) به‌روزرسانی شد');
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
        saveCompanyModel,
        addCalendarEvent,
        toggleWatchlist,
        savePortfolioHolding,
        deletePortfolioHolding,
        saveScreenerFilter,
        addHoliday,
        restoreBackup,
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
