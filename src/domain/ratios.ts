import Decimal from 'decimal.js';
import type { FinancialRatiosResult, FinancialStatementPeriod, IndustryType } from './types';

function safeDiv(num: number, den: number): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  return new Decimal(num).div(den).toNumber();
}

export function computeCAGR(beginningValue: number, endingValue: number, years: number): number | null {
  if (years <= 0 || beginningValue <= 0 || endingValue <= 0) {
    return null; // Mechanical CAGR invalid when beginning or ending value <= 0
  }
  const ratio = new Decimal(endingValue).div(beginningValue).toNumber();
  return (Math.pow(ratio, 1 / years) - 1) * 100;
}

export function computeRealGrowth(nominalGrowthPct: number | null, inflationPct: number): number | null {
  if (nominalGrowthPct === null || !Number.isFinite(inflationPct) || inflationPct <= -100) {
    return null;
  }
  const nom = new Decimal(nominalGrowthPct).div(100).plus(1);
  const inf = new Decimal(inflationPct).div(100).plus(1);
  return nom.div(inf).minus(1).times(100).toNumber();
}

export function computeNormalizedNetIncome(
  stmt: FinancialStatementPeriod,
  industry?: IndustryType
): {
  normalizedNetIncomeRial: number;
  nonRecurringAdjustmentRial: number;
} {
  // Normalized Net Income = Reported Net Income - Non-recurring Gains + Non-recurring Losses
  // For export-oriented non-financial producers (e.g. metals, petrochemicals, mining),
  // operational FX translation tied to export share is partly recurring; pure windfall revaluation is stripped.
  const isFinancial = industry === 'BANK' || industry === 'INSURANCE' || industry === 'HOLDING' || industry === 'INVESTMENT';
  const exportShare = stmt.exportRevenueSharePct ?? 0;
  const recurringFxShare = !isFinancial && exportShare >= 20 ? Math.min(0.6, exportShare / 100) : 0;
  const nonRecurringFxGain = Math.max(0, stmt.fxGainLoss || 0) * (1 - recurringFxShare);

  const nonRecurringGains = new Decimal(stmt.assetSaleGain || 0)
    .plus(nonRecurringFxGain)
    .plus(Math.max(0, stmt.nonOperatingIncome || 0) * 0.5);
  const nonRecurringLosses = new Decimal(stmt.nonRecurringLosses || 0).plus(
    stmt.fxGainLoss < 0 ? Math.abs(stmt.fxGainLoss) * (1 - recurringFxShare * 0.5) : 0
  );
  const adjustment = nonRecurringLosses.minus(nonRecurringGains);
  const normalized = new Decimal(stmt.netIncomeAttributableToParent || stmt.netIncome).plus(adjustment);
  return {
    normalizedNetIncomeRial: normalized.round().toNumber(),
    nonRecurringAdjustmentRial: adjustment.round().toNumber(),
  };
}

