export type CurrencyUnit = 'TOMAN' | 'RIAL';

export type IndustryType =
  | 'MANUFACTURING'
  | 'PETROCHEMICAL'
  | 'REFINING'
  | 'METALS'
  | 'MINING'
  | 'BANK'
  | 'INSURANCE'
  | 'INVESTMENT'
  | 'HOLDING'
  | 'SERVICES';

export type MarketStatusCode =
  | 'PRE_OPEN'
  | 'OPEN'
  | 'PRE_CLOSE'
  | 'CLOSED'
  | 'OFFICIAL_HOLIDAY'
  | 'SPECIAL_HALT';

export type DataStatus = 'VALID' | 'STALE' | 'PARTIAL' | 'INVALID' | 'MANUAL';

export type LiquidityStatus = 'TRADABLE' | 'CAUTION' | 'NOT_TRADABLE';

export type QuadrantCategory =
  | 'HIGH_QUALITY_UNDERVALUED'
  | 'HIGH_QUALITY_OVERVALUED'
  | 'LOW_QUALITY_UNDERVALUED'
  | 'LOW_QUALITY_OVERVALUED'
  | 'NEEDS_REVIEW';

export interface DataProvenance {
  source: string;
  observedAt: string; // ISO UTC
  retrievedAt: string; // ISO UTC
  fiscalPeriod?: string;
  unit: string;
  dataStatus: DataStatus;
  reportVersion?: number;
  isRestated?: boolean;
  isDemoSeed?: boolean;
}

export interface MarketScheduleConfig {
  preOpenStart: string; // "08:45"
  preOpenEnd: string;   // "09:00"
  tradeStart: string;   // "09:00"
  preCloseStart: string;// "12:20"
  tradeEnd: string;     // "12:30"
  tradingDays: number[]; // JS weekday: 6=Sat, 0=Sun, 1=Mon, 2=Tue, 3=Wed
}

export interface MarketHoliday {
  id: string;
  gregorianDate: string; // YYYY-MM-DD
  jalaliDate: string;
  title: string;
  type: 'OFFICIAL_HOLIDAY' | 'SPECIAL_HALT';
}

export interface MarketStatusResult {
  code: MarketStatusCode;
  labelFa: string;
  tehranTimeStr: string;
  jalaliDateStr: string;
  weekdayFa: string;
  isTradingDay: boolean;
  holidayTitle?: string;
  timelineProgressPct: number; // 0..100 across 08:45..12:30
  elapsedMinutes: number;
  remainingMinutes: number;
  hasRemoteMismatch: boolean;
  remoteMismatchNote?: string;
}

export type ExchangeRateType =
  | 'FREE_MARKET_USD'
  | 'CENTER_REMITTANCE_USD' // نرخ حواله مرکز مبادله
  | 'CENTER_CASH_USD'       // نرخ اسکناس مرکز مبادله
  | 'CENTER_BUY_USD'
  | 'CENTER_SELL_USD';

export interface ExchangeRateRecord {
  id: string;
  currency: string; // 'USD'
  rateType: ExchangeRateType;
  rateValueRial: number; // Always stored internally in Rial
  unit: 'RIAL';
  source: string;
  observedAt: string;
  retrievedAt: string;
  isManual: boolean;
  isVerified: boolean;
  dataStatus: DataStatus;
  notes?: string;
}

export interface DailyTradePoint {
  date: string; // YYYY-MM-DD
  closePriceRial: number;
  tradeVolume: number;
  tradeValueRial: number;
  isHalted: boolean;
  hasBuyQueue: boolean;
  hasSellQueue: boolean;
  isLockedBuyQueue: boolean;
  isLockedSellQueue: boolean;
  queueVolume: number;
  queueValueRial: number;
  bestBidRial?: number;
  bestAskRial?: number;
  bidDepthValueRial?: number;
  askDepthValueRial?: number;
}

export interface LiquidityWeights {
  tradingValueStability: number;
  volumeAndTurnover: number;
  activeDays: number;
  lockedSellQueue: number;
  lockedBuyQueue: number;
  orderBookAndSpread: number;
  haltFrequency: number;
}

