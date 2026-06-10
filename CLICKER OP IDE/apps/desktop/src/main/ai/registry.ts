/**
 * Built-in provider registry — PRD §16.1 (11 providers + custom).
 *
 * Provider DEFINITIONS describe wire protocol + endpoints only. They MUST NOT
 * carry a list of models — every model must originate from a real Discover
 * call against the user's own credentials. Selectors anywhere in the IDE only
 * see what `modelService.getProviders()` reports, and that report is empty
 * until the user clicks Discover.
 *
 * (See prompt §"REMOVE ALL DEMO / HARDCODED MODELS".)
 */
import type { ProviderProtocol } from '@clicker/shared';

export interface ProviderDef {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  discovery: string;
  /** local on-device provider — needs no API key (Phase 16) */
  local?: boolean;
}

export const BUILTIN_PROVIDERS: ProviderDef[] = [
  { id: 'openai', name: 'OpenAI', protocol: 'openai', baseUrl: 'https://api.openai.com/v1', discovery: '/models' },
  { id: 'anthropic', name: 'Anthropic', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', discovery: '/models' },
  { id: 'gemini', name: 'Google Gemini', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', discovery: '/models' },
  { id: 'deepseek', name: 'DeepSeek', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1', discovery: '/models' },
  { id: 'qwen', name: 'Qwen', protocol: 'openai', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', discovery: '/models' },
  { id: 'mistral', name: 'Mistral', protocol: 'openai', baseUrl: 'https://api.mistral.ai/v1', discovery: '/models' },
  { id: 'openrouter', name: 'OpenRouter', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', discovery: '/models' },
  { id: 'groq', name: 'Groq', protocol: 'openai', baseUrl: 'https://api.groq.com/openai/v1', discovery: '/models' },
  { id: 'together', name: 'Together AI', protocol: 'openai', baseUrl: 'https://api.together.xyz/v1', discovery: '/models' },
  { id: 'xai', name: 'xAI', protocol: 'openai', baseUrl: 'https://api.x.ai/v1', discovery: '/models' },
  { id: 'perplexity', name: 'Perplexity', protocol: 'openai', baseUrl: 'https://api.perplexity.ai', discovery: '/models' },
  { id: 'fireworks', name: 'Fireworks AI', protocol: 'openai', baseUrl: 'https://api.fireworks.ai/inference/v1', discovery: '/models' },
  { id: 'cohere', name: 'Cohere', protocol: 'openai', baseUrl: 'https://api.cohere.ai/compatibility/v1', discovery: '/models' },
  { id: 'ollama', name: 'Ollama (local)', protocol: 'openai', baseUrl: 'http://localhost:11434/v1', discovery: '/models', local: true },
  { id: 'lmstudio', name: 'LM Studio (local)', protocol: 'openai', baseUrl: 'http://localhost:1234/v1', discovery: '/models', local: true },
];

export function findProviderDef(id: string): ProviderDef | undefined {
  return BUILTIN_PROVIDERS.find((p) => p.id === id);
}
