import { daysBetween, formatDate, formatMoney } from '@invoxa/shared';
import { AppError } from '../errors.js';
import type { AiModel, AiProvider } from './ai.js';

/**
 * The AI reminder writer.
 *
 * A reminder is the one place where the assistant is allowed to know a little
 * about the client: the name on the invoice and how reliably that client pays.
 * It still never sees a client list, an address, an email or any other invoice.
 *
 * The model only writes prose. The stage, the amount, the number and the dates
 * are decided here and repeated in the prompt as fixed facts, so a reply cannot
 * invent a fee, a discount or a deadline and have the app believe it. The reply
 * is JSON, re-validated and clamped before it reaches the phone.
 *
 * The same provider order as drafting is used (Gemini, then Groq, then DeepSeek)
 * so a free tier running out costs a retry, not an error. Only text is sent.
 */

export type ReminderStage = 'nudge' | 'follow_up' | 'final';

export interface ReminderHistory {
  /** Invoices of this client that were fully paid. */
  paidInvoices: number;
  /** How many of those were paid on or before the due date. */
  onTime: number;
  /** Average days late, rounded, across the ones that were late. */
  averageDaysLate: number;
}

export interface ReminderFacts {
  clientName: string | null;
  businessName: string;
  number: string | null;
  amount: number;
  currency: string;
  dueDate: string | null;
  /** Negative when the due date has passed. */
  daysUntilDue: number;
  language: string;
  history: ReminderHistory;
}

interface HistoryDocument {
  docType: string;
  status: string;
  dueDate?: string | null;
  payments?: { paidAt: string }[];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SUBJECT = 140;
const MAX_TEXT = 1600;
const TIMEOUT_MS = 30_000;
const OFFLINE_SUBJECT = 'Payment reminder';

/**
 * Three stages, read off how late the invoice is. Seven days covers the usual
 * "it slipped my mind" window; three weeks is when a final notice is fair.
 */
export function stageFor(daysUntilDue: number): ReminderStage {
  if (daysUntilDue >= -7) return 'nudge';
  if (daysUntilDue >= -21) return 'follow_up';
  return 'final';
}

/**
 * How this client usually pays, from their own paid invoices. Only the latest
 * payment on each invoice counts, and only dates the API can trust are used.
 */
export function paymentHistoryFor(documents: HistoryDocument[]): ReminderHistory {
  let paidInvoices = 0;
  let onTime = 0;
  let lateInvoices = 0;
  let lateDays = 0;

  for (const document of documents) {
    if (document.docType !== 'invoice' || document.status !== 'paid') continue;
    if (!document.dueDate || !ISO_DAY.test(document.dueDate)) continue;

    const paidDates = (document.payments ?? [])
      .map((payment) => payment.paidAt.slice(0, 10))
      .filter((date) => ISO_DAY.test(date))
      .sort();
    const paidDate = paidDates[paidDates.length - 1];
    if (!paidDate) continue;

    paidInvoices += 1;
    const daysLate = daysBetween(document.dueDate, paidDate);
    if (daysLate <= 0) {
      onTime += 1;
    } else {
      lateInvoices += 1;
      lateDays += daysLate;
    }
  }

  return {
    paidInvoices,
    onTime,
    averageDaysLate: lateInvoices > 0 ? Math.round(lateDays / lateInvoices) : 0,
  };
}

const STAGE_BRIEF: Record<ReminderStage, string> = {
  nudge:
    'This is the first friendly nudge. Assume it slipped their mind. Be warm and brief: 35 to 70 words.',
  follow_up:
    'This is a firm but polite follow-up. Name the due date and how late the invoice is, and ask when payment will be made: 60 to 110 words.',
  final:
    'This is a final notice before further steps. Be formal and unambiguous, offer to sort out any problem with the invoice, and do not threaten anything the business has not stated: 70 to 130 words.',
};

function historySentence(history: ReminderHistory): string {
  if (history.paidInvoices < 2) {
    return '- There is no useful payment history with this client. Do not mention history.';
  }
  const late =
    history.averageDaysLate > 0 ? `, usually about ${history.averageDaysLate} days late` : '';
  return `- The client has paid ${history.paidInvoices} invoices, ${history.onTime} of them on time${late}. Mention this only if it sounds natural, never as a reproach.`;
}

/** The fixed facts and the rules, in one instruction. */
export function reminderPrompt(facts: ReminderFacts, stage: ReminderStage): string {
  const timing =
    facts.daysUntilDue < 0
      ? `It is ${Math.abs(facts.daysUntilDue)} days late.`
      : `It is due in ${facts.daysUntilDue} days.`;

  return [
    'You write one short payment reminder that a small business sends to its client.',
    'Reply with JSON only: {"subject":"...","text":"..."}. The text is plain and ready to send: no markdown, no placeholders, no bullet points.',
    `Write in the language with code "${facts.language}".`,
    `Stage: ${STAGE_BRIEF[stage]}`,
    'Facts. Use these exactly; never invent or change a name, number, date or amount:',
    facts.clientName
      ? `- Client: ${facts.clientName}`
      : '- Client name is unknown. Do not invent one and do not use a greeting name.',
    `- Invoice: ${facts.number ?? 'unnumbered'}`,
    `- Amount outstanding: ${formatMoney(facts.amount, facts.currency)}`,
    facts.dueDate ? `- Due date: ${formatDate(facts.dueDate)}` : '- No due date was set.',
    `- ${timing}`,
    historySentence(facts.history),
    `- The business is called ${facts.businessName}. Sign off with that name.`,
    'Rules:',
    '- Do not invent a discount, late fee, bank detail, payment link, new deadline or legal consequence.',
    '- Do not promise anything on the business behalf; only ask for payment or a payment date.',
    '- Do not mention AI, automation, this app or that a message was generated.',
    '- Keep the subject under 90 characters.',
  ].join('\n');
}

interface ReminderReply {
  subject: string;
  text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** The model's JSON, re-read defensively: only the two fields we asked for. */
export function parseReminderReply(reply: string): ReminderReply | null {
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

  const text = typeof raw['text'] === 'string' ? raw['text'].trim().slice(0, MAX_TEXT) : '';
  if (text.length < 20) return null;
  const subject =
    typeof raw['subject'] === 'string' ? raw['subject'].trim().slice(0, MAX_SUBJECT) : '';

  return { subject: subject || OFFLINE_SUBJECT, text };
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: { subject: { type: 'STRING' }, text: { type: 'STRING' } },
  required: ['subject', 'text'],
} as const;

const RESPONSE_SHAPE = '{"subject":"the subject line","text":"the message"}';

function upstreamFailure(provider: AiProvider, status: number): AppError {
  if (status === 401 || status === 403) {
    return new AppError('AI_FAILED', `The assistant key was rejected by ${provider}.`);
  }
  if (status === 429) {
    return new AppError('AI_FAILED', 'The assistant is busy right now.');
  }
  return new AppError('AI_FAILED', `The assistant is not available right now (${provider}).`);
}

/** Gemini 3 and 2.5 think before answering, which a short message does not need. */
function thinkingConfig(model: string): Record<string, unknown> {
  return /^gemini-(3|2\.5)/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {};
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

async function callGemini(model: AiModel, input: TextRequest): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model.model,
      )}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': model.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.system }] },
          contents: [{ role: 'user', parts: [{ text: input.user }] }],
          generationConfig: {
            temperature: input.temperature,
            maxOutputTokens: input.maxOutputTokens,
            responseMimeType: 'application/json',
            responseSchema: input.schema,
            ...thinkingConfig(model.model),
          },
        }),
        signal: controller.signal,
      },
    );

    if (!response.ok) throw upstreamFailure('gemini', response.status);
    const payload: unknown = await response.json().catch(() => null);
    return extractGeminiText(payload) ?? '';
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

