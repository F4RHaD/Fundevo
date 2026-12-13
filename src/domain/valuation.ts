import Decimal from 'decimal.js';
import type {
  CompanyEntity,
  IndustryType,
  ProjectedYearRow,
  QuadrantCategory,
  ScenarioAssumptionOverrides,
  ValuationInputs,
  ValuationResult,
} from './types';
import { buildThreeStatementForecast } from './modeling';
import { computeNormalizedNetIncome, computeRatios } from './ratios';

export function computeDCF(params: {
  fcffForecastsRial: number[];
  waccPct: number;
  terminalGrowthPct: number;
  netDebtRial: number;
  minorityInterestRial: number;
  preferredEquityRial: number;
  sharesOutstanding: number;
}): {
  enterpriseValueRial: number | null;
  equityValueRial: number | null;
  intrinsicPerShareRial: number | null;
  terminalValueSharePct: number | null;
  warnings: string[];
} {
  const warnings: string[] = [];
  const wacc = params.waccPct / 100;
  const g = params.terminalGrowthPct / 100;

  if (wacc <= g) {
    warnings.push('نرخ تنزیل (WACC) باید اکیداً بزرگ‌تر از نرخ رشد پایانی (g) باشد');
    return {
      enterpriseValueRial: null,
      equityValueRial: null,
      intrinsicPerShareRial: null,
      terminalValueSharePct: null,
      warnings,
    };
  }
  if (params.fcffForecastsRial.length === 0 || params.sharesOutstanding <= 0) {
    return {
      enterpriseValueRial: null,
      equityValueRial: null,
      intrinsicPerShareRial: null,
      terminalValueSharePct: null,
      warnings: ['داده‌های جریان نقد آزاد یا تعداد سهام نامعتبر است'],
    };
  }

  let pvFcff = 0;
  const n = params.fcffForecastsRial.length;
  for (let i = 0; i < n; i++) {
    const discountFactor = Math.pow(1 + wacc, i + 1);
    pvFcff += params.fcffForecastsRial[i] / discountFactor;
  }

  const lastFcff = params.fcffForecastsRial[n - 1];
  const terminalFcff = lastFcff * (1 + g);
  const terminalValue = terminalFcff / (wacc - g);
  const pvTerminalValue = terminalValue / Math.pow(1 + wacc, n);

  const ev = pvFcff + pvTerminalValue;
  const equityValue =
    ev - params.netDebtRial - params.minorityInterestRial - params.preferredEquityRial;

  const terminalSharePct = ev > 0 ? (pvTerminalValue / ev) * 100 : null;
  if (terminalSharePct !== null && terminalSharePct > 75) {
    warnings.push(`سهم ارزش پایانی (${terminalSharePct.toFixed(1)}٪) بسیار بالا است؛ به مفروضات رشد و نرخ تنزیل دقت کنید`);
  }
  if (equityValue <= 0) {
    warnings.push('ارزش حقوق صاحبان سهام در مدل DCF منفی است؛ بار بدهی خالص یا جریان نقد آزاد منفی را بررسی کنید');
  }

  const perShare = Math.round(equityValue / params.sharesOutstanding);

  return {
    enterpriseValueRial: Math.round(ev),
    equityValueRial: Math.round(equityValue),
    intrinsicPerShareRial: Math.max(0, perShare),
    terminalValueSharePct: terminalSharePct !== null ? Number(terminalSharePct.toFixed(1)) : null,
    warnings,
  };
}