export interface LiquidityThresholds {
  minAvgValue20dRial: number;
  minMedianValue20dRial: number;
  minActiveDaysRatio: number;
  maxLockedSellRatio: number;
  minTradableScore: number;
  minCautionScore: number;
}

export interface LiquidityResult {
  score: number;
  status: LiquidityStatus;
  statusLabelFa: string;
  avgValue20dRial: number;
  avgValue60dRial: number;
  avgValue90dRial: number;
  medianValue20dRial: number;
  medianValue60dRial: number;
  valueStdDev20dRial: number;
  valueCV20d: number | null;
  avgVolume20d: number;
  avgVolume60d: number;
  freeFloatTurnover20d: number | null;
  freeFloatTurnover60d: number | null;
  freeFloatTurnover90d: number | null;
  activeDaysCount20d: number;
  activeDaysCount60d: number;
  activeDaysRatio60d: number;
  unadjustedActiveDaysRatio60d: number;
  hasOrderBookData: boolean;
  haltDaysCount60d: number;
  buyQueueDays60d: number;
  sellQueueDays60d: number;
  lockedBuyQueueDays60d: number;
  lockedSellQueueDays60d: number;
  lockedSellRatio60d: number;
  lockedBuyRatio60d: number;
  queuePressureRatio: number | null;
  bidAskSpreadPct: number | null;
  orderBookImbalance: number | null;
  hardFilterFailures: string[];
  subScores: Record<string, number | null>;
}

export interface FinancialStatementPeriod {
  periodLabel: string; // e.g., "1403"
  fiscalYearEndJalali: string;
  isConsolidated: boolean;
  isAudited: boolean;
  reportVersion: number;
  isRestated: boolean;
  // Income Statement (all in Rial)
  revenue: number;
  cogs: number;
  grossProfit: number;
  sgaExpenses: number;
  operatingIncome: number; // EBIT
  interestExpense: number;
  depreciationAmortization: number;
  nonOperatingIncome: number;
  assetSaleGain: number;
  fxGainLoss: number;
  investmentIncome: number;
  nonRecurringLosses: number;
  taxExpense: number;
  netIncome: number;
  netIncomeAttributableToParent: number;
  sharesOutstanding: number;
  // Balance Sheet (all in Rial)
  cashAndEquivalents: number;
  excessCash: number;
  accountsReceivable: number;
  inventory: number;
  currentAssets: number;
  fixedAssets: number;
  totalAssets: number;
  accountsPayable: number;
  currentLiabilities: number;
  shortTermDebt: number;
  longTermDebt: number;
  totalLiabilities: number;
  commonEquity: number;
  minorityInterest: number;
  preferredEquity: number;
  // Cash Flow (all in Rial)
  cfo: number;
  capex: number;
  dividendsPaid: number;
  // Industry specific optional fields
  exportRevenueSharePct?: number;
  importCostSharePct?: number;
  fxDebtRial?: number;
  fxAssetsRial?: number;
  // Banking
  netInterestIncome?: number;
  averageEarningAssets?: number;
  grossLoans?: number;
  nonPerformingLoans?: number;
  loanLossProvisions?: number;
  capitalAdequacyRatioPct?: number;
  // Insurance
  grossWrittenPremium?: number;
  netEarnedPremium?: number;
  claimsIncurred?: number;
  underwritingExpenses?: number;
  solvencyMarginPct?: number;
  // Holding / Investment
  listedPortfolioFairValueRial?: number;
  unlistedInvestmentsFairValueRial?: number;
  holdingDiscountPct?: number;
}

export interface AuditReportProfile {
  opinion: 'UNQUALIFIED' | 'QUALIFIED' | 'ADVERSE' | 'DISCLAIMER';
  opinionLabelFa: string;
  qualifiedClausesCount: number;
  emphasisOfMatterCount: number;
  goingConcernFlag: boolean;
  contingentLiabilitiesNote: string;
  relatedPartyTransactionsFlag: boolean;
  restatementFlag: boolean;
  doubtfulReceivablesFlag: boolean;
  scopeLimitationFlag: boolean;
  codalReferenceUrl?: string;
  summaryNotes: string[];
}

