const { app, BrowserWindow, dialog, session } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const isSmokeTest = process.env.FUNDEVO_SMOKE_TEST === '1';
let mainWindow = null;
let embeddedServer = null;
let logFilePath = null;

function writeLog(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  if (logFilePath) {
    try {
      fs.appendFileSync(logFilePath, line);
    } catch {
      // ignore logging write failure
    }
  }
}

function tryWritableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.write-probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolveDataDir() {
  const candidates = [];
  if (process.env.FUNDEVO_DATA_DIR) {
    candidates.push(process.env.FUNDEVO_DATA_DIR);
  }
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    candidates.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'fundevo-data'));
  }
  if (app.isPackaged) {
    candidates.push(path.join(path.dirname(process.execPath), 'fundevo-data'));
  }
  candidates.push(path.join(app.getPath('userData'), 'fundevo-data'));

  for (const dir of candidates) {
    if (tryWritableDir(dir)) {
      return dir;
    }
  }
  return app.getPath('userData');
}

function getAvailablePort(preferredPort = 3000) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => {
      const fallback = net.createServer();
      fallback.unref();
      fallback.listen(0, '127.0.0.1', () => {
        const addr = fallback.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        fallback.close(() => resolve(port));
      });
    });
    srv.listen(preferredPort, '127.0.0.1', () => {
      srv.close(() => resolve(preferredPort));
    });
  });
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      })
      .on('error', reject);
  });
}

function resolveWindowIcon() {
  const icoPath = path.join(__dirname, 'assets', 'icon.ico');
  const pngPath = path.join(__dirname, 'assets', 'icon.png');
  if (process.platform === 'win32' && fs.existsSync(icoPath)) {
    return icoPath;
  }
  if (fs.existsSync(pngPath)) {
    return pngPath;
  }
  return undefined;
}

