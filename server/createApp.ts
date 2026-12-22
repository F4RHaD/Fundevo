import express from 'express';
import zlib from 'node:zlib';
import { db } from './db';
import tsetmcDailyValueRaw from './tsetmcDailyValue.json';
import {
  provisionCompaniesFromUniverseBulk,
  provisionCompanyFromUniverse,
  syncAssetBenchmarks,
  syncCodalAdapter,
  syncExchangeRateAdapters,
  syncGoldMacroAdapters,
  syncMarketDataAdapters,
  syncMarketUniverseFromTsetmc,
  syncTsetmcHistoricalIndices,
  syncTsetmcLiveOverviewAndClientType,
} from './adapters/marketAdapters';
import { testProxyConnectivity } from './adapters/httpClient';
import { analyzeCompany } from '../src/domain/analyzer';
import { computeMarketStatus, toJalali } from '../src/domain/jalali';
import { computeAggregateMarketPE } from '../src/domain/ratios';
import { computeDollarizedMarketCap, formatNumber } from '../src/domain/currency';
import {
  DEFAULT_TRADING_VALUE_CATEGORIES,
  sumDayCategories,
  type TradingValueHistoryDataset,
} from '../src/domain/tradingValueCategories';
import { isSecondaryBoardSymbol } from '../src/domain/widgets';
import type {
  CompanyEntity,
  DividendCalendarEvent,
  ExchangeRateRecord,
  MarketHoliday,
  PortfolioHolding,
  ProxyConfig,
  UserSettings,
} from '../src/domain/types';
import type { SavedScreenerFilter } from './db';

const TRADING_VALUE_DATASET = tsetmcDailyValueRaw as unknown as TradingValueHistoryDataset;
const TRADING_VALUE_JSON_STR = JSON.stringify(TRADING_VALUE_DATASET);
const TRADING_VALUE_JSON_BUF = Buffer.from(TRADING_VALUE_JSON_STR, 'utf8');
const TRADING_VALUE_GZIP_BUF = zlib.gzipSync(TRADING_VALUE_JSON_BUF);
const TRADING_VALUE_DATES_SORTED = Object.keys(TRADING_VALUE_DATASET.records).sort();
const TRADING_VALUE_LATEST_DATE =
  TRADING_VALUE_DATES_SORTED[TRADING_VALUE_DATES_SORTED.length - 1] ?? '';
const TRADING_VALUE_LATEST_DEFAULT_SUM = TRADING_VALUE_LATEST_DATE
  ? sumDayCategories(
      TRADING_VALUE_DATASET.records[TRADING_VALUE_LATEST_DATE],
      DEFAULT_TRADING_VALUE_CATEGORIES
    )
  : { valueRial: 0, volume: 0, hasAny: false };