export function computeResidualIncomeBank(params: {
  currentBookEquityRial: number;
  projectedNetIncomesRial: number[];
  projectedDividendsRial: number[];
  costOfEquityPct: number;
  terminalGrowthPct: number;
  sharesOutstanding: number;
}): number | null {
  const ke = params.costOfEquityPct / 100;
  const g = Math.min(ke - 0.02, params.terminalGrowthPct / 100);
  if (ke <= g || params.sharesOutstanding <= 0 || params.currentBookEquityRial <= 0) return null;

  let bookEquity = new Decimal(params.currentBookEquityRial);
  let pvRi = new Decimal(0);
  let lastRi = new Decimal(0);
  const n = params.projectedNetIncomesRial.length;

  for (let i = 0; i < n; i++) {
    const ni = new Decimal(params.projectedNetIncomesRial[i]);
    const div = new Decimal(params.projectedDividendsRial[i] ?? 0);
    const charge = bookEquity.times(ke);
    const ri = ni.minus(charge);
    pvRi = pvRi.plus(ri.div(new Decimal(1 + ke).pow(i + 1)));
    bookEquity = bookEquity.plus(ni).minus(div);
    lastRi = ri;
  }

  const tvRi = lastRi.gt(0) ? lastRi.times(1 + g).div(ke - g).div(new Decimal(1 + ke).pow(n)) : new Decimal(0);
  const totalEquity = new Decimal(params.currentBookEquityRial).plus(pvRi).plus(tvRi);
  return Math.max(0, totalEquity.div(params.sharesOutstanding).round().toNumber());
}

