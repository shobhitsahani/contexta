import { and, eq, sql } from 'drizzle-orm';
import type { VoiceUsage, VoiceTokenResponse } from '@contexta/shared';
import type { Db } from '../../db/client.js';
import { providerKeys, usageEvents } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { decryptProviderKey, keyAad } from '../keys.js';

export const ASSEMBLYAI_PROVIDER = 'assemblyai';

export interface VoiceTokenProvider {
  createStreamingToken(
    apiKey: string,
    expiresInSeconds?: number,
  ): Promise<{ token: string; expiresInSeconds: number }>;
  validateKey(apiKey: string): Promise<void>;
}

export interface AssemblyAIVoiceProviderOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class AssemblyAIVoiceProvider implements VoiceTokenProvider {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: AssemblyAIVoiceProviderOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 8000;
  }

  async createStreamingToken(
    apiKey: string,
    expiresInSeconds = 60,
  ): Promise<{ token: string; expiresInSeconds: number }> {
    const ttl = Math.max(10, Math.min(600, Math.floor(expiresInSeconds)));
    let response: Response;
    try {
      response = await this.fetchImpl('https://api.assemblyai.com/v1/token', {
        method: 'POST',
        headers: {
          Authorization: apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          product: 'streaming',
          expires_in_seconds: ttl,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw AppError.providerUnavailable();
    }

    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        400,
        'PROVIDER_KEY_INVALID',
        'AssemblyAI rejected the API key.',
      );
    }
    if (!response.ok) {
      throw AppError.providerUnavailable();
    }

    const data = (await response.json()) as {
      token?: string;
      expires_in_seconds?: number;
    };
    if (!data?.token) {
      throw AppError.providerUnavailable();
    }
    return {
      token: data.token,
      expiresInSeconds: data.expires_in_seconds ?? ttl,
    };
  }

  async validateKey(apiKey: string): Promise<void> {
    await this.createStreamingToken(apiKey, 60);
  }
}

export interface VoiceServiceOptions {
  db: Db;
  masterKey: Buffer;
  voiceProvider: VoiceTokenProvider;
  serverApiKey?: string;
  freeSecondsCap: number;
}

export class VoiceService {
  private readonly db: Db;
  private readonly masterKey: Buffer;
  private readonly voiceProvider: VoiceTokenProvider;
  private readonly serverApiKey?: string;
  private readonly freeSecondsCap: number;

  constructor(options: VoiceServiceOptions) {
    this.db = options.db;
    this.masterKey = options.masterKey;
    this.voiceProvider = options.voiceProvider;
    this.serverApiKey = options.serverApiKey;
    this.freeSecondsCap = options.freeSecondsCap;
  }

  private async getUserByokKey(userId: string): Promise<string | null> {
    const rows = await this.db
      .select()
      .from(providerKeys)
      .where(
        and(
          eq(providerKeys.userId, userId),
          eq(providerKeys.provider, ASSEMBLYAI_PROVIDER),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return decryptProviderKey(
      {
        ciphertext: row.ciphertext,
        iv: row.iv,
        authTag: row.authTag,
      },
      this.masterKey,
      keyAad(userId, ASSEMBLYAI_PROVIDER),
    );
  }

  private async getFreeSecondsUsed(userId: string): Promise<number> {
    const rows = await this.db
      .select({
        total: sql<number>`coalesce(sum(${usageEvents.tokensIn}), 0)::int`,
      })
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.userId, userId),
          eq(usageEvents.kind, 'voice'),
          eq(usageEvents.keySource, 'server'),
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async getUsage(userId: string): Promise<VoiceUsage> {
    const [byokRows, freeSecondsUsed] = await Promise.all([
      this.db
        .select({ id: providerKeys.id })
        .from(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, userId),
            eq(providerKeys.provider, ASSEMBLYAI_PROVIDER),
          ),
        )
        .limit(1),
      this.getFreeSecondsUsed(userId),
    ]);

    const hasOwnKey = byokRows.length > 0;
    const freeSecondsRemaining = Math.max(0, this.freeSecondsCap - freeSecondsUsed);
    const keyRequired = !hasOwnKey && (freeSecondsRemaining <= 0 || !this.serverApiKey);

    return {
      freeSecondsUsed,
      freeSecondsCap: this.freeSecondsCap,
      freeSecondsRemaining,
      hasOwnKey,
      keyRequired,
    };
  }

  async issueStreamingToken(userId: string): Promise<VoiceTokenResponse> {
    const byokKey = await this.getUserByokKey(userId);
    if (byokKey) {
      const issued = await this.voiceProvider.createStreamingToken(byokKey, 60);
      return {
        token: issued.token,
        expiresInSeconds: issued.expiresInSeconds,
        keySource: 'byok',
        remainingFreeSeconds: null,
      };
    }

    const used = await this.getFreeSecondsUsed(userId);
    const remaining = Math.max(0, this.freeSecondsCap - used);
    if (remaining <= 0) {
      throw new AppError(
        402,
        'KEY_REQUIRED',
        'Free voice allowance reached. Add your AssemblyAI API key in Settings to continue.',
      );
    }
    if (!this.serverApiKey) {
      throw new AppError(
        402,
        'KEY_REQUIRED',
        'Voice input requires an AssemblyAI API key in Settings.',
      );
    }

    const ttl = Math.min(60, Math.max(10, remaining));
    const issued = await this.voiceProvider.createStreamingToken(
      this.serverApiKey,
      ttl,
    );

    return {
      token: issued.token,
      expiresInSeconds: issued.expiresInSeconds,
      keySource: 'server',
      remainingFreeSeconds: remaining,
    };
  }

  async recordFreeUsage(userId: string, secondsUsed: number): Promise<VoiceUsage> {
    const current = await this.getUsage(userId);
    if (!current.hasOwnKey) {
      const clamped = Math.min(
        Math.max(1, Math.floor(secondsUsed)),
        Math.max(0, current.freeSecondsRemaining),
      );
      if (clamped > 0) {
        await this.db.insert(usageEvents).values({
          userId,
          kind: 'voice',
          provider: ASSEMBLYAI_PROVIDER,
          model: 'universal-streaming',
          tokensIn: clamped,
          tokensOut: 0,
          keySource: 'server',
        });
      }
    }
    return this.getUsage(userId);
  }
}
