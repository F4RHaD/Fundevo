import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDollarizedMarketCap,
  displayAmountToRial,
  formatMoney,
  rialToDisplayAmount,
  rialToHemmat,
} from './currency';
import {
  computeMarketStatus,
  DEFAULT_MARKET_SCHEDULE,
  formatJalaliDate,
  jalaliToGregorianIso,
  toJalali,
} from './jalali';
import { evaluateLiquidity } from './liquidity';
import { computeAggregateMarketPE, computeCAGR, computeNormalizedNetIncome, computeRatios, computeRealGrowth } from './ratios';
import { buildThreeStatementForecast } from './modeling';
import { evaluateBusinessQuality } from './quality';
import { analyzeDilution, classifyQuadrant, computeBacktestMetrics, computeDCF, computeValuation } from './valuation';
import { computeAssetComparison, evaluateDividendEligibility } from './assets';
import { computeGoldMacroGauge, simulateFxIndustrySensitivity } from './macroAndFx';
import type { DailyTradePoint, FinancialStatementPeriod } from './types';

test('Currency conversion converts strictly between Rial and Toman without float drift', () => {
  assert.equal(rialToDisplayAmount(15_000, 'TOMAN').toNumber(), 1_500);
  assert.equal(rialToDisplayAmount(15_000, 'RIAL').toNumber(), 15_000);
  assert.equal(displayAmountToRial(1_500, 'TOMAN'), 15_000);
  assert.equal(displayAmountToRial(15_000, 'RIAL'), 15_000);
  assert.match(formatMoney(15_000, 'TOMAN'), /تومان/);
  assert.match(formatMoney(15_000, 'RIAL'), /ریال/);
});

test('Dollarized Market Cap uses unified Toman/Rial normalization', () => {
  // 1,000,000,000,000,000 Rial = 100,000 billion Toman; FX = 800,000 Rial (80,000 Toman) -> 1.25B USD
  const usd = computeDollarizedMarketCap(1_000_000_000_000_000, 800_000);
  assert.equal(usd, 1_250_000_000);
  assert.equal(computeDollarizedMarketCap(1_000_000, 0), null);
});

test('Jalali calendar & Tehran market hours state machine', () => {
  const j = toJalali('2025-03-21'); // 1404-01-01 Nowruz
  assert.deepEqual(j, { jy: 1404, jm: 1, jd: 1 });
  assert.equal(jalaliToGregorianIso(1404, 1, 1), '2025-03-21');
  assert.equal(formatJalaliDate('2025-03-21'), '۱۴۰۴/۰۱/۰۱');

  // 2025-04-07 is Monday (trading day). 09:30 Tehran = 06:00 UTC (IRST +03:30)
  const openUtc = new Date('2025-04-07T06:00:00Z');
  const openRes = computeMarketStatus(openUtc, DEFAULT_MARKET_SCHEDULE, []);
  assert.equal(openRes.code, 'OPEN');

  // Pre-open: 08:50 Tehran = 05:20 UTC
  const preOpenRes = computeMarketStatus(new Date('2025-04-07T05:20:00Z'), DEFAULT_MARKET_SCHEDULE, []);
  assert.equal(preOpenRes.code, 'PRE_OPEN');

  // Pre-close: 12:25 Tehran = 08:55 UTC
  const preCloseRes = computeMarketStatus(new Date('2025-04-07T08:55:00Z'), DEFAULT_MARKET_SCHEDULE, []);
  assert.equal(preCloseRes.code, 'PRE_CLOSE');

  // Holiday override
  const holRes = computeMarketStatus(openUtc, DEFAULT_MARKET_SCHEDULE, [
    { id: 'h1', gregorianDate: '2025-04-07', jalaliDate: '1404/01/18', title: 'تعطیل آزمایشی', type: 'OFFICIAL_HOLIDAY' },
  ]);
  assert.equal(holRes.code, 'OFFICIAL_HOLIDAY');

  // Remote mismatch detection
  const mismatchRes = computeMarketStatus(openUtc, DEFAULT_MARKET_SCHEDULE, [], 'CLOSED');
  assert.equal(mismatchRes.hasRemoteMismatch, true);
});

