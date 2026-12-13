import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DASHBOARD_WIDGETS,
  WIDGET_CATALOG,
  filterMarketHistoryByRange,
  isDataStale,
  isSecondaryBoardSymbol,
  moveDashboardWidget,
  normalizeFaText,
  reconcileCompanyWithMarketTick,
  reorderDashboardWidgets,
  resolveDashboardWidgets,
  toggleDashboardWidget,
  updateDashboardWidgetSettings,
  updateDashboardWidgetSpan,
} from './widgets';
import { computeValuation } from './valuation';
import type { FinancialStatementPeriod } from './types';

function makeStatement(overrides: Partial<FinancialStatementPeriod> = {}): FinancialStatementPeriod {
  return {
    periodLabel: '1403',
    fiscalYearEndJalali: '1403/12/29',
    isConsolidated: true,
    isAudited: true,
    reportVersion: 1,
    isRestated: false,
    revenue: 2_500_000_000_000_000,
    cogs: 1_400_000_000_000_000,
    grossProfit: 1_100_000_000_000_000,
    sgaExpenses: 120_000_000_000_000,
    operatingIncome: 980_000_000_000_000,
    interestExpense: 30_000_000_000_000,
    depreciationAmortization: 80_000_000_000_000,
    nonOperatingIncome: 15_000_000_000_000,
    assetSaleGain: 0,
    fxGainLoss: 20_000_000_000_000,
    investmentIncome: 0,
    nonRecurringLosses: 0,
    taxExpense: 185_000_000_000_000,
    netIncome: 800_000_000_000_000,
    netIncomeAttributableToParent: 800_000_000_000_000,
    sharesOutstanding: 600_000_000_000,
    cashAndEquivalents: 200_000_000_000_000,
    excessCash: 100_000_000_000_000,
    accountsReceivable: 150_000_000_000_000,
    inventory: 240_000_000_000_000,
    currentAssets: 700_000_000_000_000,
    fixedAssets: 900_000_000_000_000,
    totalAssets: 1_600_000_000_000_000,
    accountsPayable: 120_000_000_000_000,
    currentLiabilities: 320_000_000_000_000,
    shortTermDebt: 80_000_000_000_000,
    longTermDebt: 140_000_000_000_000,
    totalLiabilities: 520_000_000_000_000,
    commonEquity: 1_080_000_000_000_000,
    minorityInterest: 0,
    preferredEquity: 0,
    cfo: 740_000_000_000_000,
    capex: 160_000_000_000_000,
    dividendsPaid: 350_000_000_000_000,
    ...overrides,
  };
}

test('isSecondaryBoardSymbol accurately detects TSETMC trailing numeric wholesale/block tickers', () => {
  assert.equal(isSecondaryBoardSymbol('فملی۳'), true);
  assert.equal(isSecondaryBoardSymbol('فملی۲'), true);
  assert.equal(isSecondaryBoardSymbol('وبملت2'), true);
  assert.equal(isSecondaryBoardSymbol('شکام4'), true);
  assert.equal(isSecondaryBoardSymbol('فملی'), false);
  assert.equal(isSecondaryBoardSymbol('فولاد'), false);
  assert.equal(isSecondaryBoardSymbol('ذوب'), false);
  assert.equal(isSecondaryBoardSymbol('آسام'), false);
  assert.equal(isSecondaryBoardSymbol(''), false);
});

test('normalizeFaText standardizes Arabic yeh/kaf and ZWNJ for reliable search', () => {
  assert.equal(normalizeFaText('فملي\u200cك'), 'فملی ک');
  assert.equal(normalizeFaText('شركت ملی مس'), 'شرکت ملی مس');
});

