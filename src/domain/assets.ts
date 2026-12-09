import Decimal from 'decimal.js';
import type { AssetTimeSeries, DividendCalendarEvent } from './types';
import { formatJalaliDate } from './jalali';

export interface AssetComparisonRow {
  id: string;
  nameFa: string;
  qualityTier: AssetTimeSeries['qualityTier'];
  qualityLabelFa: string;
  source: string;
  startingValue: number;
  endingValue: number;
  returnPct: number;
  finalCapitalRial: number;
  totalReturnPct?: number;
  totalReturnFinalCapitalRial?: number;
}

export function computeAssetComparison(params: {
  seriesList: AssetTimeSeries[];
  startDate: string;
  endDate: string;
  initialCapitalRial: number;
}): {
  rows: AssetComparisonRow[];
  chartSeries: Record<string, string | number>[];
} {
  const { seriesList, startDate, endDate, initialCapitalRial } = params;
  const rows: AssetComparisonRow[] = [];
  const dateMap = new Map<string, Record<string, string | number>>();

  for (const series of seriesList) {
    const filtered = series.points.filter((p) => p.date >= startDate && p.date <= endDate);
    if (filtered.length < 2) continue;

    const first = filtered[0];
    const last = filtered[filtered.length - 1];
    if (first.value <= 0) continue;

    const ratio = new Decimal(last.value).div(first.value);
    const returnPct = ratio.minus(1).times(100).toNumber();
    const finalCapitalRial = new Decimal(initialCapitalRial).times(ratio).round().toNumber();

    let totalReturnPct: number | undefined;
    let totalReturnFinalCapitalRial: number | undefined;
    if (first.totalReturnValue && last.totalReturnValue && first.totalReturnValue > 0) {
      const trRatio = new Decimal(last.totalReturnValue).div(first.totalReturnValue);
      totalReturnPct = Number(trRatio.minus(1).times(100).toFixed(1));
      totalReturnFinalCapitalRial = new Decimal(initialCapitalRial).times(trRatio).round().toNumber();
    }

    rows.push({
      id: series.id,
      nameFa: series.nameFa,
      qualityTier: series.qualityTier,
      qualityLabelFa: series.qualityLabelFa,
      source: series.source,
      startingValue: first.value,
      endingValue: last.value,
      returnPct: Number(returnPct.toFixed(1)),
      finalCapitalRial,
      totalReturnPct,
      totalReturnFinalCapitalRial,
    });

    for (const pt of filtered) {
      const existing = dateMap.get(pt.date) ?? {
        date: pt.date,
        jalaliDate: formatJalaliDate(pt.date),
      };
      const ptRatio = new Decimal(pt.value).div(first.value);
      existing[`${series.id}_pct`] = Number(ptRatio.minus(1).times(100).toFixed(1));
      existing[`${series.id}_cap`] = new Decimal(initialCapitalRial).times(ptRatio).round().toNumber();
      existing[`${series.id}_raw`] = Math.round(pt.value);
      if (pt.totalReturnValue && first.totalReturnValue) {
        const ptTrRatio = new Decimal(pt.totalReturnValue).div(first.totalReturnValue);
        existing[`${series.id}_tr_pct`] = Number(ptTrRatio.minus(1).times(100).toFixed(1));
      }
      dateMap.set(pt.date, existing);
    }
  }

  let chartSeries: Record<string, string | number>[];
  if (dateMap.size > 40) {
    // Build a uniform 60-step calendar grid between earliest first point and latest last point
    const activeSeries = seriesList
      .map((s) => {
        const filtered = s.points
          .filter((p) => p.date >= startDate && p.date <= endDate)
          .sort((a, b) => a.date.localeCompare(b.date));
        return filtered.length >= 2 && filtered[0].value > 0 ? { series: s, filtered } : null;
      })
      .filter((x): x is { series: AssetTimeSeries; filtered: { date: string; value: number; totalReturnValue?: number }[] } => x !== null);

    if (activeSeries.length === 0) {
      chartSeries = [];
    } else {
      const minMs = Math.min(...activeSeries.map((a) => Date.parse(a.filtered[0].date)));
      const maxMs = Math.max(...activeSeries.map((a) => Date.parse(a.filtered[a.filtered.length - 1].date)));
      const steps = 60;
      const sampleDates: string[] = [];
      for (let i = 0; i <= steps; i++) {
        const ms = minMs + ((maxMs - minMs) * i) / steps;
        const iso = new Date(ms).toISOString().slice(0, 10);
        if (sampleDates[sampleDates.length - 1] !== iso) sampleDates.push(iso);
      }

      chartSeries = sampleDates.map((d) => {
        const row: Record<string, string | number> = {
          date: d,
          jalaliDate: formatJalaliDate(d),
        };
        for (const { series, filtered } of activeSeries) {
          const first = filtered[0];
          if (d < first.date) continue;
          let pt = first;
          for (let k = filtered.length - 1; k >= 0; k--) {
            if (filtered[k].date <= d) {
              pt = filtered[k];
              break;
            }
          }
          const ptRatio = new Decimal(pt.value).div(first.value);
          row[`${series.id}_pct`] = Number(ptRatio.minus(1).times(100).toFixed(1));
          row[`${series.id}_cap`] = new Decimal(initialCapitalRial).times(ptRatio).round().toNumber();
          row[`${series.id}_raw`] = Math.round(pt.value);
          if (pt.totalReturnValue && first.totalReturnValue) {
            const ptTrRatio = new Decimal(pt.totalReturnValue).div(first.totalReturnValue);
            row[`${series.id}_tr_pct`] = Number(ptTrRatio.minus(1).times(100).toFixed(1));
          }
        }
        return row;
      });
    }
  } else {
    chartSeries = Array.from(dateMap.values()).sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );
  }

  rows.sort((a, b) => b.returnPct - a.returnPct);

  return { rows, chartSeries };
}