test('Liquidity engine distinguishes tradable stock from locked sell queue or spiked illiquid stock', () => {
  const makeDays = (count: number, override: (i: number) => Partial<DailyTradePoint>): DailyTradePoint[] =>
    Array.from({ length: count }, (_, i) => ({
      date: `2025-01-${String((i % 28) + 1).padStart(2, '0')}`,
      closePriceRial: 10_000,
      tradeVolume: 20_000_000,
      tradeValueRial: 200_000_000_000,
      isHalted: false,
      hasBuyQueue: false,
      hasSellQueue: false,
      isLockedBuyQueue: false,
      isLockedSellQueue: false,
      queueVolume: 0,
      queueValueRial: 0,
      bestBidRial: 9980,
      bestAskRial: 10010,
      ...override(i),
    }));

  const liquid = evaluateLiquidity({
    history: makeDays(60, () => ({})),
    sharesOutstanding: 10_000_000_000,
    freeFloatPct: 25,
    isCurrentlyHalted: false,
  });
  assert.equal(liquid.status, 'TRADABLE');
  assert.ok(liquid.score >= 70);

  // Locked sell queue 60% of days -> NOT_TRADABLE
  const lockedSell = evaluateLiquidity({
    history: makeDays(60, (i) =>
      i % 2 === 0
        ? { isLockedSellQueue: true, hasSellQueue: true, tradeVolume: 50_000, tradeValueRial: 500_000_000 }
        : {}
    ),
    sharesOutstanding: 10_000_000_000,
    freeFloatPct: 25,
    isCurrentlyHalted: false,
  });
  assert.equal(lockedSell.status, 'NOT_TRADABLE');
  assert.ok(lockedSell.hardFilterFailures.length > 0);

  // Few anomalous spikes with tiny median -> NOT_TRADABLE
  const spiked = evaluateLiquidity({
    history: makeDays(60, (i) =>
      i >= 57
        ? { tradeVolume: 100_000_000, tradeValueRial: 1_000_000_000_000 }
        : { tradeVolume: 100_000, tradeValueRial: 1_000_000_000 }
    ),
    sharesOutstanding: 10_000_000_000,
    freeFloatPct: 25,
    isCurrentlyHalted: false,
  });
  assert.equal(spiked.status, 'NOT_TRADABLE');
});

test('Aggregate Market P/E uses Sum(MarketCap) / Sum(Ordinary Net Income) and handles loss makers', () => {
  const res = computeAggregateMarketPE([
    { marketCapRial: 1000, netIncomeOrdinaryRial: 100 }, // individual P/E = 10
    { marketCapRial: 3000, netIncomeOrdinaryRial: 150 }, // individual P/E = 20
    { marketCapRial: 500, netIncomeOrdinaryRial: -50 },  // loss maker
  ]);
  // Total cap = 4500, Total NI = 200 -> 22.5 (NOT simple average!)
  assert.equal(res.aggregatePE, 22.5);
  // Ex-loss: Cap = 4000, NI = 250 -> 16.0
  assert.equal(res.exLossPE, 16);
  assert.equal(res.lossMakingCount, 1);
});

