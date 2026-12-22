import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';
import type { ProxyConfig } from '../../src/domain/types';

export interface ProxyFetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  proxyConfig?: ProxyConfig | null;
}

export interface ProxyFetchResult {
  ok: boolean;
  status: number;
  text: string;
}

let cachedSystemProxy: { checkedAt: number; url: string | null } = {
  checkedAt: 0,
  url: null,
};

function normalizeProxyUrlString(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Support bare host:port by defaulting to http:// unless socks5 specified
  const withScheme = /^[a-zA-Z0-9+.-]+:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (!['http:', 'https:', 'socks5:', 'socks5h:', 'socks4:', 'socks:'].includes(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function detectSystemProxyUrl(): string | null {
  const now = Date.now();
  if (now - cachedSystemProxy.checkedAt < 30_000) {
    return cachedSystemProxy.url;
  }

  let detected: string | null = null;

  // 1. Check standard environment variables first
  const envCandidates = [
    process.env.HTTPS_PROXY,
    process.env.https_proxy,
    process.env.HTTP_PROXY,
    process.env.http_proxy,
    process.env.ALL_PROXY,
    process.env.all_proxy,
  ];
  for (const val of envCandidates) {
    if (val) {
      const normalized = normalizeProxyUrlString(val);
      if (normalized) {
        detected = normalized;
        break;
      }
    }
  }

  // 2. OS-native lookup (Windows Registry / macOS scutil)
  if (!detected && process.platform === 'win32') {
    try {
      const out = execSync(
        'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings"',
        { encoding: 'utf8', timeout: 1500, windowsHide: true }
      );
      const enableMatch = out.match(/ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/);
      const serverMatch = out.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/);
      if (enableMatch && parseInt(enableMatch[1], 16) === 1 && serverMatch?.[1]) {
        const srv = serverMatch[1].trim();
        // Handle "http=127.0.0.1:8080;https=127.0.0.1:8080" or "socks=127.0.0.1:1080" or "127.0.0.1:7890"
        const httpsPart = srv.match(/https=([^;\s]+)/i)?.[1];
        const socksPart = srv.match(/socks=([^;\s]+)/i)?.[1];
        const httpPart = srv.match(/http=([^;\s]+)/i)?.[1];
        const candidate = httpsPart
          ? normalizeProxyUrlString(httpsPart)
          : socksPart
          ? normalizeProxyUrlString(`socks5://${socksPart.replace(/^socks5?:\/\//, '')}`)
          : httpPart
          ? normalizeProxyUrlString(httpPart)
          : normalizeProxyUrlString(srv);
        if (candidate) detected = candidate;
      }
    } catch {
      // Ignore Windows registry lookup failure
    }
  } else if (!detected && process.platform === 'darwin') {
    try {
      const out = execSync('scutil --proxy', { encoding: 'utf8', timeout: 1500 });
      const socksOn = /SOCKSEnable\s*:\s*1/.test(out);
      const httpsOn = /HTTPSEnable\s*:\s*1/.test(out);
      const httpOn = /HTTPEnable\s*:\s*1/.test(out);
      if (socksOn) {
        const host = out.match(/SOCKSProxy\s*:\s*(\S+)/)?.[1];
        const port = out.match(/SOCKSPort\s*:\s*(\d+)/)?.[1];
        if (host && port) detected = normalizeProxyUrlString(`socks5://${host}:${port}`);
      } else if (httpsOn) {
        const host = out.match(/HTTPSProxy\s*:\s*(\S+)/)?.[1];
        const port = out.match(/HTTPSPort\s*:\s*(\d+)/)?.[1];
        if (host && port) detected = normalizeProxyUrlString(`http://${host}:${port}`);
      } else if (httpOn) {
        const host = out.match(/HTTPProxy\s*:\s*(\S+)/)?.[1];
        const port = out.match(/HTTPPort\s*:\s*(\d+)/)?.[1];
        if (host && port) detected = normalizeProxyUrlString(`http://${host}:${port}`);
      }
    } catch {
      // Ignore macOS scutil failure
    }
  }

  cachedSystemProxy = { checkedAt: now, url: detected };
  return detected;
}

export function resolveEffectiveProxyUrl(proxyConfig?: ProxyConfig | null): string | null {
  if (!proxyConfig || proxyConfig.mode === 'OFF') return null;
  if (proxyConfig.mode === 'MANUAL') {
    return normalizeProxyUrlString(proxyConfig.url || '');
  }
  if (proxyConfig.mode === 'SYSTEM') {
    return detectSystemProxyUrl();
  }
  return null;
}

function connectSocket(host: string, port: number, useTls: boolean, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = useTls
      ? tls.connect({ host, port, servername: host, rejectUnauthorized: false })
      : net.connect({ host, port });

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onTimeout = () => {
      cleanup();
      socket.destroy();
      reject(new Error('مهلت اتصال به پراکسی به پایان رسید'));
    };
    const onReady = () => {
      cleanup();
      resolve(socket);
    };
    const cleanup = () => {
      socket.removeListener('error', onError);
      socket.removeListener('timeout', onTimeout);
      socket.removeListener(useTls ? 'secureConnect' : 'connect', onReady);
    };

    socket.setTimeout(timeoutMs);
    socket.once('error', onError);
    socket.once('timeout', onTimeout);
    socket.once(useTls ? 'secureConnect' : 'connect', onReady);
  });
}