export function computeRatios(params: {
  statements: FinancialStatementPeriod[]; // oldest -> newest
  industry: IndustryType;
  waccPct?: number;
  inflationPct?: number;
  effectiveTaxRatePct?: number;
}): FinancialRatiosResult {
  const stmts = params.statements;
  const curr = stmts[stmts.length - 1];
  const prev = stmts.length >= 2 ? stmts[stmts.length - 2] : curr;
  const oldest = stmts[0];
  const yearsSpan = Math.max(1, stmts.length - 1);
  const waccPct = params.waccPct ?? 34;
  const inflationPct = params.inflationPct ?? 35;
  const fallbackTaxRate = Math.max(0, Math.min(0.35, (params.effectiveTaxRatePct ?? 22) / 100));

  const avgEquity = (curr.commonEquity + prev.commonEquity) / 2;
  const avgAssets = (curr.totalAssets + prev.totalAssets) / 2;
  const avgReceivables = (curr.accountsReceivable + prev.accountsReceivable) / 2;
  const avgInventory = (curr.inventory + prev.inventory) / 2;
  const avgPayables = (curr.accountsPayable + prev.accountsPayable) / 2;

  const totalDebtCurr = curr.shortTermDebt + curr.longTermDebt;
  const totalDebtPrev = prev.shortTermDebt + prev.longTermDebt;
  const netDebtRial = totalDebtCurr - curr.cashAndEquivalents;

  const preTaxIncome = curr.operatingIncome - curr.interestExpense + curr.nonOperatingIncome;
  const effectiveTaxRate =
    preTaxIncome > 0 && curr.taxExpense > 0
      ? Math.min(0.35, curr.taxExpense / preTaxIncome)
      : fallbackTaxRate;

  const nopatRial = new Decimal(curr.operatingIncome).times(1 - effectiveTaxRate).round().toNumber();

  const investedCapitalCurr = curr.commonEquity + totalDebtCurr - curr.excessCash;
  const investedCapitalPrev = prev.commonEquity + totalDebtPrev - prev.excessCash;
  const avgInvestedCapital = (investedCapitalCurr + investedCapitalPrev) / 2;

  const roePct =
    avgEquity > 0
      ? Number(new Decimal(curr.netIncomeAttributableToParent).div(avgEquity).times(100).toFixed(2))
      : null;
  const roaPct =
    avgAssets > 0
      ? Number(new Decimal(curr.netIncome).div(avgAssets).times(100).toFixed(2))
      : null;

  const roicPct =
    avgInvestedCapital > 0 && params.industry !== 'BANK' && params.industry !== 'INSURANCE'
      ? Number(new Decimal(nopatRial).div(avgInvestedCapital).times(100).toFixed(2))
      : null;

  const economicProfitRial =
    avgInvestedCapital > 0 && roicPct !== null
      ? new Decimal(nopatRial).minus(new Decimal(avgInvestedCapital).times(waccPct / 100)).round().toNumber()
      : null;

  const grossMarginPct =
    curr.revenue > 0 ? Number(((curr.grossProfit / curr.revenue) * 100).toFixed(2)) : null;
  const operatingMarginPct =
    curr.revenue > 0 ? Number(((curr.operatingIncome / curr.revenue) * 100).toFixed(2)) : null;
  const netMarginPct =
    curr.revenue > 0 ? Number(((curr.netIncome / curr.revenue) * 100).toFixed(2)) : null;

  const { normalizedNetIncomeRial, nonRecurringAdjustmentRial } = computeNormalizedNetIncome(
    curr,
    params.industry
  );

  const revenueCagr3yPct =
    stmts.length >= 2 ? computeCAGR(oldest.revenue, curr.revenue, yearsSpan) : null;
  const operatingIncomeCagr3yPct =
    stmts.length >= 2 ? computeCAGR(oldest.operatingIncome, curr.operatingIncome, yearsSpan) : null;
  const netIncomeCagr3yPct =
    stmts.length >= 2 ? computeCAGR(oldest.netIncomeAttributableToParent, curr.netIncomeAttributableToParent, yearsSpan) : null;

  const oldestEps =
    oldest.sharesOutstanding > 0 ? oldest.netIncomeAttributableToParent / oldest.sharesOutstanding : 0;
  const currEps =
    curr.sharesOutstanding > 0 ? curr.netIncomeAttributableToParent / curr.sharesOutstanding : 0;
  const epsGrowth3yPct =
    stmts.length >= 2 ? computeCAGR(oldestEps, currEps, yearsSpan) : null;
  const cfoGrowth3yPct =
    stmts.length >= 2 ? computeCAGR(oldest.cfo, curr.cfo, yearsSpan) : null;

  const oldestNetMargin = oldest.revenue > 0 ? (oldest.netIncome / oldest.revenue) * 100 : null;
  const netMarginDeltaPct =
    stmts.length >= 2 && netMarginPct !== null && oldestNetMargin !== null
      ? Number((netMarginPct - oldestNetMargin).toFixed(2))
      : null;

  const oldestDebtRatio = oldest.totalAssets > 0 ? (oldest.totalLiabilities / oldest.totalAssets) * 100 : null;
  const currDebtRatio = curr.totalAssets > 0 ? (curr.totalLiabilities / curr.totalAssets) * 100 : null;
  const debtRatioDeltaPct =
    stmts.length >= 2 && currDebtRatio !== null && oldestDebtRatio !== null
      ? Number((currDebtRatio - oldestDebtRatio).toFixed(2))
      : null;

  const lastYearRevGrowthPct =
    prev.revenue > 0 ? ((curr.revenue - prev.revenue) / prev.revenue) * 100 : null;
  const lastYearNiGrowthPct =
    prev.netIncomeAttributableToParent > 0
      ? ((curr.netIncomeAttributableToParent - prev.netIncomeAttributableToParent) /
          prev.netIncomeAttributableToParent) *
        100
      : null;

  const realRevenueGrowthPct = computeRealGrowth(lastYearRevGrowthPct, inflationPct);
  const realNetIncomeGrowthPct = computeRealGrowth(lastYearNiGrowthPct, inflationPct);

  // Cash Conversion = CFO / Net Income (N/A if Net Income <= 0)
  const cfoToNetIncome =
    curr.netIncome > 0 ? Number((curr.cfo / curr.netIncome).toFixed(2)) : null;

  const fcfRial = curr.cfo - curr.capex;

  const accrualRatio =
    avgAssets > 0 ? Number(((curr.netIncome - curr.cfo) / avgAssets).toFixed(4)) : null;

  const dsoDays = curr.revenue > 0 ? Number(((avgReceivables / curr.revenue) * 365).toFixed(1)) : null;
  const dioDays = curr.cogs > 0 ? Number(((avgInventory / curr.cogs) * 365).toFixed(1)) : null;
  const dpoDays = curr.cogs > 0 ? Number(((avgPayables / curr.cogs) * 365).toFixed(1)) : null;
  const cccDays =
    dsoDays !== null && dioDays !== null && dpoDays !== null
      ? Number((dsoDays + dioDays - dpoDays).toFixed(1))
      : null;

  const debtToEquity = curr.commonEquity > 0 ? Number((totalDebtCurr / curr.commonEquity).toFixed(2)) : null;
  const debtRatioPct =
    curr.totalAssets > 0 ? Number(((curr.totalLiabilities / curr.totalAssets) * 100).toFixed(1)) : null;
  const interestCoverage =
    curr.interestExpense > 0 ? Number((curr.operatingIncome / curr.interestExpense).toFixed(2)) : null;

  const isFinancial = params.industry === 'BANK' || params.industry === 'INSURANCE';
  const currentRatio =
    !isFinancial && curr.currentLiabilities > 0
      ? Number((curr.currentAssets / curr.currentLiabilities).toFixed(2))
      : null;
  const quickRatio =
    !isFinancial && curr.currentLiabilities > 0
      ? Number(((curr.currentAssets - curr.inventory) / curr.currentLiabilities).toFixed(2))
      : null;

  const deltaNwc =
    curr.currentAssets -
    curr.currentLiabilities -
    (prev.currentAssets - prev.currentLiabilities);
  const reinvestmentRatePct =
    nopatRial > 0
      ? Number((((curr.capex - curr.depreciationAmortization + deltaNwc) / nopatRial) * 100).toFixed(1))
      : null;

  const dividendPayoutRatioPct =
    curr.netIncomeAttributableToParent > 0
      ? Number(((curr.dividendsPaid / curr.netIncomeAttributableToParent) * 100).toFixed(1))
      : null;

  const retentionRatio =
    dividendPayoutRatioPct !== null ? Math.max(0, 1 - dividendPayoutRatioPct / 100) : null;
  const sustainableGrowthRatePct =
    roePct !== null && retentionRatio !== null
      ? Number((roePct * retentionRatio).toFixed(1))
      : null;

  const dividendCoverageFcf =
    curr.dividendsPaid > 0 ? Number((fcfRial / curr.dividendsPaid).toFixed(2)) : null;

  // Working capital & earnings quality warnings
  const workingCapitalWarnings: string[] = [];
  if (prev.revenue > 0 && prev.accountsReceivable > 0) {
    const revGrowth = (curr.revenue - prev.revenue) / prev.revenue;
    const arGrowth = (curr.accountsReceivable - prev.accountsReceivable) / prev.accountsReceivable;
    if (arGrowth > revGrowth + 0.15) {
      workingCapitalWarnings.push('رشد مطالبات تجاری به‌طور محسوسی سریع‌تر از رشد فروش است (احتمال افت کیفیت سود)');
    }
  }
  if (prev.revenue > 0 && prev.inventory > 0 && !isFinancial) {
    const revGrowth = (curr.revenue - prev.revenue) / prev.revenue;
    const invGrowth = (curr.inventory - prev.inventory) / prev.inventory;
    if (invGrowth > revGrowth + 0.20) {
      workingCapitalWarnings.push('افزایش موجودی کالا بدون رشد متناسب فروش مشاهده می‌شود');
    }
  }
  if (curr.netIncome > 0 && curr.cfo < 0) {
    workingCapitalWarnings.push('سود خالص مثبت اما جریان نقد عملیاتی منفی است');
  }
  if (curr.dividendsPaid > fcfRial && curr.dividendsPaid > 0) {
    workingCapitalWarnings.push('سود نقدی پرداختی بیش از جریان نقد آزاد (FCF) است');
  }

  // Industry-specific ratios (Bank & Insurance)
  let nimPct: number | null | undefined;
  let nplRatioPct: number | null | undefined;
  let coverageRatioPct: number | null | undefined;
  if (params.industry === 'BANK') {
    nimPct =
      curr.netInterestIncome !== undefined && curr.averageEarningAssets
        ? Number((safeDiv(curr.netInterestIncome, curr.averageEarningAssets)! * 100).toFixed(2))
        : null;
    nplRatioPct =
      curr.nonPerformingLoans !== undefined && curr.grossLoans
        ? Number((safeDiv(curr.nonPerformingLoans, curr.grossLoans)! * 100).toFixed(2))
        : null;
    coverageRatioPct =
      curr.loanLossProvisions !== undefined && curr.nonPerformingLoans
        ? Number((safeDiv(curr.loanLossProvisions, curr.nonPerformingLoans)! * 100).toFixed(1))
        : null;
  }

  let lossRatioPct: number | null | undefined;
  let expenseRatioPct: number | null | undefined;
  let combinedRatioPct: number | null | undefined;
  if (params.industry === 'INSURANCE') {
    lossRatioPct =
      curr.claimsIncurred !== undefined && curr.netEarnedPremium
        ? Number((safeDiv(curr.claimsIncurred, curr.netEarnedPremium)! * 100).toFixed(1))
        : null;
    expenseRatioPct =
      curr.underwritingExpenses !== undefined && curr.netEarnedPremium
        ? Number((safeDiv(curr.underwritingExpenses, curr.netEarnedPremium)! * 100).toFixed(1))
        : null;
    combinedRatioPct =
      lossRatioPct !== null && lossRatioPct !== undefined && expenseRatioPct !== null && expenseRatioPct !== undefined
        ? Number((lossRatioPct + expenseRatioPct).toFixed(1))
        : null;
  }

  return {
    roePct,
    roaPct,
    roicPct,
    nopatRial,
    investedCapitalRial: investedCapitalCurr,
    economicProfitRial,
    grossMarginPct,
    operatingMarginPct,
    netMarginPct,
    normalizedNetIncomeRial,
    nonRecurringAdjustmentRial,
    revenueCagr3yPct: revenueCagr3yPct !== null ? Number(revenueCagr3yPct.toFixed(1)) : null,
    operatingIncomeCagr3yPct:
      operatingIncomeCagr3yPct !== null ? Number(operatingIncomeCagr3yPct.toFixed(1)) : null,
    netIncomeCagr3yPct: netIncomeCagr3yPct !== null ? Number(netIncomeCagr3yPct.toFixed(1)) : null,
    epsGrowth3yPct: epsGrowth3yPct !== null ? Number(epsGrowth3yPct.toFixed(1)) : null,
    cfoGrowth3yPct: cfoGrowth3yPct !== null ? Number(cfoGrowth3yPct.toFixed(1)) : null,
    netMarginDeltaPct,
    debtRatioDeltaPct,
    realRevenueGrowthPct: realRevenueGrowthPct !== null ? Number(realRevenueGrowthPct.toFixed(1)) : null,
    realNetIncomeGrowthPct: realNetIncomeGrowthPct !== null ? Number(realNetIncomeGrowthPct.toFixed(1)) : null,
    cfoToNetIncome,
    fcfRial,
    accrualRatio,
    dsoDays,
    dioDays,
    dpoDays,
    cccDays,
    debtToEquity,
    debtRatioPct,
    netDebtRial,
    interestCoverage,
    currentRatio,
    quickRatio,
    reinvestmentRatePct,
    sustainableGrowthRatePct,
    dividendPayoutRatioPct,
    dividendCoverageFcf,
    workingCapitalWarnings,
    nimPct,
    nplRatioPct,
    coverageRatioPct,
    lossRatioPct,
    expenseRatioPct,
    combinedRatioPct,
  };
}