export interface MoatCategoryScore {
  category:
    | 'COST_ADVANTAGE'
    | 'BRAND_POWER'
    | 'SWITCHING_COSTS'
    | 'NETWORK_EFFECTS'
    | 'ECONOMIES_OF_SCALE'
    | 'REGULATORY_BARRIERS';
  labelFa: string;
  exists: boolean;
  strength: number; // 0..10
  evidence: string;
  source: string;
  durabilityYears: number;
  threats: string;
}

export interface CapitalAllocationProfile {
  dividendPolicySummary: string;
  reinvestmentQualityScore: number; // 0..10
  capitalRaiseDisciplineScore: number; // 0..10
  relatedPartyRiskScore: number; // 0..10 (10 = clean/low risk)
  notes: string;
}

export interface FinancialRatiosResult {
  roePct: number | null;
  roaPct: number | null;
  roicPct: number | null;
  nopatRial: number;
  investedCapitalRial: number;
  economicProfitRial: number | null;
  grossMarginPct: number | null;
  operatingMarginPct: number | null;
  netMarginPct: number | null;
  normalizedNetIncomeRial: number;
  nonRecurringAdjustmentRial: number;
  revenueCagr3yPct: number | null;
  operatingIncomeCagr3yPct: number | null;
  netIncomeCagr3yPct: number | null;
  epsGrowth3yPct: number | null;
  cfoGrowth3yPct: number | null;
  netMarginDeltaPct: number | null;
  debtRatioDeltaPct: number | null;
  realRevenueGrowthPct: number | null;
  realNetIncomeGrowthPct: number | null;
  cfoToNetIncome: number | null;
  fcfRial: number;
  accrualRatio: number | null;
  dsoDays: number | null;
  dioDays: number | null;
  dpoDays: number | null;
  cccDays: number | null;
  debtToEquity: number | null;
  debtRatioPct: number | null;
  netDebtRial: number;
  interestCoverage: number | null;
  currentRatio: number | null;
  quickRatio: number | null;
  reinvestmentRatePct: number | null;
  sustainableGrowthRatePct: number | null;
  dividendPayoutRatioPct: number | null;
  dividendCoverageFcf: number | null;
  workingCapitalWarnings: string[];
  // Banking & Insurance
  nimPct?: number | null;
  nplRatioPct?: number | null;
  coverageRatioPct?: number | null;
  lossRatioPct?: number | null;
  expenseRatioPct?: number | null;
  combinedRatioPct?: number | null;
}

export interface BusinessQualityResult {
  qualityScore: number; // 0..100
  qualityTier: 'HIGH' | 'MEDIUM' | 'LOW';
  pillarScores: {
    profitability: number;
    growthStability: number;
    fcfAndEarningsQuality: number;
    balanceSheetHealth: number;
    economicMoat: number;
    capitalAllocation: number;
    auditQuality: number;
  };
  redFlags: string[];
  strengths: string[];
  dataConfidencePct: number;
}

export interface OperationalDriverAssumptions {
  nominalCapacityUnits: number;
  practicalCapacityUnits: number;
  utilizationRatePct: number;
  salesToProductionRatioPct: number;
  baseSellingPriceRialPerUnit: number;
  fxRateRial: number;
  fxSensitivityPct: number; // Share of revenue linked to FX
  domesticInflationPct: number;
  sellingPriceGrowthPct: number;
  rawMaterialCostPctOfRev: number;
  energyCostPctOfRev: number;
  laborCostGrowthPct: number;
  overheadCostGrowthPct: number;
  capexPctOfRevenue: number;
  nwcPctOfDeltaRevenue: number;
  effectiveTaxRatePct: number;
  interestRateOnDebtPct: number;
  depreciationYears: number;
  payoutRatioPct: number;
}

