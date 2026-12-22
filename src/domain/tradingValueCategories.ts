import { rialToHemmat, toPersianDigits } from './currency';
import { formatJalaliDate, getJalaliMonthName, toJalali } from './jalali';
import type { ChartGranularity } from './marketSeries';
import type { MarketChartTimeRange } from './widgets';

export const TRADING_VALUE_CATEGORY_KEYS = [
  'eq',
  'rt',
  'ef',
  'lv',
  'fi',
  'gd',
  'sv',
  'cm',
  'db',
  'op',
  'be',
  'bl',
  'un',
] as const;

export type TradingValueCategoryKey = (typeof TRADING_VALUE_CATEGORY_KEYS)[number];

export const DEFAULT_TRADING_VALUE_CATEGORIES: TradingValueCategoryKey[] = [
  'eq',
  'rt',
  'ef',
  'lv',
];

export type TradingValueCategoryGroup = 'DEFAULT' | 'FUNDS' | 'DEBT_DERIV' | 'BLOCK_OTHER';

export interface TradingValueCategoryMeta {
  key: TradingValueCategoryKey;
  labelFa: string;
  shortDescFa: string;
  group: TradingValueCategoryGroup;
  color: string;
  defaultActive: boolean;
  noteFa?: string;
}

export const TRADING_VALUE_CATEGORIES: TradingValueCategoryMeta[] = [
  {
    key: 'eq',
    labelFa: 'سهام عادی',
    shortDescFa: 'تابلوی اصلی بورس، فرابورس و پایه',
    group: 'DEFAULT',
    color: '#0f766e',
    defaultActive: true,
  },
  {
    key: 'rt',
    labelFa: 'حق تقدم',
    shortDescFa: 'معاملات خرد حق تقدم سهام',
    group: 'DEFAULT',
    color: '#0d9488',
    defaultActive: true,
  },
  {
    key: 'ef',
    labelFa: 'صندوق سهامی و مختلط',
    shortDescFa: 'سهامی، مختلط و بخشی',
    group: 'DEFAULT',
    color: '#0284c7',
    defaultActive: true,
  },
  {
    key: 'lv',
    labelFa: 'صندوق اهرمی',
    shortDescFa: 'صندوق‌های سرمایه‌گذاری اهرمی',
    group: 'DEFAULT',
    color: '#4f46e5',
    defaultActive: true,
  },
  {
    key: 'fi',
    labelFa: 'صندوق درآمد ثابت',
    shortDescFa: 'درآمد ثابت و بازارگردانی',
    group: 'FUNDS',
    color: '#0ea5e9',
    defaultActive: false,
  },
  {
    key: 'gd',
    labelFa: 'صندوق و گواهی طلا',
    shortDescFa: 'صندوق‌های طلا و گواهی سکه/شمش',
    group: 'FUNDS',
    color: '#d97706',
    defaultActive: false,
  },
  {
    key: 'sv',
    labelFa: 'صندوق و گواهی نقره',
    shortDescFa: 'صندوق‌ها و اوراق مبتنی بر نقره',
    group: 'FUNDS',
    color: '#64748b',
    defaultActive: false,
  },
  {
    key: 'cm',
    labelFa: 'کالایی، انرژی و سایر صندوق‌ها',
    shortDescFa: 'کالایی، انرژی، املاک، زعفران و صندوق‌درصندوق',
    group: 'FUNDS',
    color: '#ea580c',
    defaultActive: false,
  },
  {
    key: 'db',
    labelFa: 'اوراق بدهی',
    shortDescFa: 'اخزا، اراد، مرابحه و اجاره',
    group: 'DEBT_DERIV',
    color: '#7c3aed',
    defaultActive: false,
    noteFa: 'شامل معاملات عمده دولتی و توافق بازخرید (ممکن است مقیاس نمودار را بسیار بزرگ کند).',
  },
  {
    key: 'op',
    labelFa: 'مشتقه (آپشن و آتی)',
    shortDescFa: 'اختیار معامله، آتی و گواهی‌های مشتقه',
    group: 'DEBT_DERIV',
    color: '#db2777',
    defaultActive: false,
  },
  {
    key: 'be',
    labelFa: 'بلوکی و فرعی سهام',
    shortDescFa: 'بلوکی، عمده و جبرانی سهام و حق تقدم',
    group: 'BLOCK_OTHER',
    color: '#059669',
    defaultActive: false,
  },
  {
    key: 'bl',
    labelFa: 'بلوکی و فرعی صندوق‌ها',
    shortDescFa: 'بلوکی، عمده و جبرانی صندوق‌ها و سایر اوراق',
    group: 'BLOCK_OTHER',
    color: '#0891b2',
    defaultActive: false,
  },
  {
    key: 'un',
    labelFa: 'سایر / نامشخص',
    shortDescFa: 'اوراق طبقه‌بندی‌نشده (نزدیک به ۰٪ در ۱۰ سال)',
    group: 'BLOCK_OTHER',
    color: '#94a3b8',
    defaultActive: false,
  },
];

