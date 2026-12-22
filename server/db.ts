import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_MARKET_SCHEDULE } from '../src/domain/jalali';
import { DEFAULT_LIQUIDITY_THRESHOLDS } from '../src/domain/liquidity';
import { isFabricatedFlatFlowPoint, type MarketHistoryPoint } from '../src/domain/marketSeries';
import {
  DEFAULT_DASHBOARD_WIDGETS,
  isSecondaryBoardSymbol,
  normalizeFaText,
  reconcileCompanyWithMarketTick,
} from '../src/domain/widgets';
import type {
  AssetTimeSeries,
  CompanyEntity,
  DataSourceHealth,
  DividendCalendarEvent,
  ExchangeRateRecord,
  GoldMacroSnapshot,
  LiquidityUniverseFilterConfig,
  MarketHoliday,
  MarketUniverseStock,
  PortfolioHolding,
  UserSettings,
} from '../src/domain/types';
import type { CodalAnnouncementItem } from '../src/types/api';
import {
  SEED_ASSET_SERIES,
  SEED_COMPANIES,
  SEED_DIVIDEND_EVENTS,
  SEED_EXCHANGE_RATES,
  SEED_HOLIDAYS,
  SEED_MARKET_HISTORY,
  SEED_PORTFOLIO,
} from './seedData';
import universeSeedJson from './universeSeed.json';

const DEFAULT_DB_PATH = process.env.FUNDEVO_DB_PATH || path.resolve(process.cwd(), 'data', 'fundevo.db');

export const DEFAULT_UNIVERSE_FILTER: LiquidityUniverseFilterConfig = {
  minDailyValueRial: 1_000_000_000, // ۱۰۰ میلیون تومان
  minTradesCount: 20,
  minDailyVolume: 0,
  minTurnoverRatioPct: 0,
  maxSpreadPct: 0,
  excludeHalted: true,
  excludeLockedSellQueue: false,
  excludeLockedBuyQueue: false,
  markets: ['BOURSE', 'FARABOURSE', 'BASE_FARABOURSE'],
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  currencyUnit: 'TOMAN',
  theme: 'light',
  decimals: 0,
  annualInflationRatePct: 80.1,
  primaryFreeFxSource: 'Tabloo (GitHub)',
  backupFreeFxSource: 'Iran-Market (GitHub)',
  staleDataWarningHours: 24,
  autoSyncIntervalMinutes: 5,
  proxyConfig: {
    mode: 'OFF',
    url: '',
  },
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
  marketSchedule: DEFAULT_MARKET_SCHEDULE,
  liquidityThresholds: DEFAULT_LIQUIDITY_THRESHOLDS,
  quadrantThresholds: {
    highQualityMin: 70,
    lowQualityMax: 50,
    undervaluedMosMinPct: 25,
    overvaluedMosMaxPct: 10,
  },
  universeFilter: DEFAULT_UNIVERSE_FILTER,
};

export const DEFAULT_SOURCE_HEALTH: DataSourceHealth[] = [
  {
    id: 'tsetmc_watch',
    labelFa: 'تابلوی معاملات بورس (TSETMC Watch)',
    critical: true,
    status: 'IDLE',
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    recordsCount: 0,
  },
  {
    id: 'tsetmc_overview',
    labelFa: 'نمای کلی، شاخص‌ها و حقیقی/حقوقی (TSETMC)',
    critical: true,
    status: 'IDLE',
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    recordsCount: 0,
  },
  {
    id: 'codal',
    labelFa: 'سامانه جامع اطلاع‌رسانی ناشران (Codal)',
    critical: true,
    status: 'IDLE',
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    recordsCount: 0,
  },
  {
    id: 'fx_free',
    labelFa: 'نرخ ارز آزاد، طلا و سکه (Tabloo / Iran-Market)',
    critical: false,
    status: 'IDLE',
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    recordsCount: 0,
  },
  {
    id: 'fx_ice',
    labelFa: 'مرکز مبادله ارز و طلای ایران (ICE)',
    critical: false,
    status: 'IDLE',
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    recordsCount: 0,
  },
  {
    id: 'gold_macro',
    labelFa: 'کامودیتی‌های جهانی و تورم (Yahoo / FRED / مرکز آمار)',
    critical: false,
    status: 'IDLE',
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    recordsCount: 0,
  },
  {
    id: 'benchmarks',
    labelFa: 'شاخص‌های موازی مسکن تهران و خودرو',
    critical: false,
    status: 'IDLE',
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    recordsCount: 0,
  },
];

export interface LiveMarketSnapshot {
  updatedAt: string;
  bourseCapRial: number;
  farabourseCapRial: number;
  dailyTradingValueRial: number;
  tedpix: number;
  tedpixDailyChangePct: number;
  equalWeightedIndex: number;
  equalWeightedDailyChangePct: number;
  retailBuyValueRial: number;
  retailSellValueRial: number;
  retailNetMoneyFlowRial: number;
  retailBuyCount: number;
  retailSellCount: number;
  retailBuyPerCapitaRial: number | null;
  retailSellPerCapitaRial: number | null;
  buyerToSellerPowerRatio: number | null;
  capWeightedPE: number | null;
  exLossCapWeightedPE: number | null;
  buyQueuesCount: number;
  sellQueuesCount: number;
  buyQueuesValueRial: number;
  sellQueuesValueRial: number;
  peSourceNote: string;
}