function readExactBytes(socket: net.Socket, count: number, timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    const finish = (err?: Error) => {
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('end', onEnd);
      socket.removeListener('timeout', onTimeout);
      if (err) reject(err);
    };

    const onData = (chunk: Buffer) => {
      chunks.push(chunk);
      total += chunk.length;
      if (total >= count) {
        const combined = Buffer.concat(chunks);
        const exact = combined.subarray(0, count);
        const remainder = combined.subarray(count);
        if (remainder.length > 0) socket.unshift(remainder);
        finish();
        resolve(exact);
      }
    };
    const onError = (err: Error) => finish(err);
    const onEnd = () => finish(new Error('اتصال پراکسی پیش از تکمیل پاسخ بسته شد'));
    const onTimeout = () => finish(new Error('وقفه در دریافت پاسخ از پراکسی'));

    socket.setTimeout(timeoutMs);
    socket.on('data', onData);
    socket.once('error', onError);
    socket.once('end', onEnd);
    socket.once('timeout', onTimeout);
  });
}

async function openSocks5Tunnel(
  proxyUrl: URL,
  targetHost: string,
  targetPort: number,
  timeoutMs: number
): Promise<net.Socket> {
  const proxyHost = proxyUrl.hostname;
  const proxyPort = Number(proxyUrl.port) || 1080;
  const socket = await connectSocket(proxyHost, proxyPort, false, timeoutMs);

  try {
    const hasAuth = Boolean(proxyUrl.username || proxyUrl.password);
    // Greeting: VER=5, methods=[0x00 (no auth)] or [0x00, 0x02 (user/pass)]
    const greeting = hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]);
    socket.write(greeting);

    const methodResp = await readExactBytes(socket, 2, timeoutMs);
    if (methodResp[0] !== 0x05 || methodResp[1] === 0xff) {
      throw new Error('پراکسی SOCKS5 روش احراز هویت را نپذیرفت');
    }

    if (methodResp[1] === 0x02) {
      const userBuf = Buffer.from(decodeURIComponent(proxyUrl.username || ''), 'utf8');
      const passBuf = Buffer.from(decodeURIComponent(proxyUrl.password || ''), 'utf8');
      const authReq = Buffer.concat([
        Buffer.from([0x01, userBuf.length]),
        userBuf,
        Buffer.from([passBuf.length]),
        passBuf,
      ]);
      socket.write(authReq);
      const authResp = await readExactBytes(socket, 2, timeoutMs);
      if (authResp[1] !== 0x00) {
        throw new Error('نام کاربری یا رمز عبور پراکسی SOCKS5 اشتباه است');
      }
    }

    // CONNECT command (domain ATYP = 0x03)
    const hostBuf = Buffer.from(targetHost, 'utf8');
    const portBuf = Buffer.alloc(2);
    portBuf.writeUInt16BE(targetPort, 0);
    const connectReq = Buffer.concat([
      Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]),
      hostBuf,
      portBuf,
    ]);
    socket.write(connectReq);

    const head = await readExactBytes(socket, 4, timeoutMs);
    if (head[0] !== 0x05 || head[1] !== 0x00) {
      throw new Error(`خطای تونل SOCKS5 (کد ${head[1]})`);
    }
    const atyp = head[3];
    if (atyp === 0x01) {
      await readExactBytes(socket, 6, timeoutMs);
    } else if (atyp === 0x04) {
      await readExactBytes(socket, 18, timeoutMs);
    } else if (atyp === 0x03) {
      const lenBuf = await readExactBytes(socket, 1, timeoutMs);
      await readExactBytes(socket, lenBuf[0] + 2, timeoutMs);
    }

    return socket;
  } catch (err) {
    socket.destroy();
    throw err;
  }
}