/**
 * Aggregate Market P/E = Sum(Market Cap) / Sum(Ordinary Net Income)
 * Never uses simple arithmetic mean of company P/E ratios!
 */
export function computeAggregateMarketPE(
  items: { marketCapRial: number; netIncomeOrdinaryRial: number; isHalted?: boolean }[]
): {
  aggregatePE: number | null;
  exLossPE: number | null;
  totalMarketCapRial: number;
  totalNetIncomeRial: number;
  profitableNetIncomeRial: number;
  profitableMarketCapRial: number;
  lossMakingCount: number;
} {
  let totalCap = new Decimal(0);
  let totalNI = new Decimal(0);
  let profCap = new Decimal(0);
  let profNI = new Decimal(0);
  let lossMakingCount = 0;

  for (const item of items) {
    if (!Number.isFinite(item.marketCapRial) || !Number.isFinite(item.netIncomeOrdinaryRial)) {
      continue;
    }
    totalCap = totalCap.plus(item.marketCapRial);
    totalNI = totalNI.plus(item.netIncomeOrdinaryRial);
    if (item.netIncomeOrdinaryRial > 0) {
      profCap = profCap.plus(item.marketCapRial);
      profNI = profNI.plus(item.netIncomeOrdinaryRial);
    } else {
      lossMakingCount++;
    }
  }

  const aggregatePE = totalNI.gt(0) ? Number(totalCap.div(totalNI).toFixed(2)) : null;
  const exLossPE = profNI.gt(0) ? Number(profCap.div(profNI).toFixed(2)) : null;

  return {
    aggregatePE,
    exLossPE,
    totalMarketCapRial: totalCap.toNumber(),
    totalNetIncomeRial: totalNI.toNumber(),
    profitableNetIncomeRial: profNI.toNumber(),
    profitableMarketCapRial: profCap.toNumber(),
    lossMakingCount,
  };
}
