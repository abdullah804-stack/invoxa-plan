import {
  aiDraftSuggestionSchema,
  aiRefineResultSchema,
  EXPENSE_CATEGORY_LABELS,
  majorToMinor,
  percentToBasisPoints,
  receiptScanResultSchema,
  redactPersonalData,
  type AiDraftSuggestion,
  type DocumentType,
  type ReceiptScanResult,
  type TaxMode,
} from '@invoxa/shared';
import { AppError } from '../errors.js';

/**
 * Drafting, refining, receipt reading and voice transcription.
 *
 * The model is asked for a small JSON shape and every reply is re-validated,
 * clamped and converted to integer minor units here, so a model can never choose
 * a total, a tax mode or a price in cents by accident.
 *
 * Nothing from the database is attached to a prompt: no client records, no
 * business details, no invoices. Emails and links typed by the user are
 * removed first.
 *
 * Gemini reads text, receipt photos and audio; Groq reads text and audio through
 * Whisper; DeepSeek reads text only. Every call walks an ordered list of
 * providers, so a free tier running out, a rejected key, a retired model or a
 * garbled reply costs a retry on the next provider instead of an error to the
 * user. Model names are configurable because providers retire them: a Gemini 404
 * is also retried once on DEFAULT_GEMINI_MODEL.
 */

const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/chat/completions';
/** Groq exposes OpenAI-compatible chat and speech endpoints. */
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TRANSCRIBE_ENDPOINT = 'https://api.groq.com/openai/v1/audio/transcriptions';
const TIMEOUT_MS = 30_000;
/** Audio uploads take longer than a text prompt. */
const AUDIO_TIMEOUT_MS = 90_000;
const MAX_ITEMS = 20;

/** The model used when GEMINI_MODEL is unset, or when the configured one is retired. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';
/** Free on Groq's plan; the older Llama models are enterprise-only now. */
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
/** Groq's fast multilingual Whisper model, free on the same plan. */
export const DEFAULT_GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';

const REFINE_SCHEMA = {
  type: 'OBJECT',
  properties: { text: { type: 'STRING' } },
  required: ['text'],
} as const;

/** The refine reply as an example, for providers that cannot take a schema. */
const REFINE_SHAPE = '{"text":"the rewritten text"}';

/** The draft reply as an example, for providers that cannot take a schema. */
const DRAFT_SHAPE = JSON.stringify({
  clientName: '',
  items: [{ description: 'Line description', quantity: 1, unitPrice: 0, unit: 'hour' }],
  discountPercent: 0,
  taxPercent: 0,
  notes: '',
});

export type RefineTone = 'shorter' | 'friendlier' | 'formal' | 'clearer';

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    clientName: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          description: { type: 'STRING' },
          quantity: { type: 'NUMBER' },
          unitPrice: { type: 'NUMBER' },
          unit: { type: 'STRING' },
        },
        required: ['description', 'quantity', 'unitPrice'],
      },
    },
    discountPercent: { type: 'NUMBER' },
    taxPercent: { type: 'NUMBER' },
    notes: { type: 'STRING' },
  },
  required: ['items'],
} as const;

export type AiProvider = 'gemini' | 'deepseek' | 'groq';

/** One configured provider, ready to be called. */
export interface AiModel {
  provider: AiProvider;
  apiKey: string;
  model: string;
}

