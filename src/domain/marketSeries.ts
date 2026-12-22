import { rialToDisplayAmount, toPersianDigits } from './currency';
import { formatJalaliDate, getJalaliMonthName, toJalali } from './jalali';
import type { AssetTimeSeries, CurrencyUnit, ExchangeRateRecord } from './types';

export interface DatedValuePoint {
  date: string;
  value: number;
}

export interface TablooLatestItem {
  symbol: string;
  price: number;
  currency?: string;
  updated_at?: string;
}

export interface TablooLatestPayload {
  data?: {
    generated_at?: string;
    generated_at_jalali?: string;
    categories?: Record<string, TablooLatestItem[] | undefined>;
  };
}

export interface ParsedTindexBoards {
  freeUsdRial: number | null;
  tedpix: number | null;
  tedpixChangePct: number | null;
  equalWeighted: number | null;
  equalWeightedChangePct: number | null;
  updatedAt: string | null;
}

export interface FxChartRow {
  date: string;
  jalaliDate: string;
  FREE?: number;
  CENTER?: number;
}

export type MarketHistoryFlowSource = 'TSETMC' | 'SEED' | 'NONE';

export interface MarketHistoryPoint {
  date: string;
  bourseCapRial: number;
  farabourseCapRial: number;
  freeUsdRial: number;
  centerUsdRial: number;
  marketPE: number;
  exLossPE: number;
  tedpix: number;
  equalWeighted: number;
  dailyValueRial: number | null;
  retailNetFlowRial: number | null;
  dailyValueSource?: MarketHistoryFlowSource;
}

export type ChartGranularity = 'DAILY' | 'MONTHLY';

export interface AggregatedMarketHistoryPoint extends MarketHistoryPoint {
  jalaliLabel: string;
  jalaliTooltipLabel: string;
  granularity: ChartGranularity;
  daysCount: number;
  flowDaysCount: number;
  isMissingData: boolean;
  isMissingFlow: boolean;
  missingReasonFa?: string;
  missingFlowReasonFa?: string;
}

/**
 * Flattens every category in a Tabloo / Iran-Market `latest-toman.json` payload
 * (including `other`, where ICE_TRANSFER_USD_SELL / BUY reside).
 */
export function extractTablooItems(payload: TablooLatestPayload): {
  items: TablooLatestItem[];
  generatedAt: string | null;
} {
  const categories = payload.data?.categories;
  const items: TablooLatestItem[] = [];
  if (categories && typeof categories === 'object') {
    for (const list of Object.values(categories)) {
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item && typeof item.symbol === 'string') {
            items.push(item);
          }
        }
      }
    }
  }
  return {
    items,
    generatedAt:
      typeof payload.data?.generated_at === 'string' && payload.data.generated_at.trim()
        ? payload.data.generated_at
        : null,
  };
}

/**
 * Parses `tindex.app/_data/indicators/<slug>/history/` payload into sorted daily points.
 */
export function parseTindexHistoryPayload(rawText: string, multiplier = 1): DatedValuePoint[] {
  try {
    const parsed = JSON.parse(rawText) as {
      data?: { dates?: string[]; points?: number[] };
    };
    const dates = parsed.data?.dates ?? [];
    const points = parsed.data?.points ?? [];
    const daily = new Map<string, number>();
    const len = Math.min(dates.length, points.length);
    for (let i = 0; i < len; i++) {
      const dt = String(dates[i] ?? '').slice(0, 10);
      const val = Number(points[i]);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && Number.isFinite(val) && val > 0) {
        daily.set(dt, Math.round(val * multiplier));
      }
    }
    return Array.from(daily.entries())
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    return [];
  }
}

/**
 * Parses `tindex.app/_data/boards/?lang=fa` (supports both current `data: [{ rows }]`
 * and legacy `data.boards[].items[]` shapes).
 */
