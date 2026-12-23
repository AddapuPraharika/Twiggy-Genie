import { GoogleGenAI } from '@google/genai';
import { CommerceError } from './commerce.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const SUPPORTED_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-helium',
  'gemini-4-hydrogen',
] as const;

const DEPRECATED_MODEL_PATTERN =
  /^models\/|^gemini-(1\.|2\.|pro\b|ultra\b|flash-experimental)/i;

let warnedDeprecatedModel: string | null = null;

/**
 * Resolves the active Gemini model alias safely.
 * Automatically ignores deprecated platform defaults such as `gemini-2.5-flash`
 * or `gemini-1.5-*` so `/api/agent/chat` and AI routes never break with 404.
 */
export function resolveGeminiModel(): string {
  const configured = process.env['GEMINI_MODEL']?.trim();
  if (!configured) {
    return DEFAULT_GEMINI_MODEL;
  }

  const normalized = configured.replace(/^models\//i, '').trim();
  if (
    DEPRECATED_MODEL_PATTERN.test(configured) ||
    DEPRECATED_MODEL_PATTERN.test(normalized)
  ) {
    if (warnedDeprecatedModel !== configured) {
      warnedDeprecatedModel = configured;
      console.warn(
        `[Gemini] Ignoring deprecated GEMINI_MODEL="${configured}"; using "${DEFAULT_GEMINI_MODEL}" instead.`,
      );
    }
    return DEFAULT_GEMINI_MODEL;
  }

  return normalized;
}

export function getGeminiModelChain(preferredModel?: string): string[] {
  const primary = preferredModel?.trim() || resolveGeminiModel();
  const seen = new Set<string>();
  const chain: string[] = [];
  for (const model of [primary, ...SUPPORTED_FALLBACK_MODELS]) {
    const clean = model.replace(/^models\//i, '').trim();
    if (!clean || DEPRECATED_MODEL_PATTERN.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    chain.push(clean);
  }
  return chain;
}

export function validateGeminiStartup(): { configured: boolean; model: string } {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  const model = resolveGeminiModel();
  if (!apiKey) {
    console.warn(
      '[Gemini] GEMINI_API_KEY is missing. Add GEMINI_API_KEY in Settings > Secrets to enable AI features.',
    );
    return { configured: false, model };
  }
  console.log(`[Gemini] Startup check passed (model="${model}", fallbackChain=${getGeminiModelChain().join(' -> ')})`);
  return { configured: true, model };
}

export function assertGeminiConfigured(): string {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new CommerceError(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
      503,
      'AI_NOT_CONFIGURED',
    );
  }
  return apiKey;
}

export function getGenAiClient(timeoutMs = 35000): GoogleGenAI {
  const apiKey = assertGeminiConfigured();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: timeoutMs,
    },
  });
}

export async function withGeminiTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 35000,
  timeoutMessage = 'GEMINI_TIMEOUT: Genie took too long to respond. Please try again.',
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(timeoutMessage));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface GeminiInteractionInput {
  model?: string;
  input: unknown;
  system_instruction?: string;
  tools?: unknown[];
  response_mime_type?: string;
  response_format?: unknown;
  previous_interaction_id?: string;
  store?: boolean;
}

export type GeminiInteractionResponse = Exclude<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  AsyncIterable<unknown>
>;

function isModelFallbackableError(err: unknown): boolean {
  const obj = err as { status?: number; statusCode?: number; message?: string } | null;
  const status = obj?.status ?? obj?.statusCode;
  const msg = obj?.message ?? '';
  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED/i.test(msg)
  ) {
    return false;
  }
  return (
    status === 404 ||
    status === 429 ||
    status === 503 ||
    /no longer available|model.*not found|unsupported model|NOT_FOUND|RESOURCE_EXHAUSTED|high demand|too_many_requests/i.test(
      msg,
    )
  );
}

/**
 * Calls `ai.interactions.create` with timeout protection and automatic fallback
 * across supported Gemini models if the primary model is unavailable, rate-limited,
 * or experiencing temporary high demand.
 */