export function computeValuation(params: {
  industry: IndustryType;
  inputs: ValuationInputs;
  forecastRows: ProjectedYearRow[];
}): ValuationResult {
  const { industry, inputs, forecastRows } = params;
  const warnings: string[] = [];

  const marketCapRial = new Decimal(inputs.currentPriceRial).times(inputs.sharesOutstanding).round().toNumber();
  const enterpriseValueRial = new Decimal(marketCapRial)
    .plus(inputs.netDebtRial)
    .plus(inputs.preferredEquityRial)
    .plus(inputs.minorityInterestRial)
    .round()
    .toNumber();

  const latestNi = forecastRows.length > 0 ? forecastRows[0].netIncomeRial : inputs.forwardNetIncomeRial;
  const trailingNi = inputs.normalizedNetIncomeRial; // or trailing ordinary
  const trailingEps = inputs.sharesOutstanding > 0 ? trailingNi / inputs.sharesOutstanding : 0;

  const liveEpsTrailingPE =
    inputs.liveTtmEpsRial && inputs.liveTtmEpsRial > 0 && inputs.currentPriceRial > 0
      ? Number((inputs.currentPriceRial / inputs.liveTtmEpsRial).toFixed(2))
      : null;
  const liveTsetmcPEFallback =
    inputs.liveTsetmcPE && inputs.liveTsetmcPE > 0 ? Number(inputs.liveTsetmcPE.toFixed(2)) : null;

  const trailingPE =
    liveEpsTrailingPE ??
    liveTsetmcPEFallback ??
    (trailingNi > 0 ? Number((marketCapRial / trailingNi).toFixed(2)) : null);
  if (trailingNi <= 0 && trailingPE === null) warnings.push('سود شرکت منفی یا صفر است؛ P/E معنادار نیست (N/M)');

  const forwardPE =
    inputs.forwardNetIncomeRial > 0
      ? Number((marketCapRial / inputs.forwardNetIncomeRial).toFixed(2))
      : null;
  const normalizedPE =
    inputs.normalizedNetIncomeRial > 0
      ? Number((marketCapRial / inputs.normalizedNetIncomeRial).toFixed(2))
      : null;

  const priceToSales = inputs.revenueRial > 0 ? Number((marketCapRial / inputs.revenueRial).toFixed(2)) : null;
  const priceToBook = inputs.commonEquityRial > 0 ? Number((marketCapRial / inputs.commonEquityRial).toFixed(2)) : null;
  const evToEbitda =
    inputs.ebitdaRial > 0 && industry !== 'BANK' && industry !== 'INSURANCE'
      ? Number((enterpriseValueRial / inputs.ebitdaRial).toFixed(2))
      : null;

  const dividendYieldPct =
    inputs.currentPriceRial > 0 && inputs.latestDpsRial > 0
      ? Number(((inputs.latestDpsRial / inputs.currentPriceRial) * 100).toFixed(2))
      : null;

  const earningsYieldPct =
    marketCapRial > 0 && inputs.normalizedNetIncomeRial > 0
      ? Number(((inputs.normalizedNetIncomeRial / marketCapRial) * 100).toFixed(2))
      : null;

  // DCF
  const dcf = computeDCF({
    fcffForecastsRial: inputs.fcffForecastsRial,
    waccPct: inputs.waccPct,
    terminalGrowthPct: inputs.terminalGrowthPct,
    netDebtRial: inputs.netDebtRial,
    minorityInterestRial: inputs.minorityInterestRial,
    preferredEquityRial: inputs.preferredEquityRial,
    sharesOutstanding: inputs.sharesOutstanding,
  });
  warnings.push(...dcf.warnings);

  // Gordon DDM (if stable payout and Ke > g, capped against unsustainable payout > 110% of normalized EPS)
  const ke = inputs.costOfEquityPct / 100;
  const g = inputs.terminalGrowthPct / 100;
  let ddmPerShareRial: number | null = null;
  const normEpsRial =
    inputs.sharesOutstanding > 0 ? inputs.normalizedNetIncomeRial / inputs.sharesOutstanding : 0;
  if (inputs.latestDpsRial > 0 && ke > g) {
    let sustainableDps = inputs.latestDpsRial;
    if (normEpsRial > 0 && inputs.latestDpsRial > normEpsRial * 1.1) {
      sustainableDps = Math.max(0, normEpsRial * 0.9);
      warnings.push('سود نقدی پرداختی بیش از ظرفیت سود تکرارشونده است و در مدل DDM تعدیل شد');
    } else if (normEpsRial <= 0) {
      sustainableDps = 0;
      warnings.push('سود نرمال‌شده منفی/صفر است؛ مدل DDM برای این دوره اتکاپذیر نیست');
    }
    if (sustainableDps > 0) {
      ddmPerShareRial = Math.round((sustainableDps * (1 + g)) / (ke - g));
    }
  }

  // NAV (Holdings / Investments)
  let navPerShareRial: number | null = null;
  let priceToNav: number | null = null;
  if (inputs.navTotalRial !== undefined && inputs.navTotalRial > 0 && inputs.sharesOutstanding > 0) {
    const discount = (inputs.holdingDiscountPct ?? 0) / 100;
    const adjustedNav = inputs.navTotalRial * (1 - discount);
    navPerShareRial = Math.round(adjustedNav / inputs.sharesOutstanding);
    priceToNav = Number((marketCapRial / inputs.navTotalRial).toFixed(2));
  }

  // SOTP (avoid double-counting subsidiary debt when segments are already EQUITY-valued stakes)
  let sotpPerShareRial: number | null = null;
  if (inputs.sotpSegments && inputs.sotpSegments.length > 0 && inputs.sharesOutstanding > 0) {
    const evSum = inputs.sotpSegments
      .filter((x) => (x.valueType ?? 'EV') === 'EV')
      .reduce((s, x) => s + x.fairValueRial, 0);
    const eqSum = inputs.sotpSegments
      .filter((x) => x.valueType === 'EQUITY')
      .reduce((s, x) => s + x.fairValueRial, 0);
    const discount = (inputs.holdingDiscountPct ?? 0) / 100;
    // Only subtract entity netDebt against EV segments; EQUITY portfolio segments already net subsidiary leverage
    const grossEquitySotp = evSum > 0 ? evSum + eqSum - inputs.netDebtRial : eqSum;
    const equitySotp = grossEquitySotp * (1 - discount);
    sotpPerShareRial = Math.max(0, Math.round(equitySotp / inputs.sharesOutstanding));
  }

  // Select Industry-Appropriate Primary Intrinsic Value Method
  let primaryMethodUsed = 'DCF (FCFF)';
  let primaryIntrinsicPerShareRial: number | null = dcf.intrinsicPerShareRial;

  if (industry === 'BANK') {
    primaryMethodUsed = 'درآمد باقیمانده و P/B (مدل اختصاصی بانک)';
    const riPerShare = computeResidualIncomeBank({
      currentBookEquityRial: inputs.commonEquityRial,
      projectedNetIncomesRial: forecastRows.map((r) => r.netIncomeRial),
      projectedDividendsRial: forecastRows.map((r) => r.dividendsRial),
      costOfEquityPct: inputs.costOfEquityPct,
      terminalGrowthPct: inputs.terminalGrowthPct,
      sharesOutstanding: inputs.sharesOutstanding,
    });
    const peerPbVal =
      inputs.sharesOutstanding > 0
        ? Math.round((inputs.commonEquityRial * inputs.peerMedianPB) / inputs.sharesOutstanding)
        : 0;
    primaryIntrinsicPerShareRial =
      riPerShare !== null ? Math.round(riPerShare * 0.7 + peerPbVal * 0.3) : peerPbVal;
  } else if (industry === 'INSURANCE') {
    primaryMethodUsed = 'ارزش‌گذاری بیمه (P/B تعدیل‌شده با نسبت ترکیبی و توانگری + P/E نرمال)';
    const combined = inputs.combinedRatioPct ?? 100;
    const solvency = inputs.solvencyMarginPct ?? 120;
    const underwritingAdj =
      combined <= 95
        ? 1.1
        : Math.max(0.55, 1 - (combined - 95) * 0.025);
    const solvencyAdj = solvency < 100 ? 0.85 : solvency >= 140 ? 1.05 : 1;
    const adjustedFairPB = inputs.peerMedianPB * underwritingAdj * solvencyAdj;

    const peerPbVal =
      inputs.sharesOutstanding > 0
        ? Math.max(0, Math.round((inputs.commonEquityRial * adjustedFairPB) / inputs.sharesOutstanding))
        : 0;
    const normPeVal =
      inputs.normalizedNetIncomeRial > 0 && inputs.sharesOutstanding > 0
        ? Math.round((inputs.normalizedNetIncomeRial * inputs.peerMedianPE * underwritingAdj) / inputs.sharesOutstanding)
        : peerPbVal;
    primaryIntrinsicPerShareRial = Math.round(peerPbVal * 0.55 + normPeVal * 0.45);
  } else if (industry === 'HOLDING' || industry === 'INVESTMENT') {
    if (sotpPerShareRial !== null) {
      primaryMethodUsed = 'مجموع اجزا (SOTP) با کسر تخفیف هلدینگ';
      primaryIntrinsicPerShareRial = sotpPerShareRial;
    } else if (navPerShareRial !== null) {
      primaryMethodUsed = 'خالص ارزش دارایی‌ها (NAV)';
      primaryIntrinsicPerShareRial = navPerShareRial;
    }
  } else if (
    industry === 'PETROCHEMICAL' ||
    industry === 'METALS' ||
    industry === 'MINING' ||
    industry === 'REFINING'
  ) {
    primaryMethodUsed = 'ترکیب DCF (۶۵٪) + مضرب EV/EBITDA و سود نرمال‌شده چرخه‌ای (۳۵٪)';
    const dcfVal = dcf.intrinsicPerShareRial;
    const evMultipleVal =
      inputs.ebitdaRial > 0 && inputs.sharesOutstanding > 0
        ? Math.max(
            0,
            Math.round(
              (inputs.ebitdaRial * inputs.peerMedianEvEbitda - inputs.netDebtRial) /
                inputs.sharesOutstanding
            )
          )
        : dcfVal;
    if (dcfVal !== null && evMultipleVal !== null) {
      primaryIntrinsicPerShareRial = Math.round(dcfVal * 0.65 + evMultipleVal * 0.35);
    }
  }

  let marginOfSafetyPct: number | null = null;
  let buyPriceThresholdRial: number | null = null;
  if (primaryIntrinsicPerShareRial !== null && primaryIntrinsicPerShareRial > 0) {
    marginOfSafetyPct = Number(
      ((1 - inputs.currentPriceRial / primaryIntrinsicPerShareRial) * 100).toFixed(1)
    );
    buyPriceThresholdRial = Math.round(
      primaryIntrinsicPerShareRial * (1 - inputs.requiredMarginOfSafetyPct / 100)
    );
  } else if (primaryIntrinsicPerShareRial !== null && primaryIntrinsicPerShareRial <= 0 && inputs.currentPriceRial > 0) {
    marginOfSafetyPct = -100;
    buyPriceThresholdRial = 0;
  }

  // Valuation Score (0..100, higher = more undervalued)
  // MOS >= 35% -> 95+, MOS = 0% -> 50, MOS <= -35% -> 10
  let valuationScore = 50;
  if (marginOfSafetyPct !== null) {
    valuationScore = Math.max(5, Math.min(98, Number((50 + marginOfSafetyPct * 1.25).toFixed(1))));
  }

  void latestNi;
  void trailingEps;

  // Relative P/E per-share value (Normalized Net Income * Peer Median P/E / Shares)
  const peRelativePerShareRial =
    inputs.normalizedNetIncomeRial > 0 && inputs.sharesOutstanding > 0 && inputs.peerMedianPE > 0
      ? Math.max(0, Math.round((inputs.normalizedNetIncomeRial * inputs.peerMedianPE) / inputs.sharesOutstanding))
      : null;

  // Book Value / Asset Backing per share (NAV proxy for non-holding companies when NAV total isn't separately supplied)
  const bookValuePerShareRial =
    inputs.commonEquityRial > 0 && inputs.sharesOutstanding > 0
      ? Math.round(inputs.commonEquityRial / inputs.sharesOutstanding)
      : null;

  const isEconomicallyDistressed =
    (dcf.equityValueRial !== null && dcf.equityValueRial <= 0 && (primaryIntrinsicPerShareRial ?? 0) <= 0) ||
    (primaryIntrinsicPerShareRial !== null && primaryIntrinsicPerShareRial <= 0);

  return {
    marketCapRial,
    enterpriseValueRial,
    trailingPE,
    forwardPE,
    normalizedPE,
    priceToSales,
    priceToBook,
    evToEbitda,
    dividendYieldPct,
    earningsYieldPct,
    dcfEnterpriseValueRial: dcf.enterpriseValueRial,
    dcfEquityValueRial: dcf.equityValueRial,
    dcfIntrinsicPerShareRial: dcf.intrinsicPerShareRial,
    terminalValueSharePct: dcf.terminalValueSharePct,
    ddmPerShareRial,
    navPerShareRial,
    peRelativePerShareRial,
    bookValuePerShareRial,
    priceToNav,
    sotpPerShareRial,
    primaryMethodUsed,
    primaryIntrinsicPerShareRial,
    marginOfSafetyPct,
    buyPriceThresholdRial,
    valuationScore,
    isEconomicallyDistressed,
    warnings,
  };
}

