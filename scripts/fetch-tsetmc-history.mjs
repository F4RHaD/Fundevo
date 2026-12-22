import fs from 'node:fs';
import path from 'node:path';

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.8',
  'Accept-Encoding': 'gzip, deflate, br',
  Referer: 'https://tsetmc.com/',
};

// Mutually exclusive buckets (zero double-counting when summing any user selection)
export const CATEGORY_KEYS = [
  'eq', // سهام عادی (بدون بلوکی) — default ON
  'rt', // حق تقدم (بدون بلوکی) — default ON
  'ef', // صندوق سهامی، بخشی، شاخصی و مختلط (به‌جز اهرمی) — default ON
  'lv', // صندوق اهرمی — default ON
  'fi', // صندوق درآمد ثابت — default OFF
  'gd', // صندوق طلا — default OFF
  'sv', // صندوق نقره — default OFF
  'cm', // سایر صندوق‌های کالایی / املاک / پروژه / جسورانه — default OFF
  'db', // اوراق بدهی (اخزا، اراد، مرابحه، اجاره، مشارکت، تسه) — default OFF
  'op', // اختیار معامله (آپشن)، آتی و گواهی کالایی IRE9 — default OFF
  'be', // معاملات بلوکی/عمده/فرعی سهام و حق تقدم (0002..0009) — default OFF
  'bl', // معاملات بلوکی/عمده/فرعی صندوق‌ها و سایر — default OFF
  'un', // سایر / نامشخص (برای ممیزی)
];

function parseArgs(argv) {
  const args = {};
  for (const part of argv.slice(2)) {
    if (!part.startsWith('--')) continue;
    const eq = part.indexOf('=');
    if (eq === -1) args[part.slice(2)] = 'true';
    else args[part.slice(2, eq)] = part.slice(eq + 1);
  }
  return args;
}