export const TRADING_VALUE_CATEGORY_MAP: Record<TradingValueCategoryKey, TradingValueCategoryMeta> =
  Object.fromEntries(TRADING_VALUE_CATEGORIES.map((c) => [c.key, c])) as Record<
    TradingValueCategoryKey,
    TradingValueCategoryMeta
  >;

export type TradingValueTuple = [number, number];

export interface TradingValueDayRecord {
  eq?: TradingValueTuple;
  rt?: TradingValueTuple;
  ef?: TradingValueTuple;
  lv?: TradingValueTuple;
  fi?: TradingValueTuple;
  gd?: TradingValueTuple;
  sv?: TradingValueTuple;
  cm?: TradingValueTuple;
  db?: TradingValueTuple;
  op?: TradingValueTuple;
  be?: TradingValueTuple;
  bl?: TradingValueTuple;
  un?: TradingValueTuple;
  /** Number of active instruments seen by TSETMC on this day */
  n?: number;
}

export interface TradingValueHistoryDataset {
  version: number;
  source: string;
  categories: TradingValueCategoryKey[];
  defaultActiveCategories: TradingValueCategoryKey[];
  tupleFormat: string;
  updatedAt: string;
  tradingDaysCount: number;
  records: Record<string, TradingValueDayRecord>;
}

export interface LiveTradingValueExtra {
  date: string;
  dailyValueRial: number | null;
  dailyValueSource?: string;
}

export interface TradingValueSeriesPoint {
  date: string;
  jalaliLabel: string;
  jalaliTooltipLabel: string;
  granularity: ChartGranularity;
  dailyValHemmat: number;
  totalValHemmat: number;
  dailyValueRial: number | null;
  totalValueRial: number | null;
  avgDailyVolume: number;
  totalVolume: number;
  /** Total market trading days recorded in this bucket (across any category) */
  tradingDaysCount: number;
  /** Days inside this bucket where at least one selected category had value > 0 */
  activeDaysCount: number;
  isMissingData: boolean;
  isMissingFlow: boolean;
  missingFlowReasonFa?: string;
  isLiveFallback?: boolean;
}

export interface TradingValueRangeSummary {
  avgDailyValueRial: number | null;
  avgDailyValHemmat: number;
  totalValueRial: number;
  totalValHemmat: number;
  avgDailyVolume: number;
  activeDaysCount: number;
  totalMarketDaysCount: number;
  peakHemmat: number;
  peakLabelFa: string | null;
  categoryTotalsRial: Record<TradingValueCategoryKey, number>;
  categoryAvgDailyHemmat: Record<TradingValueCategoryKey, number>;
  firstDate: string | null;
  lastDate: string | null;
}

export interface TradingValueSeriesResult {
  points: TradingValueSeriesPoint[];
  summary: TradingValueRangeSummary;
  granularity: ChartGranularity;
  missingBucketsCount: number;
}

const VALID_KEY_SET = new Set<string>(TRADING_VALUE_CATEGORY_KEYS);