async function openHttpConnectTunnel(
  proxyUrl: URL,
  targetHost: string,
  targetPort: number,
  timeoutMs: number
): Promise<net.Socket> {
  const proxyHost = proxyUrl.hostname;
  const proxyPort = Number(proxyUrl.port) || (proxyUrl.protocol === 'https:' ? 443 : 8080);
  const socket = await connectSocket(proxyHost, proxyPort, proxyUrl.protocol === 'https:', timeoutMs);

  return new Promise((resolve, reject) => {
    const authHeader =
      proxyUrl.username || proxyUrl.password
        ? `Proxy-Authorization: Basic ${Buffer.from(
            `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`
          ).toString('base64')}\r\n`
        : '';
    const connectReq = `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\nHost: ${targetHost}:${targetPort}\r\n${authHeader}Connection: close\r\n\r\n`;

    let headerBuf = '';
    const onData = (chunk: Buffer) => {
      headerBuf += chunk.toString('latin1');
      const idx = headerBuf.indexOf('\r\n\r\n');
      if (idx >= 0) {
        cleanup();
        const statusLine = headerBuf.slice(0, headerBuf.indexOf('\r\n'));
        const codeMatch = statusLine.match(/HTTP\/\d\.\d\s+(\d{3})/);
        const code = codeMatch ? Number(codeMatch[1]) : 0;
        if (code >= 200 && code < 300) {
          const restOffset = Buffer.byteLength(headerBuf.slice(0, idx + 4), 'latin1');
          const rawBuf = Buffer.from(headerBuf, 'latin1');
          if (rawBuf.length > restOffset) {
            socket.unshift(rawBuf.subarray(restOffset));
          }
          resolve(socket);
        } else {
          socket.destroy();
          reject(new Error(`پراکسی HTTP پاسخ CONNECT نداد (وضعیت ${code || statusLine})`));
        }
      }
    };
    const onErr = (err: Error) => {
      cleanup();
      socket.destroy();
      reject(err);
    };
    const cleanup = () => {
      socket.removeListener('data', onData);
      socket.removeListener('error', onErr);
      socket.removeListener('timeout', onTimeout);
    };
    const onTimeout = () => onErr(new Error('مهلت CONNECT به پراکسی به پایان رسید'));

    socket.setTimeout(timeoutMs);
    socket.on('data', onData);
    socket.once('error', onErr);
    socket.once('timeout', onTimeout);
    socket.write(connectReq);
  });
}

function decodeChunkedBody(raw: Buffer): Buffer {
  const chunks: Buffer[] = [];
  let offset = 0;
  while (offset < raw.length) {
    const crlf = raw.indexOf('\r\n', offset);
    if (crlf < 0) break;
    const sizeHex = raw.subarray(offset, crlf).toString('ascii').split(';')[0].trim();
    const chunkSize = parseInt(sizeHex, 16);
    if (!Number.isFinite(chunkSize) || chunkSize <= 0) break;
    const start = crlf + 2;
    const end = Math.min(raw.length, start + chunkSize);
    chunks.push(raw.subarray(start, end));
    offset = end + 2;
  }
  return Buffer.concat(chunks);
}