function normalizeFa(text) {
  return String(text ?? '')
    .replace(/\u064a/g, '\u06cc') // ي -> ی
    .replace(/\u0643/g, '\u06a9') // ك -> ک
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url, { retries = 3, timeoutMs = 22000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
      const contentEncoding = res.headers.get('content-encoding') || 'identity';
      const contentLength = Number(res.headers.get('content-length') || 0);
      const text = await res.text();
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} (${text.slice(0, 120)})`);
      }
      if (!text.trim()) {
        return { empty: true, data: null, bytes: 0, wireBytes: contentLength, contentEncoding };
      }
      const trimmed = text.trim();
      if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
        throw new Error(`Non-JSON response (${trimmed.slice(0, 120)})`);
      }
      // Preserve 15+ digit TSETMC insCode integers as strings so JSON.parse does not round them past MAX_SAFE_INTEGER
      const safeJson = trimmed.replace(/"(insCode|InsCode)"\s*:\s*(\d+)/g, '"$1":"$2"');
      return {
        empty: false,
        data: JSON.parse(safeJson),
        bytes: Buffer.byteLength(text, 'utf8'),
        wireBytes: contentLength > 0 ? contentLength : null,
        contentEncoding,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        const backoff = 700 * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
        await sleep(backoff);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

function extractDailyRows(payload) {
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.closingPriceDailyHistoryWithInstDetails)) {
    return payload.closingPriceDailyHistoryWithInstDetails;
  }
  for (const val of Object.values(payload)) {
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
      return val;
    }
  }
  return [];
}

function getRowField(row, keys) {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null) return row[k];
  }
  return undefined;
}

function isSecondaryBoardSymbol(rawSymbol) {
  const sym = normalizeFa(rawSymbol);
  if (!sym) return false;
  // Secondary/block/TAL tickers end with ASCII or Persian digits (e.g. فولاد۲, فملی3, بترانس۴)
  return /[0-9\u06f0-\u06f9]$/.test(sym);
}

function classifyFundByText(subSectorText, nameText, symText, cIsin = '') {
  const sub = normalizeFa(subSectorText);
  const name = normalizeFa(nameText);
  const sym = normalizeFa(symText);
  const all = `${sub} ${name} ${sym}`;

  // 1) Leveraged equity funds (صندوق اهرمی)
  if (/اهرمی/.test(all)) {
    return 'lv';
  }

  // 2) Silver funds (صندوق نقره)
  if (
    /نقره|سیمین|نقرسا/.test(sub) ||
    /نقره|سیمین|نقرسا/.test(sym) ||
    (/نقره|سیمین/.test(name) && !/طلا/.test(name))
  ) {
    return 'sv';
  }

  // 3) Gold funds (صندوق طلا)
  if (
    /طلا|سکه|شمش طلا|فلزات نفیس/.test(sub) ||
    ((/طلا|سکه|گلد|نفيس|نفیس/.test(name)) && !/طلایی/.test(name) && !/درآمد ثابت|سهامی/.test(sub)) ||
    /^(عیار|کهربا|لوتوس|گوهر|جواهر|گنج|ناب|تابش|زر|مثقال|آلتون|زرفام|ریتون|زروان|درخشان|گلدیس|نهال|مهرگلد)$/.test(sym)
  ) {
    if (!/درآمد ثابت|سهامی/.test(sub)) return 'gd';
  }

  // 4) Fixed income funds (صندوق درآمد ثابت — including '-د' suffix in lVal30)
  if (
    /درآمد\s*ثابت|در\s*امد\s*ثابت|اوراق بهادار با درآمد|سپرده|نقدی|د\.\s*ثابت/.test(sub) ||
    /درآمد\s*ثابت|در\s*امد\s*ثابت|بازده ثابت|د\.\s*ثابت|مختلط با درآمد/.test(name) ||
    /-\s*د\s*\d*$/.test(name)
  ) {
    return 'fi';
  }

  // 5) Equity / sectoral / index / mixed funds (صندوق سهامی و مختلط — including '-س' / '-م' suffix in lVal30)
  if (
    /سهام|بخشی|شاخصی|مختلط|تضمین اصل|بازنشستگی/.test(sub) ||
    /مختلط|تضمین اصل|شاخصی|بخشی|بازنشستگی/.test(name) ||
    /-\s*[سم]\s*\d*$/.test(name)
  ) {
    return 'ef';
  }

  // 6) Other commodity / energy / real estate / project / VC / private equity / fund-of-funds
  if (
    /کالا|زعفران|پسته|زیربنا|مسکن|املاک|مستغلات|زمین|ساختمان|پروژه|جسورانه|خصوصی|ارزی|انرژی|صندوق در صندوق|در صندوق/.test(
      sub
    )
  ) {
    if (/طلا|نفيس|نفیس/.test(name)) return 'gd';
    if (/نقره/.test(name)) return 'sv';
    return 'cm';
  }
  if (/زعفران|پسته|املاک و مستغلات|ساختمانی|جسورانه|پروژه|انرژی|صندوق در صندوق|در صندوق/.test(name)) {
    return 'cm';
  }

  // Note: IRTK... / IRTE... without explicit name/subsector should resolve via GetInstrumentIdentity
  if (/سهامی|در\s*سهام/.test(name) && !cIsin.startsWith('IRTK') && !cIsin.startsWith('IRTE')) {
    return 'ef';
  }

  return null;
}

function getRowIdentity(row, identityMap) {
  const insCode = String(getRowField(row, ['insCode', 'InsCode']) ?? '');
  const rawSym = normalizeFa(getRowField(row, ['lva', 'lVal18AFC', 'symbol', 'lVal18']));
  const rawName = normalizeFa(getRowField(row, ['lvc', 'lVal30', 'name', 'companyName']));
  const cached = identityMap.get(insCode);
  const cIsin = String(
    getRowField(row, ['instrumentId', 'cIsin', 'isin', 'instrumentID']) ?? cached?.cIsin ?? ''
  ).toUpperCase();
  const cSecVal = String(
    getRowField(row, ['cSecVal', 'sectorCode']) ?? cached?.cSecVal ?? ''
  ).trim();
  const yVal = Number(getRowField(row, ['yVal', 'cgrValCot']) ?? 0);
  const flow = Number(getRowField(row, ['flow', 'Flow']) ?? -1);
  const cgrValCotTitle = normalizeFa(
    getRowField(row, ['cgrValCotTitle', 'marketTitle']) ?? cached?.cgrValCotTitle ?? ''
  );
  const subSectorTitle = normalizeFa(cached?.subSectorTitle ?? '');
  const sectorTitle = normalizeFa(cached?.sectorTitle ?? '');
  return { insCode, rawSym, rawName, cIsin, cSecVal, yVal, flow, cgrValCotTitle, subSectorTitle, sectorTitle };
}

function looksLikeFund(info) {
  return (
    info.cIsin.startsWith('IRT') ||
    info.cSecVal === '68' ||
    info.yVal === 305 ||
    info.yVal === 380 ||
    info.yVal === 307 ||
    /صندوق/.test(info.subSectorTitle) ||
    /صندوق/.test(info.sectorTitle) ||
    /صندوق/.test(info.rawName)
  );
}

function classifyInstrument(row, identityMap) {
  const info = getRowIdentity(row, identityMap);
  const { rawSym, rawName, cIsin, yVal, flow, cgrValCotTitle, subSectorTitle } = info;

  // 1) Options, futures, commodity certificates (IRE9... = agricultural/energy certs, IRO9... = options)
  if (
    cIsin.startsWith('IRO9') ||
    cIsin.startsWith('IROF') ||
    cIsin.startsWith('IRE9') ||
    /مشتقه|اختیار|آتی/.test(cgrValCotTitle)
  ) {
    return 'op';
  }

  // 1b) Renewable electricity / energy commodity certificates (IREK...)
  if (cIsin.startsWith('IREK')) {
    return 'cm';
  }

  // 2) Debt instruments, treasury bills, sukuk, housing rights (تسه) — BEFORE trailing-digit block check!
  if (
    cIsin.startsWith('IRB') ||
    cIsin.startsWith('IRK') ||
    cIsin.startsWith('IROD') ||
    /اوراق|صکوک|اخزا|اراد|مرابحه|اجاره|مشارکت/.test(cgrValCotTitle) ||
    (/اخزا|اراد|سخا|تملی|تسه|مرابحه|اجاره|سلف|صکوک|گواهی سپرده/.test(rawName) &&
      !cIsin.startsWith('IRT') &&
      !cIsin.startsWith('IRO1') &&
      !cIsin.startsWith('IRO5') &&
      !cIsin.startsWith('IROT'))
  ) {
    return 'db';
  }

  // 3) Wholesale / block / TAL secondary boards
  // Split equity/rights blocks ('be') from fund/other blocks ('bl') so users can inspect/toggle them separately.
  const isinSuffix = cIsin.length >= 12 ? cIsin.slice(-4) : '';
  const isNonPrimaryIsin = /^000[2-9]$/.test(isinSuffix);
  const isPrimaryIsin = isinSuffix === '0001';
  if (
    /بلوک|عمده|توافقی|انتقال/.test(cgrValCotTitle) ||
    isNonPrimaryIsin ||
    (isSecondaryBoardSymbol(rawSym) && !isPrimaryIsin)
  ) {
    const isEquityOrRightsBlock =
      cIsin.startsWith('IRO1') ||
      cIsin.startsWith('IRO3') ||
      cIsin.startsWith('IRO5') ||
      cIsin.startsWith('IRO7') ||
      cIsin.startsWith('IROT') ||
      cIsin.startsWith('IRR');
    return isEquityOrRightsBlock ? 'be' : 'bl';
  }

  // 4) Funds / ETFs -> classify into lv / gd / sv / fi / cm / ef
  if (looksLikeFund(info)) {
    const cls = classifyFundByText(subSectorTitle, rawName, rawSym, cIsin);
    return cls || 'un_fund';
  }

  // 5) Preemptive rights (حق تقدم)
  const isRightsByIsin = cIsin.startsWith('IRR');
  const isRightsByYVal = [400, 403, 404, 409].includes(yVal);
  const isRightsBySym = /ح$/.test(rawSym) && !cIsin.startsWith('IRT') && !cIsin.startsWith('IRB');
  if (
    isRightsByYVal ||
    isRightsByIsin ||
    (isRightsBySym && (/حق تقدم/.test(rawName) || cIsin.startsWith('IRO') || flow === 1 || flow === 2 || flow === 4))
  ) {
    if (/حق تقدم/.test(rawName) || isRightsByYVal || isRightsByIsin || isRightsBySym) {
      return 'rt';
    }
  }

  // 6) Ordinary equities (سهام عادی — including IROT base/OTC!)
  const isEquityYVal = [300, 301, 303, 309, 313].includes(yVal);
  const isEquityIsin =
    cIsin.startsWith('IRO1') ||
    cIsin.startsWith('IRO3') ||
    cIsin.startsWith('IRO5') ||
    cIsin.startsWith('IRO7') ||
    cIsin.startsWith('IROT');
  if (isEquityYVal || (isEquityIsin && !cIsin.startsWith('IRO9'))) {
    return 'eq';
  }

  return 'un';
}

function emptyBuckets() {
  const obj = {};
  for (const k of CATEGORY_KEYS) obj[k] = [0, 0]; // [valueRial, volume]
  return obj;
}

function compactBuckets(buckets) {
  const out = {};
  for (const k of CATEGORY_KEYS) {
    const [val, vol] = buckets[k];
    if (val > 0 || vol > 0) {
      out[k] = [Math.round(val), Math.round(vol)];
    }
  }
  return out;
}

async function resolveIdentity(insCode, identityMap, stats) {
  if (!insCode || identityMap.has(insCode)) return identityMap.get(insCode) || null;
  try {
    const res = await fetchJson(
      `https://cdn.tsetmc.com/api/Instrument/GetInstrumentIdentity/${insCode}`,
      { retries: 2, timeoutMs: 12000 }
    );
    if (stats) {
      stats.wireBytes += res.wireBytes || 0;
      stats.rawBytes += res.bytes || 0;
      stats.idLookups++;
      stats.idOk = (stats.idOk || 0) + 1;
    }
    const d = res.data?.instrumentIdentity ?? res.data ?? {};
    const entry = {
      cIsin: String(d?.cIsin ?? '').toUpperCase(),
      cSecVal: String(d?.sector?.cSecVal ?? '').trim(),
      sectorTitle: normalizeFa(d?.sector?.lSecVal ?? ''),
      subSectorTitle: normalizeFa(d?.subSector?.lSoSecVal ?? ''),
      cgrValCotTitle: normalizeFa(d?.cgrValCotTitle ?? ''),
      name: normalizeFa(d?.lVal30 ?? d?.lVal18AFC ?? ''),
    };
    identityMap.set(insCode, entry);
    return entry;
  } catch (err) {
    if (stats) {
      stats.idFail = (stats.idFail || 0) + 1;
      if (!stats.sampleIdError) stats.sampleIdError = `${insCode}: ${String(err).slice(0, 120)}`;
    }
    return null;
  }
}

