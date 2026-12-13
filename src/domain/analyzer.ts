import type { AnalyzedCompany, CompanyEntity, UserSettings } from './types';
import { evaluateLiquidity } from './liquidity';
import { computeRatios } from './ratios';
import { evaluateBusinessQuality } from './quality';
import { buildThreeStatementForecast } from './modeling';
import {
  classifyQuadrant,
  computeValuation,
  runScenarioAnalysis,
  solveReverseDCF,
} from './valuation';

export function analyzeCompany(params: {
  company: CompanyEntity;
  baseFxRateRial: number;
  settings?: Pick<UserSettings, 'liquidityThresholds' | 'quadrantThresholds' | 'annualInflationRatePct'>;
}): AnalyzedCompany {
  const { company, baseFxRateRial, settings } = params;
  const latest = company.statements[company.statements.length - 1];

  // Stage 1: Liquidity & Tradability Screening
  const liquidity = evaluateLiquidity({
    history: company.tradeHistory,
    sharesOutstanding: company.sharesOutstanding,
    freeFloatPct: company.freeFloatPct,
    isCurrentlyHalted: company.isHalted,
    thresholds: settings?.liquidityThresholds,
  });

  // Stage 2 & 3: Ratios, Normalization, Earnings Quality & Business Quality Scoring
  const ratios = computeRatios({
    statements: company.statements,
    industry: company.industry,
    waccPct: company.valuationParams.waccPct,
    inflationPct: settings?.annualInflationRatePct ?? company.valuationParams.inflationAssumptionPct,
    effectiveTaxRatePct: company.modelAssumptions.effectiveTaxRatePct,
  });

  const quality = evaluateBusinessQuality({
    industry: company.industry,
    ratios,
    statements: company.statements,
    auditReport: company.auditReport,
    moatProfile: company.moatProfile,
    capitalAllocation: company.capitalAllocation,
  });

  // Stage 4: 5-Year 3-Statement Model & Industry-Specific Valuation
  const forecast = buildThreeStatementForecast({
    latestStatement: latest,
    industry: company.industry,
    assumptions: company.modelAssumptions,
    baseFxRateRial,
  });

  const navTotalRial =
    latest.listedPortfolioFairValueRial !== undefined ||
    latest.unlistedInvestmentsFairValueRial !== undefined
      ? (latest.listedPortfolioFairValueRial ?? 0) +
        (latest.unlistedInvestmentsFairValueRial ?? 0) +
        latest.cashAndEquivalents -
        latest.totalLiabilities
      : undefined;

  const valuation = computeValuation({
    industry: company.industry,
    forecastRows: forecast,
    inputs: {
      currentPriceRial: company.currentPriceRial,
      sharesOutstanding: company.sharesOutstanding,
      netDebtRial: ratios.netDebtRial,
      minorityInterestRial: latest.minorityInterest,
      preferredEquityRial: latest.preferredEquity,
      waccPct: company.valuationParams.waccPct,
      terminalGrowthPct: company.valuationParams.terminalGrowthPct,
      costOfEquityPct: company.valuationParams.costOfEquityPct,
      requiredMarginOfSafetyPct: company.valuationParams.requiredMosPct,
      peerMedianPE: company.valuationParams.peerMedianPE,
      peerMedianPB: company.valuationParams.peerMedianPB,
      peerMedianEvEbitda: company.valuationParams.peerMedianEvEbitda,
      forwardNetIncomeRial: forecast[0]?.netIncomeRial ?? latest.netIncomeAttributableToParent,
      normalizedNetIncomeRial: ratios.normalizedNetIncomeRial,
      commonEquityRial: latest.commonEquity,
      revenueRial: latest.revenue,
      ebitdaRial: latest.operatingIncome + latest.depreciationAmortization,
      latestDpsRial:
        company.sharesOutstanding > 0 ? Math.round(latest.dividendsPaid / company.sharesOutstanding) : 0,
      fcffForecastsRial: forecast.map((r) => r.fcffRial),
      combinedRatioPct: ratios.combinedRatioPct,
      solvencyMarginPct: latest.solvencyMarginPct ?? null,
      navTotalRial,
      holdingDiscountPct: latest.holdingDiscountPct,
      sotpSegments: company.valuationParams.sotpSegments,
      liveTtmEpsRial: company.liveTtmEpsRial,
      liveTsetmcPE: company.liveTsetmcPE,
    },
  });

  const scenarioValues = runScenarioAnalysis({ company, baseFxRateRial });

  const { quadrant, labelFa } = classifyQuadrant({
    qualityScore: quality.qualityScore,
    dataConfidencePct: quality.dataConfidencePct,
    marginOfSafetyPct: valuation.marginOfSafetyPct,
    thresholds: settings?.quadrantThresholds,
  });

  const reverseDcfImpliedRevenueGrowthPct = solveReverseDCF({ company, baseFxRateRial });

  return {
    company,
    liquidity,
    ratios,
    quality,
    forecast,
    valuation,
    scenarioValues,
    quadrant,
    quadrantLabelFa: labelFa,
    reverseDcfImpliedRevenueGrowthPct,
  };
}