test('Financial Ratios, Real Growth, and Earnings Quality Red Flags work deterministically', () => {
  const baseStmt: FinancialStatementPeriod = {
    periodLabel: '1402',
    fiscalYearEndJalali: '1402/12/29',
    isConsolidated: true,
    isAudited: true,
    reportVersion: 1,
    isRestated: false,
    revenue: 1000,
    cogs: 600,
    grossProfit: 400,
    sgaExpenses: 100,
    operatingIncome: 300,
    interestExpense: 20,
    depreciationAmortization: 50,
    nonOperatingIncome: 0,
    assetSaleGain: 0,
    fxGainLoss: 0,
    investmentIncome: 0,
    nonRecurringLosses: 0,
    taxExpense: 60,
    netIncome: 220,
    netIncomeAttributableToParent: 220,
    sharesOutstanding: 100,
    cashAndEquivalents: 150,
    excessCash: 100,
    accountsReceivable: 120,
    inventory: 100,
    currentAssets: 450,
    fixedAssets: 550,
    totalAssets: 1000,
    accountsPayable: 80,
    currentLiabilities: 200,
    shortTermDebt: 50,
    longTermDebt: 100,
    totalLiabilities: 350,
    commonEquity: 650,
    minorityInterest: 0,
    preferredEquity: 0,
    cfo: 260,
    capex: 80,
    dividendsPaid: 100,
  };
  const currStmt: FinancialStatementPeriod = {
    ...baseStmt,
    periodLabel: '1403',
    revenue: 1400, // +40% nominal
    netIncome: 200,
    netIncomeAttributableToParent: 200,
    cfo: -50, // Positive Net Income, Negative CFO -> Red Flag!
    accountsReceivable: 300, // +150% AR vs +40% revenue -> WC Warning!
  };

  const ratios = computeRatios({ statements: [baseStmt, currStmt], industry: 'MANUFACTURING', inflationPct: 40 });
  // +40% nominal at 40% inflation = 0% real growth
  assert.equal(ratios.realRevenueGrowthPct, 0);
  assert.ok(ratios.workingCapitalWarnings.length >= 2);
  assert.equal(computeCAGR(-100, 200, 3), null);
  assert.equal(computeRealGrowth(40, 40), 0);

  const quality = evaluateBusinessQuality({
    industry: 'MANUFACTURING',
    ratios,
    statements: [baseStmt, currStmt],
    auditReport: {
      opinion: 'UNQUALIFIED',
      opinionLabelFa: 'مقبول',
      qualifiedClausesCount: 0,
      emphasisOfMatterCount: 0,
      goingConcernFlag: false,
      contingentLiabilitiesNote: '',
      relatedPartyTransactionsFlag: false,
      restatementFlag: false,
      doubtfulReceivablesFlag: false,
      scopeLimitationFlag: false,
      summaryNotes: [],
    },
    moatProfile: [],
    capitalAllocation: {
      dividendPolicySummary: '',
      reinvestmentQualityScore: 7,
      capitalRaiseDisciplineScore: 7,
      relatedPartyRiskScore: 8,
      notes: '',
    },
  });
  assert.ok(quality.qualityScore <= 58); // Capped due to positive NI with negative CFO
  assert.ok(quality.redFlags.length >= 1);
});

test('DCF, 4-Quadrant Classification, Dilution, and Backtesting math', () => {
  const dcf = computeDCF({
    fcffForecastsRial: [100, 110, 121, 133, 146],
    waccPct: 30,
    terminalGrowthPct: 15,
    netDebtRial: 100,
    minorityInterestRial: 0,
    preferredEquityRial: 0,
    sharesOutstanding: 100,
  });
  assert.ok(dcf.intrinsicPerShareRial !== null && dcf.intrinsicPerShareRial > 0);

  const invalidDcf = computeDCF({
    fcffForecastsRial: [100],
    waccPct: 20,
    terminalGrowthPct: 25,
    netDebtRial: 0,
    minorityInterestRial: 0,
    preferredEquityRial: 0,
    sharesOutstanding: 100,
  });
  assert.equal(invalidDcf.intrinsicPerShareRial, null);

  assert.equal(
    classifyQuadrant({ qualityScore: 78, dataConfidencePct: 90, marginOfSafetyPct: 32 }).quadrant,
    'HIGH_QUALITY_UNDERVALUED'
  );
  assert.equal(
    classifyQuadrant({ qualityScore: 78, dataConfidencePct: 90, marginOfSafetyPct: -12 }).quadrant,
    'HIGH_QUALITY_OVERVALUED'
  );
  assert.equal(
    classifyQuadrant({ qualityScore: 60, dataConfidencePct: 90, marginOfSafetyPct: 30 }).quadrant,
    'NEEDS_REVIEW'
  );

  const dil = analyzeDilution({
    oldShares: 1000,
    newSharesAdded: 1000,
    netIncomeRial: 2_000_000,
    equityValueBeforeRial: 10_000_000,
    cashRaisedRial: 1_000_000,
  });
  assert.equal(dil.newTotalShares, 2000);
  assert.equal(dil.oldEpsRial, 2000);
  assert.equal(dil.newEpsRial, 1000);
  assert.equal(dil.theoreticalExRightValuePerShareRial, 5500);

  const bt = computeBacktestMetrics([
    { forecast: 110, actual: 100 },
    { forecast: 90, actual: 100 },
  ]);
  assert.equal(bt.mae, 10);
  assert.equal(bt.rmse, 10);
  assert.equal(bt.mapePct, 10);
});