function formatDateYYYYMMDD(d) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

function formatDateISO(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function isIranWeekend(d) {
  const wd = d.getUTCDay(); // Thu=4, Fri=5
  return wd === 4 || wd === 5;
}

function generateTradingDayCandidates(fromIso, toIso) {
  const start = new Date(`${fromIso}T00:00:00Z`);
  const end = new Date(`${toIso}T00:00:00Z`);
  const out = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    if (!isIranWeekend(d)) out.push({ iso: formatDateISO(d), deven: formatDateYYYYMMDD(d) });
  }
  return out;
}

function toBillionToman(rial) {
  return Math.round(rial / 1e10);
}

function toBillionUnits(vol) {
  return Number((vol / 1e9).toFixed(2));
}

function formatSizeKB(res) {
  if (res.wireBytes) return `wire=${(res.wireBytes / 1024).toFixed(1)}KB, raw=${(res.bytes / 1024).toFixed(1)}KB (${res.contentEncoding})`;
  return `raw=${(res.bytes / 1024).toFixed(1)}KB (chunked ${res.contentEncoding})`;
}

async function runProbe(outPath) {
  console.log('=== FUNDEVO TSETMC PROBE (All Categories) ===');
  const identityMap = new Map();
  const stats = { wireBytes: 0, rawBytes: 0, idLookups: 0 };
  const report = {
    generatedAt: new Date().toISOString(),
    endpoints: {},
    sampleDayRows: {},
    computedDays: [],
  };

  for (const flow of [1, 2]) {
    const url = `https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/${flow}`;
    try {
      const res = await fetchJson(url, { retries: 1, timeoutMs: 12000 });
      stats.wireBytes += res.wireBytes || 0;
      stats.rawBytes += res.bytes || 0;
      report.endpoints[`GetMarketOverview/${flow}`] = {
        ok: true,
        wireKB: res.wireBytes ? Number((res.wireBytes / 1024).toFixed(1)) : null,
        rawKB: Number((res.bytes / 1024).toFixed(1)),
        contentEncoding: res.contentEncoding,
        sample: res.data?.marketOverview ?? res.data,
      };
      console.log(`OK GetMarketOverview/${flow}: ${formatSizeKB(res)}`);
    } catch (e) {
      report.endpoints[`GetMarketOverview/${flow}`] = { ok: false, error: String(e) };
      console.log(`FAIL GetMarketOverview/${flow}: ${e}`);
    }
  }

  for (const idx of [0, 1]) {
    const url = `https://cdn.tsetmc.com/api/Fund/GetFundInDetail/${idx}`;
    try {
      const res = await fetchJson(url, { retries: 1, timeoutMs: 12000 });
      stats.wireBytes += res.wireBytes || 0;
      stats.rawBytes += res.bytes || 0;
      const sample = res.data?.fund ?? res.data;
      report.endpoints[`GetFundInDetail/${idx}`] = {
        ok: true,
        rawKB: Number((res.bytes / 1024).toFixed(1)),
        topKeys: res.data ? Object.keys(res.data) : [],
        sample: Array.isArray(sample) ? sample.slice(0, 2) : sample,
      };
      console.log(`OK GetFundInDetail/${idx}: raw=${(res.bytes / 1024).toFixed(1)}KB`);
    } catch (e) {
      report.endpoints[`GetFundInDetail/${idx}`] = { ok: false, error: String(e) };
      console.log(`FAIL GetFundInDetail/${idx}: ${e}`);
    }
  }

  // Test 2 recent completed trading days (Aban 24 & Azar 30, 1405)
  const testDates = ['20261115', '20261221'];
  for (const deven of testDates) {
    const url = `https://cdn.tsetmc.com/api/ClosingPrice/GetInstrmentsHistoryInDay/${deven}`;
    try {
      const res = await fetchJson(url, { retries: 2, timeoutMs: 25000 });
      stats.wireBytes += res.wireBytes || 0;
      stats.rawBytes += res.bytes || 0;
      const rows = extractDailyRows(res.data);
      const firstKeys = rows[0] ? Object.keys(rows[0]) : [];
      console.log(
        `OK GetInstrmentsHistoryInDay/${deven}: raw=${(res.bytes / 1024).toFixed(1)}KB (encoding=${res.contentEncoding}), rows=${rows.length}, keys=${firstKeys.join(',')}`
      );
      if (rows.length === 0) continue;

      if (Object.keys(report.sampleDayRows).length === 0) {
        const symOf = (r) => normalizeFa(getRowField(r, ['lva', 'lVal18AFC', 'symbol', 'lVal18']));
        const nameOf = (r) => normalizeFa(getRowField(r, ['lvc', 'lVal30', 'name', 'companyName']));
        const isinOf = (r) => String(getRowField(r, ['instrumentId', 'cIsin', 'isin', 'instrumentID']) ?? '');
        report.sampleDayRows = {
          deven,
          topKeys: res.data && !Array.isArray(res.data) ? Object.keys(res.data) : ['<array>'],
          rowKeys: firstKeys,
          totalRows: rows.length,
          stockSample: rows.find((r) => symOf(r) === 'فولاد' || symOf(r) === 'فملی') ?? rows[0],
          rightSample: rows.find((r) => /ح$/.test(symOf(r)) && /حق تقدم/.test(nameOf(r))),
          leveragedFundSample: rows.find((r) => symOf(r) === 'اهرم'),
          goldFundSample: rows.find((r) => symOf(r) === 'عیار'),
          silverFundSample: rows.find((r) => /نقره/.test(nameOf(r)) || /سیمین/.test(symOf(r))),
          fixedIncomeFundSample: rows.find((r) => symOf(r) === 'کمند' || symOf(r) === 'کیان' || symOf(r) === 'یاقوت'),
          debtSample: rows.find((r) => isinOf(r).startsWith('IRB') || /اخزا/.test(symOf(r))),
          optionSample: rows.find((r) => isinOf(r).startsWith('IRO9')),
          secondaryBoardSample: rows.find((r) => /^(فولاد|فملی|خودرو)[0-9\u06f0-\u06f9]$/.test(symOf(r))),
          unknownSampleRows: rows.filter((r) => classifyInstrument(r, identityMap) === 'un').slice(0, 5),
          unknownFundSampleRows: rows.filter((r) => classifyInstrument(r, identityMap) === 'un_fund').slice(0, 5),
        };
      }

      // Count unknown funds quickly; cap probe lookups at 12 so probe finishes in ~10s!
      const pendingFunds = [];
      for (const r of rows) {
        const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue']) ?? 0);
        if (val <= 0) continue;
        if (classifyInstrument(r, identityMap) === 'un_fund') {
          const ins = String(getRowField(r, ['insCode', 'InsCode']) ?? '');
          if (ins && !identityMap.has(ins)) pendingFunds.push(ins);
        }
      }
      const uniqPending = Array.from(new Set(pendingFunds));
      console.log(`  Found ${uniqPending.length} un_fund items on ${deven} (probing up to 10 sample identities...)`);
      const samplePending = uniqPending.slice(0, 10);
      for (let i = 0; i < samplePending.length; i += 4) {
        await Promise.all(samplePending.slice(i, i + 4).map((ins) => resolveIdentity(ins, identityMap, stats)));
      }

      const buckets = emptyBuckets();
      for (const r of rows) {
        const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue']) ?? 0);
        const vol = Number(getRowField(r, ['qTotTran5J', 'qtj', 'tradeVolume']) ?? 0);
        if (val <= 0 && vol <= 0) continue;
        let cls = classifyInstrument(r, identityMap);
        if (cls === 'un_fund') cls = 'un';
        buckets[cls][0] += val;
        buckets[cls][1] += vol;
      }

      const eqRt = buckets.eq[0] + buckets.rt[0];
      const efLv = buckets.ef[0] + buckets.lv[0];
      const eqRtEfLv = eqRt + efLv;
      const withFixedIncome = eqRtEfLv + buckets.fi[0];

      const summary = {
        deven,
        rows: rows.length,
        keys: firstKeys,
        billionToman: {
          'سهام+ح.تقدم+ص.سهامی+درآمدثابت': toBillionToman(withFixedIncome),
          'سهام+ح.تقدم+ص.سهامی(شامل اهرمی)': toBillionToman(eqRtEfLv),
          'سهام+حق تقدم': toBillionToman(eqRt),
          'سهام عادی (eq)': toBillionToman(buckets.eq[0]),
          'حق تقدم (rt)': toBillionToman(buckets.rt[0]),
          'صندوق سهامی/مختلط بدون اهرمی (ef)': toBillionToman(buckets.ef[0]),
          'صندوق اهرمی (lv)': toBillionToman(buckets.lv[0]),
          'صندوق سهامی+اهرمی': toBillionToman(efLv),
          'صندوق درآمد ثابت (fi)': toBillionToman(buckets.fi[0]),
          'صندوق طلا (gd)': toBillionToman(buckets.gd[0]),
          'صندوق نقره (sv)': toBillionToman(buckets.sv[0]),
          'سایر کالایی/املاک (cm)': toBillionToman(buckets.cm[0]),
          'اوراق بدهی (db)': toBillionToman(buckets.db[0]),
          'آپشن/آتی (op)': toBillionToman(buckets.op[0]),
          'بلوکی/فرعی (bl)': toBillionToman(buckets.bl[0]),
          'نامشخص (un)': toBillionToman(buckets.un[0]),
        },
      };
      report.computedDays.push(summary);
      console.log(`  Summary ${deven} (میلیارد تومان):`, JSON.stringify(summary.billionToman));
    } catch (e) {
      report.endpoints[`GetInstrmentsHistoryInDay/${deven}`] = { ok: false, error: String(e) };
      console.log(`FAIL GetInstrmentsHistoryInDay/${deven}: ${e}`);
    }
    await sleep(250);
  }

  report.networkStats = {
    totalWireMB: Number((stats.wireBytes / 1048576).toFixed(2)),
    totalRawMB: Number((stats.rawBytes / 1048576).toFixed(2)),
    identityLookups: stats.idLookups,
  };
  fs.mkdirSync(path.dirname(outPath) || '.', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`\nProbe done! Wire=${report.networkStats.totalWireMB}MB (0 if chunked), Raw=${report.networkStats.totalRawMB}MB, Lookups=${stats.idLookups}`);
  console.log(`Saved to: ${outPath}`);
}

