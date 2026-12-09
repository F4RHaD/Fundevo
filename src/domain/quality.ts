import type {
  AuditReportProfile,
  BusinessQualityResult,
  CapitalAllocationProfile,
  FinancialRatiosResult,
  FinancialStatementPeriod,
  IndustryType,
  MoatCategoryScore,
} from './types';

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, v));
}

export function evaluateBusinessQuality(params: {
  industry: IndustryType;
  ratios: FinancialRatiosResult;
  statements: FinancialStatementPeriod[];
  auditReport: AuditReportProfile;
  moatProfile: MoatCategoryScore[];
  capitalAllocation: CapitalAllocationProfile;
}): BusinessQualityResult {
  const { industry, ratios, statements, auditReport, moatProfile, capitalAllocation } = params;
  const latest = statements[statements.length - 1];
  const isBank = industry === 'BANK';
  const isInsurance = industry === 'INSURANCE';

  const redFlags: string[] = [];
  const strengths: string[] = [];

  // 1. Profitability & Capital Return (0..100)
  let profitability = 45;
  if (isBank) {
    const roe = ratios.roePct ?? 0;
    const nim = ratios.nimPct ?? 0;
    profitability = clamp((roe / 38) * 55 + (nim / 6) * 45);
    if (roe >= 28) strengths.push(`بازده حقوق صاحبان سهام قوی بانکی (${roe}٪)`);
  } else if (isInsurance) {
    const roe = ratios.roePct ?? 0;
    const combined = ratios.combinedRatioPct ?? 105;
    profitability = clamp((roe / 35) * 45 + ((115 - combined) / 30) * 55);
    if (combined < 95) strengths.push(`نسبت خسارت و هزینه ترکیبی مطلوب (${combined}٪)`);
  } else {
    const roic = ratios.roicPct ?? 0;
    const opMargin = ratios.operatingMarginPct ?? 0;
    const roicScore = clamp((roic / 45) * 65);
    const marginScore = clamp((opMargin / 35) * 35);
    profitability = clamp(roicScore + marginScore);
    if (roic >= 30) strengths.push(`بازده سرمایه به‌کارگرفته‌شده بالا (ROIC = ${roic}٪)`);
    if (ratios.roePct && ratios.roePct > 35 && (ratios.debtToEquity ?? 0) > 1.8) {
      redFlags.push('ROE بالا تا حد زیادی ناشی از اهرم بدهی سنگین است، نه کیفیت عملیاتی');
      profitability = clamp(profitability - 15);
    }
  }

  // 2. Growth & Business Stability (0..100)
  const realRev = ratios.realRevenueGrowthPct ?? -10;
  const realNi = ratios.realNetIncomeGrowthPct ?? -10;
  let growthStability = clamp(40 + realRev * 1.1 + realNi * 0.6);
  if (realRev > 5 && (ratios.operatingMarginPct ?? 0) > 18) {
    strengths.push(`رشد واقعی فروش بالاتر از تورم (+${realRev.toFixed(1)}٪) با حفظ حاشیه سود`);
  }
  if (statements.length >= 2) {
    const prev = statements[statements.length - 2];
    const prevOpMargin = prev.revenue > 0 ? (prev.operatingIncome / prev.revenue) * 100 : 0;
    if ((ratios.operatingMarginPct ?? 0) < prevOpMargin - 6 && (ratios.realRevenueGrowthPct ?? 0) > 0) {
      redFlags.push('رشد فروش با افت محسوس حاشیه سود عملیاتی همراه بوده است');
    }
  }

  // 3. FCF & Earnings Quality (0..100)
  let fcfAndEarningsQuality = 50;
  if (isBank) {
    const npl = ratios.nplRatioPct ?? 6;
    const cov = ratios.coverageRatioPct ?? 60;
    const nim = ratios.nimPct ?? 3.5;
    fcfAndEarningsQuality = clamp(55 - npl * 2.5 + (cov >= 80 ? 12 : cov >= 50 ? 4 : -10) + (nim - 3) * 4);
    if (latest.netIncome > 0 && latest.cfo < 0) {
      redFlags.push('جریان نقد عملیاتی بانک منفی است');
      fcfAndEarningsQuality = clamp(fcfAndEarningsQuality - 12);
    }
  } else if (isInsurance) {
    const combined = ratios.combinedRatioPct ?? 102;
    const loss = ratios.lossRatioPct ?? 78;
    // Healthy combined ratio <= 92 -> 85+; combined > 100 means underwriting loss funded by investment income
    fcfAndEarningsQuality = clamp(85 - Math.max(0, combined - 92) * 2.4 - Math.max(0, loss - 75) * 0.7);
    if (combined <= 94 && latest.cfo > 0) {
      strengths.push(`سودآوری باکیفیت بیمه‌گری با نسبت ترکیبی ${combined}٪ و جریان نقد مثبت`);
    }
    if (combined > 100) {
      redFlags.push(`نسبت ترکیبی بالای ۱۰۰٪ (${combined}٪) نشان‌دهنده زیان عملیات بیمه‌گری و اتکا به درآمد سرمایه‌گذاری است`);
    }
    if (latest.netIncome > 0 && latest.cfo < 0) {
      redFlags.push('جریان نقد عملیاتی شرکت بیمه منفی است و کیفیت نقدینگی سود پایین است');
      fcfAndEarningsQuality = clamp(fcfAndEarningsQuality - 18);
    }
  } else {
    const conv = ratios.cfoToNetIncome ?? 0;
    const convScore = conv >= 0.9 ? 55 : conv >= 0.6 ? 40 : conv > 0 ? 20 : 0;
    const fcfScore = ratios.fcfRial > 0 ? 35 : 5;
    const accrualPenalty = ratios.accrualRatio !== null && ratios.accrualRatio > 0.08 ? 20 : 0;
    fcfAndEarningsQuality = clamp(convScore + fcfScore + 10 - accrualPenalty);

    if (conv >= 0.9 && ratios.fcfRial > 0) {
      strengths.push(`کیفیت سود بالا با نرخ تبدیل نقدی ${(conv * 100).toFixed(0)}٪ و جریان نقد آزاد مثبت`);
    }
    if (latest.netIncome > 0 && latest.cfo < 0) {
      redFlags.push('سود خالص حسابداری مثبت اما جریان نقد عملیاتی (CFO) منفی است');
    }
    if (ratios.fcfRial < 0) {
      redFlags.push('جریان نقد آزاد (FCF) منفی است');
    }
    const nonOpShare =
      latest.netIncome > 0
        ? (Math.max(0, latest.nonOperatingIncome) + Math.max(0, latest.assetSaleGain)) / latest.netIncome
        : 0;
    if (nonOpShare > 0.3) {
      redFlags.push(`بخش قابل توجهی از سود (${(nonOpShare * 100).toFixed(0)}٪) غیرعملیاتی یا غیرتکرارشونده است`);
      fcfAndEarningsQuality = clamp(fcfAndEarningsQuality - 20);
    }
    for (const w of ratios.workingCapitalWarnings) {
      if (!redFlags.includes(w)) redFlags.push(w);
    }
  }

  // 4. Balance Sheet Health (0..100)
  let balanceSheetHealth = 60;
  if (isBank) {
    const car = latest.capitalAdequacyRatioPct ?? 8;
    const npl = ratios.nplRatioPct ?? 8;
    const cov = ratios.coverageRatioPct ?? 50;
    balanceSheetHealth = clamp((car / 14) * 45 + ((12 - npl) / 10) * 35 + (cov / 100) * 20);
    if (car < 8) redFlags.push(`نسبت کفایت سرمایه بانک (${car}٪) پایین‌تر از حد احتیاطی ۸٪ است`);
    if (npl > 8) redFlags.push(`نسبت مطالبات غیرجاری (NPL = ${npl}٪) بالاست`);
  } else if (isInsurance) {
    const solv = latest.solvencyMarginPct ?? 100;
    balanceSheetHealth = clamp((solv / 180) * 100);
    if (solv < 100) redFlags.push('نسبت توانگری مالی شرکت بیمه پایین‌تر از ۱۰۰٪ است');
  } else {
    const de = ratios.debtToEquity ?? 0;
    const ic = ratios.interestCoverage ?? 5;
    const cr = ratios.currentRatio ?? 1.2;
    const deScore = clamp(45 - de * 18);
    const icScore = clamp((ic / 8) * 35);
    const crScore = clamp((cr / 1.8) * 20);
    balanceSheetHealth = clamp(deScore + icScore + crScore);
    if (de <= 0.45 && ic >= 5) {
      strengths.push('ترازنامه کم‌اهرم با پوشش هزینه مالی مطمئن');
    }
    if (de > 1.5 || (ratios.interestCoverage !== null && ratios.interestCoverage < 2)) {
      redFlags.push('اهرم بدهی بالا یا پوشش هزینه مالی ضعیف در ترازنامه');
    }
  }

  // 5. Economic Moat (0..100)
  const existingMoats = moatProfile.filter((m) => m.exists);
  const avgMoatStrength =
    existingMoats.length > 0
      ? existingMoats.reduce((a, b) => a + b.strength, 0) / Math.max(2, existingMoats.length)
      : 0;
  const economicMoat = clamp((existingMoats.length * 12) + avgMoatStrength * 6.5);
  if (existingMoats.length >= 2 && avgMoatStrength >= 7) {
    strengths.push(`مزیت رقابتی پایدار در ${existingMoats.map((m) => m.labelFa).slice(0, 2).join(' و ')}`);
  }

  // 6. Capital Allocation (0..100)
  const capitalAllocationScore = clamp(
    ((capitalAllocation.reinvestmentQualityScore +
      capitalAllocation.capitalRaiseDisciplineScore +
      capitalAllocation.relatedPartyRiskScore) /
      30) *
      100
  );
  if (capitalAllocation.relatedPartyRiskScore <= 4) {
    redFlags.push('ریسک بالای معاملات با اشخاص وابسته در تخصیص سرمایه');
  }

  // 7. Audit & Reporting Quality (0..100)
  let auditQuality = 90;
  if (auditReport.opinion === 'QUALIFIED') auditQuality -= 25;
  if (auditReport.opinion === 'ADVERSE' || auditReport.opinion === 'DISCLAIMER') {
    auditQuality = 10;
    redFlags.push(`گزارش حسابرس دارای اظهارنظر ${auditReport.opinionLabelFa} است`);
  }
  auditQuality -= auditReport.qualifiedClausesCount * 7;
  if (auditReport.goingConcernFlag) {
    auditQuality -= 35;
    redFlags.push('تردید در تداوم فعالیت در گزارش حسابرس درج شده است');
  }
  if (auditReport.restatementFlag) {
    auditQuality -= 10;
    redFlags.push('سابقه تجدید ارائه صورت‌های مالی وجود دارد');
  }
  if (auditReport.scopeLimitationFlag) {
    auditQuality -= 15;
    redFlags.push('محدودیت در رسیدگی حسابرس گزارش شده است');
  }
  auditQuality = clamp(auditQuality);

  // Industry-adjusted weights
  const weights = isBank || isInsurance
    ? {
        profitability: 0.22,
        growthStability: 0.12,
        fcfAndEarningsQuality: 0.14,
        balanceSheetHealth: 0.22,
        economicMoat: 0.12,
        capitalAllocation: 0.10,
        auditQuality: 0.08,
      }
    : {
        profitability: 0.20,
        growthStability: 0.15,
        fcfAndEarningsQuality: 0.20,
        balanceSheetHealth: 0.15,
        economicMoat: 0.15,
        capitalAllocation: 0.10,
        auditQuality: 0.05,
      };

  let rawScore =
    profitability * weights.profitability +
    growthStability * weights.growthStability +
    fcfAndEarningsQuality * weights.fcfAndEarningsQuality +
    balanceSheetHealth * weights.balanceSheetHealth +
    economicMoat * weights.economicMoat +
    capitalAllocationScore * weights.capitalAllocation +
    auditQuality * weights.auditQuality;

  // Severe Red Flag Cap: prevents low-quality companies with critical flaws from scoring > 58
  const hasCriticalFlag =
    auditReport.goingConcernFlag ||
    auditReport.opinion === 'ADVERSE' ||
    auditReport.opinion === 'DISCLAIMER' ||
    (latest.netIncome > 0 && latest.cfo < 0 && !isBank) ||
    (isInsurance && (ratios.combinedRatioPct ?? 0) > 105 && (latest.solvencyMarginPct ?? 100) < 100);

  if (hasCriticalFlag) {
    rawScore = Math.min(rawScore, 58);
  }

  const qualityScore = Number(clamp(rawScore).toFixed(1));
  const qualityTier = qualityScore >= 70 ? 'HIGH' : qualityScore >= 50 ? 'MEDIUM' : 'LOW';

  let dataConfidencePct = 95;
  if (!latest.isAudited) dataConfidencePct -= 12;
  if (statements.length < 3) dataConfidencePct -= 15;
  if (auditReport.scopeLimitationFlag) dataConfidencePct -= 15;
  if (auditReport.restatementFlag) dataConfidencePct -= 6;
  if (!latest.isConsolidated && (industry === 'HOLDING' || industry === 'MANUFACTURING')) {
    dataConfidencePct -= 4;
  }

  return {
    qualityScore,
    qualityTier,
    pillarScores: {
      profitability: Number(profitability.toFixed(1)),
      growthStability: Number(growthStability.toFixed(1)),
      fcfAndEarningsQuality: Number(fcfAndEarningsQuality.toFixed(1)),
      balanceSheetHealth: Number(balanceSheetHealth.toFixed(1)),
      economicMoat: Number(economicMoat.toFixed(1)),
      capitalAllocation: Number(capitalAllocationScore.toFixed(1)),
      auditQuality: Number(auditQuality.toFixed(1)),
    },
    redFlags,
    strengths,
    dataConfidencePct: clamp(dataConfidencePct, 25, 100),
  };
}
