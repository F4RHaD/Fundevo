/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { Suspense, lazy } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LayoutShell } from './components/LayoutShell';
import { FormulaAuditModal } from './components/FormulaAuditModal';
import { DashboardPage } from './pages/DashboardPage';

const ExchangeRatesPage = lazy(() => import('./pages/ExchangeRatesPage').then((m) => ({ default: m.ExchangeRatesPage })));
const FxSensitivityPage = lazy(() => import('./pages/FxSensitivityPage').then((m) => ({ default: m.FxSensitivityPage })));
const GoldCommoditiesPage = lazy(() => import('./pages/GoldCommoditiesPage').then((m) => ({ default: m.GoldCommoditiesPage })));
const AssetComparisonPage = lazy(() => import('./pages/AssetComparisonPage').then((m) => ({ default: m.AssetComparisonPage })));
const ScreenerPage = lazy(() => import('./pages/ScreenerPage').then((m) => ({ default: m.ScreenerPage })));
const CompanyDetailPage = lazy(() => import('./pages/CompanyDetailPage').then((m) => ({ default: m.CompanyDetailPage })));
const FinancialCalendarPage = lazy(() => import('./pages/FinancialCalendarPage').then((m) => ({ default: m.FinancialCalendarPage })));
const PortfolioPage = lazy(() => import('./pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const PageFallback: React.FC = () => (
  <div className="flex min-h-[260px] items-center justify-center text-xs text-slate-500 dark:text-slate-400">
    در حال بارگذاری بخش...
  </div>
);

const MainRouter: React.FC = () => {
  const { loading, error, data, activeSection, refreshData } = useApp();

  if (loading && !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center dark:bg-slate-950">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-teal-700 border-t-transparent dark:border-teal-400" />
        <p className="mt-4 text-sm font-semibold text-slate-800 dark:text-slate-200">
          در حال راه‌اندازی هسته محاسباتی Fundevo و بارگذاری داده‌های بورس...
        </p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center dark:bg-slate-950">
        <div className="max-w-md rounded-xl border border-rose-200 bg-white p-6 shadow-sm dark:border-rose-900/60 dark:bg-slate-900">
          <h1 className="text-base font-bold text-rose-700 dark:text-rose-400">خطا در اتصال به سرویس محلی</h1>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{error}</p>
          <button
            type="button"
            onClick={refreshData}
            className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            تلاش مجدد
          </button>
        </div>
      </div>
    );
  }

  return (
    <LayoutShell>
      <Suspense fallback={<PageFallback />}>
        {activeSection === 'dashboard' && <DashboardPage />}
        {activeSection === 'fx' && <ExchangeRatesPage />}
        {activeSection === 'fx-sensitivity' && <FxSensitivityPage />}
        {activeSection === 'gold-commodities' && <GoldCommoditiesPage />}
        {activeSection === 'assets' && <AssetComparisonPage />}
        {activeSection === 'screener' && <ScreenerPage />}
        {activeSection === 'company' && <CompanyDetailPage />}
        {activeSection === 'calendar' && <FinancialCalendarPage />}
        {activeSection === 'portfolio' && <PortfolioPage />}
        {activeSection === 'settings' && <SettingsPage />}
      </Suspense>
      <FormulaAuditModal />
    </LayoutShell>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainRouter />
    </AppProvider>
  );
}