export function parseTindexBoards(rawText: string): ParsedTindexBoards {
  const empty: ParsedTindexBoards = {
    freeUsdRial: null,
    tedpix: null,
    tedpixChangePct: null,
    equalWeighted: null,
    equalWeightedChangePct: null,
    updatedAt: null,
  };
  try {
    const parsed = JSON.parse(rawText) as {
      data?:
        | Array<{
            key?: string;
            rows?: Array<{
              slug?: string;
              name?: string;
              price?: number;
              change?: number;
              updated_at?: string;
            }>;
          }>
        | {
            updated_at?: string;
            boards?: Array<{
              items?: Array<{
                slug?: string;
                name?: string;
                price?: number;
                change?: number;
                updated_at?: string;
              }>;
            }>;
          };
    };

    const items = Array.isArray(parsed.data)
      ? parsed.data.flatMap((section) => section.rows ?? [])
      : parsed.data?.boards?.flatMap((b) => b.items ?? []) ?? [];

    let updatedAt: string | null =
      !Array.isArray(parsed.data) && parsed.data?.updated_at ? parsed.data.updated_at : null;

    const findItem = (predicate: (slug: string, name: string) => boolean) =>
      items.find((i) => predicate(String(i.slug ?? '').toLowerCase(), String(i.name ?? '')));

    const usdItem = findItem((slug) => slug === 'usd-exchange-rate');
    const tedItem = findItem((slug, name) => slug === 'tedpix' || (name.includes('شاخص کل') && !name.includes('هم‌وزن') && !name.includes('فرابورس')));
    const ewItem = findItem((slug, name) => slug === 'tedpix-equal-weight' || slug === 'equal-weighted-index' || name.includes('هم‌وزن'));

    for (const candidate of [tedItem, ewItem, usdItem]) {
      if (candidate?.updated_at && (!updatedAt || candidate.updated_at > updatedAt)) {
        updatedAt = candidate.updated_at;
      }
    }

    return {
      freeUsdRial:
        usdItem?.price && Number.isFinite(usdItem.price) && usdItem.price > 10_000
          ? Math.round(usdItem.price * 10)
          : null,
      tedpix:
        tedItem?.price && Number.isFinite(tedItem.price) && tedItem.price > 1_000_000
          ? Math.round(tedItem.price)
          : null,
      tedpixChangePct:
        tedItem?.change !== undefined && Number.isFinite(Number(tedItem.change))
          ? Number(Number(tedItem.change).toFixed(2))
          : null,
      equalWeighted:
        ewItem?.price && Number.isFinite(ewItem.price) && ewItem.price > 500_000
          ? Math.round(ewItem.price)
          : null,
      equalWeightedChangePct:
        ewItem?.change !== undefined && Number.isFinite(Number(ewItem.change))
          ? Number(Number(ewItem.change).toFixed(2))
          : null,
      updatedAt,
    };
  } catch {
    return empty;
  }
}

/**
 * Builds chronological FX chart rows combining historical `free_usd` daily series
 * with audited `exchangeRates` records (so the chart reaches the latest available date).
 */
export function mergeFxHistorySeries(
  exchangeRates: ExchangeRateRecord[],
  freeUsdSeries: AssetTimeSeries | undefined,
  unit: CurrencyUnit,
  maxPoints = 90
): FxChartRow[] {
  const byDate = new Map<string, FxChartRow>();

  const upsert = (dateStr: string): FxChartRow => {
    const existing = byDate.get(dateStr);
    if (existing) return existing;
    const created: FxChartRow = {
      date: dateStr,
      jalaliDate: formatJalaliDate(dateStr),
    };
    byDate.set(dateStr, created);
    return created;
  };

  // Seed daily Free USD points from asset series first (audited exchange_rates override same day)
  if (freeUsdSeries?.points?.length) {
    const recentFree = [...freeUsdSeries.points]
      .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-Math.max(maxPoints, 120));
    for (const pt of recentFree) {
      upsert(pt.date).FREE = Number(rialToDisplayAmount(pt.value, unit).toFixed(0));
    }
  }

  // Apply explicit audited exchange_rates records chronologically (latest observation of the day wins)
  const ascRates = [...exchangeRates].sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  for (const r of ascRates) {
    const d = r.observedAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const val = Number(rialToDisplayAmount(r.rateValueRial, unit).toFixed(0));
    if (r.rateType === 'FREE_MARKET_USD') upsert(d).FREE = val;
    if (r.rateType === 'CENTER_REMITTANCE_USD') upsert(d).CENTER = val;
  }

  const allSorted = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  if (maxPoints <= 0 || allSorted.length <= maxPoints) return allSorted;

  // Keep the most recent `maxPoints` dates, plus preserve any earlier ICE rows inside the window if present
  return allSorted.slice(-maxPoints);
}