interface DraftRequest {
  /** Tried in order; the first one that returns a usable draft wins. */
  models: AiModel[];
  prompt: string;
  currency: string;
  docType: DocumentType;
  language: string;
  taxMode: TaxMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function percentOrNull(value: unknown): number | null {
  const percent = Number(value);
  if (!Number.isFinite(percent)) return null;
  return percentToBasisPoints(Math.min(100, Math.max(0, percent)));
}

function systemInstruction(input: DraftRequest): string {
  return [
    'You turn a short description of work into a draft invoice for a small business.',
    'Reply with JSON only, matching the response schema. Never write prose.',
    `Currency: ${input.currency}. Amounts are decimal amounts in that currency, not cents.`,
    `Document type: ${input.docType}. Language for descriptions: ${input.language}.`,
    'Rules:',
    `- At most ${MAX_ITEMS} lines. Split clearly separate work into separate lines.`,
    '- Each line needs a specific description. Quantity defaults to 1. Unit price defaults to 0.',
    '- Never invent an email address, address, phone number or tax ID. A client name is allowed only if the user named one.',
    '- Add taxPercent only when the user states a tax rate. Add discountPercent only when the user states a discount.',
    '- Do not write totals, numbers or dates. The app calculates totals and assigns numbers.',
  ].join('\n');
}

/**
 * What to tell the user when the upstream refuses. The messages stay short and
 * say what can be done; the upstream status is kept in the server log instead.
 */
const PROVIDERS: Record<AiProvider, { name: string; keyVar: string; modelVar: string }> = {
  gemini: { name: 'Google', keyVar: 'GEMINI_API_KEY', modelVar: 'GEMINI_MODEL' },
  groq: { name: 'Groq', keyVar: 'GROQ_API_KEY', modelVar: 'GROQ_MODEL' },
  deepseek: { name: 'DeepSeek', keyVar: 'DEEPSEEK_API_KEY', modelVar: 'DEEPSEEK_MODEL' },
};

/** `modelVar` is overridden for Groq's speech model, which has its own variable. */
function upstreamMessage(
  provider: AiProvider,
  status: number,
  modelVar = PROVIDERS[provider].modelVar,
): string {
  const { name, keyVar } = PROVIDERS[provider];
  if (status === 401 || status === 403) {
    return `The assistant key was rejected by ${name}. Check ${keyVar} on the server.`;
  }
  if (status === 402) {
    return `The ${name} account is out of credit. Add credit or use another provider.`;
  }
  if (status === 404) {
    return `The assistant model is out of date on the server. Set ${modelVar} to a current model.`;
  }
  if (status === 429) {
    return 'The assistant is busy right now. Try again in a minute.';
  }
  if (status === 400) {
    return 'The assistant rejected that request. Try describing it differently.';
  }
  return 'The assistant is not available right now. Try again in a minute.';
}

/** Gemini 3 and 2.5 think before answering, which is pointless for a JSON reply. */
function thinkingConfig(model: string): Record<string, unknown> {
  return /^gemini-(3|2\.5)/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {};
}

/**
 * A model that cannot be given a response schema still invents key names, so a
 * reply with `lines` or `unit_price` is read as the same field instead of being
 * thrown away. First name wins.
 */
function pick(record: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

const DRAFT_ITEM_KEYS = ['items', 'lines', 'lineItems', 'line_items'] as const;
const DRAFT_PRICE_KEYS = ['unitPrice', 'unit_price', 'price', 'amount'] as const;
const DRAFT_QUANTITY_KEYS = ['quantity', 'qty'] as const;
const DRAFT_DISCOUNT_KEYS = ['discountPercent', 'discount_percent'] as const;
const DRAFT_TAX_KEYS = ['taxPercent', 'tax_percent'] as const;

/** Old or fenced replies still parse: only the outer JSON object is read. */
export function parseAiDraft(
  reply: string,
  currency: string,
  fallbackTaxMode: TaxMode,
): AiDraftSuggestion | null {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;

  const listed = pick(raw, DRAFT_ITEM_KEYS);
  if (!Array.isArray(listed)) return null;

  const items = listed.slice(0, MAX_ITEMS).flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const named = pick(entry, ['description', 'text']);
    const description = typeof named === 'string' ? named.trim().slice(0, 500) : '';
    if (!description) return [];

    const quantityRaw = Number(pick(entry, DRAFT_QUANTITY_KEYS));
    const quantity =
      Number.isFinite(quantityRaw) && quantityRaw > 0
        ? Math.min(100000, Math.round(quantityRaw * 1000) / 1000)
        : 1;

    const priceRaw = Number(pick(entry, DRAFT_PRICE_KEYS));
    let unitPrice = 0;
    if (Number.isFinite(priceRaw) && priceRaw > 0) {
      try {
        unitPrice = majorToMinor(Math.min(priceRaw, 1_000_000_000), currency);
      } catch {
        unitPrice = 0;
      }
    }

    const unit =
      typeof entry['unit'] === 'string' && entry['unit'].trim()
        ? entry['unit'].trim().slice(0, 20)
        : undefined;

    return [{ description, quantity, unitPrice, ...(unit ? { unit } : {}) }];
  });

