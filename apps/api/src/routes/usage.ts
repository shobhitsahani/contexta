import { Router } from 'express';
import type { Db } from '../db/client.js';
import { asyncHandler } from '../lib/errors.js';
import { getRequestUser } from '../middleware/auth.js';
import type { QuotaService } from '../services/quota/index.js';
import { UsageService } from '../services/usage.js';

export interface UsageRouterDependencies {
  db: Db;
  freeTokensCap: number;
  quota?: QuotaService;
  freeChatConfigured?: boolean;
}

export function createUsageRouter({
  db,
  freeTokensCap,
  quota,
  freeChatConfigured = true,
}: UsageRouterDependencies): Router {
  const router = Router();
  const usageService = new UsageService(db, { freeTokensCap });

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const snapshot = await usageService.getUsage(
        user.id,
        user.emailVerified,
      );
      const response = quota
        ? await quota.getUsageResponse(user.id, user.emailVerified, snapshot)
        : snapshot;
      if (!freeChatConfigured && response.serverStatus === 'ok' && !response.hasOwnKey) {
        response.serverStatus = 'busy';
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    }),
  );

  return router;
}
