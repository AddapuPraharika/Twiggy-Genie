import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GoogleGenAI } from '@google/genai';
import {
  classifyGeminiError,
  createGeminiInteraction,
  DEFAULT_GEMINI_MODEL,
  getGeminiModelChain,
  resolveGeminiModel,
} from '../src/server/gemini.ts';

describe('Gemini model resolution & error classification', () => {
  const originalModel = process.env['GEMINI_MODEL'];

  afterEach(() => {
    if (originalModel === undefined) {
      delete process.env['GEMINI_MODEL'];
    } else {
      process.env['GEMINI_MODEL'] = originalModel;
    }
  });

  it('defaults to gemini-3.5-flash-lite when GEMINI_MODEL is unset', () => {
    delete process.env['GEMINI_MODEL'];
    expect(resolveGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);
  });

  it('overrides deprecated GEMINI_MODEL values like gemini-2.5-flash to gemini-3.5-flash-lite', () => {
    for (const legacy of [
      'gemini-2.5-flash',
      'gemini-2.0-flash',
      'gemini-1.5-pro',
      'models/gemini-2.5-flash',
      'gemini-pro',
    ]) {
      process.env['GEMINI_MODEL'] = legacy;
      expect(resolveGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);
    }
  });

  it('preserves active modern model aliases and builds deduplicated fallback chain', () => {
    process.env['GEMINI_MODEL'] = 'gemini-helium';
    expect(resolveGeminiModel()).toBe('gemini-helium');
    expect(getGeminiModelChain()).toEqual([
      'gemini-helium',
      'gemini-3.5-flash-lite',
      'gemini-4-hydrogen',
    ]);
  });

  it('falls back across supported models on 503/404 but fails fast on 403 invalid API key', async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('503 high demand'), { status: 503 }))
      .mockResolvedValueOnce({ output_text: 'ok', steps: [] });

    const mockAi = {
      interactions: { create: createMock },
    } as unknown as GoogleGenAI;

    const res = await createGeminiInteraction(mockAi, {
      model: 'gemini-4-hydrogen',
      input: 'hello',
    });
    expect(res.output_text).toBe('ok');
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0]?.[0]?.model).toBe('gemini-4-hydrogen');
    expect(createMock.mock.calls[1]?.[0]?.model).toBe('gemini-3.5-flash-lite');

    const badKeyMock = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('API_KEY_INVALID'), { status: 403 }));
    await expect(
      createGeminiInteraction(
        { interactions: { create: badKeyMock } } as unknown as GoogleGenAI,
        { input: 'hello' },
      ),
    ).rejects.toThrow('API_KEY_INVALID');
    expect(badKeyMock).toHaveBeenCalledTimes(1);
  });

  it('classifies quota, invalid key, timeout, and unavailable model errors cleanly without leaking keys', () => {
    const quota = classifyGeminiError(
      { status: 429, message: 'RESOURCE_EXHAUSTED quota exceeded' },
      'Fallback',
    );
    expect(quota.status).toBe(429);
    expect(quota.code).toBe('AI_QUOTA_EXCEEDED');

    const badKey = classifyGeminiError(
      { status: 403, message: 'API_KEY_INVALID AIzaSyFakeSecretValue123456789012345' },
      'Fallback',
    );
    expect(badKey.status).toBe(403);
    expect(badKey.code).toBe('AI_KEY_INVALID');
    expect(badKey.logSummary).not.toContain('AIzaSyFakeSecretValue123456789012345');

    const timeout = classifyGeminiError(new Error('GEMINI_TIMEOUT: timed out'), 'Fallback');
    expect(timeout.status).toBe(504);
    expect(timeout.code).toBe('AI_TIMEOUT');

    const missingModel = classifyGeminiError(
      { status: 404, message: 'Model models/gemini-2.5-flash is no longer available' },
      'Fallback',
    );
    expect(missingModel.status).toBe(502);
    expect(missingModel.code).toBe('AI_MODEL_UNAVAILABLE');
  });
});
