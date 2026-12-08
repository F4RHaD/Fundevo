import Decimal from 'decimal.js';
import type {
  DailyTradePoint,
  LiquidityResult,
  LiquidityStatus,
  LiquidityThresholds,
  LiquidityWeights,
} from './types';

export const DEFAULT_LIQUIDITY_WEIGHTS: LiquidityWeights = {
  tradingValueStability: 25,
  volumeAndTurnover: 15,
  activeDays: 15,
  lockedSellQueue: 20,
  lockedBuyQueue: 5,
  orderBookAndSpread: 10,
  haltFrequency: 10,
};

export const DEFAULT_LIQUIDITY_THRESHOLDS: LiquidityThresholds = {
  minAvgValue20dRial: 15_000_000_000,   // 1.5 میلیارد تومان
  minMedianValue20dRial: 8_000_000_000, // 800 میلیون تومان
  minActiveDaysRatio: 0.75,
  maxLockedSellRatio: 0.30,
  minTradableScore: 60,
  minCautionScore: 40,
};

function mean(vals: number[]): number {
  if (vals.length === 0) return 0;
  let sum = new Decimal(0);
  for (const v of vals) sum = sum.plus(v);
  return sum.div(vals.length).toNumber();
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return new Decimal(sorted[mid - 1]).plus(sorted[mid]).div(2).toNumber();
  }
  return sorted[mid];
}

function stdDev(vals: number[]): number {
  if (vals.length <= 1) return 0;
  const avg = mean(vals);
  let sumSq = new Decimal(0);
  for (const v of vals) {
    const diff = new Decimal(v).minus(avg);
    sumSq = sumSq.plus(diff.pow(2));
  }
  return sumSq.div(vals.length).sqrt().toNumber();
}

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

