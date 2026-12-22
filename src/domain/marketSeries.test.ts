import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateMarketHistoryByRange,
  buildMarketHistoryFromIndices,
  extractTablooItems,
  hasAuthenticFlowValue,
  isFabricatedFlatFlowPoint,
  mergeDatedSeriesPoints,
  mergeFxHistorySeries,
  parseTindexBoards,
  parseTindexHistoryPayload,
  type MarketHistoryPoint,
} from './marketSeries';
import type { AssetTimeSeries, ExchangeRateRecord } from './types';

test('extractTablooItems flattens categories.other to capture ICE transfer rates', () => {
  const { items, generatedAt } = extractTablooItems({
    data: {
      generated_at: '2026-12-22T06:00:02.041Z',
      categories: {
        currency: [{ symbol: 'USD_IRR_FREE', price: 290090, currency: 'IRT' }],
        other: [
          { symbol: 'ICE_TRANSFER_USD_SELL', price: 204365.5, currency: 'IRT' },
          { symbol: 'ICE_TRANSFER_USD_BUY', price: 202526.2, currency: 'IRT' },
        ],
      },
    },
  });
  assert.equal(generatedAt, '2026-12-22T06:00:02.041Z');
  assert.ok(items.some((i) => i.symbol === 'USD_IRR_FREE'));
  assert.equal(items.find((i) => i.symbol === 'ICE_TRANSFER_USD_SELL')?.price, 204365.5);
  assert.equal(items.find((i) => i.symbol === 'ICE_TRANSFER_USD_BUY')?.price, 202526.2);
});

test('parseTindexHistoryPayload parses daily dates and points cleanly', () => {
  const raw = JSON.stringify({
    success: true,
    data: {
      dates: ['2026-12-20', '2026-12-21', '2026-12-22'],
      points: [10467393.4, 10419880.2, 10419889.2],
    },
  });
  const pts = parseTindexHistoryPayload(raw);
  assert.equal(pts.length, 3);
  assert.deepEqual(pts[2], { date: '2026-12-22', value: 10419889 });
});

test('parseTindexBoards reads current array-based rows schema', () => {
  const raw = JSON.stringify({
    success: true,
    data: [
      {
        key: 'currency',
        rows: [
          {
            slug: 'usd-exchange-rate',
            name: 'دلار آمریکا',
            price: 289963.33,
            updated_at: '2026-12-22T09:42:05+03:30',
          },
        ],
      },
      {
        key: 'market',
        rows: [
          {
            slug: 'TEDPIX',
            name: 'شاخص کل بورس تهران',
            price: 10419889.2,
            change: 0.45,
            updated_at: '2026-12-22T09:42:03+03:30',
          },
          {
            slug: 'TEDPIX-EQUAL-WEIGHT',
            name: 'شاخص هم‌وزن بورس تهران',
            price: 3290924.69,
            change: -0.12,
            updated_at: '2026-12-22T09:42:03+03:30',
          },
        ],
      },
    ],
  });
  const parsed = parseTindexBoards(raw);
  assert.equal(parsed.freeUsdRial, 2899633);
  assert.equal(parsed.tedpix, 10419889);
  assert.equal(parsed.tedpixChangePct, 0.45);
  assert.equal(parsed.equalWeighted, 3290925);
  assert.equal(parsed.equalWeightedChangePct, -0.12);
  assert.equal(parsed.updatedAt, '2026-12-22T09:42:05+03:30');
});

