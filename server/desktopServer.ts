import express from 'express';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { createApiApp } from './createApp';
import { initDatabase } from './db';

export interface StartDesktopServerOptions {
  port?: number;
  host?: string;
  distDir: string;
  dbPath: string;
}

export function startDesktopServer(
  options: StartDesktopServerOptions
): Promise<{ server: http.Server; port: number }> {
  initDatabase(options.dbPath);

  const app = createApiApp();
  const distDir = options.distDir;
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    const idx = path.join(distDir, 'index.html');
    if (fs.existsSync(idx)) {
      res.sendFile(idx);
    } else {
      res.status(404).send(`Build output not found at ${idx}`);
    }
  });

  const host = options.host || '127.0.0.1';
  const port = options.port ?? 0;

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ server, port: actualPort });
    });
    server.on('error', (err) => reject(err));
  });
}
