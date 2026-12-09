import {
  GEMINI_CHAT_FALLBACK_MODELS,
  GEMINI_CHAT_MODEL,
  GEMINI_LITE_FALLBACK_MODELS,
  GEMINI_LITE_MODEL,
  GEMINI_MODEL_REPLACEMENTS,
} from '../../src/config/geminiModels.js';

/**
 * What the AI gateway accepts. The request shape matches the browser client
 * on PR #23 (src/services/aiGatewayClient.ts):
 *
 *   { feature, body, preferredProvider?, model?, models?, allowFallback? }
 *
 * where `body` is a Gemini generateContent body. Anything else is refused
 * with a plain-language message, before any call to Google.
 */

export const AI_FEATURES = ['ai-hub', 'strategy', 'division', 'regulatory', 'analytics', 'writing'] as const;
export type AiFeature = (typeof AI_FEATURES)[number];
export const isAiFeature = (value: unknown): value is AiFeature => AI_FEATURES.includes(value as AiFeature);

/** Largest request body read at all (bytes). Vercel itself refuses bodies over 4.5 MB. */
export const MAX_REQUEST_BYTES = 4 * 1024 * 1024;
/**
 * Text budget for the instructions and conversation, per feature (owner, 2026-12-09).
 * - The AI Hub's Act modes send whole Acts as instructions: the Capital Market Act
 *   alone is about 0.8 million characters and all four Acts about 1.3 million,
 *   plus up to 20 earlier messages.
 * - The analysis chats send their evidence with every question.
 * - Improve with AI sends at most 4,000 characters of field text and its rules.
 */
export const AI_INPUT_CHAR_BUDGETS: Readonly<Record<AiFeature, number>> = {
  'ai-hub': 2_000_000,
  strategy: 2_000_000,
  division: 2_000_000,
  regulatory: 2_000_000,
  analytics: 2_000_000,
  writing: 32_000,
};
/** Longest answer the gateway asks Google for (AI Hub uses up to 8192). */
export const MAX_OUTPUT_TOKENS = 8192;

export const GEMINI_ALLOWED_MODELS: ReadonlySet<string> = new Set([
  GEMINI_CHAT_MODEL,
  GEMINI_LITE_MODEL,
  ...GEMINI_CHAT_FALLBACK_MODELS,
  ...GEMINI_LITE_FALLBACK_MODELS,
]);

export class RequestRuleError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = 'invalid-request',
  ) {
    super(message);
    this.name = 'RequestRuleError';
  }
}

export interface TextPart {
  text: string;
}
export interface GeminiContent {
  role: 'user' | 'model';
  parts: TextPart[];
}
export interface GenerationConfig {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxOutputTokens: number;
  stopSequences?: string[];
  responseMimeType?: string;
}
export interface GeminiBody {
  contents: GeminiContent[];
  system_instruction?: { parts: TextPart[] };
  generationConfig: GenerationConfig;
}

export interface GatewayRequest {
  feature: AiFeature;
  body: GeminiBody;
  /** First model to ask. */
  model: string;
  /** Tried in order if the first model is overloaded or unavailable. */
  fallbackModels: string[];
  /** True when the browser preferred another provider and Gemini answers instead. */
  providerFallback: boolean;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const TEXT_ONLY = 'This AI service accepts text only.';

const readParts = (value: unknown): TextPart[] => {
  if (!Array.isArray(value) || value.length === 0) throw new RequestRuleError(TEXT_ONLY, 400, 'text-only');
  return value.map(part => {
    const text = record(part).text;
    if (typeof text !== 'string' || Object.keys(record(part)).length !== 1) {
      throw new RequestRuleError(TEXT_ONLY, 400, 'text-only');
    }
    return { text };
  });
};

const readContents = (value: unknown): GeminiContent[] => {
  if (!Array.isArray(value) || value.length === 0) throw new RequestRuleError('Add a question before sending.');
  const contents = value.map(item => {
    const role = record(item).role;
    if (role !== 'user' && role !== 'model') throw new RequestRuleError('Each message must come from the user or the model.');
    return { role, parts: readParts(record(item).parts) } as GeminiContent;
  });
  if (contents[contents.length - 1].role !== 'user') throw new RequestRuleError('The request must end with a question.');
  return contents;
};

const finiteIn = (value: unknown, min: number, max: number): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(value, min), max) : undefined;

