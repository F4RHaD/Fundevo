import type { DashboardWidgetConfig, DashboardWidgetSpan } from './types';

export type MarketChartTimeRange = '1W' | '1M' | '1Y' | '3Y' | '5Y' | '10Y';

export interface WidgetDefinition {
  id: string;
  titleFa: string;
  descriptionFa: string;
  sourceSection:
    | 'dashboard'
    | 'fx'
    | 'fx-sensitivity'
    | 'gold-commodities'
    | 'assets'
    | 'screener'
    | 'company'
    | 'calendar'
    | 'portfolio';
  sourceSectionLabelFa: string;
  defaultSpan: DashboardWidgetSpan;
  category: 'MARKET' | 'VALUATION' | 'MACRO' | 'ANALYTICS' | 'PORTFOLIO';
  defaultSettings?: Record<string, unknown>;
}

export const WIDGET_CATALOG: WidgetDefinition[] = [
  // Dashboard Native Widgets
  {
    id: 'dash-market-cap',
    titleFa: 'اندازه و ارزش دلاری بازار',
    descriptionFa: 'ارزش کل بورس و فرابورس، ارزش دلاری با دلار آزاد و حواله مرکز مبادله و ارزش معاملات روز',
    sourceSection: 'dashboard',
    sourceSectionLabelFa: 'داشبورد بازار',
    defaultSpan: 3,
    category: 'MARKET',
  },
  {
    id: 'dash-market-valuation',
    titleFa: 'ارزش‌گذاری تجمیعی بازار (P/E و P/S)',
    descriptionFa: 'نسبت P/E کل بازار، بدون زیان‌ده‌ها، جایگاه تاریخی ۵ و ۱۰ ساله و نسبت بازار به GDP',
    sourceSection: 'dashboard',
    sourceSectionLabelFa: 'داشبورد بازار',
    defaultSpan: 2,
    category: 'VALUATION',
  },
  {
    id: 'dash-market-flow',
    titleFa: 'وضعیت معاملات و جریان پول حقیقی',
    descriptionFa: 'شاخص کل، هم‌وزن، ترازوی سرانه خرید و فروش حقیقی، صف‌های خرید/فروش و عرضه‌وتقاضا',
    sourceSection: 'dashboard',
    sourceSectionLabelFa: 'داشبورد بازار',
    defaultSpan: 2,
    category: 'MARKET',
  },
  {
    id: 'dash-market-history',
    titleFa: 'نمودار تاریخی بازار (۱ هفته تا ۱۰ سال)',
    descriptionFa: 'روند تاریخی ارزش دلاری، ارزش ریالی، P/E کل، شاخص‌ها و ارزش معاملات در بازه‌های کوتاه تا بلندمدت',
    sourceSection: 'dashboard',
    sourceSectionLabelFa: 'داشبورد بازار',
    defaultSpan: 3,
    category: 'MARKET',
    defaultSettings: { metric: 'MARKET_CAP_USD', timeRange: '1Y', usdBasis: 'FREE' },
  },
  {
    id: 'dash-watchlist-opportunities',
    titleFa: 'منتخب واچ‌لیست و حاشیه امنیت',
    descriptionFa: 'برترین نمادهای پیگیری‌شده بر اساس امتیاز کیفیت و تخفیف قیمت نسبت به ارزش ذاتی',
    sourceSection: 'dashboard',
    sourceSectionLabelFa: 'داشبورد بازار',
    defaultSpan: 2,
    category: 'VALUATION',
  },
  {
    id: 'dash-upcoming-dividends',
    titleFa: 'مجامع و تقسیم سودهای پیش‌رو',
    descriptionFa: 'تقویم نزدیک‌ترین مجامع عادی، آخرین مهلت خرید برای دریافت سود نقدی و DPS مصوب',
    sourceSection: 'dashboard',
    sourceSectionLabelFa: 'داشبورد بازار',
    defaultSpan: 2,
    category: 'PORTFOLIO',
  },

  // Screener Widgets
  {
    id: 'screener-quadrants',
    titleFa: 'خلاصه ماتریس چهارگانه غربالگری',
    descriptionFa: 'تعداد شرکت‌ها در چهار ناحیه باکیفیت/ارزان، باکیفیت/گران، ضعیف/ارزان و نیازمند بررسی',
    sourceSection: 'screener',
    sourceSectionLabelFa: 'غربالگری بنیادی',
    defaultSpan: 3,
    category: 'VALUATION',
  },
  {
    id: 'screener-scatter',
    titleFa: 'نمودار پراکندگی کیفیت و حاشیه امنیت',
    descriptionFa: 'ماتریس تصویری امتیاز کیفیت در برابر حاشیه امنیت (MOS٪) با کلیک مستقیم روی نماد',
    sourceSection: 'screener',
    sourceSectionLabelFa: 'غربالگری بنیادی',
    defaultSpan: 2,
    category: 'VALUATION',
  },
  {
    id: 'screener-table',
    titleFa: 'جدول رتبه‌بندی بنیادی و بازده سود نقدی',
    descriptionFa: 'فهرست مرتب‌شده شرکت‌ها شامل P/E، بازده سود نقدی (٪)، ROIC، ارزش ذاتی و حاشیه امنیت',
    sourceSection: 'screener',
    sourceSectionLabelFa: 'غربالگری بنیادی',
    defaultSpan: 3,
    category: 'VALUATION',
  },

  // Company Detail Widgets
  {
    id: 'company-valuation-summary',
    titleFa: 'خلاصه ارزش‌گذاری و مضارب نماد منتخب',
    descriptionFa: 'ارزش ذاتی، حاشیه امنیت، P/E تابلو و نرمال، بازده سود نقدی، EV/EBITDA و P/B شرکت انتخاب‌شده',
    sourceSection: 'company',
    sourceSectionLabelFa: 'تحلیل شرکت',
    defaultSpan: 2,
    category: 'VALUATION',
  },
  {
    id: 'company-football-field',
    titleFa: 'مقایسه روش‌های ارزش‌گذاری نماد منتخب',
    descriptionFa: 'نمودار ستونی مقایسه قیمت بازار در برابر DCF، P/E نسبی، DDM، ارزش دفتری و سناریوها',
    sourceSection: 'company',
    sourceSectionLabelFa: 'تحلیل شرکت',
    defaultSpan: 2,
    category: 'VALUATION',
  },
  {
    id: 'company-sensitivity-matrix',
    titleFa: 'ماتریس حساسیت نرخ تنزیل (WACC × g)',
    descriptionFa: 'جدول دودویی ارزش ذاتی هر سهم بر اساس تغییرات WACC و نرخ رشد پایانی',
    sourceSection: 'company',
    sourceSectionLabelFa: 'تحلیل شرکت',
    defaultSpan: 2,
    category: 'VALUATION',
  },
  {
    id: 'company-quality-pillars',
    titleFa: '۷ محور کیفیت کسب‌وکار و مزیت رقابتی',
    descriptionFa: 'تفکیک امتیاز سودآوری، رشد، FCF، سلامت ترازنامه، Moat، تخصیص سرمایه و گزارش حسابرس',
    sourceSection: 'company',
    sourceSectionLabelFa: 'تحلیل شرکت',
    defaultSpan: 2,
    category: 'ANALYTICS',
  },
  {
    id: 'company-liquidity-summary',
    titleFa: 'نقدشوندگی و صف‌های معاملاتی نماد منتخب',
    descriptionFa: 'امتیاز نقدشوندگی، میانگین و میانه ارزش معاملات ۲۰ روزه، اسپرد و روزهای قفل صف',
    sourceSection: 'company',
    sourceSectionLabelFa: 'تحلیل شرکت',
    defaultSpan: 1,
    category: 'ANALYTICS',
  },

  // FX, Gold & Macro, Assets, Calendar, Portfolio Widgets
  {
    id: 'fx-rates-overview',
    titleFa: 'نرخ‌های مرجع دلار و شکاف ارزی',
    descriptionFa: 'مقایسه لحظه‌ای دلار بازار آزاد، حواله مرکز مبادله، اسکناس و درصد شکاف ارزی',
    sourceSection: 'fx',
    sourceSectionLabelFa: 'مدیریت نرخ ارز',
    defaultSpan: 2,
    category: 'MACRO',
  },
  {
    id: 'fx-history-chart',
    titleFa: 'نمودار تاریخچه نرخ ارز آزاد و رسمی',
    descriptionFa: 'روند تاریخی نرخ دلار آزاد و حواله مرکز مبادله بر اساس مشاهدات ثبت‌شده',
    sourceSection: 'fx',
    sourceSectionLabelFa: 'مدیریت نرخ ارز',
    defaultSpan: 2,
    category: 'MACRO',
  },
  {
    id: 'fx-sensitivity-chart',
    titleFa: 'حساسیت سودآوری صنایع به نرخ ارز',
    descriptionFa: 'مقایسه میزان اثرپذیری سود عملیاتی گروه‌های بورسی از تغییرات نرخ دلار',
    sourceSection: 'fx-sensitivity',
    sourceSectionLabelFa: 'تحلیل ارزی صنایع',
    defaultSpan: 2,
    category: 'ANALYTICS',
  },
  {
    id: 'gold-macro-gauge',
    titleFa: 'دماسنج کلان طلا و فلزات گرانبها',
    descriptionFa: 'امتیاز کلان اونس طلا، نرخ بهره واقعی آمریکا، DXY، مس، جریان ETF و تورم ایران',
    sourceSection: 'gold-commodities',
    sourceSectionLabelFa: 'طلا و کامودیتی‌ها',
    defaultSpan: 2,
    category: 'MACRO',
  },
  {
    id: 'gold-bubble-table',
    titleFa: 'حباب سکه امامی، طلای ۱۸ عیار و اونس',
    descriptionFa: 'محاسبه ارزش ذاتی دلاری و درصد حباب سکه امامی و طلای ۱۸ عیار داخلی',
    sourceSection: 'gold-commodities',
    sourceSectionLabelFa: 'طلا و کامودیتی‌ها',
    defaultSpan: 2,
    category: 'MACRO',
  },
  {
    id: 'assets-comparison-chart',
    titleFa: 'مقایسه بازدهی دارایی‌های موازی',
    descriptionFa: 'مقایسه بازده بورس، هم‌وزن، دلار، طلا، سکه امامی، مسکن تهران و خودرو',
    sourceSection: 'assets',
    sourceSectionLabelFa: 'مقایسه دارایی‌ها',
    defaultSpan: 3,
    category: 'ANALYTICS',
  },
  {
    id: 'calendar-agm-timeline',
    titleFa: 'تقویم مجامع و پرداخت سود نقدی',
    descriptionFa: 'جدول زمان‌بندی بسته شدن نماد، روز مجمع و وضعیت واریز سود نقدی کدال',
    sourceSection: 'calendar',
    sourceSectionLabelFa: 'تقویم مالی',
    defaultSpan: 2,
    category: 'PORTFOLIO',
  },
  {
    id: 'portfolio-summary-kpis',
    titleFa: 'خلاصه پرتفوی شخصی و سود و زیان',
    descriptionFa: 'ارزش روز سبد سهام، بهای تمام‌شده، سود نقدی دریافتی و بازده کل پرتفوی',
    sourceSection: 'portfolio',
    sourceSectionLabelFa: 'پرتفوی و واچ‌لیست',
    defaultSpan: 2,
    category: 'PORTFOLIO',
  },
];

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'dash-market-cap', span: 3, order: 0 },
  { id: 'dash-market-valuation', span: 2, order: 1 },
  { id: 'dash-market-flow', span: 2, order: 2 },
  {
    id: 'dash-market-history',
    span: 3,
    order: 3,
    settings: { metric: 'MARKET_CAP_USD', timeRange: '1Y', usdBasis: 'FREE' },
  },
  { id: 'dash-watchlist-opportunities', span: 2, order: 4 },
  { id: 'dash-upcoming-dividends', span: 2, order: 5 },
];