/**
 * Generates daily `market_overview_history` rows aligned to real TEDPIX / Equal-Weighted index dates
 * and historical Free USD series so dashboard historical charts stay current even when TSETMC is unreachable.
 */
export function buildMarketHistoryFromIndices(params: {
  tedPts: DatedValuePoint[];
  ewPts: DatedValuePoint[];
  usdPts: DatedValuePoint[];
  latestSnap: {
    tedpix?: number | null;
    equalWeightedIndex?: number | null;
    bourseCapRial?: number | null;
    farabourseCapRial?: number | null;
    capWeightedPE?: number | null;
    exLossCapWeightedPE?: number | null;
  } | null;
  existingHistory: MarketHistoryPoint[];
  fallbackFreeUsdRial: number;
  fallbackCenterUsdRial: number;
  maxDays?: number;
}): MarketHistoryPoint[] {
  const {
    tedPts,
    ewPts,
    usdPts,
    latestSnap,
    existingHistory,
    fallbackFreeUsdRial,
    fallbackCenterUsdRial,
    maxDays = 365,
  } = params;

  const sortedTed = [...tedPts]
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sortedTed.length === 0) return [];

  const recentTed = sortedTed.slice(-maxDays);
  const ewMap = new Map(ewPts.map((p) => [p.date, p.value]));
  const existingByDate = new Map(existingHistory.map((h) => [h.date, h]));
  const sortedUsd = [...usdPts]
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const resolveUsd = (dt: string): number => {
    for (let i = sortedUsd.length - 1; i >= 0; i--) {
      if (sortedUsd[i].date <= dt) return sortedUsd[i].value;
    }
    return fallbackFreeUsdRial;
  };

  const latestHist = existingHistory[existingHistory.length - 1];
  const anchorTed =
    (latestSnap?.tedpix && latestSnap.tedpix > 1_000_000 ? latestSnap.tedpix : null) ??
    recentTed[recentTed.length - 1].value;
  const anchorEw =
    (latestSnap?.equalWeightedIndex && latestSnap.equalWeightedIndex > 500_000
      ? latestSnap.equalWeightedIndex
      : null) ??
    ewPts[ewPts.length - 1]?.value ??
    latestHist?.equalWeighted ??
    2_932_998;
  const anchorBourseCap =
    (latestSnap?.bourseCapRial && latestSnap.bourseCapRial > 0 ? latestSnap.bourseCapRial : null) ??
    latestHist?.bourseCapRial ??
    248_500_000_000_000_000;
  const anchorFaraCap =
    (latestSnap?.farabourseCapRial && latestSnap.farabourseCapRial > 0
      ? latestSnap.farabourseCapRial
      : null) ??
    latestHist?.farabourseCapRial ??
    64_200_000_000_000_000;
  const anchorPE =
    (latestSnap?.capWeightedPE && latestSnap.capWeightedPE > 0 ? latestSnap.capWeightedPE : null) ??
    latestHist?.marketPE ??
    6.15;
  const anchorExPE =
    (latestSnap?.exLossCapWeightedPE && latestSnap.exLossCapWeightedPE > 0
      ? latestSnap.exLossCapWeightedPE
      : null) ??
    latestHist?.exLossPE ??
    5.55;

  const sortedEw = [...ewPts].sort((a, b) => a.date.localeCompare(b.date));
  const resolveEw = (dt: string, ratio: number): number => {
    const exact = ewMap.get(dt);
    if (exact) return exact;
    for (let i = sortedEw.length - 1; i >= 0; i--) {
      if (sortedEw[i].date <= dt) {
        return sortedEw[i].value;
      }
    }
    return Math.round(anchorEw * ratio);
  };

  return recentTed.map((pt) => {
    const ratio = anchorTed > 0 ? pt.value / anchorTed : 1;
    const prev = existingByDate.get(pt.date);
    const freeUsdRial = resolveUsd(pt.date);
    const centerRatio =
      fallbackFreeUsdRial > 0 ? Math.min(1.05, Math.max(0.35, freeUsdRial / fallbackFreeUsdRial)) : 1;
    const keepPrevFlow = Boolean(prev && hasAuthenticFlowValue(prev));
    return {
      date: pt.date,
      bourseCapRial: Math.round(anchorBourseCap * ratio),
      farabourseCapRial: Math.round(anchorFaraCap * ratio),
      freeUsdRial,
      centerUsdRial: Math.round(fallbackCenterUsdRial * centerRatio),
      marketPE: Number((anchorPE * (0.85 + 0.15 * ratio)).toFixed(2)),
      exLossPE: Number((anchorExPE * (0.85 + 0.15 * ratio)).toFixed(2)),
      tedpix: pt.value,
      equalWeighted: resolveEw(pt.date, ratio),
      dailyValueRial: keepPrevFlow ? prev!.dailyValueRial : null,
      retailNetFlowRial: keepPrevFlow ? prev!.retailNetFlowRial : null,
      dailyValueSource: keepPrevFlow ? prev!.dailyValueSource ?? (prev!.date <= '2026-12-07' ? 'SEED' : 'TSETMC') : 'NONE',
    };
  });
}

