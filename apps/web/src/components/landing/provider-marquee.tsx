import React from "react";

export interface ProviderBrand {
  id: string;
  name: string;
}

export const PROVIDERS_ROW_1: ProviderBrand[] = [
  { id: "openai", name: "OpenAI" },
  { id: "google", name: "Google" },
  { id: "bedrock", name: "AWS Bedrock" },
  { id: "mistral", name: "Mistral AI" },
  { id: "ollama", name: "Ollama" },
  { id: "groq", name: "Groq" },
  { id: "apipie", name: "APIpie" },
  { id: "cohere", name: "Cohere" },
  { id: "fireworks", name: "Fireworks AI" },
  { id: "huggingface", name: "Hugging Face" },
  { id: "litellm", name: "LiteLLM" },
  { id: "moonshot", name: "Moonshot AI" },
  { id: "neurochain", name: "NeurochainAI" },
  { id: "portkey", name: "Portkey AI" },
  { id: "togetherai", name: "Together AI" },
  { id: "vllm", name: "vLLM" },
];

export const PROVIDERS_ROW_2: ProviderBrand[] = [
  { id: "anthropic", name: "Anthropic" },
  { id: "azure", name: "Azure OpenAI" },
  { id: "xai", name: "xAI" },
  { id: "deepseek", name: "DeepSeek" },
  { id: "openrouter", name: "OpenRouter" },
  { id: "anyscale", name: "Anyscale" },
  { id: "cloudflare", name: "Cloudflare Workers AI" },
  { id: "databricks", name: "Databricks" },
  { id: "helicone", name: "Helicone" },
  { id: "lemonade", name: "Lemonade" },
  { id: "mlx", name: "Apple MLX" },
  { id: "nearai", name: "NEAR AI Cloud" },
  { id: "perplexity", name: "Perplexity" },
  { id: "shuttleai", name: "ShuttleAI" },
  { id: "truefoundry", name: "TrueFoundry" },
  { id: "vultr", name: "Vultr Cloud Inference" },
];