const CATALOG_MAP = new Map(WIDGET_CATALOG.map((w) => [w.id, w]));

export function getWidgetDefinition(widgetId: string): WidgetDefinition | undefined {
  return CATALOG_MAP.get(widgetId);
}

export function resolveDashboardWidgets(
  configured?: DashboardWidgetConfig[] | null
): DashboardWidgetConfig[] {
  if (!configured || !Array.isArray(configured)) {
    return DEFAULT_DASHBOARD_WIDGETS.map((w) => ({
      ...w,
      settings: w.settings ? { ...w.settings } : undefined,
    }));
  }
  const seen = new Set<string>();
  const valid = configured
    .filter((w) => {
      if (!w || !w.id || seen.has(w.id) || !CATALOG_MAP.has(w.id)) return false;
      seen.add(w.id);
      return true;
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((w, idx) => ({
      id: w.id,
      span: (w.span === 1 || w.span === 2 || w.span === 3
        ? w.span
        : CATALOG_MAP.get(w.id)?.defaultSpan ?? 2) as DashboardWidgetSpan,
      order: idx,
      settings: w.settings ? { ...w.settings } : undefined,
    }));
  return valid;
}

export function isWidgetPinned(
  configured: DashboardWidgetConfig[] | undefined | null,
  widgetId: string
): boolean {
  return resolveDashboardWidgets(configured).some((w) => w.id === widgetId);
}

export function toggleDashboardWidget(
  configured: DashboardWidgetConfig[] | undefined | null,
  widgetId: string,
  initialSettings?: Record<string, unknown>
): { widgets: DashboardWidgetConfig[]; added: boolean } {
  const current = resolveDashboardWidgets(configured);
  const exists = current.some((w) => w.id === widgetId);
  if (exists) {
    const next = current
      .filter((w) => w.id !== widgetId)
      .map((w, idx) => ({ ...w, order: idx }));
    return { widgets: next, added: false };
  }
  const def = CATALOG_MAP.get(widgetId);
  if (!def) {
    return { widgets: current, added: false };
  }
  const next: DashboardWidgetConfig[] = [
    ...current,
    {
      id: widgetId,
      span: def.defaultSpan,
      order: current.length,
      settings: initialSettings ?? (def.defaultSettings ? { ...def.defaultSettings } : undefined),
    },
  ];
  return { widgets: next, added: true };
}

export function moveDashboardWidget(
  configured: DashboardWidgetConfig[] | undefined | null,
  widgetId: string,
  direction: 'UP' | 'DOWN'
): DashboardWidgetConfig[] {
  const current = resolveDashboardWidgets(configured);
  const idx = current.findIndex((w) => w.id === widgetId);
  if (idx < 0) return current;
  const targetIdx = direction === 'UP' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= current.length) return current;
  const copy = [...current];
  const [removed] = copy.splice(idx, 1);
  copy.splice(targetIdx, 0, removed);
  return copy.map((w, i) => ({ ...w, order: i }));
}

export function reorderDashboardWidgets(
  configured: DashboardWidgetConfig[] | undefined | null,
  sourceId: string,
  targetId: string
): DashboardWidgetConfig[] {
  if (sourceId === targetId) return resolveDashboardWidgets(configured);
  const current = resolveDashboardWidgets(configured);
  const fromIdx = current.findIndex((w) => w.id === sourceId);
  const toIdx = current.findIndex((w) => w.id === targetId);
  if (fromIdx < 0 || toIdx < 0) return current;
  const copy = [...current];
  const [moved] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, moved);
  return copy.map((w, i) => ({ ...w, order: i }));
}

