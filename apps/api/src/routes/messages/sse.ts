/**
 * SSE helpers for streaming responses.
 *
 * Event contract: delta, sources, usage, done, error.
 */

import type { Response } from 'express';
import type { Citation, WebSource } from '@contexta/shared';

export function initSSE(res: Response): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // Disable proxy buffering (Nginx, Render)
  });
  res.flushHeaders();
}

export function sendStatus(
  res: Response,
  tag: 'ANSWERED' | 'PARTIAL' | 'NOT_IN_DOC',
): void {
  res.write(
    `event: status\ndata: ${JSON.stringify({ type: 'status', tag })}\n\n`,
  );
}

export function sendDelta(res: Response, text: string): void {
  res.write(`: data: ${JSON.stringify(text)}\nevent: delta\ndata: ${JSON.stringify({ type: 'delta', delta: text, text })}\n\n`);
}

export function sendSources(res: Response, sources: Citation[]): void {
  res.write(`event: sources\ndata: ${JSON.stringify({ type: 'sources', sources })}\n\n`);
}

export function sendWebSources(res: Response, items: WebSource[]): void {
  res.write(
    `event: web_sources\ndata: ${JSON.stringify({ type: 'web_sources', items })}\n\n`,
  );
}

export function sendUsage(res: Response, tokensIn: number, tokensOut: number): void {
  res.write(`event: usage\ndata: ${JSON.stringify({ type: 'usage', tokensIn, tokensOut })}\n\n`);
}

export function sendDone(
  res: Response,
  payload: {
    messageId?: string;
    freeQuestionsRemaining?: number;
    offerWebSearch?: boolean;
  } = {},
): void {
  res.write(
    `event: done\ndata: ${JSON.stringify({ type: 'done', ...payload })}\n\n`,
  );
}

export function sendError(res: Response, code: string, message: string): void {
  res.write(`event: error\ndata: ${JSON.stringify({ type: 'error', code, message })}\n\n`);
}

export function sendKeepAlive(res: Response): void {
  res.write(': keep-alive\n\n');
}