export function runScenarioAnalysis(params: {
  company: CompanyEntity;
  baseFxRateRial: number;
}): {
  bearPerShareRial: number | null;
  basePerShareRial: number | null;
  bullPerShareRial: number | null;
  expectedValuePerShareRial: number | null;
} {
  const { company, baseFxRateRial } = params;
  const latest = company.statements[company.statements.length - 1];
  const ratios = computeRatios({
    statements: company.statements,
    industry: company.industry,
    waccPct: company.valuationParams.waccPct,
    inflationPct: company.valuationParams.inflationAssumptionPct,
    effectiveTaxRatePct: company.modelAssumptions.effectiveTaxRatePct,
  });
  const { normalizedNetIncomeRial } = computeNormalizedNetIncome(latest, company.industry);
  const netDebt = latest.shortTermDebt + latest.longTermDebt - latest.cashAndEquivalents;

  const evalScenario = (sc?: ScenarioAssumptionOverrides): number | null => {
    const forecast = buildThreeStatementForecast({
      latestStatement: latest,
      industry: company.industry,
      assumptions: company.modelAssumptions,
      baseFxRateRial,
      scenarioOverride: sc,
    });
    const navTotal =
      latest.listedPortfolioFairValueRial !== undefined || latest.unlistedInvestmentsFairValueRial !== undefined
        ? (latest.listedPortfolioFairValueRial ?? 0) +
          (latest.unlistedInvestmentsFairValueRial ?? 0) +
          latest.cashAndEquivalents -
          latest.totalLiabilities
        : undefined;

    const val = computeValuation({
      industry: company.industry,
      forecastRows: forecast,
      inputs: {
        currentPriceRial: company.currentPriceRial,
        sharesOutstanding: company.sharesOutstanding,
        netDebtRial: netDebt,
        minorityInterestRial: latest.minorityInterest,
        preferredEquityRial: latest.preferredEquity,
        waccPct: sc?.waccPct ?? company.valuationParams.waccPct,
        terminalGrowthPct: sc?.terminalGrowthPct ?? company.valuationParams.terminalGrowthPct,
        costOfEquityPct: company.valuationParams.costOfEquityPct,
        requiredMarginOfSafetyPct: company.valuationParams.requiredMosPct,
        peerMedianPE: company.valuationParams.peerMedianPE,
        peerMedianPB: company.valuationParams.peerMedianPB,
        peerMedianEvEbitda: company.valuationParams.peerMedianEvEbitda,
        forwardNetIncomeRial: forecast[0]?.netIncomeRial ?? latest.netIncomeAttributableToParent,
        normalizedNetIncomeRial,
        commonEquityRial: latest.commonEquity,
        revenueRial: latest.revenue,
        ebitdaRial: latest.operatingIncome + latest.depreciationAmortization,
        latestDpsRial:
          company.sharesOutstanding > 0 ? Math.round(latest.dividendsPaid / company.sharesOutstanding) : 0,
        fcffForecastsRial: forecast.map((r) => r.fcffRial),
        combinedRatioPct: ratios.combinedRatioPct,
        solvencyMarginPct: latest.solvencyMarginPct ?? null,
        navTotalRial: navTotal,
        holdingDiscountPct: latest.holdingDiscountPct,
        sotpSegments: company.valuationParams.sotpSegments,
      },
    });
    return val.primaryIntrinsicPerShareRial;
  };

  const bearSc = company.scenarios.find((s) => s.name === 'BEAR');
  const baseSc = company.scenarios.find((s) => s.name === 'BASE');
  const bullSc = company.scenarios.find((s) => s.name === 'BULL');

  const bearVal = evalScenario(bearSc);
  const baseVal = evalScenario(baseSc);
  const bullVal = evalScenario(bullSc);

  let expectedVal: number | null = null;
  if (bearVal !== null && baseVal !== null && bullVal !== null) {
    const pBear = (bearSc?.probabilityPct ?? 25) / 100;
    const pBase = (baseSc?.probabilityPct ?? 50) / 100;
    const pBull = (bullSc?.probabilityPct ?? 25) / 100;
    const totalP = pBear + pBase + pBull;
    if (totalP > 0) {
      expectedVal = Math.round((bearVal * pBear + baseVal * pBase + bullVal * pBull) / totalP);
    }
  }

  return {
    bearPerShareRial: bearVal,
    basePerShareRial: baseVal,
    bullPerShareRial: bullVal,
    expectedValuePerShareRial: expectedVal,
  };
}