export function normalizeSelectedCategories(raw: unknown): TradingValueCategoryKey[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_TRADING_VALUE_CATEGORIES];
  }
  const seen = new Set<TradingValueCategoryKey>();
  const out: TradingValueCategoryKey[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_KEY_SET.has(item)) {
      const k = item as TradingValueCategoryKey;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
  }
  // Return in canonical order so UI/tests stay deterministic
  return TRADING_VALUE_CATEGORY_KEYS.filter((k) => seen.has(k));
}

export function sumDayCategories(
  day: TradingValueDayRecord | undefined,
  categories: readonly TradingValueCategoryKey[]
): { valueRial: number; volume: number; hasAny: boolean } {
  if (!day || categories.length === 0) {
    return { valueRial: 0, volume: 0, hasAny: false };
  }
  let valueRial = 0;
  let volume = 0;
  let hasAny = false;
  for (const key of categories) {
    const tuple = day[key];
    if (!tuple || !Array.isArray(tuple)) continue;
    const v = Number(tuple[0] ?? 0);
    const q = Number(tuple[1] ?? 0);
    if (Number.isFinite(v) && v > 0) {
      valueRial += v;
      hasAny = true;
    }
    if (Number.isFinite(q) && q > 0) {
      volume += q;
    }
  }
  return { valueRial, volume, hasAny };
}

function createZeroCategoryTotals(): Record<TradingValueCategoryKey, number> {
  return {
    eq: 0,
    rt: 0,
    ef: 0,
    lv: 0,
    fi: 0,
    gd: 0,
    sv: 0,
    cm: 0,
    db: 0,
    op: 0,
    be: 0,
    bl: 0,
    un: 0,
  };
}