test('mergeFxHistorySeries merges daily free_usd history with explicit exchange_rates up to latest date', () => {
  const rates: ExchangeRateRecord[] = [
    {
      id: 'fx-c1',
      currency: 'USD',
      rateType: 'CENTER_REMITTANCE_USD',
      rateValueRial: 1_995_239,
      unit: 'RIAL',
      source: 'ICE',
      observedAt: '2026-12-07T08:00:00Z',
      retrievedAt: '2026-12-07T08:00:00Z',
      isManual: false,
      isVerified: true,
      dataStatus: 'VALID',
    },
    {
      id: 'fx-c2',
      currency: 'USD',
      rateType: 'CENTER_REMITTANCE_USD',
      rateValueRial: 2_043_655,
      unit: 'RIAL',
      source: 'Iran-Market (ICE پشتیبان)',
      observedAt: '2026-12-22T06:00:02Z',
      retrievedAt: '2026-12-22T06:05:00Z',
      isManual: false,
      isVerified: true,
      dataStatus: 'VALID',
    },
  ];
  const freeSeries: AssetTimeSeries = {
    id: 'free_usd',
    nameFa: 'دلار آزاد',
    unit: 'RIAL',
    category: 'FX',
    qualityTier: 'MARKET_INDEX',
    source: 'Tabloo',
    methodologyNote: '',
    qualityLabelFa: 'مرجع',
    points: [
      { date: '2026-12-07', value: 2_925_000 },
      { date: '2026-12-15', value: 2_880_000 },
      { date: '2026-12-22', value: 2_900_900 },
    ],
  };

  const rows = mergeFxHistorySeries(rates, freeSeries, 'TOMAN', 30);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].date, '2026-12-07');
  assert.equal(rows[0].FREE, 292500);
  assert.equal(rows[0].CENTER, 199524);
  assert.equal(rows[1].date, '2026-12-15');
  assert.equal(rows[1].FREE, 288000);
  assert.equal(rows[2].date, '2026-12-22');
  assert.equal(rows[2].FREE, 290090);
  assert.equal(rows[2].CENTER, 204366);
});

test('buildMarketHistoryFromIndices never flat-copies fake 24.5 Hemmat onto new dates', () => {
  const out = buildMarketHistoryFromIndices({
    tedPts: [
      { date: '2026-12-07', value: 9_824_015 },
      { date: '2026-12-21', value: 10_419_880 },
      { date: '2026-12-22', value: 10_419_889 },
    ],
    ewPts: [
      { date: '2026-12-21', value: 3_290_924 },
      { date: '2026-12-22', value: 3_290_925 },
    ],
    usdPts: [
      { date: '2026-12-07', value: 2_925_000 },
      { date: '2026-12-22', value: 2_900_900 },
    ],
    latestSnap: null,
    existingHistory: [
      {
        date: '2026-12-07',
        bourseCapRial: 248_500_000_000_000_000,
        farabourseCapRial: 64_200_000_000_000_000,
        freeUsdRial: 2_925_000,
        centerUsdRial: 1_995_239,
        marketPE: 6.15,
        exLossPE: 5.55,
        tedpix: 9_824_015,
        equalWeighted: 2_932_998,
        dailyValueRial: 245_000_000_000_000,
        retailNetFlowRial: 6_120_000_000_000,
        dailyValueSource: 'SEED',
      },
      {
        date: '2026-12-21',
        bourseCapRial: 250_000_000_000_000_000,
        farabourseCapRial: 65_000_000_000_000_000,
        freeUsdRial: 2_900_000,
        centerUsdRial: 2_040_000,
        marketPE: 6.2,
        exLossPE: 5.6,
        tedpix: 10_419_880,
        equalWeighted: 3_290_924,
        dailyValueRial: 245_000_000_000_000,
        retailNetFlowRial: 6_120_000_000_000,
      },
    ],
    fallbackFreeUsdRial: 2_900_900,
    fallbackCenterUsdRial: 2_043_655,
  });

  assert.equal(out.length, 3);
  assert.equal(out[0].dailyValueRial, 245_000_000_000_000);
  assert.equal(out[1].dailyValueRial, null);
  assert.equal(out[1].dailyValueSource, 'NONE');
  assert.equal(out[2].date, '2026-12-22');
  assert.equal(out[2].tedpix, 10_419_889);
  assert.equal(out[2].equalWeighted, 3_290_925);
  assert.equal(out[2].dailyValueRial, null);
  assert.equal(out[2].retailNetFlowRial, null);
  assert.equal(out[2].dailyValueSource, 'NONE');
});

test('isFabricatedFlatFlowPoint catches legacy flat 24.5 Hemmat rows without touching TSETMC records', () => {
  assert.equal(
    isFabricatedFlatFlowPoint({ date: '2026-12-21', dailyValueRial: 245_000_000_000_000 }),
    true
  );
  assert.equal(
    isFabricatedFlatFlowPoint({ date: '2026-12-07', dailyValueRial: 245_000_000_000_000 }),
    false
  );
  assert.equal(
    isFabricatedFlatFlowPoint({
      date: '2026-12-21',
      dailyValueRial: 245_000_000_000_000,
      dailyValueSource: 'TSETMC',
    }),
    false
  );
  assert.equal(
    hasAuthenticFlowValue({
      date: '2026-12-21',
      dailyValueRial: 245_000_000_000_000,
      dailyValueSource: 'TSETMC',
    }),
    true
  );
});

