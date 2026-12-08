import type {
  AnalyzedCompany,
  GoldGaugeDriver,
  GoldGaugeEvaluation,
  GoldMacroSnapshot,
  IndustryFxElasticityProfile,
  IndustryFxSensitivityResult,
  IndustryType,
  MarketUniverseStock,
} from './types';

export const INDUSTRY_FX_PROFILES: IndustryFxElasticityProfile[] = [
  {
    industry: 'PETROCHEMICAL',
    labelFa: 'پتروشیمی و محصولات شیمیایی',
    categoryFa: 'دلاری / صادرات‌محور',
    exportRevenueSharePct: 78,
    importedInputSharePct: 18,
    fxDebtExposurePct: 14,
    pricingPowerScore: 9,
    rateBasisFa: 'ارز توافقی / حواله مرکز مبادله + فوب خلیج فارس',
    isDollarCommodityLeader: true,
    summaryNoteFa:
      'بخش عمده فروش صادراتی یا تسعیرشده با نرخ‌های جهانی متانول/اوره/پلیمر است و خوراک گازی و اتان با اهرم عملیاتی بالایی سودآوری را به نرخ ارز گره می‌زند.',
  },
  {
    industry: 'METALS',
    labelFa: 'فلزات اساسی (فولاد، مس، آلومینیوم)',
    categoryFa: 'دلاری / کامودیتی‌محور',
    exportRevenueSharePct: 68,
    importedInputSharePct: 22,
    fxDebtExposurePct: 12,
    pricingPowerScore: 8.5,
    rateBasisFa: 'بورس کالا و شمش صادراتی مبنا بر نرخ دلار و LME',
    isDollarCommodityLeader: true,
    summaryNoteFa:
      'قیمت پایه محصولات در بورس کالا مستقیم به نرخ دلار و قیمت جهانی فولاد/مس متصل است؛ با وجود ریسک نرخ انرژی و عوارض صادراتی، سپر تورمی قدرتمندی دارند.',
  },
  {
    industry: 'REFINING',
    labelFa: 'فراورده‌های نفتی و پالایشگاهی',
    categoryFa: 'دلاری / کرک‌اسپرد محور',
    exportRevenueSharePct: 65,
    importedInputSharePct: 58,
    fxDebtExposurePct: 10,
    pricingPowerScore: 7.5,
    rateBasisFa: 'نرخ تسعیر خوراک نفت خام و فرآورده‌های ویژه صادراتی',
    isDollarCommodityLeader: true,
    summaryNoteFa:
      'هم فروش و هم خوراک نفت خام وابسته به نرخ ارز است، بنابراین تغییرات دلار عمدتاً از مسیر کرک‌اسپرد ریالی و تسعیر دارایی‌های ارزی اثر مثبت می‌گذارد.',
  },
  {
    industry: 'MINING',
    labelFa: 'استخراج کانه‌های فلزی و معدنی',
    categoryFa: 'دلاری / کامودیتی‌محور',
    exportRevenueSharePct: 58,
    importedInputSharePct: 14,
    fxDebtExposurePct: 8,
    pricingPowerScore: 8.5,
    rateBasisFa: 'ضریب نرخ شمش فولاد خوزستان و کنسانتره جهانی',
    isDollarCommodityLeader: true,
    summaryNoteFa:
      'هزینه‌های استخراج عمدتاً ریالی است ولی نرخ فروش گندله و کنسانتره بر اساس درصدی از قیمت شمش دلاری تعیین می‌شود؛ ریسک اصلی نرخ حق انتفاع معدن است.',
  },
  {
    industry: 'HOLDING',
    labelFa: 'شرکت‌های چندرشته‌ای صنعتی (هلدینگ)',
    categoryFa: 'ترکیبی / وابسته به زیرمجموعه',
    exportRevenueSharePct: 48,
    importedInputSharePct: 22,
    fxDebtExposurePct: 9,
    pricingPowerScore: 7,
    rateBasisFa: 'ارزش روز پرتفوی دلاری و سود تقسیمی زیرمجموعه‌ها',
    isDollarCommodityLeader: false,
    summaryNoteFa:
      'حساسیت ارزی هلدینگ‌ها تابع وزن زیرمجموعه‌های پتروشیمی و فلزی در NAV است و با تأخیر فصلی در تقسیم سود مجمع خود را نشان می‌دهد.',
  },
  {
    industry: 'MANUFACTURING',
    labelFa: 'تولیدی و صنعتی (خودرو، سیمان، دارو، غذایی)',
    categoryFa: 'ریالی / نیمه‌حساس به ارز نهاده',
    exportRevenueSharePct: 16,
    importedInputSharePct: 38,
    fxDebtExposurePct: 18,
    pricingPowerScore: 4.5,
    rateBasisFa: 'قیمت‌گذاری دستوری داخلی در برابر ارز وارداتی مواد اولیه',
    isDollarCommodityLeader: false,
    summaryNoteFa:
      'در جهش‌های ناگهانی ارز، هزینه قطعات و مواد وارداتی سریع‌تر از مجوز افزایش نرخ فروش رشد می‌کند و می‌تواند حاشیه سود کوتاه‌مدت را فشرده کند.',
  },
  {
    industry: 'INVESTMENT',
    labelFa: 'شرکت‌های سرمایه‌گذاری و صندوق‌محور',
    categoryFa: 'بازار سرمایه / NAV محور',
    exportRevenueSharePct: 35,
    importedInputSharePct: 12,
    fxDebtExposurePct: 5,
    pricingPowerScore: 6,
    rateBasisFa: 'شاخص کل و تخفیف قیمت به NAV (P/NAV)',
    isDollarCommodityLeader: false,
    summaryNoteFa:
      'تعدیل NAV هم‌راستا با رشد دلاری سهام کامودیتی انجام می‌شود، اما در دوره‌های رکودی بازار تخفیف P/NAV ممکن است مانع انعکاس کامل شود.',
  },
  {
    industry: 'SERVICES',
    labelFa: 'خدمات، حمل‌ونقل، نرم‌افزار و مخابرات',
    categoryFa: 'ریالی / داخلی',
    exportRevenueSharePct: 12,
    importedInputSharePct: 19,
    fxDebtExposurePct: 10,
    pricingPowerScore: 5.5,
    rateBasisFa: 'تعرفه ریالی خدمات و تورم داخلی',
    isDollarCommodityLeader: false,
    summaryNoteFa:
      'وابستگی مستقیم به ارز کمتر است، اما بخش‌های حمل‌ونقل بین‌المللی یا زیرساخت فناوری هزینه تجهیزات ارزی دارند.',
  },
  {
    industry: 'INSURANCE',
    labelFa: 'بیمه و خدمات بیمه‌ای',
    categoryFa: 'ریالی / پرتفوی سرمایه‌گذاری محور',
    exportRevenueSharePct: 5,
    importedInputSharePct: 14,
    fxDebtExposurePct: 4,
    pricingPowerScore: 5,
    rateBasisFa: 'تعرفه حق بیمه، تورم خسارت خودرو/درمان و بازده ذخایر',
    isDollarCommodityLeader: false,
    summaryNoteFa:
      'تورم ارزی ارزش جایگزینی خودرو و هزینه خسارت را افزایش می‌دهد، اما درآمد سرمایه‌گذاری ذخایر فنی بخشی از فشار را جبران می‌کند.',
  },
  {
    industry: 'BANK',
    labelFa: 'بانک‌ها و موسسات اعتباری',
    categoryFa: 'ریالی / نرخ بهره و ترازنامه ارزی',
    exportRevenueSharePct: 8,
    importedInputSharePct: 10,
    fxDebtExposurePct: 22,
    pricingPowerScore: 4,
    rateBasisFa: 'نرخ سود تسهیلات و وضعیت باز ارزی (Net FX Open Position)',
    isDollarCommodityLeader: false,
    summaryNoteFa:
      'بانک‌ها بر اساس وضعیت باز ارزی مثبت یا منفی و نسبت بدهی ارزی واکنش متفاوتی دارند و تحت تاثیر مستقیم سقف نرخ سود و تسعیر دارایی‌ها هستند.',
  },
];

