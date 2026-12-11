import { type LlmProvider } from "@contexta/shared";

export interface ModelProviderEntry {
  id: string;
  name: string;
  llmProvider: LlmProvider;
  defaultBaseUrl?: string;
  helpHref: string;
  placeholder: string;
  models: string[];
}

export const MODEL_PROVIDERS: ModelProviderEntry[] = [
  {
    id: "openai",
    name: "OpenAI",
    llmProvider: "openai",
    helpHref: "https://platform.openai.com/api-keys",
    placeholder: "sk-proj-…",
    models: [
      "gpt-4.1",
      "gpt-4.1-mini",
      "gpt-4.1-nano",
      "gpt-4o",
      "gpt-4o-mini",
      "o4-mini",
      "o3-mini",
    ],
  },
  {
    id: "google",
    name: "Google",
    llmProvider: "gemini",
    helpHref: "https://aistudio.google.com/apikey",
    placeholder: "AIzaSy…",
    models: [
      "gemini-2.5-flash",
      "gemini-2.5-pro",
      "gemini-2.5-flash-lite",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-flash-latest",
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    llmProvider: "anthropic",
    helpHref: "https://console.anthropic.com",
    placeholder: "sk-ant-…",
    models: [
      "claude-sonnet-4-5",
      "claude-opus-4-1",
      "claude-haiku-4-5",
      "claude-3-7-sonnet-latest",
      "claude-3-5-haiku-latest",
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    helpHref: "https://platform.deepseek.com/api_keys",
    placeholder: "sk-…",
    models: ["deepseek-chat", "deepseek-reasoner"],
  },
  {
    id: "fireworks",
    name: "Fireworks",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.fireworks.ai/inference/v1",
    helpHref: "https://fireworks.ai/account/api-keys",
    placeholder: "fw_…",
    models: [
      "accounts/fireworks/models/deepseek-r1",
      "accounts/fireworks/models/deepseek-v3",
      "accounts/fireworks/models/llama4-maverick-instruct-basic",
      "accounts/fireworks/models/qwen3-235b-a22b",
    ],
  },
  {
    id: "groq",
    name: "groq",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    helpHref: "https://console.groq.com/keys",
    placeholder: "gsk_…",
    models: [
      "llama-3.3-70b-versatile",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "qwen-qwq-32b",
      "mixtral-8x7b-32768",
    ],
  },
  {
    id: "huggingface",
    name: "HuggingFace",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://router.huggingface.co/v1",
    helpHref: "https://huggingface.co/settings/tokens",
    placeholder: "hf_…",
    models: [
      "Qwen/Qwen2.5-72B-Instruct",
      "meta-llama/Llama-3.3-70B-Instruct",
      "deepseek-ai/DeepSeek-R1",
    ],
  },
  {
    id: "mistral",
    name: "Mistral",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    helpHref: "https://console.mistral.ai/api-keys",
    placeholder: "…",
    models: [
      "mistral-large-latest",
      "mistral-medium-latest",
      "mistral-small-latest",
      "codestral-latest",
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    helpHref: "https://openrouter.ai/keys",
    placeholder: "sk-or-v1-…",
    models: [
      "anthropic/claude-sonnet-4",
      "google/gemini-2.5-pro",
      "openai/gpt-4.1",
      "deepseek/deepseek-r1",
      "meta-llama/llama-4-maverick",
    ],
  },
  {
    id: "perplexity",
    name: "Perplexity",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.perplexity.ai",
    helpHref: "https://www.perplexity.ai/settings/api",
    placeholder: "pplx-…",
    models: ["sonar-pro", "sonar-reasoning-pro", "sonar"],
  },
  {
    id: "togetherai",
    name: "together.ai",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.together.xyz/v1",
    helpHref: "https://api.together.xyz/settings/api-keys",
    placeholder: "…",
    models: [
      "Qwen/Qwen2.5-72B-Instruct-Turbo",
      "meta-llama/Llama-4-Maverick-17B-128E-Instruct-FP8",
      "deepseek-ai/DeepSeek-R1",
      "arcee-ai/caller",
    ],
  },
  {
    id: "xai",
    name: "xAI",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.x.ai/v1",
    helpHref: "https://console.x.ai",
    placeholder: "xai-…",
    models: ["grok-3", "grok-3-mini", "grok-2"],
  },
  {
    id: "cohere",
    name: "Cohere",
    llmProvider: "openai_compatible",
    defaultBaseUrl: "https://api.cohere.ai/compatibility/v1",
    helpHref: "https://dashboard.cohere.com/api-keys",
    placeholder: "…",
    models: ["command-a-03-2025", "command-r-plus"],
  },
];

export function findProviderById(id: string | undefined): ModelProviderEntry {
  return (
    MODEL_PROVIDERS.find((p) => p.id === id) ??
    MODEL_PROVIDERS.find((p) => p.id === "google")!
  );
}