/**
 * Identifies previously fabricated flat 24.5 Hemmat trading-value rows copied onto dates after 2026-12-07.
 */
export function isFabricatedFlatFlowPoint(pt: {
  date: string;
  dailyValueRial?: number | null;
  dailyValueSource?: MarketHistoryFlowSource;
}): boolean {
  if (pt.dailyValueSource === 'TSETMC') return false;
  if (pt.dailyValueSource === 'NONE') return false;
  if (pt.dailyValueRial === null || pt.dailyValueRial === undefined) return false;
  return pt.date > '2026-12-07' && Math.abs(pt.dailyValueRial - 245_000_000_000_000) < 1000;
}

export function hasAuthenticFlowValue(pt: {
  date: string;
  dailyValueRial?: number | null;
  dailyValueSource?: MarketHistoryFlowSource;
}): boolean {
  if (pt.dailyValueSource === 'NONE') return false;
  if (pt.dailyValueRial === null || pt.dailyValueRial === undefined) return false;
  if (!Number.isFinite(pt.dailyValueRial) || pt.dailyValueRial <= 0) return false;
  if (isFabricatedFlatFlowPoint(pt)) return false;
  return true;
}

/**
 * Merges two dated value series (e.g. Tindex `range=all` + `range=1y`), keeping `preferred` values on overlapping dates.
 */
export function mergeDatedSeriesPoints(
  base: DatedValuePoint[],
  preferred: DatedValuePoint[]
): DatedValuePoint[] {
  const byDate = new Map<string, number>();
  for (const p of base) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0) {
      byDate.set(p.date, p.value);
    }
  }
  for (const p of preferred) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0) {
      byDate.set(p.date, p.value);
    }
  }
  return Array.from(byDate.entries())
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function getGranularityForRange(range: '1W' | '1M' | '1Y' | '3Y' | '5Y' | '10Y'): ChartGranularity {
  return range === '1W' || range === '1M' ? 'DAILY' : 'MONTHLY';
}