export function simulateFxIndustrySensitivity(params: {
  baseUsdRial: number;
  simulatedUsdRial: number;
  marketUniverse: MarketUniverseStock[];
  analyzedCompanies: AnalyzedCompany[];
}): IndustryFxSensitivityResult[] {
  const { baseUsdRial, simulatedUsdRial, marketUniverse, analyzedCompanies } = params;
  const safeBase = baseUsdRial > 0 ? baseUsdRial : 1;
  const fxShockPct = ((simulatedUsdRial - safeBase) / safeBase) * 100;

  // Aggregate universe counts & caps by industry
  const countMap = new Map<IndustryType, number>();
  const capMap = new Map<IndustryType, number>();
  for (const s of marketUniverse) {
    countMap.set(s.industry, (countMap.get(s.industry) ?? 0) + 1);
    capMap.set(s.industry, (capMap.get(s.industry) ?? 0) + (s.marketCapRial || 0));
  }

  // Blend sample company empirical export/import shares when available
  const sampleStats = new Map<IndustryType, { exportSum: number; importSum: number; n: number }>();
  for (const ac of analyzedCompanies) {
    const latest = ac.company.statements[ac.company.statements.length - 1];
    const curr = sampleStats.get(ac.company.industry) ?? { exportSum: 0, importSum: 0, n: 0 };
    curr.exportSum += latest.exportRevenueSharePct ?? ac.company.modelAssumptions.fxSensitivityPct;
    curr.importSum += latest.importCostSharePct ?? 18;
    curr.n += 1;
    sampleStats.set(ac.company.industry, curr);
  }

  return INDUSTRY_FX_PROFILES.map((profile) => {
    const sample = sampleStats.get(profile.industry);
    const exportShare =
      sample && sample.n > 0
        ? Math.round(profile.exportRevenueSharePct * 0.6 + (sample.exportSum / sample.n) * 0.4)
        : profile.exportRevenueSharePct;
    const importShare =
      sample && sample.n > 0
        ? Math.round(profile.importedInputSharePct * 0.6 + (sample.importSum / sample.n) * 0.4)
        : profile.importedInputSharePct;

    const revElasticity = exportShare / 100;
    const costElasticity = importShare / 100;
    const fxDebtDrag = (profile.fxDebtExposurePct / 100) * 0.35;

    const pricingMultiplier = profile.pricingPowerScore >= 7 ? 1.05 : 0.72;
    const estimatedRevenueImpactPct = Number((fxShockPct * revElasticity).toFixed(1));
    // Operating leverage amplifies net spread when export revenue > imported input cost
    const netSpreadRatio = (revElasticity * pricingMultiplier - costElasticity * 0.85) * 1.45 - fxDebtDrag;
    const estimatedProfitImpactPct = Number((fxShockPct * netSpreadRatio).toFixed(1));
    const estimatedValuationImpactPct = Number((estimatedProfitImpactPct * 0.82).toFixed(1));

    const sensitivityRankScore = Number((netSpreadRatio * 100).toFixed(1));

    return {
      ...profile,
      exportRevenueSharePct: exportShare,
      importedInputSharePct: importShare,
      companiesCount: countMap.get(profile.industry) ?? 0,
      universeMarketCapRial: capMap.get(profile.industry) ?? 0,
      fxShockPct: Number(fxShockPct.toFixed(1)),
      estimatedRevenueImpactPct,
      estimatedProfitImpactPct,
      estimatedValuationImpactPct,
      sensitivityRankScore,
    };
  }).sort((a, b) => b.estimatedProfitImpactPct - a.estimatedProfitImpactPct);
}