function computeDefaultAvg30dFromDataset(anchorDate: string): number | null {
  if (!anchorDate) return null;
  const anchorMs = new Date(`${anchorDate.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(anchorMs)) return null;
  const cutoffIso = new Date(anchorMs - 30 * 86_400_000).toISOString().slice(0, 10);
  let total = 0;
  let count = 0;
  for (const dt of TRADING_VALUE_DATES_SORTED) {
    if (dt < cutoffIso) continue;
    const sum = sumDayCategories(
      TRADING_VALUE_DATASET.records[dt],
      DEFAULT_TRADING_VALUE_CATEGORIES
    );
    if (sum.hasAny) {
      total += sum.valueRial;
      count += 1;
    }
  }
  return count > 0 ? Math.round(total / count) : null;
}

const DEFAULT_DATASET_AVG_30D_RIAL = computeDefaultAvg30dFromDataset(TRADING_VALUE_LATEST_DATE);

export function buildBootstrapPayload() {
  const settings = db.getSettings();
  const holidays = db.getHolidays();
  const marketHistory = db.getMarketHistory();
  const exchangeRates = db.getExchangeRates();
  const companies = db.getCompanies();
  const marketUniverse = db.getMarketUniverse().filter((u) => !isSecondaryBoardSymbol(u.symbol));
  const assetSeries = db.getAssetSeries();
  const dividendEvents = db.getDividendEvents();
  const watchlist = db.getWatchlist();
  const portfolio = db.getPortfolio();
  const screenerFilters = db.getScreenerFilters();
  const syncLogs = db.getSyncLogs();

  const latestFreeUsd = exchangeRates.find((r) => r.rateType === 'FREE_MARKET_USD') ?? null;
  const latestCenterRemittance =
    exchangeRates.find((r) => r.rateType === 'CENTER_REMITTANCE_USD') ?? null;
  const latestCenterCash = exchangeRates.find((r) => r.rateType === 'CENTER_CASH_USD') ?? null;

  const baseFxRial = latestCenterRemittance?.rateValueRial ?? 1_995_239;

  const analyzedCompanies = companies.map((company) =>
    analyzeCompany({
      company,
      baseFxRateRial: company.fxTypePreference === 'FREE_MARKET_USD'
        ? latestFreeUsd?.rateValueRial ?? baseFxRial
        : baseFxRial,
      settings: {
        liquidityThresholds: settings.liquidityThresholds,
        quadrantThresholds: settings.quadrantThresholds,
        annualInflationRatePct: settings.annualInflationRatePct,
      },
    })
  );

  const liveMkt = db.getLiveMarketSnapshot();
  const goldMacro = db.getGoldMacroSnapshot();
  const latestMkt = marketHistory[marketHistory.length - 1];
  const samplePE = computeAggregateMarketPE(
    companies.map((c) => {
      const latestStmt = c.statements[c.statements.length - 1];
      return {
        marketCapRial: c.currentPriceRial * c.sharesOutstanding,
        netIncomeOrdinaryRial: latestStmt.netIncomeAttributableToParent,
        isHalted: c.isHalted,
      };
    })
  );

  // Live Cap-Weighted P/E fallback computed directly across MarketUniverse EPS rows if liveMkt wasn't yet cached
  let uniCapForPE = 0;
  let uniNiForPE = 0;
  let uniProfCapForPE = 0;
  let uniProfNiForPE = 0;
  if (marketUniverse.length > 50) {
    for (const s of marketUniverse) {
      if (s.eps !== null && s.sharesOutstanding > 0 && s.marketCapRial > 0) {
        const netInc = s.eps * s.sharesOutstanding;
        uniCapForPE += s.marketCapRial;
        uniNiForPE += netInc;
        if (netInc > 0) {
          uniProfCapForPE += s.marketCapRial;
          uniProfNiForPE += netInc;
        }
      }
    }
  }
  const universeCapPE = uniNiForPE > 0 ? Number((uniCapForPE / uniNiForPE).toFixed(2)) : null;
  const universeExLossPE = uniProfNiForPE > 0 ? Number((uniProfCapForPE / uniProfNiForPE).toFixed(2)) : null;

  const bourseCapRial =
    liveMkt?.bourseCapRial && liveMkt.bourseCapRial > 0
      ? liveMkt.bourseCapRial
      : latestMkt?.bourseCapRial ?? Math.round((samplePE.totalMarketCapRial || 0) * 0.79);
  const farabourseCapRial =
    liveMkt?.farabourseCapRial && liveMkt.farabourseCapRial > 0
      ? liveMkt.farabourseCapRial
      : latestMkt?.farabourseCapRial ?? Math.round((samplePE.totalMarketCapRial || 0) * 0.21);
  const totalMarketCapRial = bourseCapRial + farabourseCapRial;

  const freeUsdRate = latestFreeUsd?.rateValueRial ?? null;
  const centerUsdRate = latestCenterRemittance?.rateValueRial ?? null;

  const nowMs = Date.now();
  const staleThresholdMs = settings.staleDataWarningHours * 3600 * 1000;
  const fxAlerts: string[] = [];
  if (!latestFreeUsd) {
    fxAlerts.push('نرخ دلار آزاد در پایگاه داده ثبت نشده است');
  } else if (nowMs - new Date(latestFreeUsd.observedAt).getTime() > staleThresholdMs) {
    fxAlerts.push('نرخ دلار آزاد قدیمی‌تر از آستانه تنظیم‌شده است؛ توصیه می‌شود نرخ را به‌روزرسانی یا دستی ثبت کنید');
  }
  if (!latestCenterRemittance) {
    fxAlerts.push('نرخ حواله مرکز مبادله ثبت نشده است');
  } else if (nowMs - new Date(latestCenterRemittance.observedAt).getTime() > staleThresholdMs) {
    fxAlerts.push('نرخ مرکز مبادله قدیمی‌تر از آستانه تنظیم‌شده است');
  }
  if (latestFreeUsd && latestCenterRemittance) {
    const gapPct =
      ((latestFreeUsd.rateValueRial - latestCenterRemittance.rateValueRial) /
        latestCenterRemittance.rateValueRial) *
      100;
    if (gapPct > 58 || gapPct < 0) {
      fxAlerts.push(`شکاف غیرعادی میان نرخ آزاد و حواله مرکز مبادله (${gapPct.toFixed(1)}٪) مشاهده می‌شود`);
    }
  }

  const marketStatus = computeMarketStatus(new Date(), settings.marketSchedule, holidays);
  const latestTedpixSeries = assetSeries.find((s) => s.id === 'tedpix');
  const latestEwSeries = assetSeries.find((s) => s.id === 'equal_weighted');
  const currentTedpix =
    (liveMkt?.tedpix && liveMkt.tedpix > 100_000 ? liveMkt.tedpix : null) ??
    latestTedpixSeries?.points[latestTedpixSeries.points.length - 1]?.value ??
    latestMkt?.tedpix ??
    9_824_015;
  const currentEqualWeighted =
    (liveMkt?.equalWeightedIndex && liveMkt.equalWeightedIndex > 100_000 ? liveMkt.equalWeightedIndex : null) ??
    latestEwSeries?.points[latestEwSeries.points.length - 1]?.value ??
    latestMkt?.equalWeighted ??
    2_932_998;

  const latestAuthenticFlowRow = [...marketHistory]
    .reverse()
    .find(
      (h: {
        date: string;
        dailyValueRial?: number | null;
        dailyValueSource?: string;
      }) =>
        h.dailyValueSource !== 'NONE' &&
        h.dailyValueRial !== null &&
        h.dailyValueRial !== undefined &&
        h.dailyValueRial > 0
    );

  const dailyTradingValueRial: number | null =
    (liveMkt?.dailyTradingValueRial && liveMkt.dailyTradingValueRial > 0
      ? liveMkt.dailyTradingValueRial
      : null) ??
    (marketUniverse.length > 50
      ? marketUniverse.reduce((s, x) => s + (x.dailyValueRial || 0), 0) || null
      : null) ??
    (TRADING_VALUE_LATEST_DEFAULT_SUM.hasAny
      ? TRADING_VALUE_LATEST_DEFAULT_SUM.valueRial
      : null) ??
    latestAuthenticFlowRow?.dailyValueRial ??
    null;

  const recent30Cutoff = (() => {
    const lastDt = marketHistory[marketHistory.length - 1]?.date || TRADING_VALUE_LATEST_DATE;
    const ms = lastDt ? new Date(`${lastDt.slice(0, 10)}T12:00:00Z`).getTime() : Date.now();
    return new Date(ms - 30 * 86_400_000).toISOString().slice(0, 10);
  })();
  const valid30dMap = new Map<string, number>();
  for (const dt of TRADING_VALUE_DATES_SORTED) {
    if (dt < recent30Cutoff) continue;
    const s = sumDayCategories(TRADING_VALUE_DATASET.records[dt], DEFAULT_TRADING_VALUE_CATEGORIES);
    if (s.hasAny) valid30dMap.set(dt, s.valueRial);
  }
  for (const h of marketHistory as Array<{
    date: string;
    dailyValueRial?: number | null;
    dailyValueSource?: string;
  }>) {
    if (
      h.date >= recent30Cutoff &&
      h.date > TRADING_VALUE_LATEST_DATE &&
      h.dailyValueSource === 'TSETMC' &&
      h.dailyValueRial !== null &&
      h.dailyValueRial !== undefined &&
      h.dailyValueRial > 0
    ) {
      valid30dMap.set(h.date, h.dailyValueRial);
    }
  }
  const avg30dTradingValueRial: number | null =
    valid30dMap.size > 0
      ? Math.round(
          Array.from(valid30dMap.values()).reduce((sum, val) => sum + val, 0) / valid30dMap.size
        )
      : DEFAULT_DATASET_AVG_30D_RIAL;

  const retailBuyValueRial = liveMkt?.retailBuyValueRial ?? 0;
  const retailSellValueRial = liveMkt?.retailSellValueRial ?? 0;
  const retailTradingValueRial =
    retailBuyValueRial > 0 || retailSellValueRial > 0
      ? Math.round((retailBuyValueRial + retailSellValueRial) / 2)
      : Math.round((dailyTradingValueRial ?? 0) * 0.72);
  const retailNetMoneyFlowRial =
    liveMkt?.retailNetMoneyFlowRial ?? latestAuthenticFlowRow?.retailNetFlowRial ?? 0;

  return {
    settings,
    holidays,
    marketStatus,
    marketOverview: {
      bourseCapRial,
      farabourseCapRial,
      totalMarketCapRial,
      dollarizedFreeUsd: computeDollarizedMarketCap(totalMarketCapRial, freeUsdRate),
      dollarizedCenterUsd: computeDollarizedMarketCap(totalMarketCapRial, centerUsdRate),
      dailyTradingValueRial,
      avg30dTradingValueRial,
      listedCompaniesCount: marketUniverse.length > 50 ? marketUniverse.length : 773,
      activeSymbolsCount:
        marketUniverse.length > 50
          ? marketUniverse.filter((s) => s.queueStatus !== 'HALTED').length
          : 639,
      aggregatePE: liveMkt?.capWeightedPE ?? universeCapPE ?? latestMkt?.marketPE ?? samplePE.aggregatePE,
      exLossPE: liveMkt?.exLossCapWeightedPE ?? universeExLossPE ?? latestMkt?.exLossPE ?? samplePE.exLossPE,
      historical5yAvgPE: 7.45,
      historical10yAvgPE: 8.15,
      forwardMarketPE: 5.4,
      marketPriceToSales: 1.42,
      marketCapToGdpPct: 41.8,
      sampleUniversePE: samplePE,
      tedpix: currentTedpix,
      tedpixDailyChangePct: liveMkt?.tedpixDailyChangePct ?? 1.18,
      equalWeightedIndex: currentEqualWeighted,
      equalWeightedDailyChangePct: liveMkt?.equalWeightedDailyChangePct ?? 0.74,
      retailTradingValueRial,
      retailBuyValueRial,
      retailSellValueRial,
      retailNetMoneyFlowRial,
      retailBuyPerCapitaRial: liveMkt?.retailBuyPerCapitaRial ?? null,
      retailSellPerCapitaRial: liveMkt?.retailSellPerCapitaRial ?? null,
      buyerToSellerPowerRatio: liveMkt?.buyerToSellerPowerRatio ?? null,
      positiveSymbolsCount:
        marketUniverse.length > 50
          ? marketUniverse.filter((s) => s.dailyChangePct > 0).length
          : 412,
      negativeSymbolsCount:
        marketUniverse.length > 50
          ? marketUniverse.filter((s) => s.dailyChangePct < 0).length
          : 227,
      buyQueuesCount:
        marketUniverse.length > 50
          ? marketUniverse.filter((s) => s.queueStatus === 'BUY_QUEUE').length
          : liveMkt?.buyQueuesCount ?? 64,
      sellQueuesCount:
        marketUniverse.length > 50
          ? marketUniverse.filter((s) => s.queueStatus === 'SELL_QUEUE').length
          : liveMkt?.sellQueuesCount ?? 31,
      buyQueuesValueRial: liveMkt?.buyQueuesValueRial ?? 14_200_000_000_000,
      sellQueuesValueRial: liveMkt?.sellQueuesValueRial ?? 6_800_000_000_000,
      aboveMa50Pct: 62.4,
      aboveMa200Pct: 54.8,
      peSourceNote: liveMkt?.peSourceNote,
      lastLiveSyncAt: liveMkt?.updatedAt ?? null,
    },
    marketHistory,
    exchangeRates,
    latestRates: {
      freeUsd: latestFreeUsd,
      centerRemittanceUsd: latestCenterRemittance,
      centerCashUsd: latestCenterCash,
    },
    fxAlerts,
    analyzedCompanies,
    marketUniverse,
    assetSeries,
    dividendEvents,
    watchlist,
    portfolio,
    screenerFilters,
    syncLogs,
    goldMacro,
    sourceStatuses: db.getSourceStatuses(),
    codalAnnouncements: db.getCodalAnnouncements(),
  };
}

let lastAutoSyncAttemptAt = 0;
let activeAutoSyncPromise: Promise<void> | null = null;

export function triggerBackgroundAutoSyncIfStale(force = false) {
  if (process.env.DISABLE_STARTUP_AUTO_SYNC === '1') return;
  const settings = db.getSettings();
  const intervalMinutes = settings.autoSyncIntervalMinutes ?? 5;
  if (!force && intervalMinutes <= 0) return;

  const cooldownMs = Math.max(1, intervalMinutes) * 60_000;
  const now = Date.now();
  if (activeAutoSyncPromise) return;
  if (!force && now - lastAutoSyncAttemptAt < cooldownMs) return;

  const liveMkt = db.getLiveMarketSnapshot();
  const marketHistory = db.getMarketHistory();
  const latestHistDate = marketHistory[marketHistory.length - 1]?.date ?? '';
  const todayIso = new Date().toISOString().slice(0, 10);
  const histBehind = !latestHistDate || latestHistDate < todayIso;
  const isStale =
    force ||
    histBehind ||
    !liveMkt ||
    !liveMkt.updatedAt ||
    now - new Date(liveMkt.updatedAt).getTime() > cooldownMs;

  if (!isStale) return;

  lastAutoSyncAttemptAt = now;
  activeAutoSyncPromise = (async () => {
    try {
      const [fxRes, uni] = await Promise.all([
        syncExchangeRateAdapters(),
        syncMarketUniverseFromTsetmc(),
      ]);
      void fxRes;
      await Promise.allSettled([
        syncTsetmcLiveOverviewAndClientType({
          buyQueuesValueRial: uni.buyQueuesValueRial,
          sellQueuesValueRial: uni.sellQueuesValueRial,
        }),
        syncCodalAdapter(),
        syncGoldMacroAdapters(),
        syncAssetBenchmarks(),
        syncTsetmcHistoricalIndices(),
      ]);
    } catch {
      // Errors are persisted honestly in source_health & data_sync_logs
    } finally {
      activeAutoSyncPromise = null;
    }
  })();
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Trigger non-blocking background live refresh after startup and check every minute
  setTimeout(() => triggerBackgroundAutoSyncIfStale(false), 1200);
  const pollTimer = setInterval(() => triggerBackgroundAutoSyncIfStale(false), 60_000);
  pollTimer.unref?.();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'fundevo-backend' });
  });

  app.get('/api/bootstrap', (_req, res) => {
    try {
      triggerBackgroundAutoSyncIfStale(false);
      res.json(buildBootstrapPayload());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطای داخلی سرور' });
    }
  });

  app.get('/api/market/trading-value-history', (req, res) => {
    try {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('Vary', 'Accept-Encoding');
      const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
      if (acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.send(TRADING_VALUE_GZIP_BUF);
      } else {
        res.send(TRADING_VALUE_JSON_BUF);
      }
    } catch (err) {
      res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'خطا در خواندن تاریخچه ارزش معاملات' });
    }
  });

  app.post('/api/proxy/test', async (req, res) => {
    try {
      const cfg = req.body as ProxyConfig;
      const result = await testProxyConnectivity(cfg || { mode: 'OFF', url: '' });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        ok: false,
        resolvedProxyUrl: null,
        tsetmcOk: false,
        codalOk: false,
        latencyMs: 0,
        message: err instanceof Error ? err.message : 'خطا در تست پراکسی',
      });
    }
  });

  app.post('/api/settings', (req, res) => {
    try {
      const next = req.body as UserSettings;
      if (!next || !next.currencyUnit || !next.marketSchedule) {
        res.status(400).json({ error: 'ساختار تنظیمات نامعتبر است' });
        return;
      }
      db.saveSettings(next);
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات' });
    }
  });

  app.post('/api/holidays', (req, res) => {
    try {
      const { gregorianDate, title, type } = req.body as {
        gregorianDate: string;
        title: string;
        type: 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT';
      };
      if (!gregorianDate || !title) {
        res.status(400).json({ error: 'تاریخ و عنوان تعطیلی الزامی است' });
        return;
      }
      const j = toJalali(gregorianDate);
      const hol: MarketHoliday = {
        id: `hol-${Date.now()}`,
        gregorianDate,
        jalaliDate: `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`,
        title,
        type: type || 'OFFICIAL_HOLIDAY',
      };
      db.addHoliday(hol);
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ثبت تعطیلی' });
    }
  });

  app.post('/api/fx/manual', (req, res) => {
    try {
      const { rateType, rateValueRial, observedAt, source, notes } = req.body as {
        rateType: ExchangeRateRecord['rateType'];
        rateValueRial: number;
        observedAt?: string;
        source?: string;
        notes?: string;
      };
      if (!rateType || !Number.isFinite(rateValueRial) || rateValueRial <= 0) {
        res.status(400).json({ error: 'مقدار نرخ ارز باید بزرگ‌تر از صفر باشد' });
        return;
      }
      const rec: ExchangeRateRecord = {
        id: `fx-manual-${Date.now()}`,
        currency: 'USD',
        rateType,
        rateValueRial: Math.round(rateValueRial),
        unit: 'RIAL',
        source: source?.trim() || 'ورود دستی کاربر',
        observedAt: observedAt || new Date().toISOString(),
        retrievedAt: new Date().toISOString(),
        isManual: true,
        isVerified: true,
        dataStatus: 'MANUAL',
        notes: notes?.trim() || 'ثبت دستی نرخ ارز توسط تحلیلگر',
      };
      db.insertExchangeRate(rec);
      db.logSync({
        sourceName: 'ورود دستی نرخ ارز',
        status: 'SUCCESS',
        message: `نرخ ${rateType} برابر ${formatNumber(Math.round(rateValueRial / 10), 0)} تومان ثبت شد`,
        recordsAffected: 1,
      });
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ثبت نرخ ارز' });
    }
  });

  app.post('/api/fx/sync', async (_req, res) => {
    try {
      const syncResult = await syncExchangeRateAdapters();
      await Promise.allSettled([syncAssetBenchmarks(), syncTsetmcHistoricalIndices()]);
      res.json({ ok: true, syncResult, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در همگام‌سازی نرخ ارز' });
    }
  });

  app.post('/api/market/sync', async (_req, res) => {
    try {
      const fxResult = await syncExchangeRateAdapters();
      const syncResult = await syncMarketDataAdapters();
      res.json({ ok: true, syncResult: { ...syncResult, fxAdded: fxResult.addedRates.length }, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در همگام‌سازی بازار' });
    }
  });

  app.post('/api/companies/:id/model', (req, res) => {
    try {
      const existing = db.getCompanyById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'شرکت یافت نشد' });
        return;
      }
      const updated = req.body as Partial<CompanyEntity> & { snapshotSummary?: string };
      const merged: CompanyEntity = {
        ...existing,
        modelAssumptions: updated.modelAssumptions ?? existing.modelAssumptions,
        scenarios: updated.scenarios ?? existing.scenarios,
        valuationParams: updated.valuationParams ?? existing.valuationParams,
        moatProfile: updated.moatProfile ?? existing.moatProfile,
        capitalAllocation: updated.capitalAllocation ?? existing.capitalAllocation,
      };
      db.saveCompany(merged, updated.snapshotSummary || 'به‌روزرسانی مفروضات مدل و ارزش‌گذاری');
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ذخیره مدل' });
    }
  });

  app.get('/api/companies/:id/snapshots', (req, res) => {
    try {
      res.json({ snapshots: db.getModelSnapshots(req.params.id) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در دریافت تاریخچه مدل' });
    }
  });

  app.post('/api/calendar/events', (req, res) => {
    try {
      const ev = req.body as DividendCalendarEvent;
      if (!ev || !ev.symbol || !ev.agmDate || !ev.lastTradingDateBeforeHalt) {
        res.status(400).json({ error: 'اطلاعات رویداد مجمع ناقص است' });
        return;
      }
      const payload: DividendCalendarEvent = {
        ...ev,
        id: ev.id || `div-manual-${Date.now()}`,
        companyId: ev.companyId || ev.symbol,
        eventType: 'AGM_DIVIDEND',
        isManual: true,
        source: ev.source || 'ثبت دستی کاربر',
      };
      db.saveDividendEvent(payload);
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ثبت رویداد تقویم' });
    }
  });

  app.post('/api/universe/sync', async (_req, res) => {
    try {
      const result = await syncMarketUniverseFromTsetmc();
      await syncTsetmcLiveOverviewAndClientType({
        buyQueuesValueRial: result.buyQueuesValueRial,
        sellQueuesValueRial: result.sellQueuesValueRial,
      });
      res.json({ ok: true, result, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در همگام‌سازی لیست بورس' });
    }
  });

  app.post('/api/gold-macro/sync', async (_req, res) => {
    try {
      const goldMacro = await syncGoldMacroAdapters();
      res.json({ ok: true, goldMacro, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در به‌روزرسانی طلا و اقتصاد کلان' });
    }
  });

  app.post('/api/gold-macro/manual', (req, res) => {
    try {
      const {
        goldEtfFlowBillionUsd,
        centralBankDemandTonnesAnnual,
        iranInflationYoYPct,
        iranInflationPointToPointPct,
        iranInflationMonthlyPct,
        syncSettingsInflation,
      } = req.body as {
        goldEtfFlowBillionUsd?: number;
        centralBankDemandTonnesAnnual?: number;
        iranInflationYoYPct?: number;
        iranInflationPointToPointPct?: number;
        iranInflationMonthlyPct?: number;
        syncSettingsInflation?: boolean;
      };
      const prev = db.getGoldMacroSnapshot();
      const next = {
        ...prev,
        updatedAt: new Date().toISOString(),
        goldEtfFlowBillionUsd:
          typeof goldEtfFlowBillionUsd === 'number' && Number.isFinite(goldEtfFlowBillionUsd)
            ? goldEtfFlowBillionUsd
            : prev.goldEtfFlowBillionUsd,
        centralBankDemandTonnesAnnual:
          typeof centralBankDemandTonnesAnnual === 'number' &&
          Number.isFinite(centralBankDemandTonnesAnnual) &&
          centralBankDemandTonnesAnnual >= 0
            ? centralBankDemandTonnesAnnual
            : prev.centralBankDemandTonnesAnnual,
        iranInflationYoYPct:
          typeof iranInflationYoYPct === 'number' && Number.isFinite(iranInflationYoYPct) && iranInflationYoYPct >= 0
            ? Number(iranInflationYoYPct.toFixed(1))
            : prev.iranInflationYoYPct,
        iranInflationPointToPointPct:
          typeof iranInflationPointToPointPct === 'number' &&
          Number.isFinite(iranInflationPointToPointPct) &&
          iranInflationPointToPointPct >= 0
            ? Number(iranInflationPointToPointPct.toFixed(1))
            : prev.iranInflationPointToPointPct,
        iranInflationMonthlyPct:
          typeof iranInflationMonthlyPct === 'number' &&
          Number.isFinite(iranInflationMonthlyPct) &&
          iranInflationMonthlyPct >= 0
            ? Number(iranInflationMonthlyPct.toFixed(1))
            : prev.iranInflationMonthlyPct,
        sources: {
          ...prev.sources,
          iranCpi:
            typeof iranInflationYoYPct === 'number'
              ? 'مرکز آمار ایران (کل کشور - تنظیم تاییدشده)'
              : prev.sources.iranCpi,
        },
      };
      db.saveGoldMacroSnapshot(next);
      let updatedSettings: UserSettings | undefined;
      if (syncSettingsInflation && typeof next.iranInflationYoYPct === 'number') {
        const s = db.getSettings();
        updatedSettings = { ...s, annualInflationRatePct: next.iranInflationYoYPct };
        db.saveSettings(updatedSettings);
      }
      res.json({ ok: true, goldMacro: next, settings: updatedSettings });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ذخیره مفروضات کلان طلا و تورم' });
    }
  });

  app.post('/api/companies/open-universe', async (req, res) => {
    try {
      const { insCode } = req.body as { insCode?: string };
      if (!insCode) {
        res.status(400).json({ error: 'کد نماد (insCode) الزامی است' });
        return;
      }
      const company = await provisionCompanyFromUniverse(insCode, true);
      if (!company) {
        res.status(404).json({ error: 'نماد در فهرست بازار یافت نشد' });
        return;
      }
      res.json({ ok: true, companyId: company.id, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ایجاد پرونده تحلیل شرکت' });
    }
  });

  app.post('/api/watchlist/toggle', async (req, res) => {
    try {
      const { companyId, insCode } = req.body as { companyId?: string; insCode?: string };
      let targetId = companyId;
      let wasNewlyProvisioned = false;
      let targetCompany: CompanyEntity | null = null;

      if (insCode) {
        const cleanIns = insCode.startsWith('uni-') ? insCode.slice(4) : insCode;
        const already = db
          .getCompanies()
          .find((c) => c.tsetmcInsCode === cleanIns || c.id === `uni-${cleanIns}`);
        const comp = already ?? (await provisionCompanyFromUniverse(insCode, false));
        if (comp) {
          targetId = comp.id;
          targetCompany = comp;
          wasNewlyProvisioned = !already;
        }
      } else if (targetId) {
        const already = db.getCompanyById(targetId);
        const comp = already ?? (await provisionCompanyFromUniverse(targetId, false));
        if (comp) {
          targetId = comp.id;
          targetCompany = comp;
          wasNewlyProvisioned = !already;
        }
      }

      if (!targetId) {
        res.status(400).json({ error: 'شناسه شرکت یا کد نماد الزامی است' });
        return;
      }
      const watchlist = db.toggleWatchlist(targetId);
      let addedAnalyzedCompany = null;
      if (wasNewlyProvisioned && targetCompany) {
        const settings = db.getSettings();
        const rates = db.getExchangeRates();
        const freeUsd = rates.find((r) => r.rateType === 'FREE_MARKET_USD')?.rateValueRial;
        const centerUsd = rates.find((r) => r.rateType === 'CENTER_REMITTANCE_USD')?.rateValueRial ?? 1_995_239;
        addedAnalyzedCompany = analyzeCompany({
          company: targetCompany,
          baseFxRateRial: targetCompany.fxTypePreference === 'FREE_MARKET_USD' ? freeUsd ?? centerUsd : centerUsd,
          settings: {
            liquidityThresholds: settings.liquidityThresholds,
            quadrantThresholds: settings.quadrantThresholds,
            annualInflationRatePct: settings.annualInflationRatePct,
          },
        });
      }
      res.json({ ok: true, companyId: targetId, watchlist, addedAnalyzedCompany });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در فهرست پیگیری' });
    }
  });

  app.post('/api/watchlist/bulk', async (req, res) => {
    try {
      const { insCodes, companyIds, action } = req.body as {
        insCodes?: string[];
        companyIds?: string[];
        action: 'ADD' | 'REMOVE' | 'REPLACE';
      };
      const mode = action || 'ADD';

      if (mode === 'REPLACE' && (!insCodes || insCodes.length === 0) && (!companyIds || companyIds.length === 0)) {
        const watchlist = db.setWatchlistBulk([], 'REPLACE');
        res.json({ ok: true, count: 0, watchlist, addedAnalyzedCompanies: [] });
        return;
      }

      if (mode === 'REMOVE') {
        const targets: string[] = [...(companyIds ?? [])];
        if (Array.isArray(insCodes) && insCodes.length > 0) {
          const existing = db.getCompanies();
          const byIns = new Map<string, string>();
          for (const c of existing) {
            if (c.tsetmcInsCode) byIns.set(c.tsetmcInsCode, c.id);
            if (c.id.startsWith('uni-')) byIns.set(c.id.slice(4), c.id);
          }
          for (const ins of insCodes) {
            const cleanIns = ins.startsWith('uni-') ? ins.slice(4) : ins;
            targets.push(byIns.get(cleanIns) ?? `uni-${cleanIns}`);
          }
        }
        const watchlist = db.setWatchlistBulk(targets, 'REMOVE');
        res.json({ ok: true, count: targets.length, watchlist, addedAnalyzedCompanies: [] });
        return;
      }

      const bulk = provisionCompaniesFromUniverseBulk(insCodes ?? []);
      const targets = Array.from(new Set([...(companyIds ?? []), ...bulk.targetIds]));
      const watchlist = db.setWatchlistBulk(targets, mode);

      let addedAnalyzedCompanies: ReturnType<typeof analyzeCompany>[] = [];
      if (bulk.newlyProvisioned.length > 0) {
        const settings = db.getSettings();
        const rates = db.getExchangeRates();
        const freeUsd = rates.find((r) => r.rateType === 'FREE_MARKET_USD')?.rateValueRial;
        const centerUsd = rates.find((r) => r.rateType === 'CENTER_REMITTANCE_USD')?.rateValueRial ?? 1_995_239;
        addedAnalyzedCompanies = bulk.newlyProvisioned.map((comp) =>
          analyzeCompany({
            company: comp,
            baseFxRateRial: comp.fxTypePreference === 'FREE_MARKET_USD' ? freeUsd ?? centerUsd : centerUsd,
            settings: {
              liquidityThresholds: settings.liquidityThresholds,
              quadrantThresholds: settings.quadrantThresholds,
              annualInflationRatePct: settings.annualInflationRatePct,
            },
          })
        );
      }

      res.json({ ok: true, count: targets.length, watchlist, addedAnalyzedCompanies });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در به‌روزرسانی گروهی واچ‌لیست' });
    }
  });

  app.post('/api/portfolio', (req, res) => {
    try {
      const holding = req.body as PortfolioHolding;
      if (!holding || !holding.companyId || !holding.shares || holding.shares <= 0 || holding.avgBuyPriceRial <= 0) {
        res.status(400).json({ error: 'تعداد سهام و قیمت خرید باید معتبر و مثبت باشند' });
        return;
      }
      db.savePortfolioHolding({
        ...holding,
        id: holding.id || `port-${Date.now()}`,
      });
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ثبت پرتفوی' });
    }
  });

  app.delete('/api/portfolio/:id', (req, res) => {
    try {
      db.deletePortfolioHolding(req.params.id);
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در حذف دارایی' });
    }
  });

  app.post('/api/screener/filters', (req, res) => {
    try {
      const filter = req.body as SavedScreenerFilter;
      if (!filter || !filter.name?.trim()) {
        res.status(400).json({ error: 'نام فیلتر الزامی است' });
        return;
      }
      db.saveScreenerFilter({
        ...filter,
        id: filter.id || `flt-${Date.now()}`,
        createdAt: new Date().toISOString(),
      });
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ذخیره فیلتر' });
    }
  });

  app.get('/api/backup/export', (_req, res) => {
    try {
      const backup = db.exportFullBackup();
      res.setHeader('Content-Disposition', 'attachment; filename="fundevo-backup.json"');
      res.json(backup);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در پشتیبان‌گیری' });
    }
  });

  app.post('/api/backup/restore', (req, res) => {
    try {
      db.restoreBackup(req.body);
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در بازیابی پشتیبان' });
    }
  });

  return app;
}