export function computeSensitivityMatrix(params: {
  company: CompanyEntity;
  baseFxRateRial: number;
  waccValuesPct: number[];
  terminalGrowthValuesPct: number[];
}): { wacc: number; cells: { g: number; valuePerShareRial: number | null }[] }[] {
  const { company, baseFxRateRial, waccValuesPct, terminalGrowthValuesPct } = params;
  const latest = company.statements[company.statements.length - 1];
  const forecast = buildThreeStatementForecast({
    latestStatement: latest,
    industry: company.industry,
    assumptions: company.modelAssumptions,
    baseFxRateRial,
  });
  const netDebt = latest.shortTermDebt + latest.longTermDebt - latest.cashAndEquivalents;

  return waccValuesPct.map((wacc) => ({
    wacc,
    cells: terminalGrowthValuesPct.map((g) => {
      const dcf = computeDCF({
        fcffForecastsRial: forecast.map((r) => r.fcffRial),
        waccPct: wacc,
        terminalGrowthPct: g,
        netDebtRial: netDebt,
        minorityInterestRial: latest.minorityInterest,
        preferredEquityRial: latest.preferredEquity,
        sharesOutstanding: company.sharesOutstanding,
      });
      return { g, valuePerShareRial: dcf.intrinsicPerShareRial };
    }),
  }));
}

