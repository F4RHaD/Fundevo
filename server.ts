import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { db } from './server/db';
import { syncExchangeRateAdapters, syncMarketDataAdapters } from './server/adapters/marketAdapters';
import { analyzeCompany } from './src/domain/analyzer';
import { computeMarketStatus, toJalali } from './src/domain/jalali';
import { computeAggregateMarketPE } from './src/domain/ratios';
import { computeDollarizedMarketCap, formatNumber } from './src/domain/currency';
import type {
  CompanyEntity,
  DividendCalendarEvent,
  ExchangeRateRecord,
  MarketHoliday,
  PortfolioHolding,
  UserSettings,
} from './src/domain/types';
import type { SavedScreenerFilter } from './server/db';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

function buildBootstrapPayload() {
  const settings = db.getSettings();
  const holidays = db.getHolidays();
  const marketHistory = db.getMarketHistory();
  const exchangeRates = db.getExchangeRates();
  const companies = db.getCompanies();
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

  const baseFxRial = latestCenterRemittance?.rateValueRial ?? 645_000;

  const analyzedCompanies = companies.map((company) =>
    analyzeCompany({
      company,
      baseFxRateRial: company.fxTypePreference === 'FREE_MARKET_USD'
        ? latestFreeUsd?.rateValueRial ?? baseFxRial
        : baseFxRial,
      settings: {
        liquidityThresholds: settings.liquidityThresholds,
        quadrantThresholds: settings.quadrantThresholds,
      },
    })
  );

  // Aggregate market metrics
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

  const totalMarketCapRial = latestMkt
    ? latestMkt.bourseCapRial + latestMkt.farabourseCapRial
    : samplePE.totalMarketCapRial;

  const freeUsdRate = latestFreeUsd?.rateValueRial ?? null;
  const centerUsdRate = latestCenterRemittance?.rateValueRial ?? null;

  // FX alerts (stale / divergence)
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
    if (gapPct > 45 || gapPct < 0) {
      fxAlerts.push(`شکاف غیرعادی میان نرخ آزاد و حواله مرکز مبادله (${gapPct.toFixed(1)}٪) مشاهده می‌شود`);
    }
  }

  const marketStatus = computeMarketStatus(new Date(), settings.marketSchedule, holidays);

  return {
    settings,
    holidays,
    marketStatus,
    marketOverview: {
      bourseCapRial: latestMkt?.bourseCapRial ?? Math.round(totalMarketCapRial * 0.79),
      farabourseCapRial: latestMkt?.farabourseCapRial ?? Math.round(totalMarketCapRial * 0.21),
      totalMarketCapRial,
      dollarizedFreeUsd: computeDollarizedMarketCap(totalMarketCapRial, freeUsdRate),
      dollarizedCenterUsd: computeDollarizedMarketCap(totalMarketCapRial, centerUsdRate),
      dailyTradingValueRial: latestMkt?.dailyValueRial ?? 129_500_000_000_000,
      avg30dTradingValueRial: 112_800_000_000_000,
      listedCompaniesCount: 684,
      activeSymbolsCount: 639,
      aggregatePE: latestMkt?.marketPE ?? samplePE.aggregatePE,
      exLossPE: latestMkt?.exLossPE ?? samplePE.exLossPE,
      historical5yAvgPE: 7.45,
      historical10yAvgPE: 8.15,
      forwardMarketPE: 5.4,
      marketPriceToSales: 1.42,
      marketCapToGdpPct: 41.8,
      sampleUniversePE: samplePE,
      tedpix: latestMkt?.tedpix ?? 3_340_000,
      tedpixDailyChangePct: 1.18,
      equalWeightedIndex: latestMkt?.equalWeighted ?? 992_000,
      equalWeightedDailyChangePct: 0.74,
      retailTradingValueRial: 98_400_000_000_000,
      retailNetMoneyFlowRial: latestMkt?.retailNetFlowRial ?? 4_120_000_000_000,
      positiveSymbolsCount: 412,
      negativeSymbolsCount: 227,
      buyQueuesCount: 64,
      sellQueuesCount: 31,
      buyQueuesValueRial: 14_200_000_000_000,
      sellQueuesValueRial: 6_800_000_000_000,
      aboveMa50Pct: 62.4,
      aboveMa200Pct: 54.8,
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
    assetSeries,
    dividendEvents,
    watchlist,
    portfolio,
    screenerFilters,
    syncLogs,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'fundevo-backend' });
  });

  app.get('/api/bootstrap', (_req, res) => {
    try {
      res.json(buildBootstrapPayload());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطای داخلی سرور' });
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
      res.json({ ok: true, syncResult, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در همگام‌سازی نرخ ارز' });
    }
  });

  app.post('/api/market/sync', async (_req, res) => {
    try {
      const syncResult = await syncMarketDataAdapters();
      res.json({ ok: true, syncResult, data: buildBootstrapPayload() });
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

  app.post('/api/watchlist/toggle', (req, res) => {
    try {
      const { companyId } = req.body as { companyId: string };
      if (!companyId) {
        res.status(400).json({ error: 'شناسه شرکت الزامی است' });
        return;
      }
      db.toggleWatchlist(companyId);
      res.json({ ok: true, data: buildBootstrapPayload() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در فهرست پیگیری' });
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

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const candidateDist = process.env.FUNDEVO_DIST_DIR || path.resolve(__dirname, 'dist');
    const distDir = fs.existsSync(candidateDist)
      ? candidateDist
      : path.resolve(__dirname, '..', 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const idx = path.join(distDir, 'index.html');
      if (fs.existsSync(idx)) {
        res.sendFile(idx);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  const host = process.env.FUNDEVO_LOCAL_ONLY === '1' ? '127.0.0.1' : '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`Fundevo server listening on http://${host}:${PORT}`);
  });
}

startServer();