function getRangeCutoffDate(anchorDateStr: string, range: MarketChartTimeRange): string {
  const anchorMs = new Date(`${anchorDateStr.slice(0, 10)}T12:00:00Z`).getTime();
  const daysMap: Record<MarketChartTimeRange, number> = {
    '1W': 7,
    '1M': 30,
    '1Y': 365,
    '3Y': 365 * 3,
    '5Y': 365 * 5,
    '10Y': 365 * 10,
  };
  return new Date(anchorMs - daysMap[range] * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Formats share/unit volume into compact Persian representation (میلیارد / میلیون سهم/واحد).
 */
export function formatCompactVolumeFa(vol: number | null | undefined): string {
  if (vol === null || vol === undefined || !Number.isFinite(vol) || vol <= 0) {
    return toPersianDigits('0');
  }
  const fmt = (n: number, digits: number) =>
    toPersianDigits(n.toFixed(digits)).replace('.', '٫');
  if (vol >= 1e9) {
    return `${fmt(vol / 1e9, 2)} میلیارد`;
  }
  if (vol >= 1e6) {
    return `${fmt(vol / 1e6, 1)} میلیون`;
  }
  if (vol >= 1e3) {
    return `${fmt(vol / 1e3, 1)} هزار`;
  }
  return toPersianDigits(Math.round(vol).toLocaleString('en-US')).replace(/,/g, '٬');
}

/**
 * Builds the continuous trading value & volume series for any selected subset of the 13 categories.
 * - `1W`, `1M`: daily trading records (`DAILY`)
 * - `1Y`, `3Y`, `5Y`, `10Y`: continuous Jalali calendar months (`MONTHLY`: 12 / 36 / 60 / 120 buckets)
 *   where each bar shows the arithmetic mean per active trading day in that month.
 */
export function buildTradingValueSeries(params: {
  dataset: TradingValueHistoryDataset;
  categories: readonly TradingValueCategoryKey[];
  range: MarketChartTimeRange;
  liveExtras?: LiveTradingValueExtra[];
}): TradingValueSeriesResult {
  const { dataset, range, liveExtras = [] } = params;
  const selected = normalizeSelectedCategories([...params.categories]);
  const granularity: ChartGranularity = range === '1W' || range === '1M' ? 'DAILY' : 'MONTHLY';

  const datasetDates = Object.keys(dataset.records).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (datasetDates.length === 0) {
    return {
      points: [],
      summary: {
        avgDailyValueRial: null,
        avgDailyValHemmat: 0,
        totalValueRial: 0,
        totalValHemmat: 0,
        avgDailyVolume: 0,
        activeDaysCount: 0,
        totalMarketDaysCount: 0,
        peakHemmat: 0,
        peakLabelFa: null,
        categoryTotalsRial: createZeroCategoryTotals(),
        categoryAvgDailyHemmat: createZeroCategoryTotals(),
        firstDate: null,
        lastDate: null,
      },
      granularity,
      missingBucketsCount: 0,
    };
  }

  const maxDatasetDate = datasetDates[datasetDates.length - 1];
  const hasEquityDefault = selected.includes('eq');

  // Optionally merge live TSETMC overview totals for days strictly newer than the bundled dataset
  const liveByDate = new Map<string, number>();
  if (hasEquityDefault && liveExtras.length > 0) {
    for (const extra of liveExtras) {
      if (
        extra.date > maxDatasetDate &&
        extra.dailyValueSource === 'TSETMC' &&
        extra.dailyValueRial !== null &&
        Number.isFinite(extra.dailyValueRial) &&
        extra.dailyValueRial > 0
      ) {
        liveByDate.set(extra.date, extra.dailyValueRial);
      }
    }
  }

  const allDates = Array.from(new Set([...datasetDates, ...liveByDate.keys()])).sort();
  const latestDateStr = allDates[allDates.length - 1];
  const cutoffIso = getRangeCutoffDate(latestDateStr, range);

  // Compute per-category totals across the requested range (so checkboxes show accurate range shares)
  const categoryTotalsRial = createZeroCategoryTotals();
  const categoryActiveDays = createZeroCategoryTotals();

  const monthsWindowMap: Record<'1Y' | '3Y' | '5Y' | '10Y', number> = {
    '1Y': 12,
    '3Y': 36,
    '5Y': 60,
    '10Y': 120,
  };

  let continuousMonths: Array<{ jy: number; jm: number; key: string }> = [];
  let rangeStartKey = '';
  if (granularity === 'MONTHLY') {
    const totalMonths = monthsWindowMap[range as '1Y' | '3Y' | '5Y' | '10Y'];
    const latestJ = toJalali(latestDateStr);
    continuousMonths = [];
    for (let offset = totalMonths - 1; offset >= 0; offset--) {
      const totalIdx = latestJ.jy * 12 + (latestJ.jm - 1) - offset;
      const jy = Math.floor(totalIdx / 12);
      const jm = (totalIdx % 12) + 1;
      continuousMonths.push({ jy, jm, key: `${jy}-${String(jm).padStart(2, '0')}` });
    }
    rangeStartKey = continuousMonths[0]?.key ?? '';
  }

  const inRangeDates =
    granularity === 'DAILY'
      ? allDates.filter((d) => d >= cutoffIso)
      : allDates.filter((d) => {
          const { jy, jm } = toJalali(d);
          const key = `${jy}-${String(jm).padStart(2, '0')}`;
          return key >= rangeStartKey;
        });

  let totalValueRial = 0;
  let totalVolume = 0;
  let activeDaysCount = 0;
  let totalMarketDaysCount = 0;

  for (const dt of inRangeDates) {
    const rec = dataset.records[dt];
    totalMarketDaysCount += 1;
    if (rec) {
      for (const k of TRADING_VALUE_CATEGORY_KEYS) {
        const tuple = rec[k];
        if (tuple && Number(tuple[0]) > 0) {
          categoryTotalsRial[k] += Number(tuple[0]);
          categoryActiveDays[k] += 1;
        }
      }
      const sum = sumDayCategories(rec, selected);
      if (sum.hasAny) {
        totalValueRial += sum.valueRial;
        totalVolume += sum.volume;
        activeDaysCount += 1;
      }
    } else if (liveByDate.has(dt)) {
      const liveVal = liveByDate.get(dt)!;
      totalValueRial += liveVal;
      activeDaysCount += 1;
    }
  }

  const categoryAvgDailyHemmat = createZeroCategoryTotals();
  for (const k of TRADING_VALUE_CATEGORY_KEYS) {
    const days = categoryActiveDays[k];
    categoryAvgDailyHemmat[k] =
      days > 0 ? Number(rialToHemmat(categoryTotalsRial[k] / days).toFixed(2)) : 0;
  }

  let points: TradingValueSeriesPoint[] = [];

  if (granularity === 'DAILY') {
    const targetDates = inRangeDates.length > 0 ? inRangeDates : allDates.slice(-5);
    points = targetDates.map((dt) => {
      const { jy, jm, jd } = toJalali(dt);
      const shortDate = toPersianDigits(`${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`);
      const fullDate = formatJalaliDate(dt);
      const rec = dataset.records[dt];
      if (rec) {
        const sum = sumDayCategories(rec, selected);
        const hemmat = sum.hasAny ? Number(rialToHemmat(sum.valueRial).toFixed(2)) : 0;
        return {
          date: dt,
          jalaliLabel: shortDate,
          jalaliTooltipLabel: `${fullDate} (${toPersianDigits(jd)} ${getJalaliMonthName(jm)} ${toPersianDigits(jy)})`,
          granularity: 'DAILY',
          dailyValHemmat: hemmat,
          totalValHemmat: hemmat,
          dailyValueRial: sum.hasAny ? sum.valueRial : null,
          totalValueRial: sum.hasAny ? sum.valueRial : null,
          avgDailyVolume: sum.volume,
          totalVolume: sum.volume,
          tradingDaysCount: 1,
          activeDaysCount: sum.hasAny ? 1 : 0,
          isMissingData: false,
          isMissingFlow: !sum.hasAny,
          missingFlowReasonFa:
            selected.length === 0
              ? 'هیچ دسته‌ای انتخاب نشده است؛ حداقل یک گزینه از زیر نمودار را تیک بزنید.'
              : !sum.hasAny
              ? 'در این روز معاملاتی، معامله‌ای برای دسته‌های انتخاب‌شده ثبت نشده است.'
              : undefined,
        };
      }
      const liveVal = liveByDate.get(dt)!;
      const hemmat = Number(rialToHemmat(liveVal).toFixed(2));
      return {
        date: dt,
        jalaliLabel: shortDate,
        jalaliTooltipLabel: `${fullDate} (${toPersianDigits(jd)} ${getJalaliMonthName(jm)} ${toPersianDigits(jy)})`,
        granularity: 'DAILY',
        dailyValHemmat: hemmat,
        totalValHemmat: hemmat,
        dailyValueRial: liveVal,
        totalValueRial: liveVal,
        avgDailyVolume: 0,
        totalVolume: 0,
        tradingDaysCount: 1,
        activeDaysCount: 1,
        isMissingData: false,
        isMissingFlow: false,
        isLiveFallback: true,
      };
    });
  } else {
    // Group all dates by Jalali month key
    const buckets = new Map<string, string[]>();
    for (const dt of allDates) {
      const { jy, jm } = toJalali(dt);
      const key = `${jy}-${String(jm).padStart(2, '0')}`;
      const list = buckets.get(key);
      if (list) {
        list.push(dt);
      } else {
        buckets.set(key, [dt]);
      }
    }

    points = continuousMonths.map(({ jy, jm, key }) => {
      const shortMonth = toPersianDigits(`${jy}/${String(jm).padStart(2, '0')}`);
      const monthName = getJalaliMonthName(jm);
      const dates = buckets.get(key) ?? [];

      if (dates.length === 0) {
        return {
          date: '',
          jalaliLabel: shortMonth,
          jalaliTooltipLabel: `${monthName} ${toPersianDigits(jy)} (بدون روز معاملاتی)`,
          granularity: 'MONTHLY',
          dailyValHemmat: 0,
          totalValHemmat: 0,
          dailyValueRial: null,
          totalValueRial: null,
          avgDailyVolume: 0,
          totalVolume: 0,
          tradingDaysCount: 0,
          activeDaysCount: 0,
          isMissingData: true,
          isMissingFlow: true,
          missingFlowReasonFa:
            'هیچ روز معاملاتی در این ماه برای داده‌های موجود ثبت نشده است (مقدار ۰ برای حفظ کامل محور زمانی نمایش داده شده است).',
        };
      }

      let monthVal = 0;
      let monthVol = 0;
      let monthActiveDays = 0;
      let usedLiveFallback = false;

      for (const dt of dates) {
        const rec = dataset.records[dt];
        if (rec) {
          const sum = sumDayCategories(rec, selected);
          if (sum.hasAny) {
            monthVal += sum.valueRial;
            monthVol += sum.volume;
            monthActiveDays += 1;
          }
        } else if (liveByDate.has(dt)) {
          monthVal += liveByDate.get(dt)!;
          monthActiveDays += 1;
          usedLiveFallback = true;
        }
      }

      const avgDayVal = monthActiveDays > 0 ? Math.round(monthVal / monthActiveDays) : null;
      const avgDayVol = monthActiveDays > 0 ? Math.round(monthVol / monthActiveDays) : 0;
      const hasFlow = monthActiveDays > 0 && avgDayVal !== null && avgDayVal > 0;

      return {
        date: dates[dates.length - 1],
        jalaliLabel: shortMonth,
        jalaliTooltipLabel: hasFlow
          ? `${monthName} ${toPersianDigits(jy)} (${toPersianDigits(monthActiveDays)} از ${toPersianDigits(dates.length)} روز دارای معامله)`
          : `${monthName} ${toPersianDigits(jy)} (${toPersianDigits(dates.length)} روز بازار)`,
        granularity: 'MONTHLY',
        dailyValHemmat: hasFlow ? Number(rialToHemmat(avgDayVal).toFixed(2)) : 0,
        totalValHemmat: hasFlow ? Number(rialToHemmat(monthVal).toFixed(2)) : 0,
        dailyValueRial: hasFlow ? avgDayVal : null,
        totalValueRial: hasFlow ? monthVal : null,
        avgDailyVolume: avgDayVol,
        totalVolume: monthVol,
        tradingDaysCount: dates.length,
        activeDaysCount: monthActiveDays,
        isMissingData: false,
        isMissingFlow: !hasFlow,
        isLiveFallback: usedLiveFallback,
        missingFlowReasonFa:
          selected.length === 0
            ? 'هیچ دسته‌ای انتخاب نشده است؛ حداقل یک گزینه از زیر نمودار را تیک بزنید.'
            : !hasFlow
            ? 'در این ماه، برای دسته‌های انتخاب‌شده معامله‌ای ثبت نشده است (تعطیلی معاملات این گروه یا نبود داده‌ٔ فعال در بازه).'
            : undefined,
      };
    });
  }

  let peakHemmat = 0;
  let peakLabelFa: string | null = null;
  let missingBucketsCount = 0;
  for (const pt of points) {
    if (pt.isMissingFlow || pt.isMissingData) missingBucketsCount += 1;
    if (pt.dailyValHemmat > peakHemmat) {
      peakHemmat = pt.dailyValHemmat;
      peakLabelFa = pt.jalaliLabel;
    }
  }

  const avgDailyValueRial = activeDaysCount > 0 ? Math.round(totalValueRial / activeDaysCount) : null;
  const avgDailyVolume = activeDaysCount > 0 ? Math.round(totalVolume / activeDaysCount) : 0;

  return {
    points,
    summary: {
      avgDailyValueRial,
      avgDailyValHemmat:
        avgDailyValueRial !== null ? Number(rialToHemmat(avgDailyValueRial).toFixed(2)) : 0,
      totalValueRial,
      totalValHemmat: Number(rialToHemmat(totalValueRial).toFixed(1)),
      avgDailyVolume,
      activeDaysCount,
      totalMarketDaysCount,
      peakHemmat,
      peakLabelFa,
      categoryTotalsRial,
      categoryAvgDailyHemmat,
      firstDate: inRangeDates[0] ?? null,
      lastDate: inRangeDates[inRangeDates.length - 1] ?? null,
    },
    granularity,
    missingBucketsCount,
  };
}