export function computeGoldMacroGauge(snapshot: GoldMacroSnapshot): GoldGaugeEvaluation {
  const drivers: GoldGaugeDriver[] = [];
  let totalDelta = 0;

  // 1. US 10Y Real Rate (DFII10): Historically strongest inverse driver of Gold
  if (snapshot.us10yRealRatePct !== null) {
    const r = snapshot.us10yRealRatePct;
    let delta = 0;
    let signal: GoldGaugeDriver['signal'] = 'NEUTRAL';
    let expl = '';
    if (r <= 0.5) {
      delta = 18;
      signal = 'BULLISH';
      expl = 'نرخ بهره واقعی پایین یا منفی، هزینه فرصت نگهداری طلا را به حداقل رسانده است (محرک صعودی قوی).';
    } else if (r <= 1.6) {
      delta = 7;
      signal = 'BULLISH';
      expl = 'نرخ واقعی متعادل است و از تقاضای پوششی طلا حمایت می‌کند.';
    } else if (r <= 2.2) {
      delta = -4;
      signal = 'NEUTRAL';
      expl = 'نرخ بهره واقعی در سطح نسبتاً بالا قرار دارد و فشار ملایمی بر طلا وارد می‌کند.';
    } else {
      delta = -14;
      signal = 'BEARISH';
      expl = 'نرخ بهره واقعی بسیار بالا بازده اوراق خزانه بدون ریسک را جذاب کرده و باد مخالف طلا محسوب می‌شود.';
    }
    totalDelta += delta;
    drivers.push({
      key: 'DFII10',
      labelFa: 'نرخ بهره واقعی ۱۰ ساله آمریکا (DFII10)',
      currentValueLabel: `${r.toFixed(2)}٪`,
      signal,
      scoreDelta: delta,
      explanationFa: expl,
    });
  }

  // 2. US Dollar Index (DXY)
  if (snapshot.dxyIndex !== null) {
    const dxy = snapshot.dxyIndex;
    let delta = 0;
    let signal: GoldGaugeDriver['signal'] = 'NEUTRAL';
    let expl = '';
    if (dxy < 98) {
      delta = 12;
      signal = 'BULLISH';
      expl = 'تضعیف شاخص دلار (DXY زیر ۹۸) تقاضای جهانی کامودیتی‌ها و طلا را تقویت می‌کند.';
    } else if (dxy <= 103.5) {
      delta = 4;
      signal = 'BULLISH';
      expl = 'شاخص دلار در محدوده متعادل است و مانع اصلی پیش روی رشد اونس نیست.';
    } else if (dxy <= 106.5) {
      delta = -5;
      signal = 'NEUTRAL';
      expl = 'قدرت نسبی دلار فشار خفیفی روی نرخ دلاری طلا ایجاد کرده است.';
    } else {
      delta = -12;
      signal = 'BEARISH';
      expl = 'دلار بسیار قوی (بالای ۱۰۶٫۵) فشار نزولی محسوسی بر طلا و فلزات پایه وارد می‌کند.';
    }
    totalDelta += delta;
    drivers.push({
      key: 'DXY',
      labelFa: 'شاخص دلار جهانی (DXY)',
      currentValueLabel: dxy.toFixed(2),
      signal,
      scoreDelta: delta,
      explanationFa: expl,
    });
  }

  // 3. Monetary Policy Stance: Fed Funds (USINTR) vs US CPI YoY (USIRYY)
  if (snapshot.usFedFundsPct !== null && snapshot.usCpiYoYPct !== null) {
    const realPolicyGap = snapshot.usFedFundsPct - snapshot.usCpiYoYPct;
    let delta = 0;
    let signal: GoldGaugeDriver['signal'] = 'NEUTRAL';
    let expl = '';
    if (realPolicyGap <= 0) {
      delta = 10;
      signal = 'BULLISH';
      expl = 'نرخ بهره سیاست‌گذار پایین‌تر یا برابر با تورم است؛ محیط انبساطی به نفع طلا عمل می‌کند.';
    } else if (realPolicyGap <= 1.5) {
      delta = 3;
      signal = 'BULLISH';
      expl = 'فاصله محدود نرخ فدرال‌رزرو و تورم، فضای کاهش نرخ بهره در جلسات آتی را زنده نگه می‌دارد.';
    } else {
      delta = -8;
      signal = 'BEARISH';
      expl = 'سیاست پولی انقباضی شدید (فاصله بیش از ۱٫۵٪ بالاتر از تورم) جذابیت پول نقد را بالا برده است.';
    }
    totalDelta += delta;
    drivers.push({
      key: 'POLICY',
      labelFa: 'نرخ بهره فدرال‌رزرو در برابر تورم آمریکا (USINTR / USIRYY)',
      currentValueLabel: `${snapshot.usFedFundsPct.toFixed(2)}٪ / ${snapshot.usCpiYoYPct.toFixed(2)}٪`,
      signal,
      scoreDelta: delta,
      explanationFa: expl,
    });
  }

  // 4. US 10Y Nominal Treasury Yield (US10Y)
  if (snapshot.us10yYieldPct !== null) {
    const y = snapshot.us10yYieldPct;
    const delta = y < 3.8 ? 8 : y <= 4.4 ? 1 : -7;
    const signal: GoldGaugeDriver['signal'] = delta > 2 ? 'BULLISH' : delta < 0 ? 'BEARISH' : 'NEUTRAL';
    totalDelta += delta;
    drivers.push({
      key: 'US10Y',
      labelFa: 'بازده اوراق خزانه ۱۰ ساله آمریکا (US10Y)',
      currentValueLabel: `${y.toFixed(2)}٪`,
      signal,
      scoreDelta: delta,
      explanationFa:
        delta > 0
          ? 'کاهش یا ثبات بازده اوراق ۱۰ ساله فشار فروش بر طلا را کم می‌کند.'
          : 'رشد بازده اوراق خزانه رقیب بی‌ریسک قوی‌تری در برابر طلا ایجاد کرده است.',
    });
  }

  // 5. Institutional Gold ETF Flows ($B)
  {
    const etf = snapshot.goldEtfFlowBillionUsd;
    const delta = etf >= 5 ? 10 : etf >= 0 ? 4 : -8;
    const signal: GoldGaugeDriver['signal'] = etf >= 0 ? 'BULLISH' : 'BEARISH';
    totalDelta += delta;
    drivers.push({
      key: 'ETF',
      labelFa: 'خالص جریان ورود پول به ETFهای طلا (میلیارد دلار)',
      currentValueLabel: `${etf >= 0 ? '+' : ''}${etf.toFixed(1)}B $`,
      signal,
      scoreDelta: delta,
      explanationFa:
        etf >= 0
          ? 'ورود سرمایه نهادی به صندوق‌های پشتوانه طلا تقاضای سرمایه‌گذاری فیزیکی را تقویت کرده است.'
          : 'خروج سرمایه از ETFهای طلا نشانه احتیاط کوتاه‌مدت سرمایه‌گذاران غربی است.',
    });
  }

  // 6. Central Bank Annual Demand (Tonnes)
  {
    const cb = snapshot.centralBankDemandTonnesAnnual;
    const delta = cb >= 850 ? 12 : cb >= 500 ? 6 : -4;
    const signal: GoldGaugeDriver['signal'] = cb >= 500 ? 'BULLISH' : 'NEUTRAL';
    totalDelta += delta;
    drivers.push({
      key: 'CB',
      labelFa: 'خرید خالص بانک‌های مرکزی (تن در سال)',
      currentValueLabel: `${Math.round(cb)} تن`,
      signal,
      scoreDelta: delta,
      explanationFa:
        cb >= 850
          ? 'تقاضای تاریخی بانک‌های مرکزی (بالای ۸۵۰ تن) کف قیمتی مستحکمی زیر اونس جهانی ایجاد کرده است.'
          : 'تقاضای بانک‌های مرکزی در سطح متعارف تاریخی قرار دارد.',
    });
  }

  const rawScore = 50 + totalDelta;
  const score = Math.max(5, Math.min(96, Math.round(rawScore)));

  let regime: GoldGaugeEvaluation['regime'] = 'NEUTRAL';
  let regimeLabelFa = 'خنثی / نوسانی';
  if (score >= 76) {
    regime = 'STRONGLY_BULLISH';
    regimeLabelFa = 'بسیار صعودی (حمایت قوی کلان)';
  } else if (score >= 60) {
    regime = 'BULLISH';
    regimeLabelFa = 'صعودی ملایم';
  } else if (score >= 42) {
    regime = 'NEUTRAL';
    regimeLabelFa = 'خنثی / نوسانی';
  } else if (score >= 26) {
    regime = 'BEARISH';
    regimeLabelFa = 'نزولی ملایم';
  } else {
    regime = 'STRONGLY_BEARISH';
    regimeLabelFa = 'بسیار نزولی (فشار نرخ بهره و دلار)';
  }

  const goldSilverRatio =
    snapshot.goldUsdPerOz && snapshot.silverUsdPerOz && snapshot.silverUsdPerOz > 0
      ? Number((snapshot.goldUsdPerOz / snapshot.silverUsdPerOz).toFixed(1))
      : null;

  const copperGoldSignalFa =
    snapshot.goldUsdPerOz && snapshot.copperUsdPerLb
      ? goldSilverRatio !== null && goldSilverRatio > 85
        ? 'نسبت طلا به نقره بالا است (حالت تدافعی و پناهگاه امن)'
        : 'نسبت طلا به نقره و مس متعادل بوده و هم‌جهت با تقاضای صنعتی و پوششی است'
      : 'داده مقایسه مس و طلا در حال به‌روزرسانی است';

  const summaryFa = `امتیاز کلان چشم‌انداز طلا ${score} از ۱۰۰ (${regimeLabelFa}) برآورد شد. ترکیب تقاضای بانک‌های مرکزی، وضعیت نرخ بهره واقعی آمریکا (DFII10) و شاخص دلار جهانی (DXY) وزن اصلی این ارزیابی را تشکیل می‌دهند.`;

  return {
    score,
    regime,
    regimeLabelFa,
    goldSilverRatio,
    copperGoldSignalFa,
    drivers,
    summaryFa,
  };
}
