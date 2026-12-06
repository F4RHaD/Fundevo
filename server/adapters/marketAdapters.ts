import type { ExchangeRateRecord } from '../../src/domain/types';
import { db } from '../db';

const TIMEOUT_MS = Number(process.env.DATA_ADAPTER_TIMEOUT_MS || 5500);

async function fetchWithRetry(url: string, retries = 2): Promise<{ ok: boolean; text: string; status: number }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'User-Agent': 'Fundevo-Desktop/1.0',
          Accept: 'application/json, text/html',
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

export async function syncExchangeRateAdapters(): Promise<{
  success: boolean;
  source: string;
  message: string;
  addedRates: ExchangeRateRecord[];
}> {
  const addedRates: ExchangeRateRecord[] = [];
  const investatsUrl = process.env.INVESTATS_FX_URL || 'https://investats.net';
  const iceUrl = process.env.ICE_FX_URL || 'https://ice.ir';

  // 1. Free Market USD Adapter (Investats.net)
  try {
    const res = await fetchWithRetry(investatsUrl, 1);
    db.storeRawPayload('Investats.net', investatsUrl, res.text);
    // Validate structured USD rate extraction if recognizable JSON or numeric marker exists
    const match = res.text.match(/"usd_free"\s*:\s*(\d{5,7})/i);
    if (res.ok && match) {
      const rateRial = Number(match[1]) * 10;
      const rec: ExchangeRateRecord = {
        id: `fx-free-${Date.now()}`,
        currency: 'USD',
        rateType: 'FREE_MARKET_USD',
        rateValueRial: rateRial,
        unit: 'RIAL',
        source: 'Investats.net (دریافت برخط)',
        observedAt: new Date().toISOString(),
        retrievedAt: new Date().toISOString(),
        isManual: false,
        isVerified: true,
        dataStatus: 'VALID',
      };
      db.insertExchangeRate(rec);
      addedRates.push(rec);
      db.logSync({
        sourceName: 'Investats.net',
        status: 'SUCCESS',
        message: 'نرخ دلار آزاد با موفقیت دریافت و اعتبارسنجی شد',
        recordsAffected: 1,
      });
    } else {
      db.logSync({
        sourceName: 'Investats.net',
        status: 'FALLBACK_OFFLINE',
        message: `پاسخ قابل استخراج از ${investatsUrl} دریافت نشد (کد ${res.status})؛ استفاده از آخرین نرخ معتبر ذخیره‌شده یا ورود دستی`,
        recordsAffected: 0,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'عدم دسترسی به منبع';
    db.logSync({
      sourceName: 'Investats.net',
      status: 'FALLBACK_OFFLINE',
      message: `عدم دسترسی به ${investatsUrl} (${msg}) — سیستم در حالت پایدار آفلاین فعال است`,
      recordsAffected: 0,
    });
  }

  // 2. ICE Center Rate Adapter
  try {
    const res = await fetchWithRetry(iceUrl, 1);
    db.storeRawPayload('ICE.ir', iceUrl, res.text);
    db.logSync({
      sourceName: 'مرکز مبادله ارز و طلا (ICE)',
      status: res.ok ? 'SUCCESS' : 'FALLBACK_OFFLINE',
      message: res.ok
        ? 'ارتباط با مرکز مبادله برقرار و داده خام بایگانی شد'
        : `وضعیت ${res.status} از مرکز مبادله — استفاده از آخرین نرخ ذخیره‌شده`,
      recordsAffected: 0,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'عدم دسترسی';
    db.logSync({
      sourceName: 'مرکز مبادله ارز و طلا (ICE)',
      status: 'FALLBACK_OFFLINE',
      message: `عدم دسترسی به ${iceUrl} (${msg}) — استفاده از آخرین نرخ معتبر ذخیره‌شده`,
      recordsAffected: 0,
    });
  }

  return {
    success: addedRates.length > 0,
    source: 'Investats.net + ICE.ir',
    message:
      addedRates.length > 0
        ? `${addedRates.length} نرخ جدید ثبت شد`
        : 'منابع برخط در این محیط در دسترس نیستند؛ آخرین داده‌های معتبر پایگاه داده حفظ شدند و امکان ثبت دستی فعال است.',
    addedRates,
  };
}

export async function syncMarketDataAdapters(): Promise<{
  tsetmcStatus: string;
  codalStatus: string;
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

  return { tsetmcStatus, codalStatus };
}
