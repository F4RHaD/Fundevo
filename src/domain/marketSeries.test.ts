import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarketHistoryFromIndices,
  extractTablooItems,
  mergeFxHistorySeries,
  parseTindexBoards,
  parseTindexHistoryPayload,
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

test('buildMarketHistoryFromIndices produces records through the latest real index date', () => {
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
      },
    ],
    fallbackFreeUsdRial: 2_900_900,
    fallbackCenterUsdRial: 2_043_655,
  });

  assert.equal(out.length, 3);
  assert.equal(out[2].date, '2026-12-22');
  assert.equal(out[2].tedpix, 10_419_889);
  assert.equal(out[2].equalWeighted, 3_290_925);
  assert.equal(out[2].freeUsdRial, 2_900_900);
  assert.equal(out[2].centerUsdRial, 2_043_655);
});
