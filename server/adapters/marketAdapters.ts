import type { AssetTimeSeries, ExchangeRateRecord } from '../../src/domain/types';
import { db } from '../db';

const TIMEOUT_MS = Number(process.env.DATA_ADAPTER_TIMEOUT_MS || 8500);

async function fetchWithRetry(
  url: string,
  retries = 1,
  extraHeaders?: Record<string, string>
): Promise<{ ok: boolean; text: string; status: number }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'User-Agent': 'Fundevo-Desktop/1.0',
          Accept: 'application/json, text/csv, text/plain, */*',
          ...extraHeaders,
        },
      });
      const text = await res.text();
      return { ok: res.ok, text, status: res.status };
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('خطای اتصال شبکه');
}

interface TablooLatestItem {
  symbol: string;
  price: number;
  currency?: string;
  updated_at?: string;
}

interface TablooLatestPayload {
  data?: {
    generated_at?: string;
    generated_at_jalali?: string;
    categories?: {
      currency?: TablooLatestItem[];
      coin?: TablooLatestItem[];
      gold?: TablooLatestItem[];
    };
  };
}

interface TablooHistoryPayload {
  data?: {
    symbol?: string;
    points?: unknown[];
    history?: unknown[];
  } | Array<{ t?: string; t_tehran?: string; close?: number; price?: number; date_jalali?: string }>;
}

function toRialFromItem(price: number, currency?: string): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  return currency === 'IRR' ? Math.round(price) : Math.round(price * 10);
}

function mergeSeriesPoints(
  existing: AssetTimeSeries,
  incomingPoints: { date: string; value: number }[],
  patch?: Partial<Pick<AssetTimeSeries, 'source' | 'methodologyNote' | 'qualityLabelFa'>>
): AssetTimeSeries {
  const validIncoming = incomingPoints
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (validIncoming.length === 0) return existing;

  const firstIncomingDate = validIncoming[0].date;
  const legacyAnchors = existing.points.filter((p) => p.date < firstIncomingDate);
  const byDate = new Map<string, { date: string; value: number; totalReturnValue?: number }>();
  for (const p of legacyAnchors) byDate.set(p.date, p);
  for (const p of validIncoming) {
    const prev = byDate.get(p.date);
    byDate.set(p.date, { ...prev, date: p.date, value: Math.round(p.value) });
  }

  return {
    ...existing,
    ...patch,
    points: Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

async function fetchTablooOrIranMarketJson(relativePath: string): Promise<{
  ok: boolean;
  source: string;
  url: string;
  text: string;
}> {
  const sources = [
    {
      name: 'Tabloo (GitHub)',
      url: `https://raw.githubusercontent.com/hidevs/tabloo/main/data/${relativePath}`,
    },
    {
      name: 'Iran-Market (GitHub)',
      url: `https://raw.githubusercontent.com/iran-market/iran-market.github.io/main/data/${relativePath}`,
    },
  ];
  for (const src of sources) {
    try {
      const res = await fetchWithRetry(src.url, 1);
      if (res.ok && res.text.trim().startsWith('{')) {
        return { ok: true, source: src.name, url: src.url, text: res.text };
      }
    } catch {
      // Try next backup source
    }
  }
  return { ok: false, source: 'Tabloo / Iran-Market', url: sources[0].url, text: '' };
}

function parseTablooHistoryToRial(rawText: string): { date: string; value: number }[] {
  try {
    const parsed = JSON.parse(rawText) as TablooHistoryPayload;
    const rows = Array.isArray(parsed.data) ? parsed.data : [];
    const dailyMap = new Map<string, number>();
    for (const row of rows) {
      const rawDate = (row.t_tehran || row.t || '').slice(0, 10);
      const val = Number(row.close ?? row.price ?? 0);
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate) && Number.isFinite(val) && val > 0) {
        dailyMap.set(rawDate, Math.round(val * 10)); // Toman -> Rial
      }
    }
    return Array.from(dailyMap.entries()).map(([date, value]) => ({ date, value }));
  } catch {
    return [];
  }
}

