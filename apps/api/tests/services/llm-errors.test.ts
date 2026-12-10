import { describe, expect, it } from 'vitest';
import {
  LlmError,
  mapLlmError,
  redactLlmError,
} from '../../src/services/llm/errors.js';

describe('LLM error mapping', () => {
  it.each([
    [{ statusCode: 401, message: 'unauthorized' }, 'LLM_KEY_INVALID'],
    [{ statusCode: 429, message: 'Too Many Requests' }, 'LLM_RATE_LIMITED'],
    [{ statusCode: 404, message: 'model not found' }, 'LLM_MODEL_NOT_FOUND'],
    [{ statusCode: 400, message: 'context length exceeded' }, 'LLM_CONTEXT_TOO_LONG'],
    [{ statusCode: 503, message: 'overloaded' }, 'LLM_PROVIDER_DOWN'],
    [{ statusCode: 400, message: 'blocked by safety policy' }, 'LLM_BLOCKED_CONTENT'],
  ])('maps %j to %s', (input, code) => {
    expect(mapLlmError(input).code).toBe(code);
  });

  it('keeps an existing LlmError unchanged', () => {
    const error = new LlmError('LLM_RATE_LIMITED', 'wait');
    expect(mapLlmError(error)).toBe(error);
  });

  it('parses the status embedded in REST adapter error messages', () => {
    expect(
      mapLlmError(
        new Error(
          'Gemini API error 404: {"error":{"message":"This model models/gemini-2.5-flash is no longer available to new users."}}',
        ),
      ).code,
    ).toBe('LLM_MODEL_NOT_FOUND');
    expect(mapLlmError(new Error('OpenAI API error 401: bad key')).code).toBe(
      'LLM_KEY_INVALID',
    );
  });

  it('redacts credentials from messages', () => {
    const redacted = redactLlmError(
      'POST failed key=abc123 Bearer sk-secretvalue123 and AIzaabcdefghijklmnop',
    );
    expect(redacted).not.toContain('abc123');
    expect(redacted).not.toContain('sk-secretvalue123');
    expect(redacted).not.toContain('AIzaabcdefghijklmnop');
    expect(redacted).toContain('key=***');
    expect(redacted).toContain('Bearer ***');
  });
});
