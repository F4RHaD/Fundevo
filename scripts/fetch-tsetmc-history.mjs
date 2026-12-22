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

async function fetchJson(url, { retries = 3, timeoutMs = 20000 } = {}) {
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
      return {
        empty: false,
        data: JSON.parse(trimmed),
        bytes: Buffer.byteLength(text, 'utf8'),
        wireBytes: contentLength || Buffer.byteLength(text, 'utf8'),
        contentEncoding,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        const backoff = 800 * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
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
  // Wholesale/block/TAL secondary tickers end with ASCII or Persian digits (e.g. فولاد۲, فملی3, بترانس۴)
  return /[0-9\u06f0-\u06f9]$/.test(sym);
}

function classifyFundByText(text) {
  const t = normalizeFa(text);
  if (!t) return null;
  if (/درآمد ثابت|در امد ثابت|ثابت|اوراق بهادار با درآمد|گواهی سپرده|سپرده|نقدی/.test(t)) {
    return 'EXCLUDED_FIXED_INCOME';
  }
  if (/کالا|طلا|سکه|زعفران|نقره|پسته|زیربنا|مسکن|املاک|مستغلات|زمین|ساختمان|جاسازی|جسورانه|خصوصی|پروژه/.test(t)) {
    return 'EXCLUDED_COMMODITY_OR_OTHER';
  }
  if (/اهرمی|سهام|بخشی|شاخصی|مختلط|تضمین اصل/.test(t)) {
    return 'EQUITY_FUND';
  }
  return null;
}

function classifyInstrument(row, fundClassMap, identityMap) {
  const insCode = String(getRowField(row, ['insCode', 'InsCode']) ?? '');
  const rawSym = normalizeFa(getRowField(row, ['lva', 'lVal18AFC', 'symbol', 'lVal18']));
  const rawName = normalizeFa(getRowField(row, ['lvc', 'lVal30', 'name', 'companyName']));
  const cIsin = String(
    getRowField(row, ['instrumentId', 'cIsin', 'isin', 'instrumentID']) ??
      identityMap.get(insCode)?.cIsin ??
      ''
  ).toUpperCase();
  const cSecVal = String(
    getRowField(row, ['cSecVal', 'sectorCode']) ?? identityMap.get(insCode)?.cSecVal ?? ''
  ).trim();
  const yVal = Number(getRowField(row, ['yVal', 'cgrValCot']) ?? 0);
  const flow = Number(getRowField(row, ['flow', 'Flow']) ?? -1);
  const cgrValCotTitle = normalizeFa(
    getRowField(row, ['cgrValCotTitle', 'marketTitle']) ??
      identityMap.get(insCode)?.cgrValCotTitle ??
      ''
  );
  const subSectorTitle = normalizeFa(
    identityMap.get(insCode)?.subSectorTitle ?? ''
  );

  // Exclude block / wholesale / TAL boards strictly
  if (
    isSecondaryBoardSymbol(rawSym) ||
    /بلوک|عمده|توافقی|انتقال|مشتقه|اختیار|آتی|انرژی|کالا|اوراق|صکوک|اخزا|اراد|مرابحه|اجاره|مشارکت/.test(
      cgrValCotTitle
    )
  ) {
    return 'EXCLUDED_BLOCK_OR_BOARD';
  }

  // Debt, options, futures, treasury bills, bonds
  if (
    cIsin.startsWith('IRB') ||
    cIsin.startsWith('IRO9') ||
    cIsin.startsWith('IROF') ||
    cIsin.startsWith('IRR') ||
    cIsin.startsWith('IRK') ||
    cIsin.startsWith('IROD')
  ) {
    return 'EXCLUDED_DEBT_OR_OPTION';
  }
  if (/^(اخزا|اراد|ارم|سخا|سص|تملی|تسه|ض|ط|خ|صا|گ)/.test(rawSym) && !cIsin.startsWith('IRO1') && !cIsin.startsWith('IRO5') && !cIsin.startsWith('IRO3') && !cIsin.startsWith('IRO7')) {
    // Only filter prefix if not clearly an ordinary stock ISIN
    if (/اخزا|اراد|سخا|تملی|تسه|مرابحه|اجاره|سلف|صکوک|گواهی/.test(rawName)) {
      return 'EXCLUDED_DEBT_OR_OPTION';
    }
  }

  // Preemptive rights (حق تقدم)
  const isRightsByIsin = /^IR[A-Z0-9]{2}R|^IRO[1357][A-Z0-9]+/.test(cIsin) && (cIsin.endsWith('0002') || /ح$/.test(rawSym));
  const isRightsBySym = /ح$/.test(rawSym) && !cIsin.startsWith('IRT') && !cIsin.startsWith('IRB') && !cIsin.startsWith('IRO9');
  const isRightsByYVal = [400, 403, 404, 409].includes(yVal);
  if (isRightsByYVal || isRightsByIsin || (isRightsBySym && (cIsin.startsWith('IRO') || /^IR/.test(cIsin) || flow === 1 || flow === 2 || flow === 4))) {
    if (/حق تقدم/.test(rawName) || /ح$/.test(rawSym)) {
      return 'RIGHTS';
    }
  }

  // Funds / ETFs (IRT1..., IRT3..., sector 68, etc.)
  const isFund =
    cIsin.startsWith('IRT') ||
    cSecVal === '68' ||
    yVal === 305 ||
    yVal === 380 ||
    yVal === 307 ||
    /صندوق/.test(subSectorTitle) ||
    /صندوق/.test(rawName);
  if (isFund) {
    const cached = fundClassMap.get(insCode) || (cIsin ? fundClassMap.get(cIsin) : undefined);
    if (cached) return cached;
    const bySub = classifyFundByText(`${subSectorTitle} ${rawName} ${rawSym}`);
    if (bySub) return bySub;
    return 'UNKNOWN_FUND';
  }

  // Ordinary equities
  const isEquityYVal = [300, 303, 309, 313, 301].includes(yVal);
  const isEquityIsin =
    cIsin.startsWith('IRO1') ||
    cIsin.startsWith('IRO3') ||
    cIsin.startsWith('IRO5') ||
    cIsin.startsWith('IRO7');
  if (isEquityYVal || (isEquityIsin && !cIsin.startsWith('IRO9'))) {
    // Double-check it's not a right slipping through
    if (/ح$/.test(rawSym) && /حق تقدم/.test(rawName)) return 'RIGHTS';
    return 'EQUITY';
  }

  return 'UNKNOWN_OTHER';
}

function formatDateYYYYMMDD(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function formatDateISO(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isIranWeekend(d) {
  const wd = d.getUTCDay(); // 0=Sun, 4=Thu, 5=Fri
  return wd === 4 || wd === 5;
}

function generateTradingDayCandidates(fromIso, toIso) {
  const start = new Date(`${fromIso}T00:00:00Z`);
  const end = new Date(`${toIso}T00:00:00Z`);
  const out = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    if (!isIranWeekend(d)) {
      out.push({ iso: formatDateISO(d), deven: formatDateYYYYMMDD(d) });
    }
  }
  return out;
}

async function runProbe(outPath) {
  console.log('=== FUNDEVO TSETMC CDN PROBE ===');
  const report = {
    generatedAt: new Date().toISOString(),
    endpoints: {},
    sampleDayRows: {},
    fundSamples: {},
    computedDays: [],
  };

  // 1. Test MarketOverview
  for (const flow of [1, 2]) {
    const url = `https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/${flow}`;
    try {
      const res = await fetchJson(url, { retries: 1, timeoutMs: 12000 });
      report.endpoints[`GetMarketOverview/${flow}`] = {
        ok: true,
        bytes: res.bytes,
        keys: res.data ? Object.keys(res.data) : [],
        sample: res.data?.marketOverview ?? res.data,
      };
      console.log(`OK GetMarketOverview/${flow}: ${res.bytes} bytes`);
    } catch (e) {
      report.endpoints[`GetMarketOverview/${flow}`] = { ok: false, error: String(e) };
      console.log(`FAIL GetMarketOverview/${flow}: ${e}`);
    }
  }

  // 2. Test GetFundInDetail/0 and /1
  for (const idx of [0, 1]) {
    const url = `https://cdn.tsetmc.com/api/Fund/GetFundInDetail/${idx}`;
    try {
      const res = await fetchJson(url, { retries: 1, timeoutMs: 15000 });
      const sample = res.data?.fund ?? res.data;
      report.endpoints[`GetFundInDetail/${idx}`] = {
        ok: true,
        bytes: res.bytes,
        topKeys: res.data ? Object.keys(res.data) : [],
        type: Array.isArray(sample) ? `array(${sample.length})` : typeof sample,
        firstItem: Array.isArray(sample) ? sample[0] : sample && typeof sample === 'object' ? Object.keys(sample).slice(0, 30) : sample,
      };
      console.log(`OK GetFundInDetail/${idx}: ${res.bytes} bytes`);
    } catch (e) {
      report.endpoints[`GetFundInDetail/${idx}`] = { ok: false, error: String(e) };
      console.log(`FAIL GetFundInDetail/${idx}: ${e}`);
    }
  }

  // 3. Test GetInstrmentsHistoryInDay for several recent dates (Aban & Azar 1405 / Nov-Dec 2026)
  const testDates = ['20261115', '20261116', '20261117', '20261207', '20261221'];
  for (const deven of testDates) {
    const url = `https://cdn.tsetmc.com/api/ClosingPrice/GetInstrmentsHistoryInDay/${deven}`;
    try {
      const res = await fetchJson(url, { retries: 2, timeoutMs: 25000 });
      const rows = extractDailyRows(res.data);
      const firstKeys = rows[0] ? Object.keys(rows[0]) : [];
      console.log(
        `OK GetInstrmentsHistoryInDay/${deven}: wire=${(res.wireBytes / 1024).toFixed(1)}KB (${res.contentEncoding}), raw=${(res.bytes / 1024).toFixed(1)}KB, rows=${rows.length}, keys=${firstKeys.join(',')}`
      );

      // Pick representative samples from the first non-empty day
      if (rows.length > 0 && Object.keys(report.sampleDayRows).length === 0) {
        const findSym = (pred) => rows.find(pred) ?? null;
        const symOf = (r) => normalizeFa(getRowField(r, ['lva', 'lVal18AFC', 'symbol', 'lVal18']));
        const nameOf = (r) => normalizeFa(getRowField(r, ['lvc', 'lVal30', 'name', 'companyName']));
        const isinOf = (r) => String(getRowField(r, ['instrumentId', 'cIsin', 'isin', 'instrumentID']) ?? '');
        report.sampleDayRows = {
          deven,
          topKeys: res.data && !Array.isArray(res.data) ? Object.keys(res.data) : ['<array>'],
          rowKeys: firstKeys,
          totalRows: rows.length,
          stockSample: findSym((r) => symOf(r) === 'فولاد' || symOf(r) === 'فملی') ?? rows[0],
          rightSample: findSym((r) => /ح$/.test(symOf(r)) && /حق تقدم/.test(nameOf(r))),
          leveragedFundSample: findSym((r) => symOf(r) === 'اهرم' || /اهرم/.test(symOf(r))),
          goldFundSample: findSym((r) => symOf(r) === 'عیار' || /عیار/.test(symOf(r))),
          fixedIncomeFundSample: findSym((r) => symOf(r) === 'کمند' || symOf(r) === 'کیان' || symOf(r) === 'یاقوت'),
          debtSample: findSym((r) => isinOf(r).startsWith('IRB') || /اخزا/.test(symOf(r))),
          optionSample: findSym((r) => isinOf(r).startsWith('IRO9') || /^ض/.test(symOf(r))),
          secondaryBoardSample: findSym((r) => /^(فولاد|فملی|خودرو)[0-9\u06f0-\u06f9]$/.test(symOf(r))),
        };
      }

      // Compute raw sums by guessed value field for quick sanity check
      let sumValQTC = 0;
      let sumValAll = 0;
      let sumEquities = 0;
      let sumRights = 0;
      let sumFunds = 0;
      let sumSecondary = 0;
      let sampleValueKeys = {};
      for (const r of rows) {
        const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue', 'pClosing']) ?? 0);
        const qtc = Number(r.qTotCap ?? r.qtc ?? 0);
        const vol = Number(r.qTotTran5J ?? r.qtj ?? 0);
        const pClose = Number(r.pClosing ?? r.pcl ?? 0);
        if (Object.keys(sampleValueKeys).length === 0 && qtc > 0) {
          sampleValueKeys = { qTotCap: r.qTotCap, qtc: r.qtc, qTotTran5J: r.qTotTran5J, pClosing: r.pClosing, vol_x_pClose: vol * pClose };
        }
        const rawVal = qtc > 0 ? qtc : 0;
        sumValAll += rawVal;
        const sym = normalizeFa(getRowField(r, ['lva', 'lVal18AFC', 'symbol', 'lVal18']));
        const isin = String(getRowField(r, ['instrumentId', 'cIsin', 'isin', 'instrumentID']) ?? '');
        if (isSecondaryBoardSymbol(sym)) {
          sumSecondary += rawVal;
        } else if (isin.startsWith('IRT')) {
          sumFunds += rawVal;
        } else if (/ح$/.test(sym)) {
          sumRights += rawVal;
        } else if (isin.startsWith('IRO1') || isin.startsWith('IRO3') || isin.startsWith('IRO5') || isin.startsWith('IRO7')) {
          sumEquities += rawVal;
        }
        if (val > 0) sumValQTC += rawVal;
      }

      report.computedDays.push({
        deven,
        rows: rows.length,
        sampleValueKeys,
        sumValAll_HemmatToman: Number((sumValAll / 1e13).toFixed(2)),
        sumEquities_HemmatToman: Number((sumEquities / 1e13).toFixed(2)),
        sumRights_HemmatToman: Number((sumRights / 1e13).toFixed(2)),
        sumAllFunds_HemmatToman: Number((sumFunds / 1e13).toFixed(2)),
        sumSecondary_HemmatToman: Number((sumSecondary / 1e13).toFixed(2)),
      });
    } catch (e) {
      report.endpoints[`GetInstrmentsHistoryInDay/${deven}`] = { ok: false, error: String(e) };
      console.log(`FAIL GetInstrmentsHistoryInDay/${deven}: ${e}`);
    }
    await sleep(300);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`Probe report written to ${outPath}`);
}

async function runBackfill(args) {
  const fromIso = args.from || '2016-12-22';
  const toIso = args.to || formatDateISO(new Date());
  const concurrency = Math.max(1, Math.min(8, Number(args.concurrency || 4)));
  const outPath = args.out || 'data/tsetmc-daily-value.json';
  const fundCachePath = args['fund-cache'] || 'data/tsetmc-fund-classification.json';
  const identityCachePath = args['identity-cache'] || 'data/tsetmc-identity-cache.json';

  console.log(`=== FUNDEVO TSETMC BACKFILL (${fromIso} -> ${toIso}, concurrency=${concurrency}) ===`);

  const existing = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, 'utf8'))
    : { version: 1, updatedAt: null, records: {} };
  const recordsMap = new Map(Object.entries(existing.records || {}));

  const fundCacheObj = fs.existsSync(fundCachePath)
    ? JSON.parse(fs.readFileSync(fundCachePath, 'utf8'))
    : {};
  const fundClassMap = new Map(Object.entries(fundCacheObj));

  const identityCacheObj = fs.existsSync(identityCachePath)
    ? JSON.parse(fs.readFileSync(identityCachePath, 'utf8'))
    : {};
  const identityMap = new Map(Object.entries(identityCacheObj));

  const candidates = generateTradingDayCandidates(fromIso, toIso).filter((c) => !recordsMap.has(c.iso));
  console.log(`Existing records: ${recordsMap.size}, Remaining candidate dates: ${candidates.length}`);

  let completed = 0;
  let tradingDaysFound = 0;
  let emptyHolidays = 0;
  let errors = 0;
  const errorDates = [];
  const unknownFundInsCodes = new Set();

  // Persist helper
  const saveProgress = () => {
    const sortedEntries = Array.from(recordsMap.entries()).sort(([a], [b]) => a.localeCompare(b));
    const orderedObj = {};
    for (const [k, v] of sortedEntries) orderedObj[k] = v;
    const payload = {
      version: 1,
      source: 'cdn.tsetmc.com/api/ClosingPrice/GetInstrmentsHistoryInDay',
      definition: 'EQUITY + RIGHTS + EQUITY_FUND (excludes block/secondary boards, fixed income funds, commodity/gold funds, bonds, options)',
      updatedAt: new Date().toISOString(),
      tradingDaysCount: sortedEntries.filter(([, v]) => v && v.t > 0).length,
      records: orderedObj,
    };
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(payload), 'utf8');
    fs.mkdirSync(path.dirname(identityCachePath), { recursive: true });
    fs.writeFileSync(identityCachePath, JSON.stringify(Object.fromEntries(identityMap)), 'utf8');
    fs.mkdirSync(path.dirname(fundCachePath), { recursive: true });
    fs.writeFileSync(fundCachePath, JSON.stringify(Object.fromEntries(fundClassMap)), 'utf8');
  };

  let cursor = 0;
  let totalWireBytes = 0;
  let totalRawBytes = 0;
  const worker = async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= candidates.length) break;
      const { iso, deven } = candidates[idx];
      const url = `https://cdn.tsetmc.com/api/ClosingPrice/GetInstrmentsHistoryInDay/${deven}`;
      try {
        const res = await fetchJson(url, { retries: 3, timeoutMs: 25000 });
        totalWireBytes += res.wireBytes || 0;
        totalRawBytes += res.bytes || 0;
        const rows = extractDailyRows(res.data);
        if (rows.length === 0) {
          emptyHolidays++;
          // Mark holiday/non-trading day as null? No, just skip unless we want holiday cache.
        } else {
          tradingDaysFound++;
          let equities = 0;
          let rights = 0;
          let equityFunds = 0;
          let fixedIncomeFunds = 0;
          let commodityFunds = 0;
          let blockOrOther = 0;
          let debtOrOption = 0;
          let unknownFund = 0;
          let unknownOther = 0;

          for (const r of rows) {
            const val = Number(getRowField(r, ['qTotCap', 'qtc', 'tradeValue']) ?? 0);
            if (!Number.isFinite(val) || val <= 0) continue;
            const cls = classifyInstrument(r, fundClassMap, identityMap);
            if (cls === 'EQUITY') equities += val;
            else if (cls === 'RIGHTS') rights += val;
            else if (cls === 'EQUITY_FUND') equityFunds += val;
            else if (cls === 'EXCLUDED_FIXED_INCOME') fixedIncomeFunds += val;
            else if (cls === 'EXCLUDED_COMMODITY_OR_OTHER') commodityFunds += val;
            else if (cls === 'EXCLUDED_BLOCK_OR_BOARD') blockOrOther += val;
            else if (cls === 'EXCLUDED_DEBT_OR_OPTION') debtOrOption += val;
            else if (cls === 'UNKNOWN_FUND') {
              unknownFund += val;
              const ins = String(getRowField(r, ['insCode', 'InsCode']) ?? '');
              if (ins) unknownFundInsCodes.add(ins);
            } else {
              unknownOther += val;
            }
          }

          recordsMap.set(iso, {
            e: Math.round(equities),
            r: Math.round(rights),
            f: Math.round(equityFunds),
            t: Math.round(equities + rights + equityFunds),
            exFi: Math.round(fixedIncomeFunds),
            exCm: Math.round(commodityFunds),
            exBl: Math.round(blockOrOther),
            exDb: Math.round(debtOrOption),
            unF: Math.round(unknownFund),
            unO: Math.round(unknownOther),
            n: rows.length,
          });
        }
      } catch (err) {
        errors++;
        errorDates.push({ iso, deven, error: String(err).slice(0, 140) });
      } finally {
        completed++;
        if (completed % 50 === 0 || completed === candidates.length) {
          console.log(
            `Progress ${completed}/${candidates.length} | tradingDays=${tradingDaysFound} | emptyHolidays=${emptyHolidays} | errors=${errors} | wire=${(totalWireBytes / 1048576).toFixed(1)}MB | raw=${(totalRawBytes / 1048576).toFixed(1)}MB | unknownFunds=${unknownFundInsCodes.size}`
          );
          saveProgress();
        }
        await sleep(120 + Math.floor(Math.random() * 120));
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  saveProgress();

  // Resolve unknown funds via GetInstrumentIdentity so equity vs fixed income vs gold is 100% accurate
  if (unknownFundInsCodes.size > 0) {
    console.log(`Resolving ${unknownFundInsCodes.size} unique unknown funds via GetInstrumentIdentity...`);
    let resolved = 0;
    const fundList = Array.from(unknownFundInsCodes);
    let fCursor = 0;
    const fWorker = async () => {
      while (true) {
        const idx = fCursor++;
        if (idx >= fundList.length) break;
        const ins = fundList[idx];
        if (fundClassMap.has(ins)) continue;
        try {
          const res = await fetchJson(
            `https://cdn.tsetmc.com/api/Instrument/GetInstrumentIdentity/${ins}`,
            { retries: 2, timeoutMs: 12000 }
          );
          const d = res.data?.instrumentIdentity ?? res.data ?? {};
          const sub = normalizeFa(d?.subSector?.lSoSecVal ?? '');
          const sec = normalizeFa(d?.sector?.lSecVal ?? '');
          const name = normalizeFa(d?.lVal30 ?? d?.lVal18AFC ?? '');
          const cIsin = String(d?.cIsin ?? '').toUpperCase();
          identityMap.set(ins, {
            cIsin,
            cSecVal: String(d?.sector?.cSecVal ?? '').trim(),
            subSectorTitle: sub,
            cgrValCotTitle: normalizeFa(d?.cgrValCotTitle ?? ''),
            name,
          });
          const cls = classifyFundByText(`${sub} ${sec} ${name}`);
          if (cls) fundClassMap.set(ins, cls);
          resolved++;
        } catch {
          // ignore transient failure
        }
        await sleep(80);
      }
    };
    await Promise.all(Array.from({ length: 4 }, () => fWorker()));
    console.log(`Resolved ${resolved}/${fundList.length} fund identities.`);
    saveProgress();
  }

  console.log(`DONE. Errors=${errors}`);
  if (errorDates.length > 0) {
    console.log('Sample errors:', JSON.stringify(errorDates.slice(0, 10)));
  }
}

const args = parseArgs(process.argv);
const mode = args.mode || 'probe';
if (mode === 'probe') {
  runProbe(args.out || 'tmp/tsetmc-probe-report.json').catch((err) => {
    console.error('PROBE FAILED:', err);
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
