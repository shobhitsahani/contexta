import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/lib/logger.js';
import { MemoryRateLimitStore } from '../../src/middleware/rateLimit.js';
import type { SessionResolver } from '../../src/middleware/auth.js';
import { createTestDatabase } from '../helpers/testDb.js';
import { testEnv } from '../helpers/app.js';
import { users } from '../../src/db/schema.js';
import type { VoiceTokenProvider } from '../../src/services/voice/index.js';

const USER_A = {
  id: '00000000-0000-4000-8000-0000000000a1',
  email: 'alice@example.com',
  name: 'Alice',
  emailVerified: true,
};

const USER_B = {
  id: '00000000-0000-4000-8000-0000000000b2',
  email: 'bob@example.com',
  name: 'Bob',
  emailVerified: true,
};

async function createVoiceHarness(overrides: Partial<ReturnType<typeof testEnv>> = {}) {
  const database = await createTestDatabase();
  await database.db.insert(users).values([USER_A, USER_B]);

  const voiceProvider: VoiceTokenProvider = {
    createStreamingToken: vi.fn(async (apiKey: string, ttl = 60) => ({
      token: `tmp-token-for-${apiKey.slice(0, 4)}`,
      expiresInSeconds: ttl,
    })),
    validateKey: vi.fn(async (apiKey: string) => {
      if (apiKey.includes('invalid')) {
        throw Object.assign(new Error('AssemblyAI rejected the API key.'), {
          status: 400,
          code: 'PROVIDER_KEY_INVALID',
        });
      }
    }),
  };

  const sessionResolver: SessionResolver = async (headers) => {
    const header = headers.get('x-test-user');
    if (header === 'alice') {
      return {
        user: { ...USER_A, privacyConsentAt: null },
        session: { id: 'sess-a', userId: USER_A.id, expiresAt: new Date(Date.now() + 60_000) },
      };
    }
    if (header === 'bob') {
      return {
        user: { ...USER_B, privacyConsentAt: null },
        session: { id: 'sess-b', userId: USER_B.id, expiresAt: new Date(Date.now() + 60_000) },
      };
    }
    return null;
  };

  const env = testEnv({
    ASSEMBLYAI_API_KEY: 'server-assemblyai-key-1234',
    FREE_VOICE_SECONDS_CAP: 180,
    ...overrides,
  });

  const app = createApp({
    env,
    db: database.db,
    logger: createLogger({ level: 'error' }),
    sessionResolver,
    rateLimitStore: new MemoryRateLimitStore(),
    masterKey: Buffer.alloc(32, 7),
    providerValidator: { validate: vi.fn(async () => {}) },
    voiceProvider,
  });

  return { app, database, voiceProvider };
}

describe('AssemblyAI Voice Input (Tiny Free Cap + BYOK)', () => {
  it('requires authentication on voice routes', async () => {
    const { app, database } = await createVoiceHarness();
    try {
      await request(app).get('/api/voice/usage').expect(401);
      await request(app)
        .post('/api/voice/token')
        .set('Origin', 'http://localhost:3000')
        .send({})
        .expect(401);
      await request(app).get('/api/settings/voice-key').expect(401);
    } finally {
      await database.close();
    }
  });

  it('tracks free voice cap, blocks at cap with 402 KEY_REQUIRED, and unlocks with encrypted BYOK', async () => {
    const { app, database, voiceProvider } = await createVoiceHarness();
    try {
      // 1. Initial usage shows 180s free
      const initial = await request(app)
        .get('/api/voice/usage')
        .set('x-test-user', 'alice')
        .expect(200);
      expect(initial.body).toEqual({
        freeSecondsUsed: 0,
        freeSecondsCap: 180,
        freeSecondsRemaining: 180,
        hasOwnKey: false,
        keyRequired: false,
      });

      // 2. Issue token using server key
      const tokenRes = await request(app)
        .post('/api/voice/token')
        .set('Origin', 'http://localhost:3000')
        .set('x-test-user', 'alice')
        .send({})
        .expect(200);
      expect(tokenRes.body.keySource).toBe('server');
      expect(tokenRes.body.remainingFreeSeconds).toBe(180);
      expect(tokenRes.body.token).toBe('tmp-token-for-serv');

      // 3. Record 180s usage -> cap exhausted
      const afterUse = await request(app)
        .post('/api/voice/usage')
        .set('Origin', 'http://localhost:3000')
        .set('x-test-user', 'alice')
        .send({ secondsUsed: 180 })
        .expect(200);
      expect(afterUse.body.freeSecondsRemaining).toBe(0);
      expect(afterUse.body.keyRequired).toBe(true);

      // 4. Next token request returns 402 KEY_REQUIRED
      const blocked = await request(app)
        .post('/api/voice/token')
        .set('Origin', 'http://localhost:3000')
        .set('x-test-user', 'alice')
        .send({})
        .expect(402);
      expect(blocked.body.error.code).toBe('KEY_REQUIRED');

      // 5. Bob is unaffected by Alice's usage
      const bobUsage = await request(app)
        .get('/api/voice/usage')
        .set('x-test-user', 'bob')
        .expect(200);
      expect(bobUsage.body.freeSecondsRemaining).toBe(180);

      // 6. Alice saves her own AssemblyAI BYOK key
      const saveRes = await request(app)
        .put('/api/settings/voice-key')
        .set('Origin', 'http://localhost:3000')
        .set('x-test-user', 'alice')
        .send({ apiKey: 'byok-assemblyai-secret-9999' })
        .expect(201);
      expect(saveRes.body.configured).toBe(true);
      expect(JSON.stringify(saveRes.body)).not.toContain('byok-assemblyai-secret-9999');

      // 7. Token now issues via BYOK even with 0 free seconds remaining
      const byokToken = await request(app)
        .post('/api/voice/token')
        .set('Origin', 'http://localhost:3000')
        .set('x-test-user', 'alice')
        .send({})
        .expect(200);
      expect(byokToken.body.keySource).toBe('byok');
      expect(byokToken.body.remainingFreeSeconds).toBeNull();
      expect(byokToken.body.token).toBe('tmp-token-for-byok');
      expect(voiceProvider.createStreamingToken).toHaveBeenCalledWith(
        'byok-assemblyai-secret-9999',
        60,
      );

      // 8. Delete BYOK key returns to keyRequired state
      await request(app)
        .delete('/api/settings/voice-key')
        .set('Origin', 'http://localhost:3000')
        .set('x-test-user', 'alice')
        .expect(204);

      const statusAfterDelete = await request(app)
        .get('/api/settings/voice-key')
        .set('x-test-user', 'alice')
        .expect(200);
      expect(statusAfterDelete.body.configured).toBe(false);
    } finally {
      await database.close();
    }
  });
});