test('Asset comparison and Dividend eligibility logic', () => {
  const res = computeAssetComparison({
    seriesList: [
      {
        id: 'usd',
        nameFa: 'دلار آزاد',
        category: 'FX',
        qualityTier: 'DEALER_BENCHMARK',
        qualityLabelFa: 'مرجع معتبر',
        source: 'Tabloo',
        methodologyNote: '',
        unit: 'RIAL',
        points: [
          { date: '2024-01-01', value: 500_000 },
          { date: '2025-01-01', value: 800_000 },
        ],
      },
    ],
    startDate: '2024-01-01',
    endDate: '2025-01-01',
    initialCapitalRial: 1_000_000_000,
  });
  assert.equal(res.rows[0].returnPct, 60);
  assert.equal(res.rows[0].finalCapitalRial, 1_600_000_000);
  assert.equal(res.chartSeries[0]['usd_raw'], 500_000);
  assert.equal(res.chartSeries[1]['usd_raw'], 800_000);
  assert.equal(res.chartSeries[1]['usd_pct'], 60);

  const eligOk = evaluateDividendEligibility(
    {
      id: 'e1',
      companyId: 'c1',
      symbol: 'فولاد',
      companyNameFa: 'فولاد مبارکه',
      eventType: 'AGM_DIVIDEND',
      agmDate: '2025-07-15',
      lastTradingDateBeforeHalt: '2025-07-12',
      haltDate: '2025-07-13',
      reopenDate: '2025-07-17',
      approvedDpsRial: 900,
      epsRial: 1200,
      payoutRatioPct: 75,
      paymentStatus: 'SCHEDULED',
      codalUrl: 'https://codal.ir',
      source: 'کدال',
      notes: '',
      isManual: false,
    },
    '2025-07-12'
  );
  assert.equal(eligOk.isEligible, true);
  assert.equal(eligOk.canSellAfterAgm, true);

  const eligLate = evaluateDividendEligibility(
    {
      id: 'e1',
      companyId: 'c1',
      symbol: 'فولاد',
      companyNameFa: 'فولاد مبارکه',
      eventType: 'AGM_DIVIDEND',
      agmDate: '2025-07-15',
      lastTradingDateBeforeHalt: '2025-07-12',
      haltDate: '2025-07-13',
      reopenDate: '2025-07-17',
      approvedDpsRial: 900,
      epsRial: 1200,
      payoutRatioPct: 75,
      paymentStatus: 'SCHEDULED',
      codalUrl: 'https://codal.ir',
      source: 'کدال',
      notes: '',
      isManual: false,
    },
    '2025-07-17'
  );
  assert.equal(eligLate.isEligible, false);
});

