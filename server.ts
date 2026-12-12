import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { serverEnv } from './server/src/config/env';
import { createConnectlyServer } from './server/src/app';

async function bootstrap() {
  const { app, httpServer } = createConnectlyServer();

  if (serverEnv.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(serverEnv.port, '0.0.0.0', () => {
    console.log(`Connectly server listening on port ${serverEnv.port}`);
  });
}

void bootstrap();