export async function createGeminiInteraction(
  ai: GoogleGenAI,
  params: GeminiInteractionInput,
  options: { timeoutMs?: number; timeoutMessage?: string } = {},
): Promise<GeminiInteractionResponse> {
  const timeoutMs = options.timeoutMs ?? 35000;
  const chain = getGeminiModelChain(params.model);

  let lastError: unknown;
  for (let idx = 0; idx < chain.length; idx++) {
    const model = chain[idx];
    try {
      return await withGeminiTimeout(
        ai.interactions.create({
          ...params,
          model,
          store: params.store ?? false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any) as unknown as Promise<GeminiInteractionResponse>,
        timeoutMs,
        options.timeoutMessage,
      );
    } catch (err) {
      lastError = err;
      const hasNext = idx < chain.length - 1;
      if (hasNext && isModelFallbackableError(err)) {
        const nextModel = chain[idx + 1];
        const status = (err as { status?: number; statusCode?: number } | null)?.status;
        console.warn(
          `[Gemini] Model "${model}" failed (${status ?? 'error'}); falling back to "${nextModel}".`,
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export interface ClassifiedAiError {
  status: number;
  code: string;
  userMessage: string;
  logSummary: string;
}

export function classifyGeminiError(
  error: unknown,
  fallbackMessage: string,
): ClassifiedAiError {
  if (error instanceof CommerceError) {
    return {
      status: error.status,
      code: error.code,
      userMessage: error.message,
      logSummary: `CommerceError(${error.status}, ${error.code}): ${error.message}`,
    };
  }

  const errObj = error as {
    status?: number;
    statusCode?: number;
    code?: string;
    message?: string;
    name?: string;
  } | null;

  const rawStatus = errObj?.status ?? errObj?.statusCode;
  const msg = errObj?.message ?? (typeof error === 'string' ? error : '');
  const sanitizedMsg = msg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]').slice(0, 300);

  if (/AI_NOT_CONFIGURED|GEMINI_API_KEY is not configured/i.test(msg)) {
    return {
      status: 503,
      code: 'AI_NOT_CONFIGURED',
      userMessage:
        'Gemini AI is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      logSummary: sanitizedMsg,
    };
  }

  if (
    rawStatus === 429 ||
    /RESOURCE_EXHAUSTED|too_many_requests|rate limit|quota/i.test(msg)
  ) {
    return {
      status: 429,
      code: 'AI_QUOTA_EXCEEDED',
      userMessage:
        'AI quota limit reached on the current API key. Please check your plan/billing in Settings > Secrets or retry shortly.',
      logSummary: `HTTP 429 (${errObj?.code ?? 'quota'}): ${sanitizedMsg}`,
    };
  }

  if (
    rawStatus === 401 ||
    rawStatus === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED|invalid.*api.?key/i.test(msg)
  ) {
    return {
      status: 403,
      code: 'AI_KEY_INVALID',
      userMessage:
        'The configured Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
      logSummary: `HTTP ${rawStatus ?? 403}: ${sanitizedMsg}`,
    };
  }

  if (
    rawStatus === 404 ||
    /no longer available|NOT_FOUND|model.*not found/i.test(msg)
  ) {
    return {
      status: 502,
      code: 'AI_MODEL_UNAVAILABLE',
      userMessage:
        'The configured AI model is unavailable right now. Please try again shortly.',
      logSummary: `HTTP ${rawStatus ?? 404}: ${sanitizedMsg}`,
    };
  }

  if (
    /GEMINI_TIMEOUT|ETIMEDOUT|AbortError|timed out/i.test(msg) ||
    errObj?.name === 'AbortError'
  ) {
    return {
      status: 504,
      code: 'AI_TIMEOUT',
      userMessage: 'Genie took too long to respond. Please try again.',
      logSummary: `Timeout: ${sanitizedMsg}`,
    };
  }

  if (rawStatus === 400 || /INVALID_ARGUMENT/i.test(msg)) {
    return {
      status: 400,
      code: 'AI_INVALID_REQUEST',
      userMessage:
        'Genie could not process that request format. Please rephrase your message and try again.',
      logSummary: `HTTP 400: ${sanitizedMsg}`,
    };
  }

  if (
    /ECONNRESET|ENOTFOUND|ECONNREFUSED|fetch failed|network/i.test(msg) ||
    rawStatus === 502 ||
    rawStatus === 503 ||
    rawStatus === 504
  ) {
    return {
      status: 502,
      code: 'AI_UPSTREAM_UNAVAILABLE',
      userMessage:
        'Unable to reach the Gemini AI service right now. Please try again in a moment.',
      logSummary: `Upstream ${rawStatus ?? 'network'}: ${sanitizedMsg}`,
    };
  }

  return {
    status: 500,
    code: 'AI_ERROR',
    userMessage: fallbackMessage,
    logSummary: `${errObj?.name ?? 'Error'} (${rawStatus ?? 'no-status'}): ${sanitizedMsg}`,
  };
}