export interface ProjectedYearRow {
  yearLabel: string;
  productionUnits: number;
  salesUnits: number;
  revenueRial: number;
  cogsRial: number;
  grossProfitRial: number;
  sgaRial: number;
  ebitdaRial: number;
  depreciationRial: number;
  ebitRial: number;
  interestExpenseRial: number;
  taxRial: number;
  netIncomeRial: number;
  capexRial: number;
  changeInNwcRial: number;
  cfoRial: number;
  fcffRial: number;
  dividendsRial: number;
  endingDebtRial: number;
  endingCashRial: number;
  endingEquityRial: number;
  endingTotalAssetsRial: number;
  balanceSheetGapRial: number;
}

export type ScenarioName = 'BEAR' | 'BASE' | 'BULL';

export interface ScenarioAssumptionOverrides {
  name: ScenarioName;
  labelFa: string;
  probabilityPct: number;
  fxRateRial: number;
  utilizationDeltaPct: number;
  sellingPriceGrowthDeltaPct: number;
  rawMaterialMarginDeltaPct: number;
  waccPct: number;
  terminalGrowthPct: number;
  capexDeltaPct: number;
}

export interface ValuationInputs {
  currentPriceRial: number;
  sharesOutstanding: number;
  netDebtRial: number;
  minorityInterestRial: number;
  preferredEquityRial: number;
  waccPct: number;
  terminalGrowthPct: number;
  costOfEquityPct: number;
  requiredMarginOfSafetyPct: number;
  peerMedianPE: number;
  peerMedianPB: number;
  peerMedianEvEbitda: number;
  forwardNetIncomeRial: number;
  normalizedNetIncomeRial: number;
  commonEquityRial: number;
  revenueRial: number;
  ebitdaRial: number;
  latestDpsRial: number;
  fcffForecastsRial: number[];
  // Optional insurance quality inputs
  combinedRatioPct?: number | null;
  solvencyMarginPct?: number | null;
  // Optional holding / SOTP
  navTotalRial?: number;
  holdingDiscountPct?: number;
  sotpSegments?: { name: string; method: string; fairValueRial: number; valueType?: 'EV' | 'EQUITY' }[];
  // Optional live TSETMC TTM EPS & P/E override for trailing P/E post-capital-increase accuracy
  liveTtmEpsRial?: number | null;
  liveTsetmcPE?: number | null;
}

export interface ValuationResult {
  marketCapRial: number;
  enterpriseValueRial: number;
  trailingPE: number | null;
  forwardPE: number | null;
  normalizedPE: number | null;
  priceToSales: number | null;
  priceToBook: number | null;
  evToEbitda: number | null;
  dividendYieldPct: number | null;
  earningsYieldPct: number | null;
  dcfEnterpriseValueRial: number | null;
  dcfEquityValueRial: number | null;
  dcfIntrinsicPerShareRial: number | null;
  terminalValueSharePct: number | null;
  ddmPerShareRial: number | null;
  navPerShareRial: number | null;
  peRelativePerShareRial: number | null;
  bookValuePerShareRial: number | null;
  priceToNav: number | null;
  sotpPerShareRial: number | null;
  primaryMethodUsed: string;
  primaryIntrinsicPerShareRial: number | null;
  marginOfSafetyPct: number | null;
  buyPriceThresholdRial: number | null;
  valuationScore: number; // 0..100
  isEconomicallyDistressed: boolean;
  warnings: string[];
}