export function ProviderLogo({ id }: { id: string }) {
  switch (id) {
    case "openai":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5a4.5 4.5 0 0 1 4.2 6M20.2 7.2a4.5 4.5 0 0 1-3.1 6.6M20.2 16.8a4.5 4.5 0 0 1-7.3.6M12 21.5a4.5 4.5 0 0 1-4.2-6M3.8 16.8a4.5 4.5 0 0 1 3.1-6.6M3.8 7.2a4.5 4.5 0 0 1 7.3-.6" />
        </svg>
      );
    case "google":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M12 2c.7 5 4.9 9.3 10 10-5.1.7-9.3 5-10 10-.7-5-4.9-9.3-10-10 5.1-.7 9.3-5 10-10Z" />
        </svg>
      );
    case "bedrock":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <polygon points="12 2 21 7 21 17 12 22 3 17 3 7" />
          <path d="M12 22V12M21 7l-9 5-9-5" />
        </svg>
      );
    case "mistral":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <rect x="3" y="4" width="4" height="4" />
          <rect x="17" y="4" width="4" height="4" />
          <rect x="3" y="9" width="8" height="4" />
          <rect x="13" y="9" width="8" height="4" />
          <rect x="3" y="14" width="18" height="4" />
          <rect x="3" y="19" width="4" height="2" />
          <rect x="10" y="19" width="4" height="2" />
          <rect x="17" y="19" width="4" height="2" />
        </svg>
      );
    case "ollama":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M7 18V9a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v9" />
          <path d="M9 6V3.5M15 6V3.5" />
          <circle cx="10" cy="10.5" r="1" fill="currentColor" />
          <circle cx="14" cy="10.5" r="1" fill="currentColor" />
          <path d="M10.5 13.5h3" />
        </svg>
      );
    case "groq":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1">
          <circle cx="12" cy="11" r="6.5" />
          <path d="M18.5 11v6.5a3.5 3.5 0 0 1-7 0" />
        </svg>
      );
    case "apipie":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M12 2a10 10 0 1 0 10 10h-8.5V3.6A9.8 9.8 0 0 0 12 2Z" />
          <path d="M15.5 2.6V10H22A10 10 0 0 0 15.5 2.6Z" opacity="0.65" />
        </svg>
      );
    case "cohere":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <circle cx="8" cy="8" r="4.5" />
          <circle cx="16.5" cy="8.5" r="3" />
          <path d="M4 15.5a4 4 0 0 1 4-4h8a4 4 0 0 1 0 8H8a4 4 0 0 1-4-4Z" />
        </svg>
      );
    case "fireworks":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 2v6M12 16v6M4.9 4.9l4.2 4.2M14.9 14.9l4.2 4.2M2 12h6M16 12h6M4.9 19.1l4.2-4.2M14.9 9.1l4.2-4.2" />
        </svg>
      );
    case "huggingface":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="9.2" cy="10" r="1" fill="currentColor" />
          <circle cx="14.8" cy="10" r="1" fill="currentColor" />
          <path d="M8.5 14a4.2 4.2 0 0 0 7 0" />
        </svg>
      );
    case "litellm":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
        </svg>
      );
    case "moonshot":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M16.8 15.4A7.5 7.5 0 0 1 8.6 7.2a7.5 7.5 0 0 1 .9-3.6A9 9 0 1 0 20.4 14.5a7.4 7.4 0 0 1-3.6.9Z" />
        </svg>
      );
    case "neurochain":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
          <polygon points="12 2.5 20.5 7.2 20.5 16.8 12 21.5 3.5 16.8 3.5 7.2" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "portkey":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <polygon points="12 2.5 20 7.2 20 16.8 12 21.5 4 16.8 4 7.2" />
          <circle cx="12" cy="10" r="2.2" />
          <path d="M12 12.2v4.3" />
        </svg>
      );
    case "togetherai":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <circle cx="8" cy="8" r="2.6" />
          <circle cx="16" cy="8" r="2.6" />
          <circle cx="8" cy="16" r="2.6" />
          <circle cx="16" cy="16" r="2.6" />
        </svg>
      );
    case "vllm":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5l8 14L20 5" />
          <path d="M9 5l3 5.5L15 5" opacity="0.65" />
        </svg>
      );
    case "anthropic":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M14.2 4h-2.5L6 20h2.6l1.2-3.5h5.9L17 20h2.6L14.2 4Zm-3.6 10.2 2.1-6.2 2.1 6.2h-4.2Z" />
        </svg>
      );
    case "azure":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M13 3L4.5 18h4.7l2.2-4.2L15.6 20H21L13 3Z" />
        </svg>
      );
    case "xai":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
          <path d="M4.5 4.5l15 15M19.5 4.5l-15 15" />
        </svg>
      );
    case "deepseek":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M20 11.2c-1.4-3.7-5-6.2-9-5.8-4.4.4-7.6 4.1-7.2 8.5.4 4.2 4.1 7.2 8.4 6.9 3.2-.2 5.9-2.2 7-5.1h-4.3a2.4 2.4 0 1 1 0-4.5H20Z" />
        </svg>
      );
    case "openrouter":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12h6l4-5h5M10 12l4 5h5" />
          <path d="M17 5l2.5 2L17 9M17 15l2.5 2L17 19" />
        </svg>
      );
    case "anyscale":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M4 17l8-11 8 11H4Z" />
          <path d="M8.5 17l3.5-5 3.5 5" />
        </svg>
      );
    case "cloudflare":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M17.5 18H6.8a4.3 4.3 0 0 1-.4-8.6A5.5 5.5 0 0 1 17 10.6a3.7 3.7 0 0 1 .5 7.4Z" />
        </svg>
      );
    case "databricks":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 3l8 4.5-8 4.5-8-4.5L12 3Z" />
          <path d="M4 12l8 4.5 8-4.5M4 16.5L12 21l8-4.5" />
        </svg>
      );
    case "helicone":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M7 4v16M17 4v16M7 12h10" />
        </svg>
      );
    case "lemonade":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5v17M3.5 12h17M6 6l12 12" />
        </svg>
      );
    case "mlx":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <rect x="4" y="6" width="16" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <text x="12" y="15" textAnchor="middle" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">
            MLX
          </text>
        </svg>
      );
    case "nearai":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 18V6l14 12V6" />
        </svg>
      );
    case "perplexity":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M12 3v18M6 7l6 5 6-5M6 17l6-5 6 5" />
          <rect x="5" y="7" width="14" height="10" rx="1" />
        </svg>
      );
    case "shuttleai":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 3l5 9-5 9-5-9 5-9Z" />
          <path d="M7 12l-3 5M17 12l3 5" />
        </svg>
      );
    case "truefoundry":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7L12 2.5Zm0 3.2L6.5 8.6v6.8L12 18.3l5.5-2.9V8.6L12 5.7Z" />
        </svg>
      );
    case "302ai":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <text x="12" y="14.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fontFamily="sans-serif">
            302
          </text>
        </svg>
      );
    case "github":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
        </svg>
      );
    case "glhf":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M12 5v14M7 7l10 10" />
        </svg>
      );
    case "hyperbolic":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M4 18C8 14 8 10 4 6M20 18c-4-4-4-8 0-12" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      );
    case "kluster":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <circle cx="8" cy="8" r="2.5" />
          <circle cx="16" cy="8" r="2.5" />
          <circle cx="8" cy="16" r="2.5" />
          <circle cx="16" cy="16" r="2.5" />
        </svg>
      );
    case "nanogpt":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M6 19V5l12 14V5" />
          <circle cx="12" cy="12" r="9" opacity="0.45" />
        </svg>
      );
    case "nebius":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "nvidia":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M3 12c3.5-5 10.5-6 17-3-2 4-5.5 7-11 7-2.5 0-4.5-1.5-6-4Z" />
          <circle cx="13" cy="11.5" r="2" fill="currentColor" />
        </svg>
      );
    case "sambanova":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M16 7c-2-2-6-2-7.5 0s.5 4.5 3.5 5 5.5 2.5 4 5-6 2-8 0" />
        </svg>
      );
    case "unify":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M7 5v8a5 5 0 0 0 10 0V5" />
        </svg>
      );
    case "vultr":
    default:
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M3.5 6h4.2L12 14.5 16.3 6h4.2L13.5 19h-3L3.5 6Z" />
        </svg>
      );
  }
}

export function ProviderMarquee() {
  return (
    <div className="lp-models-fullbleed">
      <div className="lp-provider-marquee">
        <div className="lp-marquee-track">
          <ul className="lp-provider-list">
            {PROVIDERS_ROW_1.map((item) => (
              <li key={item.id} className="lp-provider">
                <ProviderLogo id={item.id} />
                <span>{item.name}</span>
              </li>
            ))}
          </ul>
          <ul className="lp-provider-list" aria-hidden="true">
            {PROVIDERS_ROW_1.map((item) => (
              <li key={`dup-${item.id}`} className="lp-provider">
                <ProviderLogo id={item.id} />
                <span>{item.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="lp-provider-marquee">
        <div className="lp-marquee-track reverse">
          <ul className="lp-provider-list">
            {PROVIDERS_ROW_2.map((item) => (
              <li key={item.id} className="lp-provider">
                <ProviderLogo id={item.id} />
                <span>{item.name}</span>
              </li>
            ))}
          </ul>
          <ul className="lp-provider-list" aria-hidden="true">
            {PROVIDERS_ROW_2.map((item) => (
              <li key={`dup-${item.id}`} className="lp-provider">
                <ProviderLogo id={item.id} />
                <span>{item.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