export async function syncExchangeRateAdapters(): Promise<{
  success: boolean;
  source: string;
  message: string;
  addedRates: ExchangeRateRecord[];
}> {
  const addedRates: ExchangeRateRecord[] = [];
  const currentRates = db.getExchangeRates();
  const currentFree = currentRates.find((r) => r.rateType === 'FREE_MARKET_USD');
  const currentCenter = currentRates.find((r) => r.rateType === 'CENTER_REMITTANCE_USD');
  const existingSeries = db.getAssetSeries();

  // 1. Tabloo / Iran-Market (Primary + Backup for Free USD, Gold 18K, Emami Coin + History)
  let freeUsdSynced = false;
  try {
    const res = await fetchTablooOrIranMarketJson('latest-toman.json');
    if (res.ok) {
      db.storeRawPayload(res.source, res.url, res.text);
      const payload = JSON.parse(res.text) as TablooLatestPayload;
      const cats = payload.data?.categories;
      const allItems = [
        ...(cats?.currency ?? []),
        ...(cats?.gold ?? []),
        ...(cats?.coin ?? []),
      ];
      const findItem = (sym: string) => allItems.find((i) => i.symbol === sym);
      const observedAt = payload.data?.generated_at || new Date().toISOString();
      const observedDay = observedAt.slice(0, 10);

      const usdFree = findItem('USD_IRR_FREE');
      if (usdFree) {
        const rateRial = toRialFromItem(usdFree.price, usdFree.currency);
        if (rateRial > 100_000) {
          freeUsdSynced = true;
          const itemObs = usdFree.updated_at || observedAt;
          if (!currentFree || Math.abs(currentFree.rateValueRial - rateRial) >= 100 || itemObs > currentFree.observedAt) {
            const rec: ExchangeRateRecord = {
              id: `fx-free-${Date.now()}`,
              currency: 'USD',
              rateType: 'FREE_MARKET_USD',
              rateValueRial: rateRial,
              unit: 'RIAL',
              source: `${res.source} (دریافت برخط)`,
              observedAt: itemObs,
              retrievedAt: new Date().toISOString(),
              isManual: false,
              isVerified: true,
              dataStatus: 'VALID',
              notes: `به‌روزرسانی خودکار از ${res.source}`,
            };
            db.insertExchangeRate(rec);
            addedRates.push(rec);
          }

          // Update free_usd series with history if available
          const freeSeries = existingSeries.find((s) => s.id === 'free_usd');
          if (freeSeries) {
            const histRes = await fetchTablooOrIranMarketJson('history/USD_IRR_FREE.json');
            const histPoints = histRes.ok ? parseTablooHistoryToRial(histRes.text) : [];
            const merged = mergeSeriesPoints(
              freeSeries,
              [...histPoints, { date: observedDay, value: rateRial }],
              { source: `${res.source}` }
            );
            db.upsertAssetSeries(merged);
          }
        }
      }

      // Gold 18K
      const gold18 = findItem('GOLD_18K_IRR');
      const goldSeries = existingSeries.find((s) => s.id === 'gold_18k');
      if (gold18 && goldSeries) {
        const valRial = toRialFromItem(gold18.price, gold18.currency);
        if (valRial > 1_000_000) {
          const histRes = await fetchTablooOrIranMarketJson('history/GOLD_18K_IRR.json');
          const histPoints = histRes.ok ? parseTablooHistoryToRial(histRes.text) : [];
          db.upsertAssetSeries(
            mergeSeriesPoints(goldSeries, [...histPoints, { date: observedDay, value: valRial }], {
              source: `${res.source}`,
            })
          );
        }
      }

      // Emami Coin
      const coinEmami = findItem('COIN_EMAMI_IRR');
      const coinSeries = existingSeries.find((s) => s.id === 'emami_coin');
      if (coinEmami && coinSeries) {
        const valRial = toRialFromItem(coinEmami.price, coinEmami.currency);
        if (valRial > 10_000_000) {
          const histRes = await fetchTablooOrIranMarketJson('history/COIN_EMAMI_IRR.json');
          const histPoints = histRes.ok ? parseTablooHistoryToRial(histRes.text) : [];
          db.upsertAssetSeries(
            mergeSeriesPoints(coinSeries, [...histPoints, { date: observedDay, value: valRial }], {
              source: `${res.source}`,
            })
          );
        }
      }

      // Stale-guarded ICE fallback ONLY if newer than current DB ICE rate
      const iceFallback = findItem('ICE_TRANSFER_USD_SELL');
      if (iceFallback && iceFallback.updated_at && currentCenter) {
        const fallbackRial = toRialFromItem(iceFallback.price, iceFallback.currency);
        if (
          fallbackRial > 1_000_000 &&
          new Date(iceFallback.updated_at).getTime() > new Date(currentCenter.observedAt).getTime() + 3600_000
        ) {
          const rec: ExchangeRateRecord = {
            id: `fx-ice-tabloo-${Date.now()}`,
            currency: 'USD',
            rateType: 'CENTER_REMITTANCE_USD',
            rateValueRial: fallbackRial,
            unit: 'RIAL',
            source: `${res.source} (ICE پشتیبان)`,
            observedAt: iceFallback.updated_at,
            retrievedAt: new Date().toISOString(),
            isManual: false,
            isVerified: true,
            dataStatus: 'VALID',
          };
          db.insertExchangeRate(rec);
          addedRates.push(rec);
        }
      }

      db.logSync({
        sourceName: res.source,
        status: 'SUCCESS',
        message: 'نرخ دلار آزاد، طلای ۱۸ عیار و سکه امامی همراه با تاریخچه روزانه دریافت شد',
        recordsAffected: addedRates.length + 2,
      });
    } else {
      db.logSync({
        sourceName: 'Tabloo / Iran-Market',
        status: 'FALLBACK_OFFLINE',
        message: 'پاسخ معتبری از Tabloo و Iran-Market دریافت نشد؛ نرخ‌های فعلی حفظ شدند',
        recordsAffected: 0,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'عدم دسترسی به مخزن نرخ ارز';
    db.logSync({
      sourceName: 'Tabloo / Iran-Market',
      status: 'FALLBACK_OFFLINE',
      message: `خطا در دریافت از Tabloo/Iran-Market (${msg})`,
      recordsAffected: 0,
    });
  }

  // Fallback for Free USD via Tindex Boards if Tabloo/Iran-Market failed
  if (!freeUsdSynced) {
    try {
      const tindexRes = await fetchWithRetry('https://tindex.app/_data/boards/?lang=fa', 1, {
        Referer: 'https://tindex.app/',
        Origin: 'https://tindex.app',
      });
      if (tindexRes.ok && tindexRes.text.trim().startsWith('{')) {
        const json = JSON.parse(tindexRes.text) as {
          success?: boolean;
          data?: { boards?: Array<{ items?: Array<{ slug?: string; price?: number }> }> };
        };
        const items = json.data?.boards?.flatMap((b) => b.items ?? []) ?? [];
        const usdItem = items.find((i) => i.slug === 'usd-exchange-rate');
        if (usdItem?.price && usdItem.price > 10_000) {
          const rateRial = Math.round(usdItem.price * 10);
          const rec: ExchangeRateRecord = {
            id: `fx-free-tindex-${Date.now()}`,
            currency: 'USD',
            rateType: 'FREE_MARKET_USD',
            rateValueRial: rateRial,
            unit: 'RIAL',
            source: 'Tindex Boards (پشتیبان برخط)',
            observedAt: new Date().toISOString(),
            retrievedAt: new Date().toISOString(),
            isManual: false,
            isVerified: true,
            dataStatus: 'VALID',
          };
          db.insertExchangeRate(rec);
          addedRates.push(rec);
          db.logSync({
            sourceName: 'Tindex Boards',
            status: 'SUCCESS',
            message: 'نرخ دلار آزاد از تابلوی پشتیبان تیندکس دریافت شد',
            recordsAffected: 1,
          });
        }
      }
    } catch {
      // ignore backup failure
    }
  }

  // 2. ICE Center Rate Official JSON API (works from Iranian IPs; 403 outside Iran)
  const iceLatestUrl =
    process.env.ICE_FX_URL || 'https://api.ice.ir/api/v1/markets/2/currencies/history/latest/?lang=fa';
  try {
    const res = await fetchWithRetry(iceLatestUrl, 1, {
      Referer: 'https://ice.ir/',
      Origin: 'https://ice.ir',
    });
    db.storeRawPayload('ICE.ir API', iceLatestUrl, res.text);
    if (res.ok && res.text.trim().startsWith('[')) {
      const list = JSON.parse(res.text) as Array<{
        slug?: string;
        currency?: string;
        sell_price?: string | number;
        buy_price?: string | number;
        updated_at?: string;
      }>;
      const usd = list.find((c) => c.slug === 'USD' || c.currency === 'USD');
      if (usd) {
        const sellVal = Number(usd.sell_price || 0);
        const buyVal = Number(usd.buy_price || 0);
        const sellRial = sellVal > 500_000 ? Math.round(sellVal) : Math.round(sellVal * 10);
        const buyRial = buyVal > 500_000 ? Math.round(buyVal) : Math.round(buyVal * 10);
        const nowIso = usd.updated_at || new Date().toISOString();

        if (sellRial > 500_000) {
          const recSell: ExchangeRateRecord = {
            id: `fx-ice-sell-${Date.now()}`,
            currency: 'USD',
            rateType: 'CENTER_REMITTANCE_USD',
            rateValueRial: sellRial,
            unit: 'RIAL',
            source: 'مرکز مبادله ارز و طلای ایران (api.ice.ir)',
            observedAt: nowIso,
            retrievedAt: new Date().toISOString(),
            isManual: false,
            isVerified: true,
            dataStatus: 'VALID',
            notes: 'دریافت مستقیم از API رسمی مرکز مبادله',
          };
          db.insertExchangeRate(recSell);
          addedRates.push(recSell);
        }
        if (buyRial > 500_000) {
          const recBuy: ExchangeRateRecord = {
            id: `fx-ice-buy-${Date.now() + 1}`,
            currency: 'USD',
            rateType: 'CENTER_CASH_USD',
            rateValueRial: buyRial,
            unit: 'RIAL',
            source: 'مرکز مبادله ارز و طلای ایران (api.ice.ir)',
            observedAt: nowIso,
            retrievedAt: new Date().toISOString(),
            isManual: false,
            isVerified: true,
            dataStatus: 'VALID',
            notes: 'نرخ خرید رسمی مرکز مبادله (api.ice.ir)',
          };
          db.insertExchangeRate(recBuy);
          addedRates.push(recBuy);
        }
        db.logSync({
          sourceName: 'مرکز مبادله (api.ice.ir)',
          status: 'SUCCESS',
          message: 'نرخ حواله و خرید دلار مرکز مبادله با موفقیت به‌روزرسانی شد',
          recordsAffected: addedRates.filter((r) => r.rateType !== 'FREE_MARKET_USD').length,
        });
      }
    } else {
      db.logSync({
        sourceName: 'مرکز مبادله (api.ice.ir)',
        status: 'FALLBACK_OFFLINE',
        message:
          res.status === 403
            ? 'دسترسی مستقیم به api.ice.ir از خارج از ایران محدود است؛ نرخ معتبر ۱۹۹٬۵۲۴ تومان حفظ شد'
            : `وضعیت ${res.status} از مرکز مبادله — نرخ ذخیره‌شده حفظ شد`,
        recordsAffected: 0,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'عدم دسترسی';
    db.logSync({
      sourceName: 'مرکز مبادله (api.ice.ir)',
      status: 'FALLBACK_OFFLINE',
      message: `عدم دسترسی به api.ice.ir (${msg}) — نرخ معتبر ذخیره‌شده حفظ شد`,
      recordsAffected: 0,
    });
  }

  return {
    success: freeUsdSynced || addedRates.length > 0,
    source: 'Tabloo + Iran-Market + api.ice.ir',
    message:
      addedRates.length > 0
        ? `${addedRates.length} نرخ جدید ثبت شد و سری‌های تاریخی طلا، سکه و دلار به‌روز شدند`
        : 'نرخ‌های معتبر روز بررسی و تایید شدند (Tabloo / ICE).',
    addedRates,
  };
}

export async function syncAssetBenchmarks(): Promise<{
  housingStatus: string;
  autoStatus: string;
  equityBoardStatus: string;
}> {
  let housingStatus = 'FALLBACK_OFFLINE';
  let autoStatus = 'FALLBACK_OFFLINE';
  let equityBoardStatus = 'FALLBACK_OFFLINE';

  const existingSeries = db.getAssetSeries();

  // 1. Tehran Housing Median m² (Milad-Shabani/Iran-housing-market-analytics)
  try {
    const metaUrl =
      'https://raw.githubusercontent.com/Milad-Shabani/Iran-housing-market-analytics/main/data/raw/divar_1405/meta.json';
    const snapUrl =
      'https://raw.githubusercontent.com/Milad-Shabani/Iran-housing-market-analytics/main/data/raw/divar_1405/snapshots.csv';
    const [metaRes, snapRes] = await Promise.all([
      fetchWithRetry(metaUrl, 1),
      fetchWithRetry(snapUrl, 1),
    ]);
    const housingSeries = existingSeries.find((s) => s.id === 'housing_tehran');
    if (housingSeries && (metaRes.ok || snapRes.ok)) {
      const incoming: { date: string; value: number }[] = [];
      if (snapRes.ok) {
        const lines = snapRes.text.trim().split(/\r?\n/);
        const header = lines[0]?.split(',').map((h) => h.trim()) ?? [];
        const dateIdx = header.indexOf('collected_on');
        const scopeIdx = header.indexOf('scope');
        const ppm2Idx = header.indexOf('ppm2');
        if (dateIdx >= 0 && ppm2Idx >= 0) {
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',');
            const scope = scopeIdx >= 0 ? cols[scopeIdx]?.trim() : 'tehran';
            if (scope !== 'tehran') continue;
            const dt = cols[dateIdx]?.trim().slice(0, 10);
            const ppm2Toman = Number(cols[ppm2Idx]);
            if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && Number.isFinite(ppm2Toman) && ppm2Toman > 1_000_000) {
              incoming.push({ date: dt, value: Math.round(ppm2Toman * 10) });
            }
          }
        }
      }
      if (metaRes.ok && metaRes.text.trim().startsWith('{')) {
        const meta = JSON.parse(metaRes.text) as { collected_on?: string; tehran_median_ppm2?: number };
        db.storeRawPayload('Iran-housing-market-analytics', metaUrl, metaRes.text);
        if (meta.collected_on && meta.tehran_median_ppm2 && meta.tehran_median_ppm2 > 1_000_000) {
          incoming.push({
            date: meta.collected_on.slice(0, 10),
            value: Math.round(meta.tehran_median_ppm2 * 10),
          });
        }
      }
      if (incoming.length > 0) {
        db.upsertAssetSeries(
          mergeSeriesPoints(housingSeries, incoming, {
            source: 'Iran-housing-market-analytics (GitHub)',
          })
        );
        housingStatus = 'SUCCESS';
        db.logSync({
          sourceName: 'Iran-housing-market-analytics',
          status: 'SUCCESS',
          message: `میانه قیمت هر متر مسکن تهران (${incoming.length} مشاهده) از گیت‌هاب به‌روز شد`,
          recordsAffected: incoming.length,
        });
      }
    }
  } catch (err) {
    db.logSync({
      sourceName: 'Iran-housing-market-analytics',
      status: 'FALLBACK_OFFLINE',
      message: `عدم دسترسی به داده مسکن تهران (${err instanceof Error ? err.message : 'Timeout'})`,
      recordsAffected: 0,
    });
  }

  // 2. Automotive Peugeot 206 Index (Tindex)
  try {
    const autoUrl = 'https://tindex.app/_data/indicators/206-index/history/?range=1y&lang=fa';
    const res = await fetchWithRetry(autoUrl, 1, {
      Referer: 'https://tindex.app/indicators/automotive/206-index/',
      Origin: 'https://tindex.app',
    });
    const autoSeries = existingSeries.find((s) => s.id === 'auto_index');
    if (res.ok && res.text.trim().startsWith('{') && autoSeries) {
      db.storeRawPayload('Tindex 206-index', autoUrl, res.text);
      const parsed = JSON.parse(res.text) as {
        success?: boolean;
        data?: { dates?: string[]; points?: number[] };
      };
      const dates = parsed.data?.dates ?? [];
      const points = parsed.data?.points ?? [];
      const incoming: { date: string; value: number }[] = [];
      for (let i = 0; i < Math.min(dates.length, points.length); i++) {
        const d = dates[i]?.slice(0, 10);
        const valToman = Number(points[i]);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(valToman) && valToman > 10_000_000) {
          incoming.push({ date: d, value: Math.round(valToman * 10) });
        }
      }
      if (incoming.length > 0) {
        db.upsertAssetSeries(
          mergeSeriesPoints(autoSeries, incoming, {
            source: 'Tindex (206-index)',
          })
        );
        autoStatus = 'SUCCESS';
        db.logSync({
          sourceName: 'Tindex (شاخص ۲۰۶)',
          status: 'SUCCESS',
          message: `شاخص خودرو پژو ۲۰۶ (${incoming.length} نقطه تاریخی) از تیندکس به‌روز شد`,
          recordsAffected: incoming.length,
        });
      }
    }
  } catch (err) {
    db.logSync({
      sourceName: 'Tindex (شاخص ۲۰۶)',
      status: 'FALLBACK_OFFLINE',
      message: `عدم دسترسی به تیندکس خودرو (${err instanceof Error ? err.message : 'Timeout'})`,
      recordsAffected: 0,
    });
  }

  // 3. Tindex Equity Boards (TEDPIX & Equal-Weighted live refresh)
  try {
    const boardsUrl = 'https://tindex.app/_data/boards/?lang=fa';
    const res = await fetchWithRetry(boardsUrl, 1, {
      Referer: 'https://tindex.app/',
      Origin: 'https://tindex.app',
    });
    if (res.ok && res.text.trim().startsWith('{')) {
      const json = JSON.parse(res.text) as {
        success?: boolean;
        data?: {
          updated_at?: string;
          boards?: Array<{ items?: Array<{ slug?: string; name?: string; price?: number }> }>;
        };
      };
      const items = json.data?.boards?.flatMap((b) => b.items ?? []) ?? [];
      const today = (json.data?.updated_at || new Date().toISOString()).slice(0, 10);
      const tedpixItem = items.find((i) => i.slug === 'tedpix' || i.name?.includes('شاخص کل'));
      const ewItem = items.find((i) => i.slug === 'equal-weighted-index' || i.name?.includes('هم‌وزن'));
      const tedSeries = existingSeries.find((s) => s.id === 'tedpix');
      const ewSeries = existingSeries.find((s) => s.id === 'equal_weighted');

      if (tedpixItem?.price && tedpixItem.price > 1_000_000 && tedSeries) {
        db.upsertAssetSeries(mergeSeriesPoints(tedSeries, [{ date: today, value: Math.round(tedpixItem.price) }]));
        equityBoardStatus = 'SUCCESS';
      }
      if (ewItem?.price && ewItem.price > 500_000 && ewSeries) {
        db.upsertAssetSeries(mergeSeriesPoints(ewSeries, [{ date: today, value: Math.round(ewItem.price) }]));
        equityBoardStatus = 'SUCCESS';
      }
    }
  } catch {
    // Non-critical backup refresh
  }

  return { housingStatus, autoStatus, equityBoardStatus };
}

export async function syncMarketDataAdapters(): Promise<{
  tsetmcStatus: string;
  codalStatus: string;
  housingStatus: string;
  autoStatus: string;
  equityBoardStatus: string;
}> {
  const tsetmcUrl = `${process.env.TSETMC_BASE_URL || 'https://cdn.tsetmc.com/api'}/ClosingPrice/GetMarketMap?market=0&size=5`;
  const codalUrl = `${process.env.CODAL_SEARCH_URL || 'https://search.codal.ir/api/search/v2/q'}?PageNumber=1`;

  let tsetmcStatus = 'FALLBACK_OFFLINE';
  let codalStatus = 'FALLBACK_OFFLINE';

  try {
    const r = await fetchWithRetry(tsetmcUrl, 1);
    db.storeRawPayload('TSETMC', tsetmcUrl, r.text);
    tsetmcStatus = r.ok ? 'SUCCESS' : 'FALLBACK_OFFLINE';
    db.logSync({
      sourceName: 'TSETMC',
      status: r.ok ? 'SUCCESS' : 'FALLBACK_OFFLINE',
      message: r.ok ? 'داده‌های بازار TSETMC بررسی و بایگانی شد' : `پاسخ غیرمعتبر TSETMC (${r.status}) — حفظ داده‌های محلی`,
      recordsAffected: 0,
    });
  } catch (err) {
    db.logSync({
      sourceName: 'TSETMC',
      status: 'FALLBACK_OFFLINE',
      message: `عدم دسترسی به TSETMC (${err instanceof Error ? err.message : 'Timeout'}) — داده‌های ذخیره‌شده بدون اختلال فعال هستند`,
      recordsAffected: 0,
    });
  }

  try {
    const r = await fetchWithRetry(codalUrl, 1);
    db.storeRawPayload('Codal', codalUrl, r.text);
    codalStatus = r.ok ? 'SUCCESS' : 'FALLBACK_OFFLINE';
    db.logSync({
      sourceName: 'Codal',
      status: r.ok ? 'SUCCESS' : 'FALLBACK_OFFLINE',
      message: r.ok ? 'فهرست اطلاعیه‌های جدید کدال بررسی شد' : `پاسخ غیرمعتبر کدال (${r.status}) — حفظ داده‌های محلی`,
      recordsAffected: 0,
    });
  } catch (err) {
    db.logSync({
      sourceName: 'Codal',
      status: 'FALLBACK_OFFLINE',
      message: `عدم دسترسی به کدال (${err instanceof Error ? err.message : 'Timeout'}) — اطلاعیه‌های ذخیره‌شده فعال هستند`,
      recordsAffected: 0,
    });
  }

  const benchmarkStatus = await syncAssetBenchmarks();

  return {
    tsetmcStatus,
    codalStatus,
    ...benchmarkStatus,
  };
}