test('reconcileCompanyWithMarketTick aligns post-capital-increase shares and live TTM EPS on فملی without ~35x P/E distortion', () => {
  const fameliMock: {
    currentPriceRial: number;
    dailyChangePct: number;
    sharesOutstanding: number;
    isHalted: boolean;
    liveTtmEpsRial?: number | null;
    liveTsetmcPE?: number | null;
    epsUpdatedAt?: string | null;
    provenance: { observedAt: string; retrievedAt: string; dataStatus: string; isDemoSeed?: boolean };
    modelAssumptions: { baseSellingPriceRialPerUnit: number };
    statements: FinancialStatementPeriod[];
  } = {
    currentPriceRial: 29_000,
    dailyChangePct: 1.5,
    sharesOutstanding: 600_000_000_000,
    isHalted: false,
    provenance: {
      observedAt: '2025-03-01T09:00:00Z',
      retrievedAt: '2025-03-01T09:00:00Z',
      dataStatus: 'PARTIAL',
      isDemoSeed: true,
    },
    modelAssumptions: {
      baseSellingPriceRialPerUnit: 5_000_000_000,
    },
    statements: [makeStatement()],
  };

  // Post-capital-increase TSETMC tick: 1.44T shares, close 29,000, TTM EPS 2,083 -> P/E ~13.92
  const reconciled = reconcileCompanyWithMarketTick(fameliMock, {
    closePriceRial: 29_000,
    dailyChangePct: 2.1,
    sharesOutstanding: 1_440_000_000_000,
    eps: 2_083,
    pe: 13.92,
    queueStatus: 'NONE',
    updatedAt: '2026-04-01T09:00:00Z',
  });

  assert.equal(reconciled.sharesOutstanding, 1_440_000_000_000);
  assert.equal(reconciled.liveTtmEpsRial, 2_083);
  assert.equal(reconciled.liveTsetmcPE, 13.92);

  const lastStmt = reconciled.statements[reconciled.statements.length - 1];
  assert.equal(lastStmt.periodLabel, '1404 (TTM)');
  assert.equal(lastStmt.sharesOutstanding, 1_440_000_000_000);

  const val = computeValuation({
    industry: 'METALS',
    forecastRows: [],
    inputs: {
      currentPriceRial: reconciled.currentPriceRial,
      sharesOutstanding: reconciled.sharesOutstanding,
      netDebtRial: 20_000_000_000_000,
      minorityInterestRial: 0,
      preferredEquityRial: 0,
      waccPct: 30,
      terminalGrowthPct: 18,
      costOfEquityPct: 34,
      requiredMarginOfSafetyPct: 25,
      peerMedianPE: 11,
      peerMedianPB: 3,
      peerMedianEvEbitda: 7,
      forwardNetIncomeRial: lastStmt.netIncomeAttributableToParent,
      normalizedNetIncomeRial: lastStmt.netIncomeAttributableToParent,
      commonEquityRial: lastStmt.commonEquity,
      revenueRial: lastStmt.revenue,
      ebitdaRial: lastStmt.operatingIncome + lastStmt.depreciationAmortization,
      latestDpsRial: 500,
      fcffForecastsRial: [100_000_000_000_000],
      liveTtmEpsRial: reconciled.liveTtmEpsRial,
      liveTsetmcPE: reconciled.liveTsetmcPE,
    },
  });

  assert.equal(val.trailingPE, 13.92);
  assert.ok(val.trailingPE !== null && val.trailingPE < 15);
});

test('Widget catalog & dashboard grid operations work deterministically', () => {
  assert.equal(WIDGET_CATALOG.length, 22);
  const defaults = resolveDashboardWidgets(undefined);
  assert.equal(defaults.length, DEFAULT_DASHBOARD_WIDGETS.length);

  // Pin a sub-page widget
  const added = toggleDashboardWidget(defaults, 'screener-quadrants');
  assert.equal(added.added, true);
  assert.equal(added.widgets.length, defaults.length + 1);
  assert.ok(added.widgets.some((w) => w.id === 'screener-quadrants'));

  // Move UP
  const movedUp = moveDashboardWidget(added.widgets, 'screener-quadrants', 'UP');
  assert.equal(movedUp[movedUp.length - 2].id, 'screener-quadrants');

  // Reorder by drag/drop target
  const reordered = reorderDashboardWidgets(added.widgets, 'screener-quadrants', 'dash-market-cap');
  assert.equal(reordered[0].id, 'screener-quadrants');
  assert.equal(reordered[0].order, 0);

  // Span update
  const resized = updateDashboardWidgetSpan(reordered, 'screener-quadrants', 1);
  assert.equal(resized.find((w) => w.id === 'screener-quadrants')?.span, 1);

  // Settings patch
  const withSettings = updateDashboardWidgetSettings(resized, 'dash-market-history', { timeRange: '1W' });
  assert.equal(withSettings.find((w) => w.id === 'dash-market-history')?.settings?.timeRange, '1W');

  // Unpin removes it
  const removed = toggleDashboardWidget(withSettings, 'screener-quadrants');
  assert.equal(removed.added, false);
  assert.ok(!removed.widgets.some((w) => w.id === 'screener-quadrants'));
});

test('filterMarketHistoryByRange properly filters 1W, 1M, and 1Y windows', () => {
  const sample = [
    { date: '2024-03-01', v: 1 },
    { date: '2025-12-01', v: 2 },
    { date: '2026-03-01', v: 3 },
    { date: '2026-03-14', v: 4 },
    { date: '2026-03-18', v: 5 },
    { date: '2026-03-20', v: 6 },
  ];

  const w1 = filterMarketHistoryByRange(sample, '1W');
  assert.deepEqual(
    w1.map((x) => x.date),
    ['2026-03-14', '2026-03-18', '2026-03-20']
  );

  const m1 = filterMarketHistoryByRange(sample, '1M');
  assert.deepEqual(
    m1.map((x) => x.date),
    ['2026-03-01', '2026-03-14', '2026-03-18', '2026-03-20']
  );

  const y1 = filterMarketHistoryByRange(sample, '1Y');
  assert.equal(y1.length, 5);
});

test('isDataStale flags missing or outdated timestamps against staleDataWarningHours', () => {
  const now = Date.parse('2026-04-01T12:00:00Z');
  assert.equal(isDataStale(null, 24, now), true);
  assert.equal(isDataStale('2026-04-01T00:00:00Z', 24, now), false); // 12h old
  assert.equal(isDataStale('2026-03-30T10:00:00Z', 24, now), true); // 50h old
});
