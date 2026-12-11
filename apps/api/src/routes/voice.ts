import { Router } from 'express';
import { VoiceUsageRecordRequestSchema } from '@contexta/shared';
import type { Db } from '../db/client.js';
import { asyncHandler } from '../lib/errors.js';
import { parseOrThrow } from '../lib/validate.js';
import { getRequestUser } from '../middleware/auth.js';
import {
  AssemblyAIVoiceProvider,
  VoiceService,
  type VoiceTokenProvider,
} from '../services/voice/index.js';

export interface VoiceRouterDependencies {
  db: Db;
  masterKey: Buffer;
  serverApiKey?: string;
  freeSecondsCap: number;
  voiceProvider?: VoiceTokenProvider;
}

export function createVoiceRouter({
  db,
  masterKey,
  serverApiKey,
  freeSecondsCap,
  voiceProvider,
}: VoiceRouterDependencies): Router {
  const router = Router();
  const service = new VoiceService({
    db,
    masterKey,
    serverApiKey,
    freeSecondsCap,
    voiceProvider: voiceProvider ?? new AssemblyAIVoiceProvider(),
  });

  router.get(
    '/usage',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const usage = await service.getUsage(user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json(usage);
    }),
  );

  router.post(
    '/token',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const token = await service.issueStreamingToken(user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json(token);
    }),
  );

  router.post(
    '/usage',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(VoiceUsageRecordRequestSchema, req.body ?? {});
      const usage = await service.recordFreeUsage(user.id, body.secondsUsed);
      res.setHeader('Cache-Control', 'no-store');
      res.json(usage);
    }),
  );

  return router;
}
