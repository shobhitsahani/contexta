/**
 * Model suggestions shown in Settings. The list is advisory: users may type a
 * model id that is newer than this build. The API never hard-codes a model for
 * a BYOK request beyond the default it suggests.
 */

import type { LlmProvider } from '@contexta/shared';
import type { Env } from '../../config/env.js';

export const MODEL_SUGGESTIONS: Record<LlmProvider, string[]> = {
  gemini: [
    'gemini-4-carbon',
    'gemini-4-neon',
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-flash-latest',
  ],
  openai: [
    'gpt-6.2-astra',
    'gpt-6.2-sol',
    'gpt-6.1-terra',
    'gpt-6-luna',
    'gpt-5.5',
    'gpt-5.4',
    'gpt-4.1-mini',
    'gpt-4.1',
    'o4-mini',
  ],
  anthropic: [
    'claude-fable-5-2',
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-haiku-5-5',
    'claude-opus-4-6',
    'claude-sonnet-4-6',
    'claude-sonnet-4-5',
    'claude-haiku-4-5',
    'claude-opus-4-1',
  ],
  openai_compatible: [],
};

export function suggestedModels(provider: LlmProvider): string[] {
  return [...MODEL_SUGGESTIONS[provider]];
}

/** The default model used when a stored key does not carry one. */
export function defaultModelFor(env: Env, provider: LlmProvider): string {
  switch (provider) {
    case 'openai':
      return env.OPENAI_DEFAULT_MODEL;
    case 'anthropic':
      return env.ANTHROPIC_DEFAULT_MODEL;
    case 'openai_compatible':
      return env.OPENAI_DEFAULT_MODEL;
    case 'gemini':
    default:
      return env.GEMINI_DEFAULT_MODEL;
  }
}

export function isLlmProvider(value: string): value is LlmProvider {
  return (
    value === 'gemini' ||
    value === 'openai' ||
    value === 'anthropic' ||
    value === 'openai_compatible'
  );
}
