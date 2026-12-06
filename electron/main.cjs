const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');

let mainWindow = null;
let serverProc = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1180,
    minHeight: 740,
    title: 'Fundevo — تحلیل بنیادی و سرمایه‌گذاری ارزش‌محور بورس ایران',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const targetUrl = process.env.FUNDEVO_DESKTOP_URL || 'http://127.0.0.1:3000';
  mainWindow.loadURL(targetUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  if (!process.env.FUNDEVO_DESKTOP_URL) {
    serverProc = spawn(process.execPath, [path.join(__dirname, '..', 'server.ts')], {
      env: { ...process.env, NODE_ENV: 'production', PORT: '3000' },
      stdio: 'inherit',
    });
  }
  setTimeout(createWindow, 1200);
});

app.on('window-all-closed', () => {
  if (serverProc) serverProc.kill();
  if (process.platform !== 'darwin') app.quit();
});
