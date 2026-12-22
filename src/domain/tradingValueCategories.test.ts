import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_TRADING_VALUE_CATEGORIES,
  TRADING_VALUE_CATEGORIES,
  TRADING_VALUE_CATEGORY_KEYS,
  buildTradingValueSeries,
  normalizeSelectedCategories,
  sumDayCategories,
  type TradingValueHistoryDataset,
} from './tradingValueCategories';

const datasetPath = path.resolve(process.cwd(), 'server/tsetmcDailyValue.json');
const realDataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as TradingValueHistoryDataset;

test('bundled 10y TSETMC dataset matches verified 13-category schema and 2026-12-21 benchmarks', () => {
  assert.equal(realDataset.version, 2);
  assert.equal(realDataset.tradingDaysCount, 2394);
  assert.equal(Object.keys(realDataset.records).length, 2394);
  assert.deepEqual(realDataset.defaultActiveCategories, ['eq', 'rt', 'ef', 'lv']);
  assert.equal(TRADING_VALUE_CATEGORIES.length, 13);
  assert.deepEqual(
    TRADING_VALUE_CATEGORIES.map((c) => c.key),
    [...TRADING_VALUE_CATEGORY_KEYS]
  );

  const day = realDataset.records['2026-12-21'];
  assert.ok(day, '2026-12-21 must exist in bundled dataset');

  // Verify against real TSETMC/benchmark values (billion tomans = 1e10 rial)
  assert.equal(Math.round(sumDayCategories(day, ['lv']).valueRial / 1e10), 12626);
  assert.equal(Math.round(sumDayCategories(day, ['sv']).valueRial / 1e10), 661);
  assert.equal(Math.round(sumDayCategories(day, ['fi']).valueRial / 1e10), 53295);
  assert.equal(Math.round(sumDayCategories(day, ['gd']).valueRial / 1e10), 10564);
  assert.equal(Math.round(sumDayCategories(day, ['eq', 'rt']).valueRial / 1e10), 58685);
  assert.equal(Math.round(sumDayCategories(day, ['be']).valueRial / 1e10), 4212);
  assert.equal(Math.round(sumDayCategories(day, ['eq', 'rt', 'be']).valueRial / 1e10), 62897);
  assert.equal(Math.round(sumDayCategories(day, ['ef', 'lv']).valueRial / 1e10), 23753);
  assert.equal(sumDayCategories(day, ['un']).valueRial, 0);

  // Check zero double-counting across mutually exclusive categories
  const sumDefaultSeparate =
    sumDayCategories(day, ['eq']).valueRial +
    sumDayCategories(day, ['rt']).valueRial +
    sumDayCategories(day, ['ef']).valueRial +
    sumDayCategories(day, ['lv']).valueRial;
  const sumDefaultCombined = sumDayCategories(day, DEFAULT_TRADING_VALUE_CATEGORIES).valueRial;
  assert.equal(sumDefaultCombined, sumDefaultSeparate);
});

test('buildTradingValueSeries returns 120 continuous Jalali months for 10Y with real data', () => {
  const resDefault = buildTradingValueSeries({
    dataset: realDataset,
    categories: DEFAULT_TRADING_VALUE_CATEGORIES,
    range: '10Y',
  });
  assert.equal(resDefault.granularity, 'MONTHLY');
  assert.equal(resDefault.points.length, 120);
  // Almost every month across the 10-year window has real equity trading data
  const populatedMonths = resDefault.points.filter((p) => !p.isMissingFlow && !p.isMissingData);
  assert.ok(populatedMonths.length >= 115, `expected >=115 populated months, got ${populatedMonths.length}`);
  assert.ok(resDefault.summary.activeDaysCount > 2200);
  assert.ok(resDefault.summary.avgDailyValHemmat > 5);

  // Last bucket (Azar 1405) must include 2026-12-21
  const lastBucket = resDefault.points[resDefault.points.length - 1];
  assert.equal(lastBucket.isMissingFlow, false);
  assert.ok(lastBucket.dailyValHemmat > 10);

  // Adding fixed income and gold must strictly increase total & average
  const resWithFiGold = buildTradingValueSeries({
    dataset: realDataset,
    categories: [...DEFAULT_TRADING_VALUE_CATEGORIES, 'fi', 'gd'],
    range: '10Y',
  });
  assert.ok(resWithFiGold.summary.totalValueRial > resDefault.summary.totalValueRial);
  assert.ok(resWithFiGold.summary.avgDailyValHemmat > resDefault.summary.avgDailyValHemmat);
  assert.equal(
    resWithFiGold.summary.categoryTotalsRial.fi,
    resDefault.summary.categoryTotalsRial.fi
  );
});

