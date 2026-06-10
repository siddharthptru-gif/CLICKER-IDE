/**
 * Model capability + pricing catalog — PRD §16.3 (Discover Models capability
 * display). Provider /models endpoints rarely return context length, tool/vision
 * support, or pricing, so we enrich discovered ids two ways:
 *
 *   1. exact/prefix match against a curated table of well-known models, and
 *   2. heuristic inference from the model id (e.g. "*-vision*" → vision) for
 *      the long tail and local models.
 *
 * Pricing is USD per 1M tokens and intentionally approximate — it is shown as a
 * guide and labelled as such in the UI. OpenRouter returns real pricing in its
 * /models payload, which `enrichFromRaw` prefers over this table.
 */
import type { ModelCapabilities, ModelInfo, ModelPricing } from '@clicker/shared';

interface CatalogEntry {
  /** matched as a prefix against the model id (case-insensitive) */
  match: string;
  contextLength?: number;
  maxOutput?: number;
  capabilities?: ModelCapabilities;
  pricing?: ModelPricing;
}

const TOOLS_STREAM: ModelCapabilities = { tools: true, streaming: true };

// Curated, prefix-matched. Longer/more-specific prefixes first so they win.
const CATALOG: CatalogEntry[] = [
  // OpenAI
  { match: 'o3', contextLength: 200_000, maxOutput: 100_000, capabilities: { tools: true, streaming: true, reasoning: true }, pricing: { inputPerMTok: 1.1, outputPerMTok: 4.4 } },
  { match: 'o1', contextLength: 200_000, maxOutput: 100_000, capabilities: { tools: true, streaming: true, reasoning: true }, pricing: { inputPerMTok: 15, outputPerMTok: 60 } },
  { match: 'gpt-4o-mini', contextLength: 128_000, maxOutput: 16_384, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 0.15, outputPerMTok: 0.6 } },
  { match: 'gpt-4o', contextLength: 128_000, maxOutput: 16_384, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 2.5, outputPerMTok: 10 } },
  { match: 'gpt-4.1', contextLength: 1_000_000, maxOutput: 32_768, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 2, outputPerMTok: 8 } },
  { match: 'gpt-4-turbo', contextLength: 128_000, maxOutput: 4096, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 10, outputPerMTok: 30 } },
  { match: 'gpt-3.5', contextLength: 16_385, maxOutput: 4096, capabilities: TOOLS_STREAM, pricing: { inputPerMTok: 0.5, outputPerMTok: 1.5 } },
  // Anthropic
  { match: 'claude-opus-4', contextLength: 200_000, maxOutput: 32_000, capabilities: { ...TOOLS_STREAM, vision: true, reasoning: true }, pricing: { inputPerMTok: 15, outputPerMTok: 75 } },
  { match: 'claude-sonnet-4', contextLength: 200_000, maxOutput: 64_000, capabilities: { ...TOOLS_STREAM, vision: true, reasoning: true }, pricing: { inputPerMTok: 3, outputPerMTok: 15 } },
  { match: 'claude-haiku-4', contextLength: 200_000, maxOutput: 32_000, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 1, outputPerMTok: 5 } },
  { match: 'claude-3-5-sonnet', contextLength: 200_000, maxOutput: 8192, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 3, outputPerMTok: 15 } },
  { match: 'claude-3-5-haiku', contextLength: 200_000, maxOutput: 8192, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 0.8, outputPerMTok: 4 } },
  { match: 'claude-3', contextLength: 200_000, maxOutput: 4096, capabilities: { ...TOOLS_STREAM, vision: true } },
  // Google
  { match: 'gemini-2.0-flash', contextLength: 1_048_576, maxOutput: 8192, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 0.1, outputPerMTok: 0.4 } },
  { match: 'gemini-1.5-pro', contextLength: 2_097_152, maxOutput: 8192, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 1.25, outputPerMTok: 5 } },
  { match: 'gemini-1.5-flash', contextLength: 1_048_576, maxOutput: 8192, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 0.075, outputPerMTok: 0.3 } },
  { match: 'gemini', contextLength: 1_048_576, capabilities: { ...TOOLS_STREAM, vision: true } },
  // DeepSeek
  { match: 'deepseek-reasoner', contextLength: 65_536, maxOutput: 8192, capabilities: { tools: true, streaming: true, reasoning: true }, pricing: { inputPerMTok: 0.55, outputPerMTok: 2.19 } },
  { match: 'deepseek-r1', contextLength: 65_536, capabilities: { streaming: true, reasoning: true } },
  { match: 'deepseek', contextLength: 65_536, maxOutput: 8192, capabilities: TOOLS_STREAM, pricing: { inputPerMTok: 0.27, outputPerMTok: 1.1 } },
  // Mistral
  { match: 'codestral', contextLength: 256_000, capabilities: TOOLS_STREAM, pricing: { inputPerMTok: 0.3, outputPerMTok: 0.9 } },
  { match: 'mistral-large', contextLength: 131_072, capabilities: TOOLS_STREAM, pricing: { inputPerMTok: 2, outputPerMTok: 6 } },
  { match: 'mistral', contextLength: 32_768, capabilities: TOOLS_STREAM },
  // xAI
  { match: 'grok-2', contextLength: 131_072, capabilities: { ...TOOLS_STREAM, vision: true }, pricing: { inputPerMTok: 2, outputPerMTok: 10 } },
  { match: 'grok', contextLength: 131_072, capabilities: TOOLS_STREAM },
  // Groq / Llama family
  { match: 'llama-3.3-70b', contextLength: 131_072, capabilities: TOOLS_STREAM, pricing: { inputPerMTok: 0.59, outputPerMTok: 0.79 } },
  { match: 'llama-3.1-405b', contextLength: 131_072, capabilities: TOOLS_STREAM },
  { match: 'llama', contextLength: 131_072, capabilities: { streaming: true } },
  { match: 'mixtral', contextLength: 32_768, capabilities: TOOLS_STREAM },
  { match: 'qwen2.5-coder', contextLength: 131_072, capabilities: { streaming: true } },
  { match: 'qwen', contextLength: 131_072, capabilities: { streaming: true } },
  // Cohere
  { match: 'command-r-plus', contextLength: 128_000, capabilities: TOOLS_STREAM, pricing: { inputPerMTok: 2.5, outputPerMTok: 10 } },
  { match: 'command', contextLength: 128_000, capabilities: TOOLS_STREAM },
  // Perplexity
  { match: 'sonar', contextLength: 127_072, capabilities: { streaming: true } },
];

