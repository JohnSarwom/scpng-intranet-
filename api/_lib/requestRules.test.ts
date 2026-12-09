import { describe, expect, it } from 'vitest';
import {
  GEMINI_CHAT_FALLBACK_MODELS,
  GEMINI_CHAT_MODEL,
  GEMINI_LITE_FALLBACK_MODELS,
  GEMINI_LITE_MODEL,
} from '../../src/config/geminiModels';
import { AI_INPUT_CHAR_BUDGETS, MAX_OUTPUT_TOKENS, parseGatewayRequest, RequestRuleError } from './requestRules';

const question = (text = 'Fix this sentence') => ({ contents: [{ role: 'user', parts: [{ text }] }] });

const refused = (raw: unknown) => {
  try {
    parseGatewayRequest(raw);
  } catch (error) {
    if (error instanceof RequestRuleError) return { status: error.status, code: error.code };
    throw error;
  }
  throw new Error('expected the request to be refused');
};

describe('AI gateway request rules', () => {
  it('uses the light model for the writing button and the chat model for chats', () => {
    const writing = parseGatewayRequest({ feature: 'writing', body: question() });
    expect(writing.model).toBe(GEMINI_LITE_MODEL);
    expect(writing.fallbackModels).toEqual([...GEMINI_LITE_FALLBACK_MODELS]);

    const chat = parseGatewayRequest({ feature: 'ai-hub', body: question() });
    expect(chat.model).toBe(GEMINI_CHAT_MODEL);
    expect(chat.fallbackModels).toEqual([...GEMINI_CHAT_FALLBACK_MODELS]);
    expect(chat.providerFallback).toBe(false);
  });

  it('honours a requested model and maps retired names', () => {
    expect(parseGatewayRequest({ feature: 'strategy', body: question(), models: { gemini: GEMINI_LITE_MODEL } }).model).toBe(GEMINI_LITE_MODEL);
    expect(parseGatewayRequest({ feature: 'strategy', body: question(), model: 'gemini-2.5-flash' }).model).toBe(GEMINI_CHAT_MODEL);
  });

  it('sends no fallback models when fallback is switched off (admin connection test)', () => {
    expect(parseGatewayRequest({ feature: 'writing', body: question(), allowFallback: false }).fallbackModels).toEqual([]);
  });

  it('answers with Gemini when another provider was preferred, and says so', () => {
    const request = parseGatewayRequest({ feature: 'ai-hub', body: question(), preferredProvider: 'groq', model: 'openai/gpt-oss-20b' });
    expect(request.providerFallback).toBe(true);
    expect(request.model).toBe(GEMINI_CHAT_MODEL);
    expect(refused({ feature: 'ai-hub', body: question(), preferredProvider: 'groq', allowFallback: false })).toEqual({
      status: 503,
      code: 'provider-unavailable',
    });
  });

  it('keeps only known request fields and caps the answer length', () => {
    const request = parseGatewayRequest({
      feature: 'ai-hub',
      body: {
        ...question(),
        systemInstruction: { parts: [{ text: 'You are helpful.' }] },
        generationConfig: { maxOutputTokens: 100_000, temperature: 9, candidateCount: 4 },
        tools: [{ googleSearch: {} }],
      },
    });
    expect(request.body).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'Fix this sentence' }] }],
      system_instruction: { parts: [{ text: 'You are helpful.' }] },
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 2 },
    });
  });

  it.each([
    ['an unknown feature', { feature: 'payroll', body: question() }, 400, 'unknown-feature'],
    ['a file or image part', { feature: 'ai-hub', body: { contents: [{ role: 'user', parts: [{ inline_data: { data: 'x' } }] }] } }, 400, 'text-only'],
    ['no question', { feature: 'ai-hub', body: { contents: [] } }, 400, 'invalid-request'],
    ['a conversation that ends with the model', { feature: 'ai-hub', body: { contents: [{ role: 'model', parts: [{ text: 'Hi' }] }] } }, 400, 'invalid-request'],
    ['a model the service does not offer', { feature: 'ai-hub', body: question(), model: 'gemini-ultra-max' }, 400, 'model-not-allowed'],
    ['an AI Hub request over its text budget', { feature: 'ai-hub', body: question('x'.repeat(AI_INPUT_CHAR_BUDGETS['ai-hub'] + 1)) }, 413, 'request-too-large'],
    ['an Improve-with-AI request over its text budget', { feature: 'writing', body: question('x'.repeat(AI_INPUT_CHAR_BUDGETS.writing + 1)) }, 413, 'request-too-large'],
  ])('refuses %s', (_name, raw, status, code) => {
    expect(refused(raw)).toEqual({ status, code });
  });

  it('accepts an AI Hub request carrying all four Acts (about 1.3 million characters)', () => {
    const acts = 'x'.repeat(1_300_000);
    const parsed = parseGatewayRequest({
      feature: 'ai-hub',
      body: { system_instruction: { parts: [{ text: acts }] }, contents: [{ role: 'user', parts: [{ text: 'What does section 12 say?' }] }] },
    });
    expect(parsed.body.system_instruction?.parts[0].text).toHaveLength(1_300_000);
  });
});