const BENCHMARK_20261221 = {
  'سهام+ح.تقدم+ص.سهامی+درآمدثابت': { valBT: 135333, volB: 149 },
  'سهام+ح.تقدم+ص.سهامی(شامل اهرمی)': { valBT: 82534, volB: 130 },
  'سهام+حق تقدم': { valBT: 60809, volB: 127 },
  'صندوق سهامی+اهرمی': { valBT: 21725, volB: 2.8 },
  'صندوق درآمد ثابت (fi)': { valBT: 52800, volB: 19 },
  'صندوق اهرمی (lv)': { valBT: 12626, volB: 1.1 },
  'صندوق طلا (gd)': { valBT: 10377, volB: 1.2 },
  'صندوق نقره (sv)': { valBT: 661, volB: 0.67 },
};

async function runVerify(args) {
  const deven = String(args.deven || '20261221').replace(/-/g, '');
  const outPath = args.out || `tmp/tsetmc-verify-${deven}.json`;
  const identityCachePath = args['identity-cache'] || 'tmp/tsetmc-identity-cache.json';
  const concurrency = Math.max(1, Math.min(8, Number(args.concurrency || 6)));

  console.log(`=== FUNDEVO TSETMC VERIFY (${deven}, c=${concurrency}) ===`);
  const identityCacheObj = fs.existsSync(identityCachePath)
    ? JSON.parse(fs.readFileSync(identityCachePath, 'utf8'))
    : {};
  const identityMap = new Map(Object.entries(identityCacheObj));
  const stats = { wireBytes: 0, rawBytes: 0, idLookups: 0, idOk: 0, idFail: 0, sampleIdError: null };

  const url = `https://cdn.tsetmc.com/api/ClosingPrice/GetInstrmentsHistoryInDay/${deven}`;
  const res = await fetchJson(url, { retries: 3, timeoutMs: 25000 });
  stats.wireBytes += res.wireBytes || 0;
  stats.rawBytes += res.bytes || 0;
  const rows = extractDailyRows(res.data);
  console.log(`OK GetInstrmentsHistoryInDay/${deven}: ${formatSizeKB(res)}, rows=${rows.length}`);
  if (rows.length === 0) {
    throw new Error(`No trading rows returned for ${deven}`);
  }

  // Resolve ALL un_fund rows AND any large (>= 20B Toman) unknown rows so we get 100% visibility
  const pendingSet = new Set();
  for (const r of rows) {
    const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue']) ?? 0);
    const vol = Number(getRowField(r, ['qTotTran5J', 'qtj', 'tradeVolume']) ?? 0);
    if (val <= 0 && vol <= 0) continue;
    const cls = classifyInstrument(r, identityMap);
    if (cls === 'un_fund' || (cls === 'un' && val >= 20e10)) {
      const ins = String(getRowField(r, ['insCode', 'InsCode']) ?? '');
      if (ins && !identityMap.has(ins)) pendingSet.add(ins);
    }
  }
  const pending = Array.from(pendingSet);
  console.log(`Resolving ${pending.length} instrument identities (cached: ${identityMap.size})...`);

  let done = 0;
  for (let i = 0; i < pending.length; i += concurrency) {
    const batch = pending.slice(i, i + concurrency);
    await Promise.all(batch.map((ins) => resolveIdentity(ins, identityMap, stats)));
    done += batch.length;
    if (done % 24 === 0 || done === pending.length) {
      console.log(`  identities ${done}/${pending.length} (ok=${stats.idOk}, fail=${stats.idFail})`);
    }
  }

  // Persist identity cache for future verify/backfill runs
  fs.mkdirSync(path.dirname(identityCachePath) || '.', { recursive: true });
  fs.writeFileSync(identityCachePath, JSON.stringify(Object.fromEntries(identityMap)), 'utf8');

  const buckets = emptyBuckets();
  const bucketItems = {};
  for (const k of [...CATEGORY_KEYS, 'un_fund']) bucketItems[k] = [];
  const byIsinPrefix = {};
  const rightsCandidates = [];

  for (const r of rows) {
    const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue']) ?? 0);
    const vol = Number(getRowField(r, ['qTotTran5J', 'qtj', 'tradeVolume']) ?? 0);
    if ((!Number.isFinite(val) || val <= 0) && (!Number.isFinite(vol) || vol <= 0)) continue;

    const info = getRowIdentity(r, identityMap);
    const rawCls = classifyInstrument(r, identityMap);
    const cls = rawCls === 'un_fund' ? 'un' : rawCls;
    buckets[cls][0] += val > 0 ? val : 0;
    buckets[cls][1] += vol > 0 ? vol : 0;

    const compactRow = {
      id: info.cIsin,
      sym: info.rawSym,
      name: info.rawName,
      valBT: Number((val / 1e10).toFixed(1)),
      volB: Number((vol / 1e9).toFixed(3)),
      ins: info.insCode,
      sec: info.cSecVal || undefined,
      sub: info.subSectorTitle || undefined,
      title: info.cgrValCotTitle || undefined,
    };
    bucketItems[rawCls].push(compactRow);

    const pfx = `${info.cIsin.slice(0, 4) || 'NONE'}_${info.cIsin.slice(-4) === '0001' ? '0001' : 'oth'}`;
    if (!byIsinPrefix[pfx]) byIsinPrefix[pfx] = { count: 0, valBT: 0, volB: 0 };
    byIsinPrefix[pfx].count++;
    byIsinPrefix[pfx].valBT += val / 1e10;
    byIsinPrefix[pfx].volB += vol / 1e9;

    if (info.cIsin.startsWith('IRR') || /ح$/.test(info.rawSym) || /حق/.test(info.rawName)) {
      rightsCandidates.push({ ...compactRow, cls: rawCls });
    }
  }

  for (const k of Object.keys(byIsinPrefix)) {
    byIsinPrefix[k].valBT = Math.round(byIsinPrefix[k].valBT);
    byIsinPrefix[k].volB = Number(byIsinPrefix[k].volB.toFixed(2));
  }

  const byBucketTop = {};
  const counts = {};
  for (const k of [...CATEGORY_KEYS, 'un_fund']) {
    const arr = bucketItems[k].sort((a, b) => b.valBT - a.valBT);
    counts[k] = arr.length;
    const limit = k === 'gd' || k === 'sv' || k === 'un' || k === 'un_fund' ? 30 : 12;
    byBucketTop[k] = arr.slice(0, limit);
  }

  const eqRt = [buckets.eq[0] + buckets.rt[0], buckets.eq[1] + buckets.rt[1]];
  const efLv = [buckets.ef[0] + buckets.lv[0], buckets.ef[1] + buckets.lv[1]];
  const eqRtEfLv = [eqRt[0] + efLv[0], eqRt[1] + efLv[1]];
  const withFi = [eqRtEfLv[0] + buckets.fi[0], eqRtEfLv[1] + buckets.fi[1]];

  const summary = {
    'سهام+ح.تقدم+ص.سهامی+درآمدثابت': { valBT: toBillionToman(withFi[0]), volB: toBillionUnits(withFi[1]) },
    'سهام+ح.تقدم+ص.سهامی(شامل اهرمی)': { valBT: toBillionToman(eqRtEfLv[0]), volB: toBillionUnits(eqRtEfLv[1]) },
    'سهام+حق تقدم': { valBT: toBillionToman(eqRt[0]), volB: toBillionUnits(eqRt[1]) },
    'صندوق سهامی+اهرمی': { valBT: toBillionToman(efLv[0]), volB: toBillionUnits(efLv[1]) },
    'سهام عادی (eq)': { valBT: toBillionToman(buckets.eq[0]), volB: toBillionUnits(buckets.eq[1]) },
    'حق تقدم (rt)': { valBT: toBillionToman(buckets.rt[0]), volB: toBillionUnits(buckets.rt[1]) },
    'صندوق سهامی/مختلط بدون اهرمی (ef)': { valBT: toBillionToman(buckets.ef[0]), volB: toBillionUnits(buckets.ef[1]) },
    'صندوق اهرمی (lv)': { valBT: toBillionToman(buckets.lv[0]), volB: toBillionUnits(buckets.lv[1]) },
    'صندوق درآمد ثابت (fi)': { valBT: toBillionToman(buckets.fi[0]), volB: toBillionUnits(buckets.fi[1]) },
    'صندوق طلا (gd)': { valBT: toBillionToman(buckets.gd[0]), volB: toBillionUnits(buckets.gd[1]) },
    'صندوق نقره (sv)': { valBT: toBillionToman(buckets.sv[0]), volB: toBillionUnits(buckets.sv[1]) },
    'سایر کالایی/املاک (cm)': { valBT: toBillionToman(buckets.cm[0]), volB: toBillionUnits(buckets.cm[1]) },
    'اوراق بدهی (db)': { valBT: toBillionToman(buckets.db[0]), volB: toBillionUnits(buckets.db[1]) },
    'آپشن/آتی (op)': { valBT: toBillionToman(buckets.op[0]), volB: toBillionUnits(buckets.op[1]) },
    'بلوکی/فرعی سهام (be)': { valBT: toBillionToman(buckets.be[0]), volB: toBillionUnits(buckets.be[1]) },
    'بلوکی/فرعی صندوق و سایر (bl)': { valBT: toBillionToman(buckets.bl[0]), volB: toBillionUnits(buckets.bl[1]) },
    'نامشخص (un)': { valBT: toBillionToman(buckets.un[0]), volB: toBillionUnits(buckets.un[1]) },
  };

  let benchmarkDiff = null;
  if (deven === '20261221') {
    benchmarkDiff = {};
    console.log('\n--- Comparison vs Benchmark Screenshot (2026-12-21 / 1405-09-30) ---');
    for (const [k, bench] of Object.entries(BENCHMARK_20261221)) {
      const got = summary[k];
      const dv = got.valBT - bench.valBT;
      benchmarkDiff[k] = { gotValBT: got.valBT, benchValBT: bench.valBT, diffValBT: dv, gotVolB: got.volB, benchVolB: bench.volB };
      console.log(`  ${k}: got=${got.valBT} vs bench=${bench.valBT} (diff=${dv >= 0 ? '+' : ''}${dv} B-Toman) | vol=${got.volB}B vs ${bench.volB}B`);
    }
    const eqRtBe = toBillionToman(eqRt[0] + buckets.be[0]);
    const eqRtBeVol = toBillionUnits(eqRt[1] + buckets.be[1]);
    console.log(`  [NOTE] eq+rt+be (شامل بلوکی سهام): ${eqRtBe} B-Toman | ${eqRtBeVol}B shares (vs bench 60809 / 127B)`);
  }

  console.log('\n--- Other Buckets ---');
  for (const k of ['سایر کالایی/املاک (cm)', 'اوراق بدهی (db)', 'آپشن/آتی (op)', 'بلوکی/فرعی سهام (be)', 'بلوکی/فرعی صندوق و سایر (bl)', 'نامشخص (un)']) {
    console.log(`  ${k}: ${summary[k].valBT} B-Toman | ${summary[k].volB}B units`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    deven,
    totalRows: rows.length,
    counts,
    summary,
    benchmarkDiff,
    byIsinPrefix,
    rightsCandidates: rightsCandidates.sort((a, b) => b.valBT - a.valBT).slice(0, 20),
    byBucketTop,
    identityStats: {
      cachedTotal: identityMap.size,
      lookedUp: stats.idLookups,
      ok: stats.idOk,
      fail: stats.idFail,
      sampleError: stats.sampleIdError,
    },
    networkStats: {
      totalWireMB: Number((stats.wireBytes / 1048576).toFixed(2)),
      totalRawMB: Number((stats.rawBytes / 1048576).toFixed(2)),
    },
  };

  fs.mkdirSync(path.dirname(outPath) || '.', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`\nVERIFY done! Raw=${report.networkStats.totalRawMB}MB, Lookups=${stats.idLookups} (ok=${stats.idOk}, fail=${stats.idFail})`);
  if (stats.sampleIdError) console.log(`Sample identity error: ${stats.sampleIdError}`);
  console.log(`Saved to: ${outPath}`);
}

async function runBackfill(args) {
  const fromIso = args.from || '2016-12-22';
  const toIso = args.to || formatDateISO(new Date());
  const concurrency = Math.max(1, Math.min(8, Number(args.concurrency || 4)));
  const outPath = args.out || 'data/tsetmc-daily-value.json';
  const identityCachePath = args['identity-cache'] || 'data/tsetmc-identity-cache.json';
  const holidayCachePath = args['holiday-cache'] || 'tmp/tsetmc-holidays.json';

  console.log(`=== FUNDEVO TSETMC 10Y BACKFILL (All Categories, ${fromIso} -> ${toIso}, c=${concurrency}) ===`);

  const existing = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, 'utf8'))
    : { version: 2, updatedAt: null, records: {} };
  const recordsMap = new Map(Object.entries(existing.records || {}));

  const holidaysSet = new Set(
    fs.existsSync(holidayCachePath) ? JSON.parse(fs.readFileSync(holidayCachePath, 'utf8')) : []
  );

  // Seed identity cache from tmp/tsetmc-identity-cache.json if available
  const identityCacheObj = fs.existsSync(identityCachePath)
    ? JSON.parse(fs.readFileSync(identityCachePath, 'utf8'))
    : fs.existsSync('tmp/tsetmc-identity-cache.json')
      ? JSON.parse(fs.readFileSync('tmp/tsetmc-identity-cache.json', 'utf8'))
      : {};
  const identityMap = new Map(Object.entries(identityCacheObj));

  const candidates = generateTradingDayCandidates(fromIso, toIso).filter(
    (c) => !recordsMap.has(c.iso) && !holidaysSet.has(c.iso)
  );
  console.log(
    `Existing days: ${recordsMap.size}, Known holidays: ${holidaysSet.size}, Remaining candidate days: ${candidates.length}, Cached identities: ${identityMap.size}`
  );

  const stats = { wireBytes: 0, rawBytes: 0, idLookups: 0, idOk: 0, idFail: 0 };
  const failedIdLookups = new Set();
  let completed = 0;
  let tradingDaysFound = 0;
  let emptyHolidays = 0;
  let errors = 0;
  const errorDates = [];
  const inFlightLookups = new Map();
  const startedAt = Date.now();

  const getIdentityDedup = (insCode) => {
    if (identityMap.has(insCode)) return Promise.resolve(identityMap.get(insCode));
    if (failedIdLookups.has(insCode)) return Promise.resolve(null);
    if (inFlightLookups.has(insCode)) return inFlightLookups.get(insCode);
    const p = resolveIdentity(insCode, identityMap, stats)
      .then((res) => {
        if (!res) failedIdLookups.add(insCode);
        return res;
      })
      .finally(() => inFlightLookups.delete(insCode));
    inFlightLookups.set(insCode, p);
    return p;
  };

  const saveProgress = () => {
    const sortedEntries = Array.from(recordsMap.entries()).sort(([a], [b]) => a.localeCompare(b));
    const orderedObj = {};
    for (const [k, v] of sortedEntries) orderedObj[k] = v;
    const payload = {
      version: 2,
      source: 'cdn.tsetmc.com/api/ClosingPrice/GetInstrmentsHistoryInDay',
      categories: CATEGORY_KEYS,
      defaultActiveCategories: ['eq', 'rt', 'ef', 'lv'],
      tupleFormat: '[valueRial, volume]',
      updatedAt: new Date().toISOString(),
      tradingDaysCount: sortedEntries.length,
      records: orderedObj,
    };
    fs.mkdirSync(path.dirname(outPath) || '.', { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(payload), 'utf8');
    fs.mkdirSync(path.dirname(identityCachePath) || '.', { recursive: true });
    fs.writeFileSync(identityCachePath, JSON.stringify(Object.fromEntries(identityMap)), 'utf8');
    fs.mkdirSync(path.dirname(holidayCachePath) || '.', { recursive: true });
    fs.writeFileSync(holidayCachePath, JSON.stringify(Array.from(holidaysSet).sort()), 'utf8');
  };

  let cursor = 0;
  const worker = async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= candidates.length) break;
      const { iso, deven } = candidates[idx];
      const url = `https://cdn.tsetmc.com/api/ClosingPrice/GetInstrmentsHistoryInDay/${deven}`;
      try {
        const res = await fetchJson(url, { retries: 3, timeoutMs: 25000 });
        stats.wireBytes += res.wireBytes || 0;
        stats.rawBytes += res.bytes || 0;
        const rows = extractDailyRows(res.data);
        if (rows.length === 0) {
          emptyHolidays++;
          holidaysSet.add(iso);
        } else {
          // Resolve any unknown funds BEFORE bucketing so classification is accurate on pass 1
          const unknownIns = new Set();
          for (const r of rows) {
            const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue']) ?? 0);
            if (val <= 0) continue;
            if (classifyInstrument(r, identityMap) === 'un_fund') {
              const ins = String(getRowField(r, ['insCode', 'InsCode']) ?? '');
              if (ins && !identityMap.has(ins) && !failedIdLookups.has(ins)) unknownIns.add(ins);
            }
          }
          if (unknownIns.size > 0) {
            const arr = Array.from(unknownIns);
            for (let i = 0; i < arr.length; i += 4) {
              await Promise.all(arr.slice(i, i + 4).map((ins) => getIdentityDedup(ins)));
            }
          }

          const buckets = emptyBuckets();
          for (const r of rows) {
            const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue']) ?? 0);
            const vol = Number(getRowField(r, ['qTotTran5J', 'qtj', 'tradeVolume']) ?? 0);
            if ((!Number.isFinite(val) || val <= 0) && (!Number.isFinite(vol) || vol <= 0)) continue;
            let cls = classifyInstrument(r, identityMap);
            if (cls === 'un_fund') cls = 'un';
            buckets[cls][0] += Number.isFinite(val) && val > 0 ? val : 0;
            buckets[cls][1] += Number.isFinite(vol) && vol > 0 ? vol : 0;
          }

          tradingDaysFound++;
          recordsMap.set(iso, {
            ...compactBuckets(buckets),
            n: rows.length,
          });
        }
      } catch (err) {
        errors++;
        errorDates.push({ iso, deven, error: String(err).slice(0, 140) });
      } finally {
        completed++;
        if (completed % 25 === 0 || completed === candidates.length) {
          const elapsedSec = Math.max(1, (Date.now() - startedAt) / 1000);
          const rate = completed / elapsedSec;
          const etaMin = rate > 0 ? ((candidates.length - completed) / rate / 60).toFixed(1) : '?';
          const rawMB = (stats.rawBytes / 1048576).toFixed(1);
          const sizeStr =
            stats.wireBytes > 0
              ? `wire=${(stats.wireBytes / 1048576).toFixed(1)}MB`
              : `raw=${rawMB}MB`;
          console.log(
            `Progress ${completed}/${candidates.length} | days=${tradingDaysFound} | hol=${emptyHolidays} | err=${errors} | ${sizeStr} | id=${stats.idOk}ok/${stats.idFail}fail | ETA=${etaMin}m`
          );
          saveProgress();
        }
        await sleep(100 + Math.floor(Math.random() * 120));
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  saveProgress();

  const sizeKB = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`\nDONE! Saved ${recordsMap.size} trading days to ${outPath} (${sizeKB} KB). Errors=${errors}`);
  if (errorDates.length > 0) {
    console.log('Sample errors:', JSON.stringify(errorDates.slice(0, 10)));
    fs.writeFileSync('tmp/tsetmc-errors.json', JSON.stringify(errorDates, null, 2), 'utf8');
    console.log('Re-run the same command to retry only failed dates.');
  }
}

const args = parseArgs(process.argv);
const mode = args.mode || 'probe';
if (mode === 'probe') {
  runProbe(args.out || 'tmp/tsetmc-probe-report.json').catch((err) => {
    console.error('PROBE FAILED:', err);
    process.exit(1);
  });
} else if (mode === 'verify') {
  runVerify(args).catch((err) => {
    console.error('VERIFY FAILED:', err);
    process.exit(1);
  });
} else if (mode === 'backfill') {
  runBackfill(args).catch((err) => {
    console.error('BACKFILL FAILED:', err);
    process.exit(1);
  });
} else {
  console.error(`Unknown mode: ${mode}`);
  process.exit(1);
}