test('aggregateMarketHistoryByRange keeps daily rows for 1W/1M and aggregates monthly Jalali buckets for 1Y+', () => {
  const sample: MarketHistoryPoint[] = [
    // Azar 1405 (Nov/Dec 2026)
    {
      date: '2026-11-28',
      bourseCapRial: 200e15,
      farabourseCapRial: 50e15,
      freeUsdRial: 2_800_000,
      centerUsdRial: 2_000_000,
      marketPE: 6.0,
      exLossPE: 5.4,
      tedpix: 9_500_000,
      equalWeighted: 3_000_000,
      dailyValueRial: 200_000_000_000_000,
      retailNetFlowRial: 2_000_000_000_000,
      dailyValueSource: 'TSETMC',
    },
    {
      date: '2026-12-05',
      bourseCapRial: 210e15,
      farabourseCapRial: 52e15,
      freeUsdRial: 2_850_000,
      centerUsdRial: 2_020_000,
      marketPE: 6.1,
      exLossPE: 5.5,
      tedpix: 9_800_000,
      equalWeighted: 3_100_000,
      dailyValueRial: 300_000_000_000_000,
      retailNetFlowRial: 4_000_000_000_000,
      dailyValueSource: 'TSETMC',
    },
    // Dey 1405 (Dec 22, 2026 = 1405/10/01)
    {
      date: '2026-12-22',
      bourseCapRial: 220e15,
      farabourseCapRial: 55e15,
      freeUsdRial: 2_900_900,
      centerUsdRial: 2_043_655,
      marketPE: 6.2,
      exLossPE: 5.6,
      tedpix: 10_419_889,
      equalWeighted: 3_290_925,
      dailyValueRial: null,
      retailNetFlowRial: null,
      dailyValueSource: 'NONE',
    },
  ];

  const monthly = aggregateMarketHistoryByRange(sample, '1Y');
  assert.equal(monthly.length, 12);
  assert.equal(monthly[0].granularity, 'MONTHLY');
  // Earlier months with no record are padded as 0 with explicit warning flag (never dropped!)
  assert.equal(monthly[0].isMissingData, true);
  assert.equal(monthly[0].tedpix, 0);
  assert.equal(monthly[0].dailyValueRial, null);
  assert.ok(monthly[0].missingReasonFa);
  // Azar 1405 (second-to-last bucket)
  const azar = monthly[monthly.length - 2];
  assert.equal(azar.isMissingData, false);
  assert.equal(azar.isMissingFlow, false);
  assert.equal(azar.tedpix, 9_800_000);
  // Arithmetic mean of non-null daily flow values
  assert.equal(azar.dailyValueRial, 250_000_000_000_000);
  assert.equal(azar.retailNetFlowRial, 3_000_000_000_000);
  assert.equal(azar.flowDaysCount, 2);
  // Dey 1405 (last bucket)
  const dey = monthly[monthly.length - 1];
  assert.equal(dey.isMissingData, false);
  assert.equal(dey.isMissingFlow, true);
  assert.equal(dey.tedpix, 10_419_889);
  assert.equal(dey.dailyValueRial, null);
  assert.ok(dey.missingFlowReasonFa);

  const daily = aggregateMarketHistoryByRange(sample, '1M');
  assert.equal(daily.length, 3);
  assert.equal(daily[0].granularity, 'DAILY');
  assert.equal(daily[0].isMissingFlow, false);
  assert.equal(daily[2].date, '2026-12-22');
  assert.equal(daily[2].isMissingFlow, true);
  assert.ok(daily[2].missingFlowReasonFa);
});

test('mergeDatedSeriesPoints prefers daily 1y points over sparse all-time points on overlapping dates', () => {
  const merged = mergeDatedSeriesPoints(
    [
      { date: '2020-01-01', value: 400_000 },
      { date: '2026-12-20', value: 10_000_000 },
    ],
    [{ date: '2026-12-20', value: 10_467_393 }]
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].value, 400_000);
  assert.equal(merged[1].value, 10_467_393);
});