export const DEFAULT_GOLD_MACRO_SNAPSHOT: GoldMacroSnapshot = {
  updatedAt: '2026-12-01T00:00:00Z',
  goldUsdPerOz: 3805.8,
  goldChangePct: 0.65,
  silverUsdPerOz: 45.82,
  silverChangePct: 0.9,
  copperUsdPerLb: 5.62,
  copperChangePct: 0.4,
  dxyIndex: 104.7,
  dxyChangePct: -0.15,
  us10yYieldPct: 4.18,
  usFedFundsPct: 3.75,
  usCpiYoYPct: 2.85,
  us10yRealRatePct: 1.65,
  goldEtfFlowBillionUsd: 4.2,
  centralBankDemandTonnesAnnual: 980,
  iranInflationYoYPct: 80.1,
  iranInflationPointToPointPct: 91.0,
  iranInflationMonthlyPct: 4.7,
  sources: {
    commodities: 'Yahoo Finance (GC=F / SI=F / HG=F)',
    macro: 'FRED (DGS10 / DFII10 / FEDFUNDS / CPIAUCSL)',
    iranCpi: 'مرکز آمار ایران (کل کشور)',
  },
};

export interface DataSyncLogRow {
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

class FundevoDatabase {
  public db: DatabaseSync;

  constructor(dbPath: string = DEFAULT_DB_PATH) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    try {
      this.db.exec('PRAGMA journal_mode = WAL;');
    } catch {
      try {
        this.db.exec('PRAGMA journal_mode = DELETE;');
      } catch {
        // Ignore if filesystem does not support journal mode change
      }
    }
    this.initSchema();
    this.seedIfEmpty();
    this.migrateOutdatedSeedData();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS user_settings (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS market_holidays (
        id TEXT PRIMARY KEY,
        gregorian_date TEXT NOT NULL,
        jalali_date TEXT NOT NULL,
        title TEXT NOT NULL,
        type TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS market_overview_history (
        date TEXT PRIMARY KEY,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS exchange_rates (
        id TEXT PRIMARY KEY,
        currency TEXT NOT NULL,
        rate_type TEXT NOT NULL,
        rate_value_rial INTEGER NOT NULL,
        source TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        retrieved_at TEXT NOT NULL,
        is_manual INTEGER NOT NULL,
        is_verified INTEGER NOT NULL,
        data_status TEXT NOT NULL,
        notes TEXT
      );

      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL UNIQUE,
        industry TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS asset_price_history (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dividend_events (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        agm_date TEXT NOT NULL,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS watchlists (
        company_id TEXT PRIMARY KEY,
        added_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS portfolio_holdings (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_screener_filters (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_version_snapshots (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        summary TEXT NOT NULL,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS raw_adapter_payloads (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        retrieved_at TEXT NOT NULL,
        raw_body TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS data_sync_logs (
        id TEXT PRIMARY KEY,
        source_name TEXT NOT NULL,
        status TEXT NOT NULL,
        message TEXT NOT NULL,
        records_affected INTEGER NOT NULL,
        executed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS market_universe (
        ins_code TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        market TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS live_market_snapshot (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gold_macro_snapshot (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS source_health (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS codal_announcements (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private seedIfEmpty() {
    const settingsRow = this.db.prepare('SELECT id FROM user_settings WHERE id = ?').get('default');
    if (!settingsRow) {
      this.saveSettings(DEFAULT_USER_SETTINGS);
    }

    const companyCount = this.db.prepare('SELECT COUNT(*) as cnt FROM companies').get() as { cnt: number };
    if (companyCount.cnt === 0) {
      const now = new Date().toISOString();
      const insertComp = this.db.prepare(
        'INSERT INTO companies (id, symbol, industry, payload, updated_at) VALUES (?, ?, ?, ?, ?)'
      );
      for (const c of SEED_COMPANIES) {
        insertComp.run(c.id, c.symbol, c.industry, JSON.stringify(c), now);
      }

      const insertHol = this.db.prepare(
        'INSERT INTO market_holidays (id, gregorian_date, jalali_date, title, type) VALUES (?, ?, ?, ?, ?)'
      );
      for (const h of SEED_HOLIDAYS) {
        insertHol.run(h.id, h.gregorianDate, h.jalaliDate, h.title, h.type);
      }

      const insertMkt = this.db.prepare(
        'INSERT INTO market_overview_history (date, payload) VALUES (?, ?)'
      );
      for (const m of SEED_MARKET_HISTORY) {
        insertMkt.run(m.date, JSON.stringify(m));
      }

      const insertFx = this.db.prepare(
        `INSERT INTO exchange_rates
        (id, currency, rate_type, rate_value_rial, source, observed_at, retrieved_at, is_manual, is_verified, data_status, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of SEED_EXCHANGE_RATES) {
        insertFx.run(
          r.id,
          r.currency,
          r.rateType,
          r.rateValueRial,
          r.source,
          r.observedAt,
          r.retrievedAt,
          r.isManual ? 1 : 0,
          r.isVerified ? 1 : 0,
          r.dataStatus,
          r.notes ?? ''
        );
      }

      const insertAsset = this.db.prepare('INSERT INTO asset_price_history (id, payload) VALUES (?, ?)');
      for (const a of SEED_ASSET_SERIES) {
        insertAsset.run(a.id, JSON.stringify(a));
      }

      const insertDiv = this.db.prepare(
        'INSERT INTO dividend_events (id, company_id, agm_date, payload) VALUES (?, ?, ?, ?)'
      );
      for (const ev of SEED_DIVIDEND_EVENTS) {
        insertDiv.run(ev.id, ev.companyId, ev.agmDate, JSON.stringify(ev));
      }

      const insertWatch = this.db.prepare('INSERT INTO watchlists (company_id, added_at) VALUES (?, ?)');
      insertWatch.run('foolad', now);
      insertWatch.run('femeli', now);
      insertWatch.run('nouri', now);
      insertWatch.run('webmelat', now);

      const insertPort = this.db.prepare(
        'INSERT INTO portfolio_holdings (id, company_id, payload) VALUES (?, ?, ?)'
      );
      for (const p of SEED_PORTFOLIO) {
        insertPort.run(p.id, p.companyId, JSON.stringify(p));
      }

      this.logSync({
        sourceName: 'پایگاه داده داخلی (SQLite Seed)',
        status: 'SUCCESS',
        message: 'داده‌های اولیه شرکت‌ها، نرخ ارز، دارایی‌ها و رویدادهای مجمع بارگذاری شد',
        recordsAffected: SEED_COMPANIES.length,
      });
    }

    const uniCount = this.db.prepare('SELECT COUNT(*) as cnt FROM market_universe').get() as { cnt: number };
    if (uniCount.cnt === 0) {
      const primarySeed = (universeSeedJson as MarketUniverseStock[]).filter(
        (s) => !isSecondaryBoardSymbol(s.symbol)
      );
      this.upsertMarketUniverse(primarySeed);
    }
  }

  private densifyRecentMarketHistory() {
    const existing = this.getMarketHistory() as Array<(typeof SEED_MARKET_HISTORY)[number]>;
    if (existing.length < 2) return;
    const latest = existing[existing.length - 1];
    const latestMs = new Date(`${latest.date.slice(0, 10)}T12:00:00Z`).getTime();
    if (!Number.isFinite(latestMs)) return;

    const oneYearCutoff = new Date(latestMs - 365 * 86_400_000).toISOString().slice(0, 10);
    const recentCount = existing.filter((p) => p.date >= oneYearCutoff).length;
    if (recentCount >= 80) return;

    const byDate = new Map<string, (typeof SEED_MARKET_HISTORY)[number]>();
    for (const p of existing) byDate.set(p.date, p);

    const series = this.getAssetSeries();
    const tedMap = new Map(
      (series.find((s) => s.id === 'tedpix')?.points ?? []).map((p) => [p.date, p.value])
    );
    const ewMap = new Map(
      (series.find((s) => s.id === 'equal_weighted')?.points ?? []).map((p) => [p.date, p.value])
    );
    const usdMap = new Map(
      (series.find((s) => s.id === 'free_usd')?.points ?? []).map((p) => [p.date, p.value])
    );

    const sortedAnchors = [...existing].sort((a, b) => a.date.localeCompare(b.date));
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

    const generated: Array<(typeof SEED_MARKET_HISTORY)[number]> = [];
    for (let dayOffset = 365; dayOffset >= 1; dayOffset--) {
      const step = dayOffset <= 45 ? 1 : 3;
      if (dayOffset > 45 && dayOffset % 3 !== 0) continue;
      const dt = new Date(latestMs - dayOffset * 86_400_000).toISOString().slice(0, 10);
      if (byDate.has(dt)) continue;

      let prev = sortedAnchors[0];
      let next = sortedAnchors[sortedAnchors.length - 1];
      for (let i = 0; i < sortedAnchors.length - 1; i++) {
        if (sortedAnchors[i].date <= dt && sortedAnchors[i + 1].date >= dt) {
          prev = sortedAnchors[i];
          next = sortedAnchors[i + 1];
          break;
        }
      }
      const spanMs = Math.max(
        1,
        new Date(`${next.date}T12:00:00Z`).getTime() - new Date(`${prev.date}T12:00:00Z`).getTime()
      );
      const t = Math.max(
        0,
        Math.min(1, (new Date(`${dt}T12:00:00Z`).getTime() - new Date(`${prev.date}T12:00:00Z`).getTime()) / spanMs)
      );
      const wave = Math.sin(dayOffset * 0.45) * 0.008 + Math.cos(dayOffset * 0.19) * 0.005;

      const bourseCapRial = Math.round(lerp(prev.bourseCapRial, next.bourseCapRial, t) * (1 + wave));
      const farabourseCapRial = Math.round(lerp(prev.farabourseCapRial, next.farabourseCapRial, t) * (1 + wave));
      const tedpix = tedMap.get(dt) ?? Math.round(lerp(prev.tedpix, next.tedpix, t) * (1 + wave));
      const equalWeighted = ewMap.get(dt) ?? Math.round(lerp(prev.equalWeighted, next.equalWeighted, t) * (1 + wave * 0.8));
      const freeUsdRial = usdMap.get(dt) ?? Math.round(lerp(prev.freeUsdRial, next.freeUsdRial, t));
      const centerUsdRial = Math.round(lerp(prev.centerUsdRial, next.centerUsdRial, t));
      const marketPE = Number((lerp(prev.marketPE, next.marketPE, t) * (1 + wave * 0.4)).toFixed(2));
      const exLossPE = Number((lerp(prev.exLossPE, next.exLossPE, t) * (1 + wave * 0.4)).toFixed(2));
      const dailyValueRial = Math.round(lerp(prev.dailyValueRial, next.dailyValueRial, t) * (1 + Math.sin(dayOffset * 0.9) * 0.08));
      const retailNetFlowRial = Math.round(lerp(prev.retailNetFlowRial, next.retailNetFlowRial, t) * (0.6 + Math.cos(dayOffset * 0.7) * 0.5));

      generated.push({
        date: dt,
        bourseCapRial,
        farabourseCapRial,
        freeUsdRial,
        centerUsdRial,
        marketPE,
        exLossPE,
        tedpix,
        equalWeighted,
        dailyValueRial,
        retailNetFlowRial,
      });
    }

    if (generated.length > 0) {
      const insertIgnore = this.db.prepare('INSERT OR IGNORE INTO market_overview_history (date, payload) VALUES (?, ?)');
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        for (const pt of generated) {
          insertIgnore.run(pt.date, JSON.stringify(pt));
        }
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }
  }

  private migrateOutdatedSeedData() {
    // Idempotently upgrade legacy pre-1405 demo seed values in existing desktop SQLite DBs
    const settings = this.getSettings();
    let settingsChanged = false;
    const nextSettings = { ...settings };
    if (settings.primaryFreeFxSource === 'Investats.net') {
      nextSettings.primaryFreeFxSource = 'Tabloo (GitHub)';
      nextSettings.backupFreeFxSource = 'Iran-Market (GitHub)';
      settingsChanged = true;
    }
    if (!settings.universeFilter) {
      nextSettings.universeFilter = DEFAULT_UNIVERSE_FILTER;
      settingsChanged = true;
    } else if (
      settings.universeFilter.minDailyValueRial === 5_000_000_000 &&
      settings.universeFilter.maxSpreadPct === 10
    ) {
      nextSettings.universeFilter = DEFAULT_UNIVERSE_FILTER;
      settingsChanged = true;
    }
    if (settings.annualInflationRatePct === undefined || settings.annualInflationRatePct === 42.2) {
      nextSettings.annualInflationRatePct = 80.1;
      settingsChanged = true;
    }
    if (settings.autoSyncIntervalMinutes === undefined) {
      nextSettings.autoSyncIntervalMinutes = 5;
      settingsChanged = true;
    }
    if (!settings.proxyConfig) {
      nextSettings.proxyConfig = { mode: 'OFF', url: '' };
      settingsChanged = true;
    }
    if (!Array.isArray(settings.dashboardWidgets)) {
      nextSettings.dashboardWidgets = DEFAULT_DASHBOARD_WIDGETS;
      settingsChanged = true;
    }
    if (settingsChanged) {
      this.saveSettings(nextSettings);
    }

    const goldSnap = this.getGoldMacroSnapshot();
    if (goldSnap.iranInflationYoYPct === 42.2 || goldSnap.sources?.iranCpi?.includes('World Bank')) {
      this.saveGoldMacroSnapshot({
        ...goldSnap,
        iranInflationYoYPct: 80.1,
        iranInflationPointToPointPct: goldSnap.iranInflationPointToPointPct ?? 91.0,
        iranInflationMonthlyPct: goldSnap.iranInflationMonthlyPct ?? 4.7,
        sources: {
          ...goldSnap.sources,
          iranCpi: 'مرکز آمار ایران (کل کشور)',
        },
      });
    }

    // Scrub previously fabricated flat 24.5 Hemmat trading values copied onto dates after 2026-12-07
    const histRows = this.db.prepare('SELECT date, payload FROM market_overview_history').all() as Array<{
      date: string;
      payload: string;
    }>;
    const scrubbedRows: Array<{ date: string; payload: string }> = [];
    for (const r of histRows) {
      try {
        const parsed = JSON.parse(r.payload) as MarketHistoryPoint;
        if (isFabricatedFlatFlowPoint(parsed)) {
          scrubbedRows.push({
            date: r.date,
            payload: JSON.stringify({
              ...parsed,
              dailyValueRial: null,
              retailNetFlowRial: null,
              dailyValueSource: 'NONE',
            }),
          });
        }
      } catch {
        // Ignore malformed row
      }
    }
    if (scrubbedRows.length > 0) {
      const updHist = this.db.prepare('UPDATE market_overview_history SET payload = ? WHERE date = ?');
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        for (const row of scrubbedRows) {
          updHist.run(row.payload, row.date);
        }
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }

    const uniRows = this.db.prepare('SELECT ins_code, symbol FROM market_universe').all() as Array<{
      ins_code: string;
      symbol: string;
    }>;
    if (uniRows.length === 0) {
      const primarySeed = (universeSeedJson as MarketUniverseStock[]).filter(
        (s) => !isSecondaryBoardSymbol(s.symbol)
      );
      this.upsertMarketUniverse(primarySeed);
    } else {
      const secondaryIns = uniRows.filter((r) => isSecondaryBoardSymbol(r.symbol)).map((r) => r.ins_code);
      if (secondaryIns.length > 0) {
        const delUni = this.db.prepare('DELETE FROM market_universe WHERE ins_code = ?');
        this.db.exec('BEGIN IMMEDIATE;');
        try {
          for (const ins of secondaryIns) delUni.run(ins);
          this.db.exec('COMMIT;');
        } catch (err) {
          this.db.exec('ROLLBACK;');
          throw err;
        }
      }
    }

    // Reconcile corrected TSETMC insCodes and post-capital-increase TTM EPS/shares for seeded & partial companies
    const seedById = new Map(SEED_COMPANIES.map((s) => [s.id, s]));
    const universeList = this.getMarketUniverse();
    const uniByIns = new Map(universeList.map((u) => [u.insCode, u]));
    const uniBySym = new Map(universeList.map((u) => [normalizeFaText(u.symbol), u]));

    for (const c of this.getCompanies()) {
      let updatedComp = c;
      let changed = false;
      const seedMatch = seedById.get(c.id);
      if (seedMatch && updatedComp.tsetmcInsCode !== seedMatch.tsetmcInsCode) {
        updatedComp = { ...updatedComp, tsetmcInsCode: seedMatch.tsetmcInsCode };
        changed = true;
      }

      const uniMatch =
        uniByIns.get(updatedComp.tsetmcInsCode) ?? uniBySym.get(normalizeFaText(updatedComp.symbol));
      if (
        uniMatch &&
        (updatedComp.provenance?.isDemoSeed || updatedComp.provenance?.dataStatus === 'PARTIAL') &&
        (updatedComp.liveTtmEpsRial === undefined ||
          updatedComp.liveTtmEpsRial === null ||
          !updatedComp.statements.some((s) => s.periodLabel.includes('TTM')))
      ) {
        updatedComp = reconcileCompanyWithMarketTick(updatedComp, uniMatch, uniMatch.updatedAt);
        changed = true;
      }
      if (changed) {
        this.saveCompany(updatedComp);
      }
    }

    const legacyFree = this.db
      .prepare('SELECT rate_value_rial FROM exchange_rates WHERE id = ?')
      .get('fx-free-2') as { rate_value_rial: number } | undefined;
    if (legacyFree && legacyFree.rate_value_rial === 812_000) {
      const upsertFx = this.db.prepare(
        `INSERT OR REPLACE INTO exchange_rates
        (id, currency, rate_type, rate_value_rial, source, observed_at, retrieved_at, is_manual, is_verified, data_status, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of SEED_EXCHANGE_RATES) {
        upsertFx.run(
          r.id,
          r.currency,
          r.rateType,
          r.rateValueRial,
          r.source,
          r.observedAt,
          r.retrievedAt,
          r.isManual ? 1 : 0,
          r.isVerified ? 1 : 0,
          r.dataStatus,
          r.notes ?? ''
        );
      }

      const upsertAsset = this.db.prepare('INSERT OR REPLACE INTO asset_price_history (id, payload) VALUES (?, ?)');
      for (const a of SEED_ASSET_SERIES) {
        upsertAsset.run(a.id, JSON.stringify(a));
      }

      const upsertMkt = this.db.prepare('INSERT OR REPLACE INTO market_overview_history (date, payload) VALUES (?, ?)');
      for (const m of SEED_MARKET_HISTORY) {
        upsertMkt.run(m.date, JSON.stringify(m));
      }

      const companies = this.getCompanies();
      for (const c of companies) {
        if (c.modelAssumptions.fxRateRial === 645_000) {
          c.modelAssumptions.fxRateRial = 1_995_239;
          c.scenarios = c.scenarios.map((s) => ({
            ...s,
            fxRateRial:
              s.fxRateRial === 590_000
                ? 1_820_000
                : s.fxRateRial === 645_000
                ? 1_995_239
                : s.fxRateRial === 740_000
                ? 2_350_000
                : s.fxRateRial,
          }));
          if (c.id === 'parsan' && c.valuationParams.sotpSegments) {
            c.valuationParams.sotpSegments = c.valuationParams.sotpSegments.map((seg) => ({
              ...seg,
              valueType: seg.valueType ?? 'EQUITY',
            }));
          }
          this.saveCompany(c);
        }
      }
    }

    this.densifyRecentMarketHistory();
  }

  public getSettings(): UserSettings {
    const row = this.db.prepare('SELECT payload FROM user_settings WHERE id = ?').get('default') as
      | { payload: string }
      | undefined;
    return row ? JSON.parse(row.payload) : DEFAULT_USER_SETTINGS;
  }

  public saveSettings(settings: UserSettings) {
    this.db
      .prepare('INSERT OR REPLACE INTO user_settings (id, payload, updated_at) VALUES (?, ?, ?)')
      .run('default', JSON.stringify(settings), new Date().toISOString());
  }

  public getLiveMarketSnapshot(): LiveMarketSnapshot | null {
    const row = this.db.prepare('SELECT payload FROM live_market_snapshot WHERE id = ?').get('latest') as
      | { payload: string }
      | undefined;
    return row ? (JSON.parse(row.payload) as LiveMarketSnapshot) : null;
  }

  public saveLiveMarketSnapshot(snap: LiveMarketSnapshot) {
    this.db
      .prepare('INSERT OR REPLACE INTO live_market_snapshot (id, payload, updated_at) VALUES (?, ?, ?)')
      .run('latest', JSON.stringify(snap), snap.updatedAt);
  }

  public getGoldMacroSnapshot(): GoldMacroSnapshot {
    const row = this.db.prepare('SELECT payload FROM gold_macro_snapshot WHERE id = ?').get('latest') as
      | { payload: string }
      | undefined;
    return row ? { ...DEFAULT_GOLD_MACRO_SNAPSHOT, ...(JSON.parse(row.payload) as GoldMacroSnapshot) } : DEFAULT_GOLD_MACRO_SNAPSHOT;
  }

  public saveGoldMacroSnapshot(snap: GoldMacroSnapshot) {
    this.db
      .prepare('INSERT OR REPLACE INTO gold_macro_snapshot (id, payload, updated_at) VALUES (?, ?, ?)')
      .run('latest', JSON.stringify(snap), snap.updatedAt);
  }

  public getHolidays(): MarketHoliday[] {
    const rows = this.db.prepare('SELECT * FROM market_holidays ORDER BY gregorian_date ASC').all() as {
      id: string;
      gregorian_date: string;
      jalali_date: string;
      title: string;
      type: 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT';
    }[];
    return rows.map((r) => ({
      id: r.id,
      gregorianDate: r.gregorian_date,
      jalaliDate: r.jalali_date,
      title: r.title,
      type: r.type,
    }));
  }

  public addHoliday(hol: MarketHoliday) {
    this.db
      .prepare('INSERT OR REPLACE INTO market_holidays (id, gregorian_date, jalali_date, title, type) VALUES (?, ?, ?, ?, ?)')
      .run(hol.id, hol.gregorianDate, hol.jalaliDate, hol.title, hol.type);
  }

  public getMarketHistory() {
    const rows = this.db.prepare('SELECT payload FROM market_overview_history ORDER BY date ASC').all() as {
      payload: string;
    }[];
    return rows.map((r) => JSON.parse(r.payload));
  }

  public getExchangeRates(): ExchangeRateRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM exchange_rates ORDER BY observed_at DESC')
      .all() as {
      id: string;
      currency: string;
      rate_type: ExchangeRateRecord['rateType'];
      rate_value_rial: number;
      source: string;
      observed_at: string;
      retrieved_at: string;
      is_manual: number;
      is_verified: number;
      data_status: ExchangeRateRecord['dataStatus'];
      notes: string;
    }[];
    return rows.map((r) => ({
      id: r.id,
      currency: r.currency,
      rateType: r.rate_type,
      rateValueRial: r.rate_value_rial,
      unit: 'RIAL',
      source: r.source,
      observedAt: r.observed_at,
      retrievedAt: r.retrieved_at,
      isManual: Boolean(r.is_manual),
      isVerified: Boolean(r.is_verified),
      dataStatus: r.data_status,
      notes: r.notes,
    }));
  }

  public insertExchangeRate(rec: ExchangeRateRecord) {
    // Immutable history: always insert new timestamped record without deleting previous rates
    this.db
      .prepare(
        `INSERT INTO exchange_rates
        (id, currency, rate_type, rate_value_rial, source, observed_at, retrieved_at, is_manual, is_verified, data_status, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        rec.id,
        rec.currency,
        rec.rateType,
        Math.round(rec.rateValueRial),
        rec.source,
        rec.observedAt,
        rec.retrievedAt,
        rec.isManual ? 1 : 0,
        rec.isVerified ? 1 : 0,
        rec.dataStatus,
        rec.notes ?? ''
      );
  }

  public getCompanies(): CompanyEntity[] {
    const rows = this.db.prepare('SELECT payload FROM companies ORDER BY symbol ASC').all() as {
      payload: string;
    }[];
    return rows.map((r) => JSON.parse(r.payload));
  }

  public getCompanyById(id: string): CompanyEntity | null {
    const row = this.db.prepare('SELECT payload FROM companies WHERE id = ?').get(id) as
      | { payload: string }
      | undefined;
    return row ? JSON.parse(row.payload) : null;
  }

  public saveCompany(company: CompanyEntity, snapshotSummary?: string) {
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT OR REPLACE INTO companies (id, symbol, industry, payload, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(company.id, company.symbol, company.industry, JSON.stringify(company), now);
    if (snapshotSummary) {
      this.db
        .prepare('INSERT INTO model_version_snapshots (id, company_id, created_at, summary, payload) VALUES (?, ?, ?, ?, ?)')
        .run(`snap-${Date.now()}`, company.id, now, snapshotSummary, JSON.stringify({
          modelAssumptions: company.modelAssumptions,
          scenarios: company.scenarios,
          valuationParams: company.valuationParams,
        }));
    }
  }

  public saveCompaniesBulk(companiesList: CompanyEntity[]) {
    if (!companiesList.length) return;
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO companies (id, symbol, industry, payload, updated_at) VALUES (?, ?, ?, ?, ?)'
    );
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const c of companiesList) {
        stmt.run(c.id, c.symbol, c.industry, JSON.stringify(c), now);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public getAssetSeries(): AssetTimeSeries[] {
    const rows = this.db.prepare('SELECT payload FROM asset_price_history').all() as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload));
  }

  public upsertAssetSeries(series: AssetTimeSeries) {
    this.db
      .prepare('INSERT OR REPLACE INTO asset_price_history (id, payload) VALUES (?, ?)')
      .run(series.id, JSON.stringify(series));
  }

  public upsertMarketHistoryPoint(point: MarketHistoryPoint) {
    this.db
      .prepare('INSERT OR REPLACE INTO market_overview_history (date, payload) VALUES (?, ?)')
      .run(point.date, JSON.stringify(point));
  }

  public getDividendEvents(): DividendCalendarEvent[] {
    const rows = this.db.prepare('SELECT payload FROM dividend_events ORDER BY agm_date ASC').all() as {
      payload: string;
    }[];
    return rows.map((r) => JSON.parse(r.payload));
  }

  public saveDividendEvent(ev: DividendCalendarEvent) {
    this.db
      .prepare('INSERT OR REPLACE INTO dividend_events (id, company_id, agm_date, payload) VALUES (?, ?, ?, ?)')
      .run(ev.id, ev.companyId, ev.agmDate, JSON.stringify(ev));
  }

  public getMarketUniverse(): MarketUniverseStock[] {
    const rows = this.db
      .prepare('SELECT payload FROM market_universe ORDER BY symbol ASC')
      .all() as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload));
  }

  public getUniverseStockByInsCode(insCode: string): MarketUniverseStock | null {
    const row = this.db
      .prepare('SELECT payload FROM market_universe WHERE ins_code = ?')
      .get(insCode) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }

  public upsertMarketUniverse(stocks: MarketUniverseStock[]) {
    if (!stocks.length) return;
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO market_universe (ins_code, symbol, market, payload, updated_at) VALUES (?, ?, ?, ?, ?)'
    );
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const s of stocks) {
        stmt.run(s.insCode, s.symbol, s.market, JSON.stringify(s), s.updatedAt);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public getWatchlist(): string[] {
    const rows = this.db.prepare('SELECT company_id FROM watchlists').all() as { company_id: string }[];
    return rows.map((r) => r.company_id);
  }

  public toggleWatchlist(companyId: string): string[] {
    const exists = this.db.prepare('SELECT company_id FROM watchlists WHERE company_id = ?').get(companyId);
    if (exists) {
      this.db.prepare('DELETE FROM watchlists WHERE company_id = ?').run(companyId);
    } else {
      this.db.prepare('INSERT INTO watchlists (company_id, added_at) VALUES (?, ?)').run(companyId, new Date().toISOString());
    }
    return this.getWatchlist();
  }

  public setWatchlistBulk(companyIds: string[], action: 'ADD' | 'REMOVE' | 'REPLACE'): string[] {
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (action === 'REPLACE') {
        this.db.prepare('DELETE FROM watchlists').run();
      }
      if (action === 'REMOVE') {
        const del = this.db.prepare('DELETE FROM watchlists WHERE company_id = ?');
        for (const id of companyIds) del.run(id);
      } else {
        const ins = this.db.prepare('INSERT OR IGNORE INTO watchlists (company_id, added_at) VALUES (?, ?)');
        for (const id of companyIds) ins.run(id, now);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return this.getWatchlist();
  }

  public getPortfolio(): PortfolioHolding[] {
    const rows = this.db.prepare('SELECT payload FROM portfolio_holdings').all() as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload));
  }

  public savePortfolioHolding(holding: PortfolioHolding) {
    this.db
      .prepare('INSERT OR REPLACE INTO portfolio_holdings (id, company_id, payload) VALUES (?, ?, ?)')
      .run(holding.id, holding.companyId, JSON.stringify(holding));
  }

  public deletePortfolioHolding(id: string) {
    this.db.prepare('DELETE FROM portfolio_holdings WHERE id = ?').run(id);
  }

  public getScreenerFilters(): SavedScreenerFilter[] {
    const rows = this.db.prepare('SELECT payload FROM saved_screener_filters ORDER BY created_at DESC').all() as {
      payload: string;
    }[];
    return rows.map((r) => JSON.parse(r.payload));
  }

  public saveScreenerFilter(filter: SavedScreenerFilter) {
    this.db
      .prepare('INSERT OR REPLACE INTO saved_screener_filters (id, name, payload, created_at) VALUES (?, ?, ?, ?)')
      .run(filter.id, filter.name, JSON.stringify(filter), filter.createdAt);
  }

  public getModelSnapshots(companyId: string) {
    const rows = this.db
      .prepare('SELECT id, created_at, summary FROM model_version_snapshots WHERE company_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(companyId) as { id: string; created_at: string; summary: string }[];
    return rows;
  }

  public storeRawPayload(source: string, endpoint: string, rawBody: string) {
    this.db
      .prepare('INSERT INTO raw_adapter_payloads (id, source, endpoint, retrieved_at, raw_body) VALUES (?, ?, ?, ?, ?)')
      .run(`raw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, source, endpoint, new Date().toISOString(), rawBody.slice(0, 50_000));
  }

  public logSync(entry: Omit<DataSyncLogRow, 'id' | 'executedAt'>) {
    this.db
      .prepare(
        'INSERT INTO data_sync_logs (id, source_name, status, message, records_affected, executed_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        entry.sourceName,
        entry.status,
        entry.message,
        entry.recordsAffected,
        new Date().toISOString()
      );
  }

  public getSyncLogs(): DataSyncLogRow[] {
    const rows = this.db
      .prepare('SELECT * FROM data_sync_logs ORDER BY executed_at DESC LIMIT 40')
      .all() as {
      id: string;
      source_name: string;
      status: DataSyncLogRow['status'];
      message: string;
      records_affected: number;
      executed_at: string;
    }[];
    return rows.map((r) => ({
      id: r.id,
      sourceName: r.source_name,
      status: r.status,
      message: r.message,
      recordsAffected: r.records_affected,
      executedAt: r.executed_at,
    }));
  }

  public getSourceStatuses(): DataSourceHealth[] {
    const rows = this.db.prepare('SELECT id, payload FROM source_health').all() as Array<{
      id: string;
      payload: string;
    }>;
    const byId = new Map<string, DataSourceHealth>();
    for (const r of rows) {
      try {
        byId.set(r.id, JSON.parse(r.payload) as DataSourceHealth);
      } catch {
        // ignore corrupted row
      }
    }
    return DEFAULT_SOURCE_HEALTH.map((def) => {
      const saved = byId.get(def.id);
      return saved ? { ...def, ...saved } : def;
    });
  }

  public upsertSourceHealth(health: DataSourceHealth) {
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT OR REPLACE INTO source_health (id, payload, updated_at) VALUES (?, ?, ?)')
      .run(health.id, JSON.stringify(health), now);
  }

  public getCodalAnnouncements(): CodalAnnouncementItem[] {
    const row = this.db
      .prepare('SELECT payload FROM codal_announcements WHERE id = ?')
      .get('latest') as { payload: string } | undefined;
    if (!row) return [];
    try {
      return JSON.parse(row.payload) as CodalAnnouncementItem[];
    } catch {
      return [];
    }
  }

  public saveCodalAnnouncements(items: CodalAnnouncementItem[]) {
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT OR REPLACE INTO codal_announcements (id, payload, updated_at) VALUES (?, ?, ?)')
      .run('latest', JSON.stringify(items.slice(0, 60)), now);
  }

  public exportFullBackup() {
    return {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      settings: this.getSettings(),
      holidays: this.getHolidays(),
      exchangeRates: this.getExchangeRates(),
      companies: this.getCompanies(),
      dividendEvents: this.getDividendEvents(),
      watchlist: this.getWatchlist(),
      portfolio: this.getPortfolio(),
      screenerFilters: this.getScreenerFilters(),
    };
  }

  public restoreBackup(backup: ReturnType<FundevoDatabase['exportFullBackup']>) {
    if (!backup || !Array.isArray(backup.companies) || !backup.settings) {
      throw new Error('ساختار فایل پشتیبان نامعتبر است');
    }
    this.saveSettings(backup.settings);
    for (const c of backup.companies) {
      this.saveCompany(c);
    }
    if (Array.isArray(backup.dividendEvents)) {
      for (const ev of backup.dividendEvents) {
        this.saveDividendEvent(ev);
      }
    }
    if (Array.isArray(backup.portfolio)) {
      this.db.prepare('DELETE FROM portfolio_holdings').run();
      for (const p of backup.portfolio) {
        this.savePortfolioHolding(p);
      }
    }
    this.logSync({
      sourceName: 'بازیابی پشتیبان (Restore)',
      status: 'SUCCESS',
      message: `پشتیبان با ${backup.companies.length} شرکت بازیابی شد`,
      recordsAffected: backup.companies.length,
    });
  }
}

let _instance: FundevoDatabase | null = null;
let _resolvedDbPath: string | null = null;

export function initDatabase(dbPath?: string): FundevoDatabase {
  const target =
    dbPath || process.env.FUNDEVO_DB_PATH || path.resolve(process.cwd(), 'data', 'fundevo.db');
  if (_instance && _resolvedDbPath === target) {
    return _instance;
  }
  if (_instance) {
    try {
      _instance.db.close();
    } catch {
      // ignore close error
    }
  }
  _resolvedDbPath = target;
  _instance = new FundevoDatabase(target);
  return _instance;
}

export function getDb(): FundevoDatabase {
  if (!_instance) {
    return initDatabase();
  }
  return _instance;
}

export const db: FundevoDatabase = new Proxy({} as FundevoDatabase, {
  get(_target, prop) {
    const inst = getDb();
    const value = Reflect.get(inst, prop, inst);
    return typeof value === 'function' ? value.bind(inst) : value;
  },
});