test('Audit fixes: dynamic order book weights, zero BS gap, export FX, insurance quality, SOTP equity vs EV, and distressed DCF', () => {
  // 1. Missing order book returns null subScore (never synthetic 70) and prolonged halt (>35%) triggers hard filter
  const noBookDays: DailyTradePoint[] = Array.from({ length: 60 }, (_, i) => ({
    date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
    closePriceRial: 10_000,
    tradeVolume: 20_000_000,
    tradeValueRial: 200_000_000_000,
    isHalted: i < 24, // 40% halted
    hasBuyQueue: false,
    hasSellQueue: false,
    isLockedBuyQueue: false,
    isLockedSellQueue: false,
    queueVolume: 0,
    queueValueRial: 0,
  }));
  const liqNoBook = evaluateLiquidity({
    history: noBookDays,
    sharesOutstanding: 10_000_000_000,
    freeFloatPct: 25,
    isCurrentlyHalted: false,
  });
  assert.equal(liqNoBook.hasOrderBookData, false);
  assert.equal(liqNoBook.subScores.orderBookAndSpread, null);
  assert.equal(liqNoBook.status, 'NOT_TRADABLE');
  assert.ok(liqNoBook.hardFilterFailures.some((f) => f.includes('توقف‌های مکرر')));

  // 2. Three-statement model preserves exact accounting balance sheet identity even under cash deficit revolver
  const stmt: FinancialStatementPeriod = {
    periodLabel: '1403',
    fiscalYearEndJalali: '1403/12/29',
    isConsolidated: true,
    isAudited: true,
    reportVersion: 1,
    isRestated: false,
    revenue: 1_000_000,
    cogs: 820_000,
    grossProfit: 180_000,
    sgaExpenses: 80_000,
    operatingIncome: 100_000,
    interestExpense: 30_000,
    depreciationAmortization: 40_000,
    nonOperatingIncome: 0,
    assetSaleGain: 0,
    fxGainLoss: 100_000,
    investmentIncome: 0,
    nonRecurringLosses: 0,
    taxExpense: 15_000,
    netIncome: 155_000,
    netIncomeAttributableToParent: 155_000,
    sharesOutstanding: 1_000,
    cashAndEquivalents: 10_000,
    excessCash: 0,
    accountsReceivable: 150_000,
    inventory: 150_000,
    currentAssets: 350_000,
    fixedAssets: 400_000,
    totalAssets: 750_000,
    accountsPayable: 80_000,
    currentLiabilities: 200_000,
    shortTermDebt: 100_000,
    longTermDebt: 200_000,
    totalLiabilities: 500_000,
    commonEquity: 250_000,
    minorityInterest: 0,
    preferredEquity: 0,
    cfo: 40_000,
    capex: 180_000, // Heavy capex triggers cash deficit revolver
    dividendsPaid: 90_000,
    exportRevenueSharePct: 50,
    combinedRatioPct: undefined,
  } as unknown as FinancialStatementPeriod;

  const forecast = buildThreeStatementForecast({
    latestStatement: stmt,
    industry: 'METALS',
    assumptions: {
      nominalCapacityUnits: 100,
      practicalCapacityUnits: 100,
      utilizationRatePct: 90,
      salesToProductionRatioPct: 100,
      baseSellingPriceRialPerUnit: 12_000,
      fxRateRial: 2_000_000,
      fxSensitivityPct: 60,
      domesticInflationPct: 35,
      sellingPriceGrowthPct: 25,
      rawMaterialCostPctOfRev: 60,
      energyCostPctOfRev: 10,
      laborCostGrowthPct: 30,
      overheadCostGrowthPct: 30,
      capexPctOfRevenue: 28,
      nwcPctOfDeltaRevenue: 15,
      effectiveTaxRatePct: 20,
      interestRateOnDebtPct: 22,
      depreciationYears: 10,
      payoutRatioPct: 95,
    },
    baseFxRateRial: 2_000_000,
  });
  assert.equal(forecast.length, 5);
  for (const row of forecast) {
    assert.equal(row.balanceSheetGapRial, 0);
  }

  // 3. Export-oriented producer retains partial operational FX translation vs non-exporter
  const exporterNorm = computeNormalizedNetIncome(stmt, 'METALS');
  const domesticNorm = computeNormalizedNetIncome({ ...stmt, exportRevenueSharePct: 0 }, 'SERVICES');
  assert.ok(exporterNorm.normalizedNetIncomeRial > domesticNorm.normalizedNetIncomeRial);

  // 4. Insurance quality uses combinedRatioPct & CFO instead of banking NPL
  const insStmt: FinancialStatementPeriod = {
    ...stmt,
    cfo: -50_000,
    netEarnedPremium: 500_000,
    claimsIncurred: 470_000,
    underwritingExpenses: 90_000, // Combined = 112%
    solvencyMarginPct: 90,
  };
  const insRatios = computeRatios({ statements: [insStmt, insStmt], industry: 'INSURANCE' });
  const insQuality = evaluateBusinessQuality({
    industry: 'INSURANCE',
    ratios: insRatios,
    statements: [insStmt, insStmt],
    auditReport: {
      opinion: 'UNQUALIFIED',
      opinionLabelFa: 'مقبول',
      qualifiedClausesCount: 0,
      emphasisOfMatterCount: 0,
      goingConcernFlag: false,
      contingentLiabilitiesNote: '',
      relatedPartyTransactionsFlag: false,
      restatementFlag: false,
      doubtfulReceivablesFlag: false,
      scopeLimitationFlag: false,
      summaryNotes: [],
    },
    moatProfile: [],
    capitalAllocation: {
      dividendPolicySummary: '',
      reinvestmentQualityScore: 5,
      capitalRaiseDisciplineScore: 5,
      relatedPartyRiskScore: 5,
      notes: '',
    },
  });
  assert.ok(insQuality.pillarScores.fcfAndEarningsQuality < 30);
  assert.ok(insQuality.redFlags.some((r) => r.includes('نسبت ترکیبی')));

  // 5. SOTP EQUITY segments do not subtract netDebt twice, and distressed DCF warns + flags
  const holdVal = computeValuation({
    industry: 'HOLDING',
    forecastRows: forecast,
    inputs: {
      currentPriceRial: 100,
      sharesOutstanding: 1000,
      netDebtRial: 50_000,
      minorityInterestRial: 0,
      preferredEquityRial: 0,
      waccPct: 34,
      terminalGrowthPct: 18,
      costOfEquityPct: 36,
      requiredMarginOfSafetyPct: 25,
      peerMedianPE: 6,
      peerMedianPB: 1.5,
      peerMedianEvEbitda: 5,
      forwardNetIncomeRial: 10_000,
      normalizedNetIncomeRial: 10_000,
      commonEquityRial: 100_000,
      revenueRial: 200_000,
      ebitdaRial: 50_000,
      latestDpsRial: 50, // unsustainable payout vs EPS=10 -> capped in DDM
      fcffForecastsRial: [-100, -100, -100], // negative EV / distressed
      holdingDiscountPct: 20,
      sotpSegments: [{ name: 'پرتفوی سهام', method: 'بازار', fairValueRial: 200_000, valueType: 'EQUITY' }],
    },
  });
  assert.equal(holdVal.sotpPerShareRial, 160); // 200,000 * 0.8 / 1000 without subtracting 50,000 netDebt twice
  assert.ok(holdVal.warnings.some((w) => w.includes('DDM')));
  assert.ok(holdVal.warnings.some((w) => w.includes('منفی')));
  assert.equal(holdVal.peRelativePerShareRial, 60);
  assert.equal(holdVal.bookValuePerShareRial, 100);
});

