import type {
  FinancialStatementPeriod,
  IndustryType,
  OperationalDriverAssumptions,
  ProjectedYearRow,
  ScenarioAssumptionOverrides,
} from './types';

/**
 * Industry-aware 5-year linked 3-statement financial model.
 * Links Income Statement -> Balance Sheet (Cash, Working Capital, Fixed Assets, Debt, Equity)
 * -> Cash Flow Statement (CFO, CAPEX, FCFF, Dividends).
 */
export function buildThreeStatementForecast(params: {
  latestStatement: FinancialStatementPeriod;
  industry: IndustryType;
  assumptions: OperationalDriverAssumptions;
  baseFxRateRial: number;
  scenarioOverride?: ScenarioAssumptionOverrides;
  years?: number;
}): ProjectedYearRow[] {
  const { latestStatement, industry, assumptions, baseFxRateRial, scenarioOverride } = params;
  const years = params.years ?? 5;
  const rows: ProjectedYearRow[] = [];

  const fxFactor =
    baseFxRateRial > 0 && scenarioOverride?.fxRateRial
      ? scenarioOverride.fxRateRial / baseFxRateRial
      : assumptions.fxRateRial > 0 && baseFxRateRial > 0
      ? assumptions.fxRateRial / baseFxRateRial
      : 1;

  const utilizationPct = Math.min(
    100,
    Math.max(25, assumptions.utilizationRatePct + (scenarioOverride?.utilizationDeltaPct ?? 0))
  );
  const priceGrowthRate =
    (assumptions.sellingPriceGrowthPct + (scenarioOverride?.sellingPriceGrowthDeltaPct ?? 0)) / 100;
  const rawMatPctDelta = scenarioOverride?.rawMaterialMarginDeltaPct ?? 0;
  const capexPct = Math.max(1, assumptions.capexPctOfRevenue + (scenarioOverride?.capexDeltaPct ?? 0));

  const latestSgaPct =
    latestStatement.revenue > 0 ? latestStatement.sgaExpenses / latestStatement.revenue : 0.06;

  let prevRevenue = latestStatement.revenue;
  let prevDebt = latestStatement.shortTermDebt + latestStatement.longTermDebt;
  let prevCash = latestStatement.cashAndEquivalents;
  let prevEquity = latestStatement.commonEquity;
  let prevFixedAssets = latestStatement.fixedAssets;
  let prevTotalAssets = latestStatement.totalAssets;
  let prevNwc =
    latestStatement.accountsReceivable + latestStatement.inventory - latestStatement.accountsPayable;

  const baseYearNum = Number(latestStatement.periodLabel) || 1403;
  const isFinancialOrHolding =
    industry === 'BANK' || industry === 'INSURANCE' || industry === 'HOLDING' || industry === 'INVESTMENT';

  const rawMatRatio = Math.max(0.05, (assumptions.rawMaterialCostPctOfRev + rawMatPctDelta) / 100);
  const energyRatio = Math.max(0.01, assumptions.energyCostPctOfRev / 100);
  const baseLaborOverheadRatio =
    latestStatement.revenue > 0
      ? Math.max(
          0.05,
          latestStatement.cogs / latestStatement.revenue -
            assumptions.rawMaterialCostPctOfRev / 100 -
            assumptions.energyCostPctOfRev / 100
        )
      : 0.14;
  const avgLaborOverheadGrowth =
    (assumptions.laborCostGrowthPct + assumptions.overheadCostGrowthPct) / 200;
  const depYears = Math.max(5, assumptions.depreciationYears);
  const taxRate = assumptions.effectiveTaxRatePct / 100;
  const debtInterestRate = assumptions.interestRateOnDebtPct / 100;
  const payoutRatio = assumptions.payoutRatioPct / 100;
  const fxWeight = assumptions.fxSensitivityPct / 100;

  for (let y = 1; y <= years; y++) {
    const yearLabel = String(baseYearNum + y);

    let revenue = 0;
    let productionUnits = 0;
    let salesUnits = 0;

    if (isFinancialOrHolding) {
      const blendedFxGrowth = y === 1 ? (fxFactor - 1) * fxWeight : 0;
      revenue = prevRevenue * (1 + priceGrowthRate + blendedFxGrowth);
    } else {
      const stepUtil = Math.min(100, utilizationPct + (y - 1) * 1.2);
      productionUnits = Math.round(assumptions.practicalCapacityUnits * (stepUtil / 100));
      salesUnits = Math.round(productionUnits * (assumptions.salesToProductionRatioPct / 100));
      const fxMultiplier = 1 + (fxFactor - 1) * fxWeight;
      const sellingPrice =
        assumptions.baseSellingPriceRialPerUnit * fxMultiplier * Math.pow(1 + priceGrowthRate, y);
      revenue = sellingPrice * salesUnits;
      if (y === 1 && latestStatement.revenue > 0 && revenue <= 0) {
        revenue = prevRevenue * (1 + priceGrowthRate);
      }
    }

    const laborRatioStepFactor = Math.pow(
      (1 + avgLaborOverheadGrowth) / Math.max(0.5, 1 + priceGrowthRate),
      y
    );
    const laborAndOverheadRatio = Math.min(0.45, Math.max(0.03, baseLaborOverheadRatio * laborRatioStepFactor));

    const capex = revenue * (capexPct / 100);
    const depreciation = (prevFixedAssets + capex * 0.5) / depYears;

    const cogsExDep = revenue * (rawMatRatio + energyRatio + laborAndOverheadRatio);
    const cogs = cogsExDep + depreciation;
    const grossProfit = revenue - cogs;

    const sga = revenue * latestSgaPct;
    const ebit = grossProfit - sga;
    const ebitda = ebit + depreciation;

    const interest = prevDebt * debtInterestRate;
    const ebt = ebit - interest;
    const tax = ebt > 0 ? ebt * taxRate : 0;
    const netIncome = ebt - tax;

    const nwcRatio =
      latestStatement.revenue > 0 && prevRevenue > 0
        ? Math.max(0.04, prevNwc / prevRevenue)
        : assumptions.nwcPctOfDeltaRevenue / 100;
    const targetNwc = revenue * nwcRatio;
    const deltaNwc = targetNwc - prevNwc;

    const cfo = netIncome + depreciation - deltaNwc;
    const nopat = ebit * (1 - taxRate);
    const fcff = nopat + depreciation - capex - deltaNwc;
    const dividends = netIncome > 0 ? netIncome * payoutRatio : 0;

    const endingFixedAssets = prevFixedAssets + capex - depreciation;
    const plannedDebt = prevDebt * 0.95;
    const preRevolverCash = prevCash + cfo - capex - dividends + (plannedDebt - prevDebt);

    const endingDebt = preRevolverCash < 0 ? plannedDebt + Math.abs(preRevolverCash) : plannedDebt;
    const endingCash = preRevolverCash < 0 ? 0 : preRevolverCash;
    const endingEquity = prevEquity + netIncome - dividends;
    const otherAssetsAndNwcOffset = prevTotalAssets - prevCash - prevNwc - prevFixedAssets;
    const endingTotalAssets = endingCash + targetNwc + endingFixedAssets + otherAssetsAndNwcOffset;

    const balanceSheetGapRial =
      Math.round(
        endingTotalAssets - prevTotalAssets - (endingDebt - prevDebt) - (endingEquity - prevEquity)
      ) || 0;

    rows.push({
      yearLabel,
      productionUnits,
      salesUnits,
      revenueRial: Math.round(revenue),
      cogsRial: Math.round(cogs),
      grossProfitRial: Math.round(grossProfit),
      sgaRial: Math.round(sga),
      ebitdaRial: Math.round(ebitda),
      depreciationRial: Math.round(depreciation),
      ebitRial: Math.round(ebit),
      interestExpenseRial: Math.round(interest),
      taxRial: Math.round(tax),
      netIncomeRial: Math.round(netIncome),
      capexRial: Math.round(capex),
      changeInNwcRial: Math.round(deltaNwc),
      cfoRial: Math.round(cfo),
      fcffRial: Math.round(fcff),
      dividendsRial: Math.round(dividends),
      endingDebtRial: Math.round(endingDebt),
      endingCashRial: Math.round(endingCash),
      endingEquityRial: Math.round(endingEquity),
      endingTotalAssetsRial: Math.round(endingTotalAssets),
      balanceSheetGapRial,
    });

    prevRevenue = revenue;
    prevNwc = targetNwc;
    prevFixedAssets = endingFixedAssets;
    prevDebt = endingDebt;
    prevCash = endingCash;
    prevEquity = endingEquity;
    prevTotalAssets = endingTotalAssets;
  }

  return rows;
}