function httpOverTunneledSocket(
  socket: net.Socket,
  targetUrl: URL,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; text: string; location?: string }> {
  return new Promise((resolve, reject) => {
    const isHttps = targetUrl.protocol === 'https:';
    const ioSocket: net.Socket = isHttps
      ? tls.connect({ socket, servername: targetUrl.hostname, rejectUnauthorized: false })
      : socket;

    const reqPath = `${targetUrl.pathname || '/'}${targetUrl.search || ''}`;
    const hdrLines = Object.entries({
      Host: targetUrl.host,
      'Accept-Encoding': 'gzip, deflate',
      Connection: 'close',
      ...headers,
    })
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');

    const reqText = `GET ${reqPath} HTTP/1.1\r\n${hdrLines}\r\n\r\n`;
    const chunks: Buffer[] = [];
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      ioSocket.destroy();
      reject(err);
    };

    ioSocket.setTimeout(timeoutMs);
    ioSocket.on('data', (c: Buffer) => chunks.push(c));
    ioSocket.once('error', fail);
    ioSocket.once('timeout', () => fail(new Error('مهلت دریافت داده از مسیر پراکسی تمام شد')));
    ioSocket.once('end', () => {
      if (settled) return;
      settled = true;
      try {
        const full = Buffer.concat(chunks);
        const sep = full.indexOf('\r\n\r\n');
        if (sep < 0) {
          reject(new Error('پاسخ HTTP نامعتبر از سرور مقصد'));
          return;
        }
        const headerBlock = full.subarray(0, sep).toString('latin1');
        let bodyBuf: Buffer = full.subarray(sep + 4);
        const lines = headerBlock.split('\r\n');
        const statusMatch = lines[0]?.match(/HTTP\/\d\.\d\s+(\d{3})/);
        const status = statusMatch ? Number(statusMatch[1]) : 0;
        const parsedHeaders: Record<string, string> = {};
        for (let i = 1; i < lines.length; i++) {
          const colon = lines[i].indexOf(':');
          if (colon > 0) {
            parsedHeaders[lines[i].slice(0, colon).trim().toLowerCase()] = lines[i].slice(colon + 1).trim();
          }
        }
        if ((parsedHeaders['transfer-encoding'] || '').toLowerCase().includes('chunked')) {
          bodyBuf = decodeChunkedBody(bodyBuf);
        }
        const encoding = (parsedHeaders['content-encoding'] || '').toLowerCase();
        if (encoding.includes('gzip')) {
          bodyBuf = zlib.gunzipSync(bodyBuf);
        } else if (encoding.includes('deflate')) {
          bodyBuf = zlib.inflateSync(bodyBuf);
        }
        resolve({
          ok: status >= 200 && status < 300,
          status,
          text: bodyBuf.toString('utf8'),
          location: parsedHeaders['location'],
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('خطا در رمزگشایی پاسخ پراکسی'));
      }
    });

    const writeReq = () => ioSocket.write(reqText);
    if (isHttps) {
      ioSocket.once('secureConnect', writeReq);
    } else {
      writeReq();
    }
  });
}

function httpDirectThroughProxy(
  proxyUrl: URL,
  targetUrl: URL,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; text: string; location?: string }> {
  return new Promise((resolve, reject) => {
    const mod = proxyUrl.protocol === 'https:' ? https : http;
    const authHeader =
      proxyUrl.username || proxyUrl.password
        ? {
            'Proxy-Authorization': `Basic ${Buffer.from(
              `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`
            ).toString('base64')}`,
          }
        : {};
    const req = mod.request(
      {
        hostname: proxyUrl.hostname,
        port: Number(proxyUrl.port) || (proxyUrl.protocol === 'https:' ? 443 : 8080),
        path: targetUrl.toString(),
        method: 'GET',
        timeout: timeoutMs,
        headers: {
          Host: targetUrl.host,
          'Accept-Encoding': 'gzip, deflate',
          ...authHeader,
          ...headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          let buf = Buffer.concat(chunks);
          const enc = String(res.headers['content-encoding'] || '').toLowerCase();
          try {
            if (enc.includes('gzip')) buf = zlib.gunzipSync(buf);
            else if (enc.includes('deflate')) buf = zlib.inflateSync(buf);
          } catch {
            // fallback raw
          }
          const status = res.statusCode ?? 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            text: buf.toString('utf8'),
            location: typeof res.headers.location === 'string' ? res.headers.location : undefined,
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('مهلت اتصال از طریق پراکسی به پایان رسید'));
    });
    req.on('error', reject);
    req.end();
  });
}