function buildSplashDataUrl() {
  const html = `<!doctype html>
<html lang="fa" dir="rtl">
<head><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;background:linear-gradient(145deg,#091c1a,#0f3d37);color:#f8fafc;font-family:Tahoma,'Segoe UI',sans-serif;display:flex;align-items:center;justify-content:center;overflow:hidden}
  .card{text-align:center;padding:32px 40px;border-radius:20px;background:rgba(15,23,42,.38);border:1px solid rgba(45,212,191,.18);box-shadow:0 24px 60px rgba(0,0,0,.35)}
  .mark{width:68px;height:68px;margin:0 auto 18px;border-radius:18px;background:linear-gradient(145deg,#0b2926,#0f4c45);border:1px solid rgba(110,231,183,.32);display:flex;align-items:center;justify-content:center}
  .title{font-size:22px;font-weight:800;letter-spacing:-.02em;margin:0}
  .sub{font-size:13px;color:#cbd5e1;margin-top:8px}
  .bar{width:220px;height:4px;margin:20px auto 0;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}
  .bar>div{width:45%;height:100%;background:linear-gradient(90deg,#2dd4bf,#d4af37);border-radius:99px;animation:slide 1.1s ease-in-out infinite}
  @keyframes slide{0%{transform:translateX(120%)}100%{transform:translateX(-220%)}}
</style></head>
<body>
  <div class="card">
    <div class="mark">
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <rect x="6" y="18" width="5" height="12" rx="1" fill="#5eead4"/>
        <rect x="14" y="11" width="5" height="19" rx="1" fill="#5eead4"/>
        <rect x="14" y="5" width="16" height="5" rx="1" fill="#d4af37"/>
        <rect x="21" y="16" width="6" height="5" rx="1" fill="#5eead4"/>
        <path d="M5 27L25 11" stroke="#d4af37" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
    </div>
    <h1 class="title">Fundevo</h1>
    <div class="sub">در حال راه‌اندازی هسته محاسباتی و پایگاه داده بورس ایران...</div>
    <div class="bar"><div></div></div>
  </div>
</body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function createWindow(targetUrl) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    show: !isSmokeTest,
    backgroundColor: '#0b2220',
    autoHideMenuBar: true,
    icon: resolveWindowIcon(),
    title: 'Fundevo — تحلیل بنیادی و سرمایه‌گذاری ارزش‌محور بورس ایران',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    writeLog(`did-fail-load (${errorCode}): ${errorDescription} -> ${validatedURL}`);
    if (isSmokeTest) {
      console.error(`SMOKE_TEST_FAILED: did-fail-load ${errorCode} ${errorDescription}`);
      app.exit(1);
    } else {
      dialog.showErrorBox(
        'خطا در بارگذاری رابط کاربری Fundevo',
        `کد خطا: ${errorCode}\n${errorDescription}\nمسیر: ${validatedURL}`
      );
    }
  });

  if (isSmokeTest && targetUrl) {
    attachSmokeTestListener(targetUrl);
  }

  mainWindow.loadURL(targetUrl || buildSplashDataUrl());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function attachSmokeTestListener(targetUrl) {
  if (!mainWindow) return;
  mainWindow.webContents.once('did-finish-load', async () => {
    try {
      await new Promise((r) => setTimeout(r, 1200));
      const health = await httpGetJson(`${targetUrl}/api/health`);
      const bootstrap = await httpGetJson(`${targetUrl}/api/bootstrap`);
      const domCheck = await mainWindow.webContents.executeJavaScript(`(() => {
        const root = document.getElementById('root');
        const textLen = (document.body.innerText || '').trim().length;
        const fontFamily = getComputedStyle(document.body).fontFamily;
        return {
          hasChildren: Boolean(root && root.children.length > 0),
          textLen,
          fontFamily,
        };
      })()`);

      if (!health?.ok || !Array.isArray(bootstrap?.analyzedCompanies) || !domCheck.hasChildren || domCheck.textLen < 40) {
        throw new Error(`Invalid smoke test state: ${JSON.stringify({ health, domCheck })}`);
      }

      writeLog(`SMOKE_TEST_PASSED: companies=${bootstrap.analyzedCompanies.length}, font=${domCheck.fontFamily}`);
      console.log(`SMOKE_TEST_PASSED: companies=${bootstrap.analyzedCompanies.length}`);
      if (embeddedServer) {
        embeddedServer.close();
      }
      app.exit(0);
    } catch (err) {
      writeLog(`SMOKE_TEST_FAILED: ${err && err.stack ? err.stack : String(err)}`);
      console.error('SMOKE_TEST_FAILED:', err);
      app.exit(1);
    }
  });
}

function closeEmbeddedServer() {
  if (embeddedServer) {
    try {
      embeddedServer.close();
    } catch {
      // ignore close errors
    }
    embeddedServer = null;
  }
}

if (!isSmokeTest) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });
  }
}

app.whenReady().then(async () => {
  const startMs = Date.now();
  try {
    if (process.env.FUNDEVO_DESKTOP_URL) {
      createWindow(process.env.FUNDEVO_DESKTOP_URL);
      return;
    }

    const dataDir = resolveDataDir();
    logFilePath = path.join(dataDir, 'desktop-startup.log');
    writeLog(`Starting Fundevo (packaged=${app.isPackaged}, platform=${process.platform}, arch=${process.arch}, execPath=${process.execPath})`);

    // Show branded splash immediately so desktop launch feels instant while local server & SQLite warm up
    if (!isSmokeTest) {
      createWindow(null);
      await new Promise((r) => setTimeout(r, 15));
    }

    const distDir = path.join(__dirname, '..', 'dist');
    const serverBundle = path.join(__dirname, '..', 'dist-electron', 'server.cjs');
    const dbPath = path.join(dataDir, 'fundevo.db');

    if (!fs.existsSync(serverBundle)) {
      throw new Error(`Bundled server not found at ${serverBundle}. Run "npm run build:desktop" first.`);
    }
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      throw new Error(`Built frontend not found at ${distDir}. Run "npm run build:desktop" first.`);
    }

    const preferredPort = await getAvailablePort(isSmokeTest ? 0 : Number(process.env.PORT || 3000));
    process.env.NODE_ENV = 'production';
    process.env.FUNDEVO_LOCAL_ONLY = '1';
    process.env.FUNDEVO_DB_PATH = dbPath;
    process.env.FUNDEVO_DIST_DIR = distDir;

    const { startDesktopServer } = require(serverBundle);
    const started = await startDesktopServer({
      port: preferredPort,
      host: '127.0.0.1',
      distDir,
      dbPath,
    });
    embeddedServer = started.server;

    const targetUrl = `http://127.0.0.1:${started.port}`;
    writeLog(`Embedded server ready at ${targetUrl} in ${Date.now() - startMs}ms (db=${dbPath})`);

    if (!isSmokeTest) {
      httpGetJson(`${targetUrl}/api/bootstrap`)
        .then((boot) => {
          const proxyCfg = boot && boot.settings && boot.settings.proxyConfig;
          if (!proxyCfg || proxyCfg.mode === 'OFF') {
            return session.defaultSession.setProxy({ mode: 'direct' });
          }
          if (proxyCfg.mode === 'SYSTEM') {
            return session.defaultSession.setProxy({ mode: 'system' });
          }
          if (proxyCfg.mode === 'MANUAL' && proxyCfg.url) {
            return session.defaultSession.setProxy({
              proxyRules: String(proxyCfg.url).trim(),
              proxyBypassRules: '<local>,127.0.0.1,localhost',
            });
          }
          return undefined;
        })
        .catch(() => {
          // Non-critical if bootstrap proxy setup skipped
        });
    }

    if (mainWindow) {
      mainWindow.loadURL(targetUrl);
    } else {
      createWindow(targetUrl);
    }
  } catch (err) {
    const details = err && err.stack ? err.stack : String(err);
    writeLog(`FATAL STARTUP ERROR: ${details}`);
    console.error('Fundevo startup failure:', err);
    if (isSmokeTest) {
      app.exit(1);
    } else {
      dialog.showErrorBox(
        'خطا در اجرای نرم‌افزار Fundevo',
        `متأسفانه هسته محلی نرم‌افزار راه‌اندازی نشد:\n\n${err instanceof Error ? err.message : String(err)}`
      );
      app.quit();
    }
  }
});

app.on('window-all-closed', () => {
  closeEmbeddedServer();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  closeEmbeddedServer();
});