export function classifyQuadrant(params: {
  qualityScore: number;
  dataConfidencePct: number;
  marginOfSafetyPct: number | null;
  thresholds?: {
    highQualityMin: number;
    lowQualityMax: number;
    undervaluedMosMinPct: number;
    overvaluedMosMaxPct: number;
  };
}): { quadrant: QuadrantCategory; labelFa: string } {
  const th = params.thresholds ?? {
    highQualityMin: 70,
    lowQualityMax: 50,
    undervaluedMosMinPct: 25,
    overvaluedMosMaxPct: 10,
  };

  if (
    params.dataConfidencePct < 60 ||
    params.marginOfSafetyPct === null ||
    (params.qualityScore > th.lowQualityMax && params.qualityScore < th.highQualityMin) ||
    (params.marginOfSafetyPct > th.overvaluedMosMaxPct && params.marginOfSafetyPct < th.undervaluedMosMinPct)
  ) {
    return { quadrant: 'NEEDS_REVIEW', labelFa: 'نیازمند بررسی بیشتر' };
  }

  const isHighQuality = params.qualityScore >= th.highQualityMin;
  const isUndervalued = params.marginOfSafetyPct >= th.undervaluedMosMinPct;

  if (isHighQuality && isUndervalued) {
    return { quadrant: 'HIGH_QUALITY_UNDERVALUED', labelFa: 'باکیفیت و ارزان' };
  }
  if (isHighQuality && !isUndervalued) {
    return { quadrant: 'HIGH_QUALITY_OVERVALUED', labelFa: 'باکیفیت و گران' };
  }
  if (!isHighQuality && isUndervalued) {
    return { quadrant: 'LOW_QUALITY_UNDERVALUED', labelFa: 'ضعیف و ارزان' };
  }
  return { quadrant: 'LOW_QUALITY_OVERVALUED', labelFa: 'ضعیف و گران' };
}

