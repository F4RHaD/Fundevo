import type {
  AnalyzedCompany,
  AssetTimeSeries,
  DataSourceHealth,
  DividendCalendarEvent,
  ExchangeRateRecord,
  GoldMacroSnapshot,
  MarketHoliday,
  MarketStatusResult,
  MarketUniverseStock,
  PortfolioHolding,
  UserSettings,
} from '../domain/types';

export interface CodalAnnouncementItem {
  tracingNo?: number | string;
  symbol: string;
  companyName: string;
  title: string;
  publishDateTime: string;
  url: string;
  letterCode?: string;
  fetchedAt?: string;
}

export type NavSection =
  | 'dashboard'
  | 'fx'
  | 'fx-sensitivity'
  | 'gold-commodities'
  | 'assets'
  | 'screener'
  | 'company'
  | 'calendar'
  | 'portfolio'
  | 'data-management'
  | 'settings';

export interface MarketOverviewSnapshot {
  bourseCapRial: number;
  farabourseCapRial: number;
  totalMarketCapRial: number;
  dollarizedFreeUsd: number | null;
  dollarizedCenterUsd: number | null;
  dailyTradingValueRial: number | null;
  avg30dTradingValueRial: number | null;
  listedCompaniesCount: number;
  activeSymbolsCount: number;
  aggregatePE: number | null;
  exLossPE: number | null;
  historical5yAvgPE: number;
  historical10yAvgPE: number;
  forwardMarketPE: number;
  marketPriceToSales: number;
  marketCapToGdpPct: number;
  tedpix: number;
  tedpixDailyChangePct: number;
  equalWeightedIndex: number;
  equalWeightedDailyChangePct: number;
  retailTradingValueRial: number;
  retailBuyValueRial: number;
  retailSellValueRial: number;
  retailNetMoneyFlowRial: number;
  retailBuyPerCapitaRial: number | null;
  retailSellPerCapitaRial: number | null;
  buyerToSellerPowerRatio: number | null;
  positiveSymbolsCount: number;
  negativeSymbolsCount: number;
  buyQueuesCount: number;
  sellQueuesCount: number;
  buyQueuesValueRial: number;
  sellQueuesValueRial: number;
  aboveMa50Pct: number;
  aboveMa200Pct: number;
  peSourceNote?: string;
  lastLiveSyncAt?: string | null;
}

export interface MarketHistoryPoint {
  date: string;
  bourseCapRial: number;
  farabourseCapRial: number;
  freeUsdRial: number;
  centerUsdRial: number;
  marketPE: number;
  exLossPE: number;
  tedpix: number;
  equalWeighted: number;
  dailyValueRial: number | null;
  retailNetFlowRial: number | null;
  dailyValueSource?: 'TSETMC' | 'SEED' | 'NONE';
}

export interface DataSyncLogEntry {
  id: string;
  sourceName: string;
  status: 'SUCCESS' | 'FALLBACK_OFFLINE' | 'ERROR';
  message: string;
  recordsAffected: number;
  executedAt: string;
}

export interface SavedScreenerFilter {
  id: string;
  name: string;
  industry: string;
  quadrant: string;
  minQualityScore: number;
  minMosPct: number;
  includeIlliquid: boolean;
  createdAt: string;
}

export interface BootstrapPayload {
  settings: UserSettings;
  holidays: MarketHoliday[];
  marketStatus: MarketStatusResult;
  marketOverview: MarketOverviewSnapshot;
  marketHistory: MarketHistoryPoint[];
  exchangeRates: ExchangeRateRecord[];
  latestRates: {
    freeUsd: ExchangeRateRecord | null;
    centerRemittanceUsd: ExchangeRateRecord | null;
    centerCashUsd: ExchangeRateRecord | null;
  };
  fxAlerts: string[];
  analyzedCompanies: AnalyzedCompany[];
  marketUniverse: MarketUniverseStock[];
  assetSeries: AssetTimeSeries[];
  dividendEvents: DividendCalendarEvent[];
  watchlist: string[];
  portfolio: PortfolioHolding[];
  screenerFilters: SavedScreenerFilter[];
  syncLogs: DataSyncLogEntry[];
  sourceStatuses: DataSourceHealth[];
  codalAnnouncements?: CodalAnnouncementItem[];
  goldMacro: GoldMacroSnapshot;
}