const readGenerationConfig = (value: unknown): GenerationConfig => {
  const raw = record(value);
  const config: GenerationConfig = {
    maxOutputTokens: Math.floor(finiteIn(raw.maxOutputTokens, 1, MAX_OUTPUT_TOKENS) ?? MAX_OUTPUT_TOKENS),
  };
  const temperature = finiteIn(raw.temperature, 0, 2);
  const topP = finiteIn(raw.topP, 0, 1);
  const topK = finiteIn(raw.topK, 1, 100);
  if (temperature !== undefined) config.temperature = temperature;
  if (topP !== undefined) config.topP = topP;
  if (topK !== undefined) config.topK = Math.floor(topK);
  if (Array.isArray(raw.stopSequences) && raw.stopSequences.every(s => typeof s === 'string')) {
    config.stopSequences = (raw.stopSequences as string[]).slice(0, 5);
  }
  if (raw.responseMimeType === 'text/plain' || raw.responseMimeType === 'application/json') {
    config.responseMimeType = raw.responseMimeType;
  }
  return config;
};

/** The Improve-with-AI button uses the lighter model; the chats use the Flash model. */
const defaultModel = (feature: AiFeature) => (feature === 'writing' ? GEMINI_LITE_MODEL : GEMINI_CHAT_MODEL);

export const parseGatewayRequest = (raw: unknown): GatewayRequest => {
  const input = record(raw);

  if (!isAiFeature(input.feature)) {
    throw new RequestRuleError('This part of the intranet is not set up to use the AI service.', 400, 'unknown-feature');
  }
  const feature = input.feature;

  const rawBody = record(input.body);
  const contents = readContents(rawBody.contents);
  const rawSystem = rawBody.system_instruction ?? rawBody.systemInstruction;
  const system_instruction = rawSystem === undefined ? undefined : { parts: readParts(record(rawSystem).parts) };

  const textSize = JSON.stringify(contents).length + (system_instruction ? JSON.stringify(system_instruction).length : 0);
  if (textSize > AI_INPUT_CHAR_BUDGETS[feature]) {
    throw new RequestRuleError(
      'The question and its evidence are too long for the AI service. Ask a shorter question or select less evidence.',
      413,
      'request-too-large',
    );
  }

  const preferredProvider = typeof input.preferredProvider === 'string' ? input.preferredProvider : 'gemini';
  const allowFallback = input.allowFallback !== false;
  const providerFallback = preferredProvider !== 'gemini';
  if (providerFallback && !allowFallback) {
    throw new RequestRuleError(`${preferredProvider} is not available through the secure AI service.`, 503, 'provider-unavailable');
  }

  const models = record(input.models);
  const asked =
    (typeof models.gemini === 'string' && models.gemini.trim()) ||
    (!providerFallback && typeof input.model === 'string' && input.model.trim()) ||
    defaultModel(feature);
  const model = GEMINI_MODEL_REPLACEMENTS[asked] ?? asked;
  if (!GEMINI_ALLOWED_MODELS.has(model)) {
    throw new RequestRuleError(`The model "${model}" is not offered by the AI service.`, 400, 'model-not-allowed');
  }

  const fallbacks = model === GEMINI_LITE_MODEL ? GEMINI_LITE_FALLBACK_MODELS : GEMINI_CHAT_FALLBACK_MODELS;
  const fallbackModels = allowFallback ? fallbacks.filter(m => m !== model) : [];

  return {
    feature,
    body: {
      contents,
      ...(system_instruction && { system_instruction }),
      generationConfig: readGenerationConfig(rawBody.generationConfig),
    },
    model,
    fallbackModels,
    providerFallback,
  };
};