  if (items.length === 0) return null;

  const discountBp = percentOrNull(pick(raw, DRAFT_DISCOUNT_KEYS));
  const taxBp = percentOrNull(pick(raw, DRAFT_TAX_KEYS));
  const namedClient = pick(raw, ['clientName', 'client_name']);
  const clientName =
    typeof namedClient === 'string' && namedClient.trim()
      ? namedClient.trim().slice(0, 200)
      : undefined;
  const notes =
    typeof raw['notes'] === 'string' && raw['notes'].trim()
      ? raw['notes'].trim().slice(0, 2000)
      : undefined;

  const candidate = {
    currency,
    items,
    ...(clientName ? { clientName } : {}),
    ...(discountBp ? { discount: { type: 'percent' as const, valueBp: discountBp } } : {}),
    ...(taxBp ? { taxRateBp: taxBp, taxMode: fallbackTaxMode } : {}),
    ...(notes ? { notes } : {}),
  };

  const parsed = aiDraftSuggestionSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function extractGeminiText(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  const candidates = payload['candidates'];
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const content = isRecord(candidates[0]) ? candidates[0]['content'] : null;
  const parts = isRecord(content) ? content['parts'] : null;
  if (!Array.isArray(parts) || parts.length === 0) return null;
  const first = parts[0];
  return isRecord(first) && typeof first['text'] === 'string' ? first['text'] : null;
}

const RECEIPT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    vendor: { type: 'STRING' },
    date: { type: 'STRING' },
    description: { type: 'STRING' },
    category: { type: 'STRING' },
    amount: { type: 'NUMBER' },
    tax: { type: 'NUMBER' },
  },
  required: ['description', 'amount'],
} as const;

const CATEGORIES = Object.keys(EXPENSE_CATEGORY_LABELS);

interface GeminiJsonRequest {
  apiKey: string;
  model: string;
  system: string;
  parts: unknown[];
  schema: object;
  maxOutputTokens: number;
  temperature: number;
  timeoutMs?: number;
}

interface GeminiAttempt {
  status: number;
  text: string | null;
}