export function updateDashboardWidgetSpan(
  configured: DashboardWidgetConfig[] | undefined | null,
  widgetId: string,
  span: DashboardWidgetSpan
): DashboardWidgetConfig[] {
  const current = resolveDashboardWidgets(configured);
  return current.map((w) => (w.id === widgetId ? { ...w, span } : w));
}

export function updateDashboardWidgetSettings(
  configured: DashboardWidgetConfig[] | undefined | null,
  widgetId: string,
  settingsPatch: Record<string, unknown>
): DashboardWidgetConfig[] {
  const current = resolveDashboardWidgets(configured);
  return current.map((w) =>
    w.id === widgetId ? { ...w, settings: { ...(w.settings ?? {}), ...settingsPatch } } : w
  );
}

/**
 * Normalizes Persian/Arabic characters for unified search & symbol matching.
 */
export function normalizeFaText(input: unknown): string {
  return String(input ?? '')
    .replace(/\u064a/g, '\u06cc') // Arabic yeh -> Persian yeh
    .replace(/\u0643/g, '\u06a9') // Arabic kaf -> Persian kaf
    .replace(/\u0629/g, '\u0647') // Teh marbuta -> Heh
    .replace(/\u200c/g, ' ')      // ZWNJ -> space
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects secondary wholesale / block / negotiated board tickers on TSETMC
 * that carry trailing numeric suffixes like فملی۲, فملی3, وبملت2, شکام4.
 */
export function isSecondaryBoardSymbol(symbol: string): boolean {
  const clean = normalizeFaText(symbol);
  if (!clean) return false;
  return /[0-9\u06F0-\u06F9]+$/.test(clean);
}

/**
 * Checks whether a given ISO timestamp is older than thresholdHours (or missing).
 */
export function isDataStale(
  observedAt: string | null | undefined,
  staleThresholdHours: number,
  nowMs: number = Date.now()
): boolean {
  if (!observedAt) return true;
  const parsedMs = new Date(observedAt).getTime();
  if (!Number.isFinite(parsedMs)) return true;
  const thresholdMs = Math.max(1, staleThresholdHours || 24) * 3600 * 1000;
  return nowMs - parsedMs > thresholdMs;
}

/**
 * Filters sorted MarketHistoryPoint rows cleanly by day/year window anchored to the latest point.
 */
export function filterMarketHistoryByRange<T extends { date: string }>(
  points: T[],
  range: MarketChartTimeRange
): T[] {
  if (points.length === 0) return [];
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latestDateStr = sorted[sorted.length - 1].date;
  const anchorMs = new Date(`${latestDateStr.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(anchorMs)) return sorted;

  const daysMap: Record<MarketChartTimeRange, number> = {
    '1W': 7,
    '1M': 30,
    '1Y': 365,
    '3Y': 365 * 3,
    '5Y': 365 * 5,
    '10Y': 365 * 10,
  };
  const cutoffMs = anchorMs - daysMap[range] * 86_400_000;
  const cutoffIso = new Date(cutoffMs).toISOString().slice(0, 10);
  const filtered = sorted.filter((pt) => pt.date >= cutoffIso);
  // Ensure at least 2 points if data exists
  if (filtered.length >= 2 || sorted.length <= 2) return filtered.length > 0 ? filtered : sorted;
  return sorted.slice(-Math.min(sorted.length, 5));
}

export interface ReconcileMarketTickInput {
  closePriceRial: number;
  dailyChangePct: number;
  sharesOutstanding: number;
  eps: number | null;
  pe: number | null;
  queueStatus: 'NONE' | 'BUY_QUEUE' | 'SELL_QUEUE' | 'HALTED';
  updatedAt: string;
}

/**
 * Reconciles a CompanyEntity with a live/cached TSETMC market tick, preventing
 * post-capital-increase trailing P/E distortion (e.g. old 1403 shares vs new 1.44T shares on فملی).
 */
export function reconcileCompanyWithMarketTick<
  T extends {
    currentPriceRial: number;
    dailyChangePct: number;
    sharesOutstanding: number;
    isHalted: boolean;
    liveTtmEpsRial?: number | null;
    liveTsetmcPE?: number | null;
    epsUpdatedAt?: string | null;
    provenance: { observedAt: string; retrievedAt: string; dataStatus: string; isDemoSeed?: boolean };
    modelAssumptions: { baseSellingPriceRialPerUnit: number };
    statements: Array<{
      periodLabel: string;
      fiscalYearEndJalali: string;
      revenue: number;
      cogs: number;
      grossProfit: number;
      sgaExpenses: number;
      operatingIncome: number;
      interestExpense: number;
      depreciationAmortization: number;
      nonOperatingIncome: number;
      assetSaleGain: number;
      fxGainLoss: number;
      investmentIncome: number;
      nonRecurringLosses: number;
      taxExpense: number;
      netIncome: number;
      netIncomeAttributableToParent: number;
      sharesOutstanding: number;
      cashAndEquivalents: number;
      excessCash: number;
      accountsReceivable: number;
      inventory: number;
      currentAssets: number;
      fixedAssets: number;
      totalAssets: number;
      accountsPayable: number;
      currentLiabilities: number;
      shortTermDebt: number;
      longTermDebt: number;
      totalLiabilities: number;
      commonEquity: number;
      minorityInterest: number;
      preferredEquity: number;
      cfo: number;
      capex: number;
      dividendsPaid: number;
    }>;
  },
>(company: T, tick: ReconcileMarketTickInput, retrievedAtIso: string = new Date().toISOString()): T {
  const next: T = {
    ...company,
    provenance: { ...company.provenance },
    modelAssumptions: { ...company.modelAssumptions },
    statements: company.statements.map((s) => ({ ...s })),
  };

  if (tick.closePriceRial > 0) {
    next.currentPriceRial = tick.closePriceRial;
  }
  next.dailyChangePct = tick.dailyChangePct;
  next.isHalted = tick.queueStatus === 'HALTED';
  if (tick.sharesOutstanding > 0) {
    next.sharesOutstanding = tick.sharesOutstanding;
  }
  if (tick.eps !== null && Number.isFinite(tick.eps)) {
    next.liveTtmEpsRial = tick.eps;
  }
  if (tick.pe !== null && Number.isFinite(tick.pe) && tick.pe > 0) {
    next.liveTsetmcPE = tick.pe;
  } else if (next.currentPriceRial > 0 && tick.eps !== null && tick.eps > 0) {
    next.liveTsetmcPE = Number((next.currentPriceRial / tick.eps).toFixed(2));
  }
  next.epsUpdatedAt = tick.updatedAt;
  next.provenance.observedAt = tick.updatedAt;
  next.provenance.retrievedAt = retrievedAtIso;

  // Calibrate seed / partial statement when live TTM profit & share count diverge significantly
  if (
    (next.provenance.isDemoSeed || next.provenance.dataStatus === 'PARTIAL') &&
    next.statements.length > 0 &&
    tick.sharesOutstanding > 0 &&
    tick.eps !== null &&
    tick.eps > 0
  ) {
    const liveTtmNi = Math.round(tick.eps * tick.sharesOutstanding);
    const nonTtmStmts = next.statements.filter((s) => !s.periodLabel.includes('TTM'));
    const anchor = nonTtmStmts[nonTtmStmts.length - 1] ?? next.statements[next.statements.length - 1];
    if (anchor && anchor.netIncomeAttributableToParent > 0) {
      const sharesDiverged =
        anchor.sharesOutstanding > 0 &&
        Math.abs(anchor.sharesOutstanding - tick.sharesOutstanding) / anchor.sharesOutstanding > 0.15;
      const profitDiverged =
        Math.abs(anchor.netIncomeAttributableToParent - liveTtmNi) / Math.max(1, liveTtmNi) > 0.25;

      if (sharesDiverged || profitDiverged) {
        const rawScale = liveTtmNi / anchor.netIncomeAttributableToParent;
        const scale = Math.max(0.25, Math.min(8, rawScale));
        const balScale = Math.max(0.5, Math.min(4, Math.sqrt(scale)));
        const ttmStmt = {
          ...anchor,
          periodLabel: '1404 (TTM)',
          fiscalYearEndJalali: '1404/12/29',
          revenue: Math.round(anchor.revenue * scale),
          cogs: Math.round(anchor.cogs * scale),
          grossProfit: Math.round(anchor.grossProfit * scale),
          sgaExpenses: Math.round(anchor.sgaExpenses * scale),
          operatingIncome: Math.round(anchor.operatingIncome * scale),
          interestExpense: Math.round(anchor.interestExpense * scale),
          depreciationAmortization: Math.round(anchor.depreciationAmortization * scale),
          nonOperatingIncome: Math.round(anchor.nonOperatingIncome * scale),
          assetSaleGain: Math.round(anchor.assetSaleGain * scale),
          fxGainLoss: Math.round(anchor.fxGainLoss * scale),
          investmentIncome: Math.round(anchor.investmentIncome * scale),
          nonRecurringLosses: Math.round(anchor.nonRecurringLosses * scale),
          taxExpense: Math.round(anchor.taxExpense * scale),
          netIncome: liveTtmNi,
          netIncomeAttributableToParent: liveTtmNi,
          sharesOutstanding: tick.sharesOutstanding,
          cashAndEquivalents: Math.round(anchor.cashAndEquivalents * balScale),
          excessCash: Math.round(anchor.excessCash * balScale),
          accountsReceivable: Math.round(anchor.accountsReceivable * scale),
          inventory: Math.round(anchor.inventory * scale),
          currentAssets: Math.round(anchor.currentAssets * balScale),
          fixedAssets: Math.round(anchor.fixedAssets * balScale),
          totalAssets: Math.round(anchor.totalAssets * balScale),
          accountsPayable: Math.round(anchor.accountsPayable * scale),
          currentLiabilities: Math.round(anchor.currentLiabilities * balScale),
          shortTermDebt: Math.round(anchor.shortTermDebt * balScale),
          longTermDebt: Math.round(anchor.longTermDebt * balScale),
          totalLiabilities: Math.round(anchor.totalLiabilities * balScale),
          commonEquity: Math.round(anchor.commonEquity * balScale),
          minorityInterest: Math.round(anchor.minorityInterest * balScale),
          cfo: Math.round(anchor.cfo * scale),
          capex: Math.round(anchor.capex * scale),
          dividendsPaid: Math.round(anchor.dividendsPaid * scale),
        };
        const ttmIdx = next.statements.findIndex((s) => s.periodLabel === '1404 (TTM)');
        if (ttmIdx >= 0) {
          next.statements[ttmIdx] = ttmStmt;
        } else {
          next.statements.push(ttmStmt);
          next.modelAssumptions.baseSellingPriceRialPerUnit = Math.max(
            100,
            Math.round(next.modelAssumptions.baseSellingPriceRialPerUnit * scale)
          );
        }
      }
    }
  }

  return next;
}
