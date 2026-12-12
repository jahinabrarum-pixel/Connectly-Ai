import http from 'node:http';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { isOriginAllowed } from './config/env';
import { apiRateLimiter } from './middleware/rateLimitMiddleware';
import { createApiRouter } from './routes/healthRoutes';
import { PresenceStore } from './socket/presenceStore';
import { socketAuthMiddleware } from './socket/socketAuth';
import { registerSocketHandlers, type TypedSocketServer } from './socket/socketHandlers';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketData,
} from './types/socket';

export function createConnectlyServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      frameguard: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '64kb' }));

  const presenceStore = new PresenceStore();
  app.use('/api', apiRateLimiter, createApiRouter(presenceStore));

  const httpServer = http.createServer(app);

  const io: TypedSocketServer = new SocketIOServer<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Socket origin not allowed by CORS'));
        }
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  io.use(socketAuthMiddleware);
  registerSocketHandlers(io, presenceStore);

  return { app, httpServer, io, presenceStore };
}