export function evaluateLiquidity(params: {
  history: DailyTradePoint[]; // Ordered oldest -> newest
  sharesOutstanding: number;
  freeFloatPct: number;
  isCurrentlyHalted: boolean;
  weights?: LiquidityWeights;
  thresholds?: LiquidityThresholds;
}): LiquidityResult {
  const weights = params.weights ?? DEFAULT_LIQUIDITY_WEIGHTS;
  const thresholds = params.thresholds ?? DEFAULT_LIQUIDITY_THRESHOLDS;
  const freeFloatShares = new Decimal(params.sharesOutstanding || 0)
    .times(params.freeFloatPct || 0)
    .div(100)
    .toNumber();

  const w20 = params.history.slice(-20);
  const w60 = params.history.slice(-60);
  const w90 = params.history.slice(-90);

  const eligible60 = w60.filter((d) => !d.isHalted);
  const eligible20 = w20.filter((d) => !d.isHalted);
  const eligible90 = w90.filter((d) => !d.isHalted);

  const values20 = eligible20.map((d) => d.tradeValueRial);
  const values60 = eligible60.map((d) => d.tradeValueRial);
  const values90 = eligible90.map((d) => d.tradeValueRial);

  const avgValue20dRial = mean(values20);
  const avgValue60dRial = mean(values60);
  const avgValue90dRial = mean(values90);
  const medianValue20dRial = median(values20);
  const medianValue60dRial = median(values60);
  const valueStdDev20dRial = stdDev(values20);
  const valueCV20d = avgValue20dRial > 0 ? valueStdDev20dRial / avgValue20dRial : null;

  const avgVolume20d = mean(eligible20.map((d) => d.tradeVolume));
  const avgVolume60d = mean(eligible60.map((d) => d.tradeVolume));

  const sumVol20 = eligible20.reduce((acc, d) => acc + d.tradeVolume, 0);
  const sumVol60 = eligible60.reduce((acc, d) => acc + d.tradeVolume, 0);
  const sumVol90 = eligible90.reduce((acc, d) => acc + d.tradeVolume, 0);

  const freeFloatTurnover20d = freeFloatShares > 0 ? (sumVol20 / freeFloatShares) * 100 : null;
  const freeFloatTurnover60d = freeFloatShares > 0 ? (sumVol60 / freeFloatShares) * 100 : null;
  const freeFloatTurnover90d = freeFloatShares > 0 ? (sumVol90 / freeFloatShares) * 100 : null;

  const activeDaysCount20d = eligible20.filter((d) => d.tradeVolume > 0).length;
  const activeDaysCount60d = eligible60.filter((d) => d.tradeVolume > 0).length;
  const activeDaysRatio60d = eligible60.length > 0 ? activeDaysCount60d / eligible60.length : 0;
  const unadjustedActiveDaysRatio60d = w60.length > 0 ? activeDaysCount60d / w60.length : 0;
  const haltDaysCount60d = w60.filter((d) => d.isHalted).length;
  const haltRatio60d = w60.length > 0 ? haltDaysCount60d / w60.length : 0;

  const buyQueueDays60d = eligible60.filter((d) => d.hasBuyQueue).length;
  const sellQueueDays60d = eligible60.filter((d) => d.hasSellQueue).length;
  const lockedBuyQueueDays60d = eligible60.filter((d) => d.isLockedBuyQueue).length;
  const lockedSellQueueDays60d = eligible60.filter((d) => d.isLockedSellQueue).length;

  const lockedSellRatio60d = eligible60.length > 0 ? lockedSellQueueDays60d / eligible60.length : 1;
  const lockedBuyRatio60d = eligible60.length > 0 ? lockedBuyQueueDays60d / eligible60.length : 0;

  const latest = w60[w60.length - 1];
  const queuePressureRatio =
    latest && avgVolume20d > 0 && latest.queueVolume > 0 ? latest.queueVolume / avgVolume20d : 0;

  let bidAskSpreadPct: number | null = null;
  let orderBookImbalance: number | null = null;
  if (latest?.bestBidRial && latest?.bestAskRial && latest.bestAskRial >= latest.bestBidRial) {
    const mid = (latest.bestBidRial + latest.bestAskRial) / 2;
    if (mid > 0) {
      bidAskSpreadPct = ((latest.bestAskRial - latest.bestBidRial) / mid) * 100;
    }
  }
  if (
    latest?.bidDepthValueRial !== undefined &&
    latest?.askDepthValueRial !== undefined &&
    latest.bidDepthValueRial + latest.askDepthValueRial > 0
  ) {
    orderBookImbalance =
      (latest.bidDepthValueRial - latest.askDepthValueRial) /
      (latest.bidDepthValueRial + latest.askDepthValueRial);
  }
  const hasOrderBookData = bidAskSpreadPct !== null;

  // Hard Filters (NOTE: single-day trading halt is informational only and never disqualifies historical liquidity)
  const hardFilterFailures: string[] = [];
  if (w20.length < 10 || eligible60.length < 15) {
    hardFilterFailures.push('سابقه معاملاتی کافی برای ارزیابی نقدشوندگی وجود ندارد');
  }
  if (haltRatio60d > 0.35) {
    hardFilterFailures.push(
      `توقف‌های مکرر یا طولانی (${(haltRatio60d * 100).toFixed(0)}٪ روزهای ۶۰ روز اخیر) نقدشوندگی را مختل کرده است`
    );
  }
  if (activeDaysRatio60d < thresholds.minActiveDaysRatio) {
    hardFilterFailures.push(
      `نسبت روزهای دارای معامله مؤثر (${(activeDaysRatio60d * 100).toFixed(0)}٪) پایین‌تر از حداقل مجاز است`
    );
  }
  if (lockedSellRatio60d > thresholds.maxLockedSellRatio) {
    hardFilterFailures.push(
      `سابقه قفل‌شدن در صف فروش (${(lockedSellRatio60d * 100).toFixed(0)}٪ روزها) بیش از حد مجاز است`
    );
  }
  if (medianValue20dRial < thresholds.minMedianValue20dRial) {
    hardFilterFailures.push('میانه ارزش معاملات ۲۰ روزه پایین‌تر از حداقل آستانه قابلیت معامله است');
  }
  if (avgValue20dRial > 0 && medianValue20dRial < avgValue20dRial * 0.25) {
    hardFilterFailures.push('ارزش معاملات به‌شدت ناپایدار و وابسته به چند روز استثنایی است');
  }

  // Sub-scores (0..100 each)
  // 1. Trading value & stability (benchmark ~100B Rial = 10B Toman median -> 100)
  const valRatio = medianValue20dRial / Math.max(1, thresholds.minMedianValue20dRial * 8);
  const baseValScore = clamp(Math.sqrt(Math.max(0, valRatio)) * 100);
  const stabilityPenalty = valueCV20d !== null && valueCV20d > 1.2 ? clamp((valueCV20d - 1.2) * 25, 0, 40) : 0;
  const tradingValueStabilityScore = clamp(baseValScore - stabilityPenalty);

  // 2. Volume & Free Float Turnover (benchmark 12% 60d turnover -> 100)
  const turnover60 = freeFloatTurnover60d ?? 0;
  const volumeAndTurnoverScore = clamp((turnover60 / 12) * 100);

  // 3. Active trading days (blends eligible days ratio & unadjusted calendar presence)
  const activeDaysScore = clamp((activeDaysRatio60d * 0.7 + unadjustedActiveDaysRatio60d * 0.3) * 100);

  // 4. Locked Sell Queue (0% -> 100, >=35% -> 0)
  const lockedSellQueueScore = clamp(100 - (lockedSellRatio60d / 0.35) * 100);

  // 5. Locked Buy Queue (0% -> 100, >=40% -> 20)
  const lockedBuyQueueScore = clamp(100 - (lockedBuyRatio60d / 0.4) * 80);

  // 6. Order Book & Spread (re-normalized out when missing so no fake 70 is injected)
  const orderBookScore: number | null = hasOrderBookData
    ? clamp(100 - (bidAskSpreadPct as number) * 20)
    : null;

  // 7. Halt Frequency (0 halts in 60d -> 100, >=12 halts -> 0)
  const haltFrequencyScore = clamp(100 - (haltDaysCount60d / 12) * 100);

  const activeOrderBookWeight = orderBookScore !== null ? weights.orderBookAndSpread : 0;
  const totalWeight =
    weights.tradingValueStability +
    weights.volumeAndTurnover +
    weights.activeDays +
    weights.lockedSellQueue +
    weights.lockedBuyQueue +
    activeOrderBookWeight +
    weights.haltFrequency;

  const weightedScore =
    (tradingValueStabilityScore * weights.tradingValueStability +
      volumeAndTurnoverScore * weights.volumeAndTurnover +
      activeDaysScore * weights.activeDays +
      lockedSellQueueScore * weights.lockedSellQueue +
      lockedBuyQueueScore * weights.lockedBuyQueue +
      (orderBookScore ?? 0) * activeOrderBookWeight +
      haltFrequencyScore * weights.haltFrequency) /
    Math.max(1, totalWeight);

  const finalScore = Number(clamp(weightedScore).toFixed(1));

  let status: LiquidityStatus = 'TRADABLE';
  if (hardFilterFailures.length > 0 || finalScore < thresholds.minCautionScore) {
    status = 'NOT_TRADABLE';
  } else if (finalScore < thresholds.minTradableScore || avgValue20dRial < thresholds.minAvgValue20dRial) {
    status = 'CAUTION';
  }

  const statusLabelFa =
    status === 'TRADABLE'
      ? 'قابل معامله'
      : status === 'CAUTION'
      ? 'نیازمند احتیاط'
      : 'غیرقابل قبول برای غربالگری';

  return {
    score: finalScore,
    status,
    statusLabelFa,
    avgValue20dRial,
    avgValue60dRial,
    avgValue90dRial,
    medianValue20dRial,
    medianValue60dRial,
    valueStdDev20dRial,
    valueCV20d: valueCV20d !== null ? Number(valueCV20d.toFixed(2)) : null,
    avgVolume20d,
    avgVolume60d,
    freeFloatTurnover20d: freeFloatTurnover20d !== null ? Number(freeFloatTurnover20d.toFixed(2)) : null,
    freeFloatTurnover60d: freeFloatTurnover60d !== null ? Number(freeFloatTurnover60d.toFixed(2)) : null,
    freeFloatTurnover90d: freeFloatTurnover90d !== null ? Number(freeFloatTurnover90d.toFixed(2)) : null,
    activeDaysCount20d,
    activeDaysCount60d,
    activeDaysRatio60d: Number((activeDaysRatio60d * 100).toFixed(1)),
    unadjustedActiveDaysRatio60d: Number((unadjustedActiveDaysRatio60d * 100).toFixed(1)),
    hasOrderBookData,
    haltDaysCount60d,
    buyQueueDays60d,
    sellQueueDays60d,
    lockedBuyQueueDays60d,
    lockedSellQueueDays60d,
    lockedSellRatio60d: Number((lockedSellRatio60d * 100).toFixed(1)),
    lockedBuyRatio60d: Number((lockedBuyRatio60d * 100).toFixed(1)),
    queuePressureRatio: queuePressureRatio !== null ? Number(queuePressureRatio.toFixed(2)) : null,
    bidAskSpreadPct: bidAskSpreadPct !== null ? Number(bidAskSpreadPct.toFixed(2)) : null,
    orderBookImbalance: orderBookImbalance !== null ? Number(orderBookImbalance.toFixed(2)) : null,
    hardFilterFailures,
    subScores: {
      tradingValueStability: Number(tradingValueStabilityScore.toFixed(1)),
      volumeAndTurnover: Number(volumeAndTurnoverScore.toFixed(1)),
      activeDays: Number(activeDaysScore.toFixed(1)),
      lockedSellQueue: Number(lockedSellQueueScore.toFixed(1)),
      lockedBuyQueue: Number(lockedBuyQueueScore.toFixed(1)),
      orderBookAndSpread: orderBookScore !== null ? Number(orderBookScore.toFixed(1)) : null,
      haltFrequency: Number(haltFrequencyScore.toFixed(1)),
    },
  };
}