/** One request to one model. Returns the status instead of throwing, so the caller can retry. */
async function callGeminiModel(model: string, input: GeminiJsonRequest): Promise<GeminiAttempt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? TIMEOUT_MS);

  try {
    const response = await fetch(
      `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Header rather than a query string: keys never land in URL logs.
          'x-goog-api-key': input.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.system }] },
          contents: [{ role: 'user', parts: input.parts }],
          generationConfig: {
            temperature: input.temperature,
            maxOutputTokens: input.maxOutputTokens,
            responseMimeType: 'application/json',
            responseSchema: input.schema,
            ...thinkingConfig(model),
          },
        }),
        signal: controller.signal,
      },
    );

    if (!response.ok) return { status: response.status, text: null };

    const payload: unknown = await response.json().catch(() => null);
    return { status: 200, text: extractGeminiText(payload) };
  } catch {
    throw new AppError(
      'AI_FAILED',
      controller.signal.aborted
        ? 'The assistant took too long. Try again.'
        : 'The assistant could not be reached. Try again.',
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Gemini text out, with one transparent retry on the default model when the
 * configured model has been retired (404). Google retires models regularly, and
 * a stale model name in an environment variable must not stop invoicing.
 */
async function requestGeminiText(input: GeminiJsonRequest): Promise<string> {
  const model = input.model.trim() || DEFAULT_GEMINI_MODEL;
  let attempt = await callGeminiModel(model, input);

  if (attempt.status === 404 && model !== DEFAULT_GEMINI_MODEL) {
    attempt = await callGeminiModel(DEFAULT_GEMINI_MODEL, input);
  }

  if (attempt.status !== 200) {
    throw new AppError('AI_FAILED', upstreamMessage('gemini', attempt.status));
  }
  return attempt.text ?? '';
}

interface OpenAiCompatibleRequest {
  endpoint: string;
  provider: AiProvider;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  /** The exact JSON skeleton, because `json_object` mode does not enforce one. */
  shape: string;
  maxOutputTokens: number;
  temperature: number;
}

/**
 * Groq and DeepSeek both speak the OpenAI chat-completions dialect, so one
 * function serves both. They are text only: receipts and voice need Gemini.
 * A fenced or plain-text reply still reaches `parseJsonObject`, which reads the
 * outermost JSON object.
 */
async function requestOpenAiCompatibleText(input: OpenAiCompatibleRequest): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(input.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model.trim(),
        messages: [
          {
            role: 'system',
            content: `${input.system}\nReply with one JSON object in exactly this shape, using these key names:\n${input.shape}`,
          },
          { role: 'user', content: input.user },
        ],
        response_format: { type: 'json_object' },
        temperature: input.temperature,
        max_tokens: input.maxOutputTokens,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new AppError('AI_FAILED', upstreamMessage(input.provider, response.status));
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!isRecord(payload) || !Array.isArray(payload['choices'])) return '';
    const choice = payload['choices'][0];
    const message = isRecord(choice) ? choice['message'] : null;
    const content = isRecord(message) ? message['content'] : null;
    return typeof content === 'string' ? content : '';
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      'AI_FAILED',
      controller.signal.aborted
        ? 'The assistant took too long. Try again.'
        : 'The assistant could not be reached. Try again.',
    );
  } finally {
    clearTimeout(timer);
  }
}

interface TextCall {
  system: string;
  user: string;
  /** Gemini gets a real response schema; the others are shown the same shape. */
  schema: object;
  shape: string;
  maxOutputTokens: number;
  temperature: number;
}

async function callTextModel(model: AiModel, input: TextCall): Promise<string> {
  if (model.provider === 'gemini') {
    return requestGeminiText({
      apiKey: model.apiKey,
      model: model.model,
      system: input.system,
      parts: [{ text: input.user }],
      schema: input.schema,
      maxOutputTokens: input.maxOutputTokens,
      temperature: input.temperature,
    });
  }

  return requestOpenAiCompatibleText({
    endpoint: model.provider === 'groq' ? GROQ_ENDPOINT : DEEPSEEK_ENDPOINT,
    provider: model.provider,
    apiKey: model.apiKey,
    model: model.model,
    system: input.system,
    user: input.user,
    shape: input.shape,
    maxOutputTokens: input.maxOutputTokens,
    temperature: input.temperature,
  });
}

/**
 * Runs one attempt per provider until one succeeds. Only the last error is kept:
 * it is the one the user sees, and it describes the provider that was tried last.
 */
async function tryEachModel<T>(models: AiModel[], run: (model: AiModel) => Promise<T>): Promise<T> {
  let lastError: AppError | null = null;

  for (const model of models) {
    try {
      return await run(model);
    } catch (error) {
      lastError =
        error instanceof AppError
          ? error
          : new AppError('AI_FAILED', 'The assistant could not be reached. Try again.');
    }
  }

  throw lastError ?? new AppError('AI_FAILED', 'AI drafting is not set up on this server yet.');
}

function isoDateOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined;
  const year = Number(text.slice(0, 4));
  const month = Number(text.slice(5, 7));
  const day = Number(text.slice(8, 10));
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
    ? text
    : undefined;
}

function receiptInstruction(input: ReceiptRequest): string {
  return [
    'You read a photo of a purchase receipt for a small business expense.',
    'Reply with JSON only, matching the response schema. Never write prose.',
    `Amounts are decimal amounts in ${input.currency}, not cents.`,
    `Write the description and vendor in ${input.language}.`,
    `- category must be one of: ${CATEGORIES.join(', ')}.`,
    '- amount is the total actually paid, including tax. tax is the tax part when shown.',
    '- date is the calendar date on the receipt as YYYY-MM-DD; omit it when unreadable.',
    '- description is what was bought, short and specific.',
    '- Do not invent a vendor, date, tax amount or total that is not printed.',
  ].join('\n');
}

interface ReceiptRequest {
  apiKey: string;
  model: string;
  /** A PNG or JPEG data URL, resized by the phone. Never stored. */
  image: string;
  currency: string;
  language: string;
}

/**
 * Receipt extraction. The photo is sent once, in one request, and no copy is
 * written to the database, a log or a file: only the fields the user confirms.
 */
export async function requestReceiptScan(input: ReceiptRequest): Promise<ReceiptScanResult> {
  const match = /^data:(image\/[a-z]+);base64,(.+)$/i.exec(input.image);
  const mime = match?.[1] ?? '';
  const data = match?.[2] ?? '';
  if (!mime || !data) {
    throw new AppError('AI_FAILED', 'Send a PNG or JPEG photo of the receipt.');
  }

  const text = await requestGeminiText({
    apiKey: input.apiKey,
    model: input.model,
    system: receiptInstruction(input),
    parts: [{ inline_data: { mime_type: mime, data } }, { text: 'Read this receipt.' }],
    schema: RECEIPT_SCHEMA,
    maxOutputTokens: 512,
    temperature: 0.1,
    timeoutMs: AUDIO_TIMEOUT_MS,
  });

  const raw = text ? parseJsonObject(text) : null;
  if (!raw) {
    throw new AppError('AI_FAILED', 'The receipt reply could not be read. Try a clearer photo.');
  }

  const amountMajor = Number(raw['amount']);
  if (!Number.isFinite(amountMajor) || amountMajor <= 0) {
    throw new AppError('AI_FAILED', 'The total on that receipt could not be read.');
  }

  let amount: number;
  try {
    amount = majorToMinor(Math.min(amountMajor, 1_000_000_000), input.currency);
  } catch {
    throw new AppError('AI_FAILED', 'The total on that receipt could not be read.');
  }

  const taxMajor = Number(raw['tax']);
  let taxMinor = 0;
  if (Number.isFinite(taxMajor) && taxMajor > 0) {
    try {
      taxMinor = Math.min(amount, majorToMinor(Math.min(taxMajor, 1_000_000_000), input.currency));
    } catch {
      taxMinor = 0;
    }
  }

  const categoryRaw =
    typeof raw['category'] === 'string' ? raw['category'].trim().toLowerCase() : '';
  const category = CATEGORIES.includes(categoryRaw) ? categoryRaw : 'other';
  const vendor =
    typeof raw['vendor'] === 'string' && raw['vendor'].trim()
      ? raw['vendor'].trim().slice(0, 200)
      : undefined;
  const description =
    typeof raw['description'] === 'string' && raw['description'].trim()
      ? raw['description'].trim().slice(0, 500)
      : (vendor ?? 'Receipt');
  const date = isoDateOrUndefined(raw['date']);

  const parsed = receiptScanResultSchema.safeParse({
    description,
    category,
    amount,
    currency: input.currency,
    ...(vendor ? { vendor } : {}),
    ...(date ? { date } : {}),
    ...(taxMinor > 0 ? { taxMinor } : {}),
  });
  if (!parsed.success) {
    throw new AppError('AI_FAILED', 'The receipt could not be read. Try a clearer photo.');
  }

  return parsed.data;
}

function parseJsonObject(reply: string): Record<string, unknown> | null {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const raw: unknown = JSON.parse(reply.slice(start, end + 1));
    return isRecord(raw) ? raw : null;
  } catch {
    return null;
  }
}

interface RefineRequest {
  models: AiModel[];
  text: string;
  tone: RefineTone;
  language: string;
}

const TONE_RULES: Record<RefineTone, string> = {
  shorter: 'Make it noticeably shorter while keeping every fact.',
  friendlier: 'Make it warmer and more polite, still professional.',
  formal: 'Make it formal and businesslike.',
  clearer: 'Make it clearer and easier to read, without adding detail.',
};

function refineInstruction(input: RefineRequest): string {
  return [
    'You improve one short piece of text on an invoice written by a small business owner.',
    'Reply with JSON only: {"text": "..."}. Never write prose outside the JSON.',
    `Write in ${input.language}. Keep every fact, name, amount and date exactly as written.`,
    'Do not add new facts, promises, discounts or payment terms.',
    TONE_RULES[input.tone],
    `Text: ${redactPersonalData(input.text)}`,
  ].join('\n');
}

/**
 * Refine rewrites one piece of text the user wrote (line descriptions or notes).
 * It never changes a price, a quantity, a date or a total: those never leave the
 * app as text. Personal data is redacted first, like every other AI call.
 */
export async function requestAiRefine(input: RefineRequest): Promise<{ text: string }> {
  const instruction = refineInstruction(input);

  // Providers are tried in order, so a garbled reply gets one more try on the
  // next configured provider.
  return tryEachModel(input.models, async (model) => {
    const reply = await callTextModel(model, {
      system: instruction,
      user: 'Rewrite this text.',
      schema: REFINE_SCHEMA,
      shape: REFINE_SHAPE,
      maxOutputTokens: 800,
      temperature: 0.4,
    });

    const raw = reply ? parseJsonObject(reply) : null;
    const parsed = raw ? aiRefineResultSchema.safeParse({ text: raw['text'] }) : null;
    if (!parsed?.success) {
      throw new AppError('AI_FAILED', 'The assistant reply could not be read. Try again.');
    }
    return parsed.data;
  });
}

export async function requestAiDraft(input: DraftRequest): Promise<AiDraftSuggestion> {
  const system = systemInstruction(input);
  const user = `Description: ${redactPersonalData(input.prompt)}`;

  return tryEachModel(input.models, async (model) => {
    const reply = await callTextModel(model, {
      system,
      user,
      schema: RESPONSE_SCHEMA,
      shape: DRAFT_SHAPE,
      maxOutputTokens: 2048,
      temperature: 0.2,
    });

    const draft = reply ? parseAiDraft(reply, input.currency, input.taxMode) : null;
    if (!draft) {
      throw new AppError(
        'AI_FAILED',
        'The assistant reply could not be read. Try describing it differently.',
      );
    }
    return draft;
  });
}

export interface TranscribeRequest {
  /** Tried in order. Gemini and Groq both transcribe; DeepSeek does not. */
  models: AiModel[];
  /** A short audio data URL recorded on the phone. Never stored. */
  audio: string;
  language?: string;
}

const TRANSCRIBE_SCHEMA = {
  type: 'OBJECT',
  properties: { text: { type: 'STRING' } },
  required: ['text'],
} as const;

/** The filename Whisper is given, keyed by the mime type the phone recorded. */
const AUDIO_EXTENSIONS: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
};

/** Whisper takes an ISO-639-1 code, while a business language may be "en-GB". */
function whisperLanguage(language: string | undefined): string | null {
  const code = language?.slice(0, 2).toLowerCase() ?? '';
  return /^[a-z]{2}$/.test(code) ? code : null;
}

/**
 * Groq's Whisper endpoint takes the clip as a multipart upload and answers with
 * plain `{ text }`, so it needs no response schema.
 */
async function requestGroqTranscription(input: {
  apiKey: string;
  model: string;
  mime: string;
  data: string;
  language?: string;
}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUDIO_TIMEOUT_MS);

  try {
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(Buffer.from(input.data, 'base64'))], { type: input.mime }),
      `voice.${AUDIO_EXTENSIONS[input.mime] ?? 'm4a'}`,
    );
    form.append('model', input.model.trim());
    form.append('response_format', 'json');
    form.append('temperature', '0');
    const language = whisperLanguage(input.language);
    if (language) form.append('language', language);

    const response = await fetch(GROQ_TRANSCRIBE_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${input.apiKey}` },
      body: form,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new AppError(
        'AI_FAILED',
        upstreamMessage('groq', response.status, 'GROQ_WHISPER_MODEL'),
      );
    }

    const payload: unknown = await response.json().catch(() => null);
    return isRecord(payload) && typeof payload['text'] === 'string' ? payload['text'] : '';
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      'AI_FAILED',
      controller.signal.aborted
        ? 'The assistant took too long. Try again.'
        : 'The assistant could not be reached. Try again.',
    );
  } finally {
    clearTimeout(timer);
  }
}

