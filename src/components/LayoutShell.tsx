import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  Clock,
  Coins,
  Database,
  DollarSign,
  Filter,
  LayoutDashboard,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Sliders,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeMarketStatus } from '../domain/jalali';
import { toPersianDigits } from '../domain/currency';
import type { NavSection } from '../types/api';

const PRIMARY_NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'داشبورد بازار', icon: LayoutDashboard },
  { id: 'fx-sensitivity', label: 'تحلیل ارزی صنایع', icon: SlidersHorizontal },
  { id: 'gold-commodities', label: 'طلا و کامودیتی‌ها', icon: Coins },
  { id: 'assets', label: 'مقایسه بازدهی دارایی‌ها', icon: BarChart3 },
  { id: 'screener', label: 'غربالگری بنیادی', icon: Filter },
  { id: 'company', label: 'تحلیل و مدل‌سازی شرکت', icon: Building2 },
  { id: 'calendar', label: 'تقویم مالی و مجامع', icon: CalendarDays },
  { id: 'portfolio', label: 'پرتفوی و Watchlist', icon: Briefcase },
];

const SETTINGS_SUB_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'settings', label: 'تنظیمات عمومی و آستانه‌ها', icon: Sliders },
  { id: 'fx', label: 'مدیریت نرخ ارز', icon: DollarSign },
  { id: 'data-management', label: 'مدیریت داده و انتخاب سهام', icon: Database },
];

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'داشبورد بازار',
  fx: 'تنظیمات / مدیریت نرخ ارز',
  'fx-sensitivity': 'تحلیل ارزی صنایع',
  'gold-commodities': 'طلا و کامودیتی‌ها',
  assets: 'مقایسه بازدهی دارایی‌ها',
  screener: 'غربالگری بنیادی',
  company: 'تحلیل و مدل‌سازی شرکت',
  calendar: 'تقویم مالی و مجامع',
  portfolio: 'پرتفوی و Watchlist',
  settings: 'تنظیمات / عمومی و آستانه‌ها',
  'data-management': 'تنظیمات / مدیریت داده و انتخاب سهام',
};

