const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

let mainWindow = null;
let serverProc = null;

function resolvePortableDataDir() {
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
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // Try next writable fallback
    }
  }
  return app.getPath('userData');
}

function getAvailablePort(preferredPort = 3000) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => {
      const fallback = net.createServer();
      fallback.unref();
      fallback.listen(0, '127.0.0.1', () => {
        const addr = fallback.address();
        const port = typeof addr === 'object' && addr ? addr.port : 3456;
        fallback.close(() => resolve(port));
      });
    });
    server.listen(preferredPort, '127.0.0.1', () => {
      server.close(() => resolve(preferredPort));
    });
  });
}

function waitForServer(url, attempts = 40) {
  return new Promise((resolve) => {
    let tries = 0;
    const check = () => {
      tries += 1;
      const req = http.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve(true);
        } else if (tries < attempts) {
          setTimeout(check, 200);
        } else {
          resolve(false);
        }
      });
      req.on('error', () => {
        if (tries < attempts) {
          setTimeout(check, 200);
        } else {
          resolve(false);
        }
      });
    };
    check();
  });
}

function createWindow(targetUrl) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    autoHideMenuBar: true,
    title: 'Fundevo — تحلیل بنیادی و سرمایه‌گذاری ارزش‌محور بورس ایران',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(targetUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  if (process.env.FUNDEVO_DESKTOP_URL) {
    createWindow(process.env.FUNDEVO_DESKTOP_URL);
    return;
  }

  const port = await getAvailablePort(Number(process.env.PORT || 3000));
  const dataDir = resolvePortableDataDir();
  const bundledServer = path.join(__dirname, '..', 'dist-electron', 'server.mjs');
  const devServer = path.join(__dirname, '..', 'server.ts');
  const distDir = path.join(__dirname, '..', 'dist');
  const serverEntry = fs.existsSync(bundledServer) ? bundledServer : devServer;

  serverProc = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(port),
      FUNDEVO_LOCAL_ONLY: '1',
      FUNDEVO_DB_PATH: path.join(dataDir, 'fundevo.db'),
      FUNDEVO_DIST_DIR: distDir,
    },
    stdio: 'inherit',
  });

  const targetUrl = `http://127.0.0.1:${port}`;
  await waitForServer(targetUrl);
  createWindow(targetUrl);
});

app.on('window-all-closed', () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
});
