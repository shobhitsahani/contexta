import type { LLMMessage } from '../llm/provider.js';

export interface WebSource {
  title: string;
  url: string;
  snippet?: string;
}

export interface SearchHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface WebSearchRequest {
  question: string;
  history: SearchHistoryMessage[];
  provider: string;
  model: string;
  apiKey: string;
  /** Only used to enforce the privacy rule; never sent to a search provider. */
  documentTexts?: string[];
  signal?: AbortSignal;
}

export interface WebSearchChunk {
  text?: string;
  usage?: { in: number; out: number };
  /** Emitted once, after the answer text. */
  sources?: WebSource[];
}

export interface WebSearchStrategy {
  readonly id: string;
  answer(request: WebSearchRequest): AsyncIterable<WebSearchChunk>;
}

export interface LlmRunner {
  stream(input: {
    model: string;
    system: string;
    messages: LLMMessage[];
    apiKey: string;
    signal?: AbortSignal;
  }): AsyncIterable<{ text?: string; usage?: { in: number; out: number } }>;
}

export const WEB_SEARCH_PROMPT = `You answer a question using web search results. These results come from the internet, not from the user's documents.

Rules:
1. Use only the search results provided. If they do not answer the question, say so plainly.
2. If sources disagree or look weak, say that briefly.
3. Keep the answer as short as the question allows. Plain language.
4. Do not claim anything comes from the user's documents.
5. Do not invent links. Source links are added separately.
6. When numbered search results like [1] or [2] are provided, cite supporting claims inline with [1] or [1][2] right after the claim.`;

export const QUERY_WRITER_PROMPT = `Write one short standalone web search query for the current user question.

Rules:
- Output only the query, no quotes, no explanation.
- At most 200 characters.
- Focus strictly on the current question. Ignore earlier conversation topics unless the current question explicitly refers back to them (e.g. "it", "that", "there", "the second one").
- Never copy sentences or long phrases from the user's documents.
- Do not include personal data (emails, phone numbers, addresses).`;