export interface CompanyEntity {
  id: string;
  tsetmcInsCode: string;
  symbol: string;
  nameFa: string;
  market: 'BOURSE' | 'FARABOURSE';
  industry: IndustryType;
  industryLabelFa: string;
  currentPriceRial: number;
  dailyChangePct: number;
  sharesOutstanding: number;
  freeFloatPct: number;
  fxTypePreference: ExchangeRateType;
  isHalted: boolean;
  haltReason?: string;
  liveTtmEpsRial?: number | null;
  liveTsetmcPE?: number | null;
  epsUpdatedAt?: string | null;
  provenance: DataProvenance;
  tradeHistory: DailyTradePoint[];
  statements: FinancialStatementPeriod[]; // Ordered oldest -> newest
  auditReport: AuditReportProfile;
  moatProfile: MoatCategoryScore[];
  capitalAllocation: CapitalAllocationProfile;
  modelAssumptions: OperationalDriverAssumptions;
  scenarios: ScenarioAssumptionOverrides[];
  valuationParams: {
    waccPct: number;
    terminalGrowthPct: number;
    costOfEquityPct: number;
    requiredMosPct: number;
    peerMedianPE: number;
    peerMedianPB: number;
    peerMedianEvEbitda: number;
    inflationAssumptionPct: number;
    sotpSegments?: { name: string; method: string; fairValueRial: number; valueType?: 'EV' | 'EQUITY' }[];
  };
}

export interface AnalyzedCompany {
  company: CompanyEntity;
  liquidity: LiquidityResult;
  ratios: FinancialRatiosResult;
  quality: BusinessQualityResult;
  forecast: ProjectedYearRow[];
  valuation: ValuationResult;
  scenarioValues: {
    bearPerShareRial: number | null;
    basePerShareRial: number | null;
    bullPerShareRial: number | null;
    expectedValuePerShareRial: number | null;
  };
  quadrant: QuadrantCategory;
  quadrantLabelFa: string;
  reverseDcfImpliedRevenueGrowthPct: number | null;
}

export interface AuditFormulaMeta {
  id: string;
  nameFa: string;
  nameEn: string;
  definition: string;
  inputFields: string[];
  inputUnits: string;
  outputUnit: string;
  industryApplicability: string;
  calculationPeriod: string;
  missingDataRules: string;
  validationRules: string;
  version: string;
}

export interface AssetTimeSeries {
  id: string;
  nameFa: string;
  category: 'EQUITY' | 'FX' | 'GOLD' | 'REAL_ESTATE' | 'AUTO';
  qualityTier: 'EXACT_EXCHANGE' | 'MARKET_INDEX' | 'DEALER_BENCHMARK' | 'ESTIMATED_LISTING';
  qualityLabelFa: string;
  source: string;
  methodologyNote: string;
  unit: 'RIAL' | 'INDEX';
  points: { date: string; value: number; totalReturnValue?: number }[];
}

export interface DividendCalendarEvent {
  id: string;
  companyId: string;
  symbol: string;
  companyNameFa: string;
  eventType: 'AGM_DIVIDEND';
  agmDate: string; // ISO YYYY-MM-DD
  lastTradingDateBeforeHalt: string;
  haltDate: string;
  reopenDate: string;
  approvedDpsRial: number;
  epsRial: number;
  payoutRatioPct: number;
  paymentScheduleAnnouncedDate?: string;
  paymentWindowStart?: string;
  paymentWindowEnd?: string;
  paymentStatus: 'SCHEDULED' | 'ANNOUNCED' | 'PAYING' | 'PAID';
  codalUrl: string;
  source: string;
  notes: string;
  isManual: boolean;
}

export interface PortfolioHolding {
  id: string;
  symbol: string;
  companyId: string;
  shares: number;
  avgBuyPriceRial: number;
  buyDate: string;
  receivedDividendsRial: number;
  notes: string;
}

export interface MarketUniverseStock {
  insCode: string;
  symbol: string;
  nameFa: string;
  market: 'BOURSE' | 'FARABOURSE' | 'BASE_FARABOURSE';
  marketLabelFa: string;
  sectorCode: string;
  sectorNameFa: string;
  industry: IndustryType;
  lastPriceRial: number;
  closePriceRial: number;
  yesterdayPriceRial: number;
  dailyChangePct: number;
  sharesOutstanding: number;
  marketCapRial: number;
  dailyVolume: number;
  dailyValueRial: number;
  tradesCount: number;
  turnoverRatioPct: number;
  eps: number | null;
  pe: number | null;
  bidPriceRial: number;
  askPriceRial: number;
  bidAskSpreadPct: number | null;
  queueStatus: 'NONE' | 'BUY_QUEUE' | 'SELL_QUEUE' | 'HALTED';
  updatedAt: string;
}