export interface DividendEligibilityCheck {
  isEligible: boolean;
  reasonFa: string;
  lastBuyDateAllowed: string;
  canSellAfterAgm: boolean;
  guideTextFa: string;
}

/**
 * Evaluates whether a shareholder holding/buying on `tradeDateIso` is eligible
 * for the approved AGM cash dividend, separating eligibility cutoff from payment date.
 */
export function evaluateDividendEligibility(
  event: DividendCalendarEvent,
  tradeDateIso: string
): DividendEligibilityCheck {
  const guideTextFa =
    'برای برخورداری از سود نقدی این مجمع، باید طبق اطلاعیه رسمی و شرایط ثبت سهامداران، در تاریخ مرجع مشمول دریافت سود باشید. معمولاً خرید سهم تا آخرین روز معاملاتی پیش از توقف نماد برای مجمع لازم است. پس از مجمع می‌توانید سهم را بفروشید و همچنان سود مصوب را دریافت کنید.';

  const isEligible = tradeDateIso <= event.lastTradingDateBeforeHalt;
  const reasonFa = isEligible
    ? `خرید یا نگهداری سهم تا تاریخ ${formatJalaliDate(event.lastTradingDateBeforeHalt)} (آخرین روز معاملاتی پیش از توقف مجمع) مشمول دریافت سود نقدی مصوب است. پس از برگزاری مجمع در ${formatJalaliDate(event.agmDate)}، فروش سهم حق دریافت سود را از بین نمی‌برد.`
    : `تاریخ ${formatJalaliDate(tradeDateIso)} پس از آخرین روز معاملاتی پیش از توقف مجمع (${formatJalaliDate(event.lastTradingDateBeforeHalt)}) است و به‌طور معمول مشمول سود مصوب این مجمع نمی‌شود (ملاک نهایی فهرست سهامداران رسمی کدال و سپرده‌گذاری است).`;

  return {
    isEligible,
    reasonFa,
    lastBuyDateAllowed: event.lastTradingDateBeforeHalt,
    canSellAfterAgm: true,
    guideTextFa,
  };
}