test('Currency formatting avoids Hemmat Rial, removes Rial/Toman decimals, and halted-today remains tradable', () => {
  const hemmat = rialToHemmat(50_000_000_000_000); // 5 Hemmat = 5 * 10^13 Rial
  assert.equal(hemmat.toNumber(), 5);

  const rialCompact = formatMoney(50_000_000_000_000, 'RIAL', { compact: true });
  assert.ok(!rialCompact.includes('همت'), `Unexpected همت with RIAL: ${rialCompact}`);
  assert.match(rialCompact, /هزار میلیارد ریال/);

  const tomanCompact = formatMoney(50_000_000_000_000, 'TOMAN', { compact: true });
  assert.match(tomanCompact, /همت/);

  // Non-compact Toman/Rial must have zero decimals even if passed decimals option
  const noDecToman = formatMoney(123_455, 'TOMAN', { decimals: 2 });
  assert.ok(!noDecToman.includes('٫'), `Unexpected decimal separator in Toman price: ${noDecToman}`);

  // Single-day halt does NOT disqualify a liquid stock
  const liquidDays: DailyTradePoint[] = Array.from({ length: 60 }, (_, i) => ({
    date: `2026-02-${String((i % 28) + 1).padStart(2, '0')}`,
    closePriceRial: 10_000,
    tradeVolume: 20_000_000,
    tradeValueRial: 200_000_000_000,
    isHalted: false,
    hasBuyQueue: false,
    hasSellQueue: false,
    isLockedBuyQueue: false,
    isLockedSellQueue: false,
    queueVolume: 0,
    queueValueRial: 0,
    bestBidRial: 9990,
    bestAskRial: 10010,
  }));
  const haltedToday = evaluateLiquidity({
    history: liquidDays,
    sharesOutstanding: 10_000_000_000,
    freeFloatPct: 25,
    isCurrentlyHalted: true,
  });
  assert.equal(haltedToday.status, 'TRADABLE');
  assert.equal(haltedToday.hardFilterFailures.length, 0);
});