/** Heuristic capability inference from a model id when the catalog misses. */
function infer(id: string): ModelCapabilities {
  const s = id.toLowerCase();
  return {
    streaming: true,
    vision: /vision|-vl|multimodal|gpt-4o|gemini|claude-3|llava|pixtral/.test(s),
    reasoning: /reason|-r1|o1|o3|think|qwq/.test(s),
    tools: !/embed|whisper|tts|image|dall|stable|flux/.test(s),
  };
}

/** Enrich a discovered model id with curated/inferred metadata. */
export function enrichModel(model: ModelInfo): ModelInfo {
  const id = model.id.toLowerCase();
  const hit = CATALOG.find((e) => id.includes(e.match));
  const capabilities = { ...infer(model.id), ...hit?.capabilities, ...model.capabilities };
  return {
    ...model,
    contextLength: model.contextLength ?? hit?.contextLength,
    maxOutput: model.maxOutput ?? hit?.maxOutput,
    capabilities,
    pricing: model.pricing ?? hit?.pricing,
  };
}

/** Map a raw OpenRouter /models entry (which carries real metadata) to ModelInfo. */
export function enrichFromOpenRouter(raw: Record<string, any>): ModelInfo {
  const pricing: ModelPricing = {};
  const inP = Number(raw.pricing?.prompt);
  const outP = Number(raw.pricing?.completion);
  if (Number.isFinite(inP)) pricing.inputPerMTok = inP * 1_000_000;
  if (Number.isFinite(outP)) pricing.outputPerMTok = outP * 1_000_000;
  const modality: string = raw.architecture?.modality ?? '';
  return enrichModel({
    id: raw.id,
    name: raw.name,
    contextLength: raw.context_length,
    capabilities: { vision: /image/.test(modality) },
    pricing: pricing.inputPerMTok != null ? pricing : undefined,
  });
}