/** One transcription attempt on one provider. An empty result counts as a failure. */
async function transcribeWith(
  model: AiModel,
  mime: string,
  data: string,
  language: string | undefined,
): Promise<string> {
  if (model.provider === 'groq') {
    return requestGroqTranscription({
      apiKey: model.apiKey,
      model: model.model,
      mime,
      data,
      ...(language ? { language } : {}),
    });
  }

  if (model.provider !== 'gemini') {
    throw new AppError('AI_FAILED', 'That provider cannot transcribe audio.');
  }

  const text = await requestGeminiText({
    apiKey: model.apiKey,
    model: model.model,
    system: [
      'You transcribe a short spoken invoice description.',
      'Reply with JSON only: {"text": "..."}. Never write prose outside the JSON.',
      'Write exactly what was said, in the same language, as one clean sentence.',
      'Keep amounts, quantities, dates and names as spoken. Do not add or explain anything.',
      language ? `The speaker is talking in ${language}.` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    parts: [{ inline_data: { mime_type: mime, data } }, { text: 'Transcribe this recording.' }],
    schema: TRANSCRIBE_SCHEMA,
    maxOutputTokens: 512,
    temperature: 0,
    timeoutMs: AUDIO_TIMEOUT_MS,
  });

  const raw = text ? parseJsonObject(text) : null;
  return raw && typeof raw['text'] === 'string' ? raw['text'] : '';
}

/**
 * Voice input on phones where on-device recognition is unavailable (Expo Go).
 * The clip is sent once to one provider, and to the next configured one only if
 * the first refuses or hears nothing. It is then dropped: nothing is written to
 * disk, the database or a log.
 */
export async function requestTranscription(input: TranscribeRequest): Promise<{ text: string }> {
  const match = /^data:(audio\/[a-z0-9.+-]+);base64,(.+)$/i.exec(input.audio);
  const mime = match?.[1] ?? '';
  const data = match?.[2] ?? '';
  if (!mime || !data) {
    throw new AppError('AI_FAILED', 'That recording could not be read. Try again.');
  }

  const spoken = await tryEachModel(input.models, async (model) => {
    const text = (await transcribeWith(model, mime, data, input.language)).trim();
    if (!text) {
      throw new AppError('AI_FAILED', 'Nothing was heard. Try again, closer to the microphone.');
    }
    return text.slice(0, 1000);
  });

  return { text: spoken };
}