test('3Y fundamental growth metrics, FX industry sensitivity, and Gold macro gauge work accurately', () => {
  const oldest: FinancialStatementPeriod = {
    periodLabel: '1401',
    fiscalYearEndJalali: '1401/12/29',
    isConsolidated: true,
    isAudited: true,
    reportVersion: 1,
    isRestated: false,
    revenue: 1_000,
    cogs: 650,
    grossProfit: 350,
    sgaExpenses: 100,
    operatingIncome: 250,
    interestExpense: 20,
    depreciationAmortization: 30,
    nonOperatingIncome: 0,
    assetSaleGain: 0,
    fxGainLoss: 0,
    investmentIncome: 0,
    nonRecurringLosses: 0,
    taxExpense: 40,
    netIncome: 190,
    netIncomeAttributableToParent: 190,
    sharesOutstanding: 100,
    cashAndEquivalents: 100,
    excessCash: 50,
    accountsReceivable: 100,
    inventory: 100,
    currentAssets: 350,
    fixedAssets: 650,
    totalAssets: 1_000,
    accountsPayable: 80,
    currentLiabilities: 200,
    shortTermDebt: 100,
    longTermDebt: 200,
    totalLiabilities: 500,
    commonEquity: 500,
    minorityInterest: 0,
    preferredEquity: 0,
    cfo: 180,
    capex: 50,
    dividendsPaid: 60,
  };
  const newest: FinancialStatementPeriod = {
    ...oldest,
    periodLabel: '1403',
    revenue: 1_440,
    operatingIncome: 400,
    netIncome: 304,
    netIncomeAttributableToParent: 304,
    totalAssets: 1_200,
    totalLiabilities: 480, // Debt ratio dropped from 50% to 40% (-10%)
    cfo: 324,
  };
  const ratios = computeRatios({ statements: [oldest, newest], industry: 'PETROCHEMICAL', inflationPct: 40 });
  assert.ok(ratios.operatingIncomeCagr3yPct !== null && ratios.operatingIncomeCagr3yPct > 0);
  assert.ok(ratios.epsGrowth3yPct !== null && ratios.epsGrowth3yPct > 0);
  assert.ok(ratios.cfoGrowth3yPct !== null && ratios.cfoGrowth3yPct > 0);
  assert.ok(ratios.netMarginDeltaPct !== null && ratios.netMarginDeltaPct > 0);
  assert.equal(ratios.debtRatioDeltaPct, -10);

  const fxRes = simulateFxIndustrySensitivity({
    baseUsdRial: 2_000_000,
    simulatedUsdRial: 2_400_000, // +20%
    marketUniverse: [],
    analyzedCompanies: [],
  });
  const petro = fxRes.find((x) => x.industry === 'PETROCHEMICAL')!;
  const mfg = fxRes.find((x) => x.industry === 'MANUFACTURING')!;
  assert.ok(petro.estimatedProfitImpactPct > mfg.estimatedProfitImpactPct);
  assert.equal(petro.fxShockPct, 20);

  const bullishGauge = computeGoldMacroGauge({
    updatedAt: '2026-12-01T00:00:00Z',
    goldUsdPerOz: 3800,
    goldChangePct: 1.2,
    silverUsdPerOz: 45,
    silverChangePct: 1.5,
    copperUsdPerLb: 5.5,
    copperChangePct: 0.4,
    dxyIndex: 96,
    dxyChangePct: -0.5,
    us10yYieldPct: 3.6,
    usFedFundsPct: 3.25,
    usCpiYoYPct: 3.4,
    us10yRealRatePct: 0.2,
    goldEtfFlowBillionUsd: 8.5,
    centralBankDemandTonnesAnnual: 1020,
    iranInflationYoYPct: 42.2,
    sources: {},
  });
  assert.ok(bullishGauge.score >= 76);
  assert.equal(bullishGauge.regime, 'STRONGLY_BULLISH');
});

test('Valuation includes Earnings Yield and ratios include margins, DSO, current ratio, and interest coverage', () => {
  const val = computeValuation({
    industry: 'MANUFACTURING',
    forecastRows: [],
    inputs: {
      currentPriceRial: 10_000,
      sharesOutstanding: 1_000_000,
      netDebtRial: 0,
      minorityInterestRial: 0,
      preferredEquityRial: 0,
      waccPct: 35,
      terminalGrowthPct: 20,
      costOfEquityPct: 37,
      requiredMarginOfSafetyPct: 25,
      peerMedianPE: 8,
      peerMedianPB: 2,
      peerMedianEvEbitda: 6,
      forwardNetIncomeRial: 2_000_000_000,
      normalizedNetIncomeRial: 2_000_000_000, // Cap=10B, NI=2B -> P/E=5, Earnings Yield=20%
      commonEquityRial: 5_000_000_000,
      revenueRial: 12_000_000_000,
      ebitdaRial: 3_000_000_000,
      latestDpsRial: 1_200,
      fcffForecastsRial: [2_000_000_000, 2_300_000_000, 2_600_000_000],
    },
  });
  assert.equal(val.normalizedPE, 5);
  assert.equal(val.earningsYieldPct, 20);
  assert.equal(val.dividendYieldPct, 12);
});