export const LayoutShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    data,
    activeSection,
    setActiveSection,
    updateSettings,
    syncMarketAdapters,
    toastMessage,
  } = useApp();

  const inSettingsGroup =
    activeSection === 'settings' || activeSection === 'fx' || activeSection === 'data-management';

  const [now, setNow] = useState<Date>(() => new Date());
  const [hoverTimeline, setHoverTimeline] = useState(false);
  const [pinnedTimeline, setPinnedTimeline] = useState(false);
  const showTimelinePopover = hoverTimeline || pinnedTimeline;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState<boolean>(true);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (inSettingsGroup) {
      setSettingsExpanded(true);
    }
  }, [inSettingsGroup]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const marketStatus = useMemo(() => {
    if (!data) return null;
    return computeMarketStatus(now, data.settings.marketSchedule, data.holidays);
  }, [data, now]);

  const currentNavLabel = SECTION_LABELS[activeSection] ?? 'داشبورد بازار';

  const handleToggleCurrency = async () => {
    if (!data) return;
    const nextUnit = data.settings.currencyUnit === 'TOMAN' ? 'RIAL' : 'TOMAN';
    await updateSettings({ ...data.settings, currencyUnit: nextUnit });
  };

  const handleToggleTheme = async () => {
    if (!data) return;
    const nextTheme = data.settings.theme === 'dark' ? 'light' : 'dark';
    await updateSettings({ ...data.settings, theme: nextTheme });
  };

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      await syncMarketAdapters();
    } finally {
      setSyncing(false);
    }
  };

  const statusTone =
    marketStatus?.code === 'OPEN'
      ? 'text-emerald-700 dark:text-emerald-400'
      : marketStatus?.code === 'PRE_OPEN' || marketStatus?.code === 'PRE_CLOSE'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-slate-600 dark:text-slate-400';

  const renderNavItems = (onItemSelect?: () => void) => (
    <>
      {PRIMARY_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveSection(item.id);
              onItemSelect?.();
            }}
            className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-teal-600/12 text-teal-800 dark:bg-teal-500/20 dark:text-teal-300'
                : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}

      {/* Grouped Settings Tree */}
      <div className="pt-2 mt-2 border-t border-slate-200/70 dark:border-slate-800/80">
        <button
          type="button"
          aria-expanded={settingsExpanded}
          onClick={() => {
            if (!settingsExpanded) {
              setSettingsExpanded(true);
              if (!inSettingsGroup) setActiveSection('settings');
            } else {
              setSettingsExpanded(false);
            }
          }}
          className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            inSettingsGroup
              ? 'bg-teal-600/10 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300'
              : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/80 dark:hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 min-w-0">
            <Settings className="h-4 w-4 shrink-0" />
            <span className="truncate">تنظیمات و داده‌ها</span>
          </span>
          {settingsExpanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
          ) : (
            <ChevronLeft className="h-4 w-4 shrink-0 opacity-70" />
          )}
        </button>

        {settingsExpanded && (
          <div className="mt-1 mr-3 space-y-1 border-r border-slate-200/80 pr-2 dark:border-slate-800">
            {SETTINGS_SUB_ITEMS.map((sub) => {
              const SubIcon = sub.icon;
              const subActive = activeSection === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(sub.id);
                    onItemSelect?.();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    subActive
                      ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                  }`}
                >
                  <SubIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{sub.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );

  return (
    <div className="app-canvas min-h-screen text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="glass-nav hidden lg:flex w-64 shrink-0 flex-col border-l border-slate-200/80 dark:border-slate-800/80">
        <div className="flex h-16 items-center justify-between border-b border-slate-200/70 px-5 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.png" alt="Fundevo" className="h-7 w-7 rounded-lg shrink-0" />
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
              Fundevo
            </span>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono-num">
            ارزش‌گذاری بورس · v۱.۳.۰
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3 overflow-y-auto" aria-label="منوی اصلی">
          {renderNavItems()}
        </nav>

        <div className="border-t border-slate-200/70 p-4 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
          <div>منطقه زمانی: Asia/Tehran</div>
          <div className="mt-1">تقویم: جلالی / مبنای تحلیل بلندمدت</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="glass-nav relative z-10 flex w-72 flex-col border-l border-slate-200/80 p-4 dark:border-slate-800/80">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-slate-800">
              <span className="text-lg font-extrabold text-slate-900 dark:text-slate-100">Fundevo</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="بستن منو"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 space-y-1 overflow-y-auto">
              {renderNavItems(() => setMobileMenuOpen(false))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="glass-nav sticky top-0 z-30 flex h-16 items-center justify-between gap-2 sm:gap-4 border-b border-slate-200/80 px-3 sm:px-6 dark:border-slate-800/80">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="باز کردن منوی ناوبری"
              className="rounded-lg p-1.5 sm:p-2 text-slate-600 hover:bg-slate-200/60 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNavLabel}
              </span>
              {marketStatus && (
                <>
                  <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
                  <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {marketStatus.weekdayFa} {marketStatus.jalaliDateStr}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Live Tehran Clock + Hover Graphical Timeline */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {marketStatus && (
              <div
                className="relative"
                onMouseEnter={() => setHoverTimeline(true)}
                onMouseLeave={() => setHoverTimeline(false)}
              >
                <button
                  type="button"
                  onClick={() => setPinnedTimeline((prev) => !prev)}
                  aria-expanded={showTimelinePopover}
                  aria-label="ساعت بازار تهران و تایم‌لاین ساعات معاملات"
                  className="flex items-center gap-1.5 sm:gap-2.5 rounded-xl border border-slate-200/80 bg-white/75 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs transition-colors hover:border-teal-600/50 hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/75 dark:hover:bg-slate-700/80"
                >
                  <Clock className="hidden sm:block h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span className="hidden sm:inline font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap" dir="ltr">
                    {marketStatus.tehranTimeStr}
                  </span>
                  <span className="hidden sm:inline text-slate-300 dark:text-slate-600">·</span>
                  <span className={`font-semibold whitespace-nowrap ${statusTone}`}>
                    {marketStatus.labelFa}
                  </span>
                </button>

                {/* Hover / Click Graphical Timeline Popover */}
                {showTimelinePopover && data && (
                  <div
                    role="region"
                    aria-label="تایم‌لاین ساعات معاملاتی بورس"
                    className="glass-popover absolute left-0 top-full z-40 mt-2 w-80 sm:w-96 rounded-2xl p-4"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        تایم‌لاین جلسه معاملاتی بورس تهران
                      </span>
                      <span className={`font-semibold ${statusTone}`}>{marketStatus.labelFa}</span>
                    </div>

                    {marketStatus.holidayTitle && (
                      <div className="mt-2 rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                        مناسبت تقویم: {marketStatus.holidayTitle}
                      </div>
                    )}

                    {/* Graphical Timeline Bar */}
                    <div className="mt-4">
                      <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-800 flex">
                        <div
                          className="h-full bg-amber-400/80 dark:bg-amber-500/70"
                          style={{ width: '6.7%' }}
                          title="پیش‌گشایش"
                        />
                        <div
                          className="h-full bg-emerald-500/85 dark:bg-emerald-500/75"
                          style={{ width: '88.8%' }}
                          title="معاملات پیوسته"
                        />
                        <div
                          className="h-full bg-orange-400/85 dark:bg-orange-500/75"
                          style={{ width: '4.5%' }}
                          title="آستانه پایان معاملات"
                        />
                      </div>

                      {/* Current Position Marker */}
                      <div className="relative mt-1 h-3">
                        <div
                          className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
                          style={{ right: `${marketStatus.timelineProgressPct}%` }}
                        >
                          <div className="h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-900 dark:border-slate-900 dark:bg-teal-400" />
                        </div>
                      </div>

                      <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                        <span>{toPersianDigits(data.settings.marketSchedule.preOpenStart)}</span>
                        <span>{toPersianDigits(data.settings.marketSchedule.tradeStart)}</span>
                        <span>{toPersianDigits(data.settings.marketSchedule.preCloseStart)}</span>
                        <span>{toPersianDigits(data.settings.marketSchedule.tradeEnd)}</span>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-3 text-xs dark:border-slate-800">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">پیش‌گشایش: </span>
                        <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
                          {toPersianDigits(data.settings.marketSchedule.preOpenStart)} تا {toPersianDigits(data.settings.marketSchedule.preOpenEnd)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">معاملات: </span>
                        <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
                          {toPersianDigits(data.settings.marketSchedule.tradeStart)} تا {toPersianDigits(data.settings.marketSchedule.tradeEnd)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">سپری‌شده: </span>
                        <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
                          {toPersianDigits(marketStatus.elapsedMinutes)} دقیقه
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">باقی‌مانده: </span>
                        <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
                          {toPersianDigits(marketStatus.remainingMinutes)} دقیقه
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Currency Toggle */}
            {data && (
              <button
                type="button"
                onClick={handleToggleCurrency}
                aria-label="تغییر واحد پول نمایش"
                className="rounded-xl border border-slate-200/80 bg-white/75 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/75 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                <span className="hidden sm:inline">واحد: </span>
                {data.settings.currencyUnit === 'TOMAN' ? 'تومان' : 'ریال'}
              </button>
            )}

            {/* Theme Toggle */}
            {data && (
              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={data.settings.theme === 'dark' ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}
                className="rounded-xl border border-slate-200/80 bg-white/75 p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/75 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white shrink-0"
              >
                {data.settings.theme === 'dark' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            )}

            {/* Primary Action: Sync Market Data */}
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={syncing}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>به‌روزرسانی بازار</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 left-5 z-50 rounded-xl border border-slate-700/60 bg-slate-900/90 px-4 py-3 text-xs font-medium text-white shadow-xl backdrop-blur-md dark:border-slate-300/60 dark:bg-slate-100/95 dark:text-slate-900"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
