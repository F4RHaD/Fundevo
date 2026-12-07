import Decimal from 'decimal.js';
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

  let prevRevenue = new Decimal(latestStatement.revenue);
  let prevDebt = new Decimal(latestStatement.shortTermDebt + latestStatement.longTermDebt);
  let prevCash = new Decimal(latestStatement.cashAndEquivalents);
  let prevEquity = new Decimal(latestStatement.commonEquity);
  let prevFixedAssets = new Decimal(latestStatement.fixedAssets);
  let prevTotalAssets = new Decimal(latestStatement.totalAssets);
  let prevNwc = new Decimal(
    latestStatement.accountsReceivable + latestStatement.inventory - latestStatement.accountsPayable
  );

  const baseYearNum = Number(latestStatement.periodLabel) || 1403;

  for (let y = 1; y <= years; y++) {
    const yearLabel = String(baseYearNum + y);

    let revenueDec: Decimal;
    let productionUnits = 0;
    let salesUnits = 0;

    if (industry === 'BANK' || industry === 'INSURANCE' || industry === 'HOLDING' || industry === 'INVESTMENT') {
      // Non-unit-production industries project operational income from inflation + real expansion + FX linkage
      const fxWeight = assumptions.fxSensitivityPct / 100;
      const blendedFxGrowth = y === 1 ? (fxFactor - 1) * fxWeight : 0;
      const annualGrowth = priceGrowthRate + blendedFxGrowth;
      revenueDec = prevRevenue.times(1 + annualGrowth);
    } else {
      // Operational driver model: Capacity * Utilization * Sales/Production * Selling Price
      const stepUtil = Math.min(100, utilizationPct + (y - 1) * 1.2);
      productionUnits = Math.round(assumptions.practicalCapacityUnits * (stepUtil / 100));
      salesUnits = Math.round(productionUnits * (assumptions.salesToProductionRatioPct / 100));
      const fxWeight = assumptions.fxSensitivityPct / 100;
      const fxMultiplier = 1 + (fxFactor - 1) * fxWeight;
      const sellingPrice = new Decimal(assumptions.baseSellingPriceRialPerUnit)
        .times(fxMultiplier)
        .times(Math.pow(1 + priceGrowthRate, y));
      revenueDec = sellingPrice.times(salesUnits);
      // Anchor scale consistency if base drivers are normalized
      if (y === 1 && latestStatement.revenue > 0 && revenueDec.lte(0)) {
        revenueDec = prevRevenue.times(1 + priceGrowthRate);
      }
    }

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
    // Escalate labor/overhead share slightly if labor/overhead growth differs from selling price growth
    const avgLaborOverheadGrowth =
      (assumptions.laborCostGrowthPct + assumptions.overheadCostGrowthPct) / 200;
    const laborRatioStepFactor = Math.pow(
      (1 + avgLaborOverheadGrowth) / Math.max(0.5, 1 + priceGrowthRate),
      y
    );
    const laborAndOverheadRatio = Math.min(0.45, Math.max(0.03, baseLaborOverheadRatio * laborRatioStepFactor));

    const capexDec = revenueDec.times(capexPct / 100);
    // Include mid-year CapEx addition in depreciation charge
    const depYears = Math.max(5, assumptions.depreciationYears);
    const depreciationDec = prevFixedAssets.plus(capexDec.times(0.5)).div(depYears);

    const cogsExDep = revenueDec.times(rawMatRatio + energyRatio + laborAndOverheadRatio);
    const cogsDec = cogsExDep.plus(depreciationDec);
    const grossProfitDec = revenueDec.minus(cogsDec);

    const sgaDec = revenueDec.times(latestSgaPct);
    const ebitDec = grossProfitDec.minus(sgaDec);
    const ebitdaDec = ebitDec.plus(depreciationDec);

    const interestDec = prevDebt.times(assumptions.interestRateOnDebtPct / 100);
    const ebtDec = ebitDec.minus(interestDec);
    const taxDec = ebtDec.gt(0) ? ebtDec.times(assumptions.effectiveTaxRatePct / 100) : new Decimal(0);
    const netIncomeDec = ebtDec.minus(taxDec);

    const targetNwc = revenueDec.times(
      latestStatement.revenue > 0
        ? Math.max(0.04, prevNwc.div(prevRevenue.gt(0) ? prevRevenue : 1).toNumber())
        : assumptions.nwcPctOfDeltaRevenue / 100
    );
    const deltaNwcDec = targetNwc.minus(prevNwc);

    // CFO = Net Income + D&A - Change in NWC
    const cfoDec = netIncomeDec.plus(depreciationDec).minus(deltaNwcDec);
    // FCFF = EBIT * (1 - Tax Rate) + D&A - CAPEX - Change in NWC
    const nopatDec = ebitDec.times(1 - assumptions.effectiveTaxRatePct / 100);
    const fcffDec = nopatDec.plus(depreciationDec).minus(capexDec).minus(deltaNwcDec);

    const dividendsDec = netIncomeDec.gt(0)
      ? netIncomeDec.times(assumptions.payoutRatioPct / 100)
      : new Decimal(0);

    // Balance Sheet roll-forward with automatic revolver borrowing when cash < 0
    const endingFixedAssets = prevFixedAssets.plus(capexDec).minus(depreciationDec);
    const plannedDebt = prevDebt.times(0.95);
    const preRevolverCash = prevCash
      .plus(cfoDec)
      .minus(capexDec)
      .minus(dividendsDec)
      .plus(plannedDebt.minus(prevDebt));

    const endingDebt = preRevolverCash.lt(0) ? plannedDebt.plus(preRevolverCash.abs()) : plannedDebt;
    const endingCash = preRevolverCash.lt(0) ? new Decimal(0) : preRevolverCash;
    const endingEquity = prevEquity.plus(netIncomeDec).minus(dividendsDec);
    const otherAssetsAndNwcOffset = prevTotalAssets.minus(prevCash).minus(prevNwc).minus(prevFixedAssets);
    const endingTotalAssets = endingCash.plus(targetNwc).plus(endingFixedAssets).plus(otherAssetsAndNwcOffset);

    // Identity check: Delta TotalAssets should exactly match Delta Debt + Delta Equity
    const balanceSheetGapRial = endingTotalAssets
      .minus(prevTotalAssets)
      .minus(endingDebt.minus(prevDebt))
      .minus(endingEquity.minus(prevEquity))
      .round()
      .toNumber();

    rows.push({
      yearLabel,
      productionUnits,
      salesUnits,
      revenueRial: revenueDec.round().toNumber(),
      cogsRial: cogsDec.round().toNumber(),
      grossProfitRial: grossProfitDec.round().toNumber(),
      sgaRial: sgaDec.round().toNumber(),
      ebitdaRial: ebitdaDec.round().toNumber(),
      depreciationRial: depreciationDec.round().toNumber(),
      ebitRial: ebitDec.round().toNumber(),
      interestExpenseRial: interestDec.round().toNumber(),
      taxRial: taxDec.round().toNumber(),
      netIncomeRial: netIncomeDec.round().toNumber(),
      capexRial: capexDec.round().toNumber(),
      changeInNwcRial: deltaNwcDec.round().toNumber(),
      cfoRial: cfoDec.round().toNumber(),
      fcffRial: fcffDec.round().toNumber(),
      dividendsRial: dividendsDec.round().toNumber(),
      endingDebtRial: endingDebt.round().toNumber(),
      endingCashRial: endingCash.round().toNumber(),
      endingEquityRial: endingEquity.round().toNumber(),
      endingTotalAssetsRial: endingTotalAssets.round().toNumber(),
      balanceSheetGapRial,
    });

    prevRevenue = revenueDec;
    prevNwc = targetNwc;
    prevFixedAssets = endingFixedAssets;
    prevDebt = endingDebt;
    prevCash = endingCash;
    prevEquity = endingEquity;
    prevTotalAssets = endingTotalAssets;
  }

  return rows;
}