/**
 * Reverse DCF via numerical bisection solver:
 * Solves for the annual selling price / revenue growth rate (%) implied by the current market price.
 */
export function solveReverseDCF(params: {
  company: CompanyEntity;
  baseFxRateRial: number;
}): number | null {
  const { company, baseFxRateRial } = params;
  if (company.industry === 'BANK' || company.industry === 'INSURANCE' || company.industry === 'HOLDING') {
    return null;
  }
  const latest = company.statements[company.statements.length - 1];
  const targetPrice = company.currentPriceRial;
  if (targetPrice <= 0 || company.sharesOutstanding <= 0) return null;

  const netDebt = latest.shortTermDebt + latest.longTermDebt - latest.cashAndEquivalents;

  const evalPriceAtGrowth = (growthPct: number): number | null => {
    const forecast = buildThreeStatementForecast({
      latestStatement: latest,
      industry: company.industry,
      assumptions: { ...company.modelAssumptions, sellingPriceGrowthPct: growthPct },
      baseFxRateRial,
    });
    const dcf = computeDCF({
      fcffForecastsRial: forecast.map((r) => r.fcffRial),
      waccPct: company.valuationParams.waccPct,
      terminalGrowthPct: company.valuationParams.terminalGrowthPct,
      netDebtRial: netDebt,
      minorityInterestRial: latest.minorityInterest,
      preferredEquityRial: latest.preferredEquity,
      sharesOutstanding: company.sharesOutstanding,
    });
    return dcf.intrinsicPerShareRial;
  };

  let low = -15;
  let high = 85;
  const fLow = evalPriceAtGrowth(low);
  const fHigh = evalPriceAtGrowth(high);
  if (fLow === null || fHigh === null) return null;
  if (targetPrice <= fLow) return low;
  if (targetPrice >= fHigh) return high;

  for (let iter = 0; iter < 32; iter++) {
    const mid = (low + high) / 2;
    const fMid = evalPriceAtGrowth(mid);
    if (fMid === null) return null;
    if (Math.abs(fMid - targetPrice) / targetPrice < 0.002) {
      return Number(mid.toFixed(1));
    }
    if (fMid < targetPrice) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return Number(((low + high) / 2).toFixed(1));
}

export function analyzeDilution(params: {
  oldShares: number;
  newSharesAdded: number;
  netIncomeRial: number;
  equityValueBeforeRial: number;
  cashRaisedRial: number; // 0 for retained earnings / revaluation bonus shares
}): {
  newTotalShares: number;
  dilutionPct: number;
  oldEpsRial: number;
  newEpsRial: number;
  oldValuePerShareRial: number;
  theoreticalExRightValuePerShareRial: number;
} {
  const newTotalShares = params.oldShares + params.newSharesAdded;
  const dilutionPct = newTotalShares > 0 ? (params.newSharesAdded / newTotalShares) * 100 : 0;
  const oldEpsRial = params.oldShares > 0 ? params.netIncomeRial / params.oldShares : 0;
  const newEpsRial = newTotalShares > 0 ? params.netIncomeRial / newTotalShares : 0;
  const oldValuePerShareRial = params.oldShares > 0 ? params.equityValueBeforeRial / params.oldShares : 0;
  const theoreticalExRightValuePerShareRial =
    newTotalShares > 0 ? (params.equityValueBeforeRial + params.cashRaisedRial) / newTotalShares : 0;
  return {
    newTotalShares,
    dilutionPct: Number(dilutionPct.toFixed(2)),
    oldEpsRial: Math.round(oldEpsRial),
    newEpsRial: Math.round(newEpsRial),
    oldValuePerShareRial: Math.round(oldValuePerShareRial),
    theoreticalExRightValuePerShareRial: Math.round(theoreticalExRightValuePerShareRial),
  };
}

export function computeBacktestMetrics(
  pairs: { forecast: number; actual: number }[]
): { mae: number; rmse: number; mapePct: number | null; meanError: number } {
  if (pairs.length === 0) {
    return { mae: 0, rmse: 0, mapePct: null, meanError: 0 };
  }
  let sumErr = 0;
  let sumAbs = 0;
  let sumSq = 0;
  let sumPct = 0;
  let validMapeCount = 0;

  for (const { forecast, actual } of pairs) {
    const err = forecast - actual;
    sumErr += err;
    sumAbs += Math.abs(err);
    sumSq += err * err;
    if (Math.abs(actual) > 1e-6 && actual > 0) {
      sumPct += (Math.abs(err) / actual) * 100;
      validMapeCount++;
    }
  }

  return {
    mae: Number((sumAbs / pairs.length).toFixed(2)),
    rmse: Number(Math.sqrt(sumSq / pairs.length).toFixed(2)),
    mapePct: validMapeCount === pairs.length ? Number((sumPct / validMapeCount).toFixed(2)) : null,
    meanError: Number((sumErr / pairs.length).toFixed(2)),
  };
}