export async function proxyFetchText(
  url: string,
  options: ProxyFetchOptions = {}
): Promise<ProxyFetchResult> {
  const timeoutMs = options.timeoutMs ?? Number(process.env.DATA_ADAPTER_TIMEOUT_MS || 8500);
  const headers: Record<string, string> = {
    'User-Agent': 'Fundevo-Desktop/1.3',
    Accept: 'application/json, text/csv, text/plain, */*',
    ...(options.headers ?? {}),
  };

  const effectiveProxy = resolveEffectiveProxyUrl(options.proxyConfig);
  if (!effectiveProxy) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers,
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  }

  const proxyParsed = new URL(effectiveProxy);
  let currentUrl = new URL(url);

  for (let hop = 0; hop < 3; hop++) {
    const targetPort = Number(currentUrl.port) || (currentUrl.protocol === 'https:' ? 443 : 80);
    let resp: { ok: boolean; status: number; text: string; location?: string };

    if (proxyParsed.protocol.startsWith('socks')) {
      const sock = await openSocks5Tunnel(proxyParsed, currentUrl.hostname, targetPort, timeoutMs);
      resp = await httpOverTunneledSocket(sock, currentUrl, headers, timeoutMs);
    } else if (currentUrl.protocol === 'https:') {
      const sock = await openHttpConnectTunnel(proxyParsed, currentUrl.hostname, targetPort, timeoutMs);
      resp = await httpOverTunneledSocket(sock, currentUrl, headers, timeoutMs);
    } else {
      resp = await httpDirectThroughProxy(proxyParsed, currentUrl, headers, timeoutMs);
    }

    if ([301, 302, 303, 307, 308].includes(resp.status) && resp.location) {
      currentUrl = new URL(resp.location, currentUrl);
      continue;
    }
    return { ok: resp.ok, status: resp.status, text: resp.text };
  }

  throw new Error('تعداد ریدایرکت‌های بیش از حد هنگام استفاده از پراکسی');
}

export async function testProxyConnectivity(proxyConfig: ProxyConfig): Promise<{
  ok: boolean;
  resolvedProxyUrl: string | null;
  tsetmcOk: boolean;
  codalOk: boolean;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  const resolved = resolveEffectiveProxyUrl(proxyConfig);
  if (proxyConfig.mode === 'MANUAL' && !resolved) {
    return {
      ok: false,
      resolvedProxyUrl: null,
      tsetmcOk: false,
      codalOk: false,
      latencyMs: 0,
      message: 'نشانی پراکسی واردشده معتبر نیست (فرمت مجاز: socks5://127.0.0.1:10808 یا http://127.0.0.1:8080)',
    };
  }
  if (proxyConfig.mode === 'SYSTEM' && !resolved) {
    return {
      ok: false,
      resolvedProxyUrl: null,
      tsetmcOk: false,
      codalOk: false,
      latencyMs: 0,
      message: 'هیچ پراکسی فعالی در تنظیمات سیستم‌عامل یا متغیرهای محیطی شناسایی نشد',
    };
  }

  const opts: ProxyFetchOptions = {
    timeoutMs: 6500,
    proxyConfig,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.8',
    },
  };
  const [tseRes, codalRes] = await Promise.allSettled([
    proxyFetchText('https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/1', {
      ...opts,
      headers: {
        ...(opts.headers ?? {}),
        Referer: 'https://tsetmc.com/',
        Origin: 'https://tsetmc.com',
      },
    }),
    proxyFetchText('https://search.codal.ir/api/search/v2/q?PageNumber=1', opts),
  ]);

  const tsetmcOk = tseRes.status === 'fulfilled' && tseRes.value.ok;
  const codalOk = codalRes.status === 'fulfilled' && codalRes.value.ok;
  const latencyMs = Date.now() - started;

  if (tsetmcOk || codalOk) {
    return {
      ok: true,
      resolvedProxyUrl: resolved,
      tsetmcOk,
      codalOk,
      latencyMs,
      message: `اتصال برقرار شد (${tsetmcOk ? 'TSETMC ✓' : 'TSETMC ✗'} | ${codalOk ? 'کدال ✓' : 'کدال ✗'}) در ${latencyMs} میلی‌ثانیه`,
    };
  }

  const firstErr =
    tseRes.status === 'rejected'
      ? tseRes.reason?.message
      : `HTTP ${(tseRes.value as ProxyFetchResult).status}`;
  return {
    ok: false,
    resolvedProxyUrl: resolved,
    tsetmcOk: false,
    codalOk: false,
    latencyMs,
    message: `اتصال برقرار نشد: ${firstErr || 'عدم پاسخ از سرور مقصد یا پراکسی'}`,
  };
}