export interface LiquidityUniverseFilterConfig {
  minDailyValueRial: number;
  minTradesCount: number;
  minDailyVolume: number;
  minTurnoverRatioPct: number;
  maxSpreadPct: number;
  excludeHalted: boolean;
  excludeLockedSellQueue: boolean;
  excludeLockedBuyQueue: boolean;
  markets: ('BOURSE' | 'FARABOURSE' | 'BASE_FARABOURSE')[];
}

export type ProxyMode = 'OFF' | 'MANUAL' | 'SYSTEM';

export interface ProxyConfig {
  mode: ProxyMode;
  url: string;
}

export type DashboardWidgetSpan = 1 | 2 | 3;

export interface DashboardWidgetConfig {
  id: string;
  span: DashboardWidgetSpan;
  order: number;
  settings?: Record<string, unknown>;
}

export interface DataSourceHealth {
  id: string;
  labelFa: string;
  critical: boolean;
  status: 'IDLE' | 'OK' | 'ERROR';
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  errorMessage: string | null;
  recordsCount?: number;
}

export interface UserSettings {
  currencyUnit: CurrencyUnit;
  theme: 'light' | 'dark';
  decimals: number;
  annualInflationRatePct?: number;
  primaryFreeFxSource: string;
  backupFreeFxSource: string;
  staleDataWarningHours: number;
  autoSyncIntervalMinutes?: number;
  proxyConfig?: ProxyConfig;
  dashboardWidgets?: DashboardWidgetConfig[];
  marketSchedule: MarketScheduleConfig;
  liquidityThresholds: LiquidityThresholds;
  quadrantThresholds: {
    highQualityMin: number;
    lowQualityMax: number;
    undervaluedMosMinPct: number;
    overvaluedMosMaxPct: number;
  };
  universeFilter?: LiquidityUniverseFilterConfig;
}

export interface IndustryFxElasticityProfile {
  industry: IndustryType;
  labelFa: string;
  categoryFa: string;
  exportRevenueSharePct: number;
  importedInputSharePct: number;
  fxDebtExposurePct: number;
  pricingPowerScore: number; // 0..10
  rateBasisFa: string;
  isDollarCommodityLeader: boolean;
  summaryNoteFa: string;
}

export interface IndustryFxSensitivityResult extends IndustryFxElasticityProfile {
  companiesCount: number;
  universeMarketCapRial: number;
  fxShockPct: number;
  estimatedRevenueImpactPct: number;
  estimatedProfitImpactPct: number;
  estimatedValuationImpactPct: number;
  sensitivityRankScore: number;
}

export interface GoldMacroSnapshot {
  updatedAt: string;
  goldUsdPerOz: number | null;
  goldChangePct: number | null;
  silverUsdPerOz: number | null;
  silverChangePct: number | null;
  copperUsdPerLb: number | null;
  copperChangePct: number | null;
  dxyIndex: number | null;
  dxyChangePct: number | null;
  us10yYieldPct: number | null;
  usFedFundsPct: number | null;
  usCpiYoYPct: number | null;
  us10yRealRatePct: number | null;
  goldEtfFlowBillionUsd: number;
  centralBankDemandTonnesAnnual: number;
  iranInflationYoYPct: number | null;
  iranInflationPointToPointPct?: number | null;
  iranInflationMonthlyPct?: number | null;
  sources: Record<string, string>;
}

export interface GoldGaugeDriver {
  key: string;
  labelFa: string;
  currentValueLabel: string;
  signal: 'BULLISH' | 'NEUTRAL' | 'BEARISH';
  scoreDelta: number;
  explanationFa: string;
}

export interface GoldGaugeEvaluation {
  score: number; // 0..100
  regime: 'STRONGLY_BULLISH' | 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'STRONGLY_BEARISH';
  regimeLabelFa: string;
  goldSilverRatio: number | null;
  copperGoldSignalFa: string;
  drivers: GoldGaugeDriver[];
  summaryFa: string;
}