/** Groq and DeepSeek share one OpenAI-compatible shape; Gemini is called above. */
async function callOpenAiCompatible(model: AiModel, input: TextRequest): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const endpoint =
    model.provider === 'groq'
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : 'https://api.deepseek.com/chat/completions';

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${model.apiKey}`,
      },
      body: JSON.stringify({
        model: model.model.trim(),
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

    if (!response.ok) throw upstreamFailure(model.provider, response.status);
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

interface TextRequest {
  system: string;
  user: string;
  schema: object;
  shape: string;
  maxOutputTokens: number;
  temperature: number;
}

/**
 * One JSON reply from the first provider that answers. Used by the reminder
 * writer and by the question classifier, so both share one provider chain.
 */
export async function requestJsonText(models: AiModel[], input: TextRequest): Promise<string> {
  let lastError: AppError | null = null;

  for (const model of models) {
    try {
      return model.provider === 'gemini'
        ? await callGemini(model, input)
        : await callOpenAiCompatible(model, input);
    } catch (error) {
      lastError =
        error instanceof AppError
          ? error
          : new AppError('AI_FAILED', 'The assistant could not be reached.');
    }
  }

  throw lastError ?? new AppError('AI_FAILED', 'The assistant is not set up on this server yet.');
}

/** One attempt per provider, in order; the last failure is the one reported. */
export async function writeReminder(input: {
  models: AiModel[];
  facts: ReminderFacts;
  stage: ReminderStage;
}): Promise<ReminderReply> {
  const reply = await requestJsonText(input.models, {
    system: reminderPrompt(input.facts, input.stage),
    user: 'Write the reminder now.',
    schema: RESPONSE_SCHEMA,
    shape: RESPONSE_SHAPE,
    maxOutputTokens: 700,
    temperature: 0.5,
  });

  const parsed = parseReminderReply(reply);
  if (!parsed) {
    throw new AppError('AI_FAILED', 'The assistant reply could not be read.');
  }
  return parsed;
}
