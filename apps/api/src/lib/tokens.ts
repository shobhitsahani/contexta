/**
 * Cheap, provider-independent token estimate.
 *
 * We only need a guardrail before a call; the provider's reported usage is the
 * source of truth after the call. Four characters per token is the usual rough
 * average for English prose and keeps the estimator dependency-free.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function estimateMessagesTokens(
  messages: Array<{ content: string }>,
): number {
  return messages.reduce((total, message) => total + estimateTokens(message.content), 0);
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export function normalizeUsage(usage: {
  inputTokens?: number | null;
  outputTokens?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
}): TokenUsage {
  return {
    inputTokens: usage.inputTokens ?? usage.promptTokens ?? 0,
    outputTokens: usage.outputTokens ?? usage.completionTokens ?? 0,
  };
}
