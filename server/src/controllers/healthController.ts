import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import type { PresenceStore } from '../socket/presenceStore';

export function getHealth(_req: Request, res: Response): void {
  res.json({
    ok: true,
    service: 'connectly-realtime-server',
    timestamp: new Date().toISOString(),
  });
}

export function getAuthSession(req: AuthenticatedRequest, res: Response): void {
  res.json({
    ok: true,
    uid: req.user?.uid,
    emailVerified: req.user?.emailVerified ?? false,
  });
}

export function createPresenceStatusHandler(presenceStore: PresenceStore) {
  return (req: AuthenticatedRequest, res: Response): void => {
    const uidParam = typeof req.params.uid === 'string' ? req.params.uid : '';
    if (!uidParam || uidParam.length > 128) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }
    res.json({
      uid: uidParam,
      online: presenceStore.isOnline(uidParam),
    });
  };
}