test('real market closure months show honest 0 warning for equities while populated for fixed income/gold', () => {
  // 2026-04 (Farvardin 1405) had equity closure while fixed income / debt / gold traded
  const eq1Y = buildTradingValueSeries({
    dataset: realDataset,
    categories: ['eq', 'rt', 'ef', 'lv'],
    range: '1Y',
  });
  assert.equal(eq1Y.points.length, 12);
  const farvardinEq = eq1Y.points.find((p) => p.jalaliLabel === '۱۴۰۵/۰۱');
  assert.ok(farvardinEq, 'Farvardin 1405 bucket must exist in 1Y view');
  assert.equal(farvardinEq.isMissingFlow, true);
  assert.equal(farvardinEq.dailyValHemmat, 0);
  assert.ok(farvardinEq.missingFlowReasonFa);

  const fiGold1Y = buildTradingValueSeries({
    dataset: realDataset,
    categories: ['fi', 'gd'],
    range: '1Y',
  });
  const farvardinFiGold = fiGold1Y.points.find((p) => p.jalaliLabel === '۱۴۰۵/۰۱');
  assert.ok(farvardinFiGold);
  assert.equal(farvardinFiGold.isMissingFlow, false);
  assert.ok(farvardinFiGold.dailyValHemmat > 0);
});

test('daily 1W view and empty category selection behave cleanly', () => {
  const daily1W = buildTradingValueSeries({
    dataset: realDataset,
    categories: DEFAULT_TRADING_VALUE_CATEGORIES,
    range: '1W',
  });
  assert.equal(daily1W.granularity, 'DAILY');
  assert.ok(daily1W.points.length >= 4 && daily1W.points.length <= 7);
  const lastDay = daily1W.points[daily1W.points.length - 1];
  assert.equal(lastDay.date, '2026-12-21');
  // 586.05 + 0.80 + 111.27 + 126.26 = ~824.38 trillion rial = 82.44 Hemmat
  assert.ok(Math.abs(lastDay.dailyValHemmat - 82.44) < 0.05, `got ${lastDay.dailyValHemmat}`);

  const empty = buildTradingValueSeries({
    dataset: realDataset,
    categories: [],
    range: '1Y',
  });
  assert.equal(empty.summary.totalValueRial, 0);
  assert.equal(empty.summary.avgDailyValHemmat, 0);
  assert.equal(empty.missingBucketsCount, 12);
  assert.ok(empty.points.every((p) => p.isMissingFlow && p.missingFlowReasonFa?.includes('هیچ دسته‌ای')));
});

test('normalizeSelectedCategories filters invalid keys, deduplicates, and preserves defaults', () => {
  assert.deepEqual(normalizeSelectedCategories(undefined), ['eq', 'rt', 'ef', 'lv']);
  assert.deepEqual(normalizeSelectedCategories(null), ['eq', 'rt', 'ef', 'lv']);
  assert.deepEqual(normalizeSelectedCategories([]), []);
  assert.deepEqual(normalizeSelectedCategories(['gd', 'eq', 'bogus', 'gd', 'lv']), ['eq', 'lv', 'gd']);
});