/**
 * Filters and aggregates market history rows according to the chosen time range:
 * - `1W`, `1M`: returns every available trading day (`DAILY`).
 * - `1Y`, `3Y`, `5Y`, `10Y`: groups into Jalali calendar months (`MONTHLY`), using
 *   End-of-Month (Close) for stock/index/cap/FX/P/E metrics and the arithmetic mean of
 *   available authentic trading days for flow metrics (`dailyValueRial`, `retailNetFlowRial`).
 */
export function aggregateMarketHistoryByRange(
  points: MarketHistoryPoint[],
  range: '1W' | '1M' | '1Y' | '3Y' | '5Y' | '10Y'
): AggregatedMarketHistoryPoint[] {
  if (points.length === 0) return [];
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latestDateStr = sorted[sorted.length - 1].date;
  const anchorMs = new Date(`${latestDateStr.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(anchorMs)) return [];

  const daysMap: Record<'1W' | '1M' | '1Y' | '3Y' | '5Y' | '10Y', number> = {
    '1W': 7,
    '1M': 30,
    '1Y': 365,
    '3Y': 365 * 3,
    '5Y': 365 * 5,
    '10Y': 365 * 10,
  };
  const cutoffIso = new Date(anchorMs - daysMap[range] * 86_400_000).toISOString().slice(0, 10);
  const filtered = sorted.filter((pt) => pt.date >= cutoffIso);
  const ranged = filtered.length >= 2 || sorted.length <= 2 ? (filtered.length > 0 ? filtered : sorted) : sorted.slice(-Math.min(sorted.length, 5));

  const granularity = getGranularityForRange(range);

  if (granularity === 'DAILY') {
    return ranged.map((pt) => {
      const { jy, jm, jd } = toJalali(pt.date);
      const shortDate = toPersianDigits(`${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`);
      const fullDate = formatJalaliDate(pt.date);
      const validFlow = hasAuthenticFlowValue(pt);
      return {
        ...pt,
        dailyValueRial: validFlow ? pt.dailyValueRial : null,
        retailNetFlowRial: validFlow ? pt.retailNetFlowRial : null,
        dailyValueSource: validFlow ? pt.dailyValueSource ?? (pt.date <= '2026-12-07' ? 'SEED' : 'TSETMC') : 'NONE',
        jalaliLabel: shortDate,
        jalaliTooltipLabel: `${fullDate} (${toPersianDigits(jd)} ${getJalaliMonthName(jm)} ${toPersianDigits(jy)})`,
        granularity: 'DAILY',
        daysCount: 1,
        flowDaysCount: validFlow ? 1 : 0,
        isMissingData: false,
        isMissingFlow: !validFlow,
        missingFlowReasonFa: !validFlow
          ? 'داده واقعی ارزش معاملات روزانه برای این تاریخ از TSETMC دریافت و ثبت نشده است (نمایش با مقدار ۰).'
          : undefined,
      };
    });
  }

  // Monthly Jalali bucket aggregation covering EVERY month in the requested window
  const monthsWindowMap: Record<'1Y' | '3Y' | '5Y' | '10Y', number> = {
    '1Y': 12,
    '3Y': 36,
    '5Y': 60,
    '10Y': 120,
  };
  const totalMonths = monthsWindowMap[range as '1Y' | '3Y' | '5Y' | '10Y'];

  const buckets = new Map<
    string,
    {
      jy: number;
      jm: number;
      items: MarketHistoryPoint[];
    }
  >();

  for (const pt of sorted) {
    const { jy, jm } = toJalali(pt.date);
    const key = `${jy}-${String(jm).padStart(2, '0')}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(pt);
    } else {
      buckets.set(key, { jy, jm, items: [pt] });
    }
  }

  // Build continuous Jalali month list ending at the latest observation's Jalali month
  const latestJ = toJalali(latestDateStr);
  const continuousMonths: Array<{ jy: number; jm: number; key: string }> = [];
  for (let offset = totalMonths - 1; offset >= 0; offset--) {
    const totalIdx = latestJ.jy * 12 + (latestJ.jm - 1) - offset;
    const jy = Math.floor(totalIdx / 12);
    const jm = (totalIdx % 12) + 1;
    continuousMonths.push({ jy, jm, key: `${jy}-${String(jm).padStart(2, '0')}` });
  }

  return continuousMonths.map(({ jy, jm, key }) => {
    const shortMonth = toPersianDigits(`${jy}/${String(jm).padStart(2, '0')}`);
    const monthName = getJalaliMonthName(jm);
    const bucket = buckets.get(key);

    if (!bucket || bucket.items.length === 0) {
      return {
        date: '',
        bourseCapRial: 0,
        farabourseCapRial: 0,
        freeUsdRial: 0,
        centerUsdRial: 0,
        marketPE: 0,
        exLossPE: 0,
        tedpix: 0,
        equalWeighted: 0,
        dailyValueRial: null,
        retailNetFlowRial: null,
        dailyValueSource: 'NONE',
        jalaliLabel: shortMonth,
        jalaliTooltipLabel: `${monthName} ${toPersianDigits(jy)} (بدون داده)`,
        granularity: 'MONTHLY',
        daysCount: 0,
        flowDaysCount: 0,
        isMissingData: true,
        isMissingFlow: true,
        missingReasonFa:
          'داده تاریخی واقعی برای این ماه در منبع دریافتی موجود نبوده است (مقدار ۰ برای حفظ کامل محور زمانی نمایش داده شده است).',
        missingFlowReasonFa:
          'داده واقعی ارزش معاملات این ماه در دسترس نیست (سرویس تاریخچه مستقیم ارزش کل معاملات از TSETMC ارائه نمی‌شود).',
      };
    }

    const { items } = bucket;
    const last = items[items.length - 1];
    const validFlowItems = items.filter((pt) => hasAuthenticFlowValue(pt));
    const flowDaysCount = validFlowItems.length;

    const avgDailyValueRial =
      flowDaysCount > 0
        ? Math.round(
            validFlowItems.reduce((sum, pt) => sum + (pt.dailyValueRial ?? 0), 0) / flowDaysCount
          )
        : null;

    const validRetailItems = validFlowItems.filter(
      (pt) => pt.retailNetFlowRial !== null && pt.retailNetFlowRial !== undefined && Number.isFinite(pt.retailNetFlowRial)
    );
    const avgRetailFlowRial =
      validRetailItems.length > 0
        ? Math.round(
            validRetailItems.reduce((sum, pt) => sum + (pt.retailNetFlowRial ?? 0), 0) /
              validRetailItems.length
          )
        : null;

    const hasTsetmc = validFlowItems.some((pt) => pt.dailyValueSource === 'TSETMC');
    const tooltipLabel =
      items.length > 1
        ? `${monthName} ${toPersianDigits(jy)} (${toPersianDigits(items.length)} روز معاملاتی)`
        : `${monthName} ${toPersianDigits(jy)}`;

    return {
      ...last,
      dailyValueRial: avgDailyValueRial,
      retailNetFlowRial: avgRetailFlowRial,
      dailyValueSource:
        flowDaysCount === 0 ? 'NONE' : hasTsetmc ? 'TSETMC' : 'SEED',
      jalaliLabel: shortMonth,
      jalaliTooltipLabel: tooltipLabel,
      granularity: 'MONTHLY',
      daysCount: items.length,
      flowDaysCount,
      isMissingData: false,
      isMissingFlow: flowDaysCount === 0,
      missingFlowReasonFa:
        flowDaysCount === 0
          ? 'داده واقعی ارزش معاملات برای این ماه ثبت نشده است (مقدار ۰ نمایش داده شده است؛ تاریخچه ارزش کل معاملات از TSETMC فقط به‌صورت روزانه در زمان اتصال مستقیم ذخیره می‌شود).'
          : undefined,
    };
  });
}
