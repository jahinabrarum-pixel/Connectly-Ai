import { Router } from 'express';
import {
  createPresenceStatusHandler,
  getAuthSession,
  getHealth,
} from '../controllers/healthController';
import { requireFirebaseAuth } from '../middleware/authMiddleware';
import type { PresenceStore } from '../socket/presenceStore';

export function createApiRouter(presenceStore: PresenceStore): Router {
  const router = Router();
  router.get('/health', getHealth);
  router.get('/auth/session', requireFirebaseAuth, getAuthSession);
  router.get(
    '/presence/:uid',
    requireFirebaseAuth,
    createPresenceStatusHandler(presenceStore)
  );
  return router;
}
