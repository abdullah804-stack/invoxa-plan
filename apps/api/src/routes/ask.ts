import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { addDays, formatMoney, redactPersonalData } from '@invoxa/shared';
import type { ApiConfig } from '../config.js';
import { authenticate } from '../auth/authenticate.js';
import { AppError, errors } from '../errors.js';
import { Business } from '../models/business.js';
import { Document, type DocumentRecord } from '../models/document.js';
import { requestToday, shownStatusFor, totalsFor } from '../services/documents.js';
import { requestJsonText } from '../services/reminderWriter.js';
import { takeAiUse } from '../services/aiUsage.js';
import { textModels } from '../services/aiModels.js';
import { scoped } from '../scoped.js';
import { requireAction, resolveTenant } from '../tenant.js';
import { parseOrThrow } from '../validation.js';

interface AskRouteOptions {
  config: ApiConfig;
}

export type AskIntent = 'who_owes' | 'client_paid' | 'income' | 'tax' | 'overdue' | 'drafts';
export type AskPeriod = 'week' | 'month' | 'quarter' | 'year' | 'all';

interface ParsedQuestion {
  intent: AskIntent;
  period: AskPeriod;
  clientName?: string;
}

const INTENTS: AskIntent[] = ['who_owes', 'client_paid', 'income', 'tax', 'overdue', 'drafts'];
const PERIODS: AskPeriod[] = ['week', 'month', 'quarter', 'year', 'all'];

const PERIOD_DAYS: Record<Exclude<AskPeriod, 'all'>, number> = {
  week: 6,
  month: 29,
  quarter: 89,
  year: 364,
};

const PERIOD_LABEL: Record<AskPeriod, string> = {
  week: 'in the last 7 days',
  month: 'in the last 30 days',
  quarter: 'in the last 90 days',
  year: 'in the last 12 months',
  all: 'since you started',
};

const bodySchema = z.object({ question: z.string().trim().min(3).max(300) });

/**
 * Questions people actually ask, answered by rules. This is deliberately not a
 * model call: the common phrasings must answer instantly and for free, and the
 * AI is only asked to route a question the rules do not recognise.
 */
export function parseQuestion(question: string, clientNames: string[]): ParsedQuestion | null {
  const text = question.toLowerCase();

  const period: AskPeriod = /quarter|90 days/.test(text)
    ? 'quarter'
    : /year|12 months|annual/.test(text)
      ? 'year'
      : /month|30 days/.test(text)
        ? 'month'
        : /week|7 days/.test(text)
          ? 'week'
          : 'all';

  const clientName = [...clientNames]
    .sort((a, b) => b.length - a.length)
    .find((name) => text.includes(name.toLowerCase()));

  const intent: AskIntent | null = /tax|vat|set aside/.test(text)
    ? 'tax'
    : /late|overdue|past due/.test(text)
      ? 'overdue'
      : /draft|unsent/.test(text)
        ? 'drafts'
        : /(who|which client).*(owe|owes)|owes me|owe me|most.*owe|debtor/.test(text)
          ? 'who_owes'
          : /paid|pay me|payment/.test(text)
            ? clientName
              ? 'client_paid'
              : 'income'
            : /earn|income|collect|revenue|sold|receive|made/.test(text)
              ? 'income'
              : /owe|outstanding/.test(text)
                ? 'who_owes'
                : null;

  if (!intent) return null;
  return { intent, period, ...(clientName ? { clientName } : {}) };
}

const CLASSIFY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    intent: { type: 'STRING', enum: INTENTS },
    period: { type: 'STRING', enum: PERIODS },
    clientName: { type: 'STRING' },
  },
  required: ['intent', 'period'],
} as const;

const CLASSIFY_SHAPE =
  '{"intent":"who_owes","period":"year","clientName":"only when the question names one"}';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function parseClassification(reply: string): ParsedQuestion | null {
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

  const intent = raw['intent'];
  const period = raw['period'];
  if (!INTENTS.includes(intent as AskIntent) || !PERIODS.includes(period as AskPeriod)) {
    return null;
  }
  const named = typeof raw['clientName'] === 'string' ? raw['clientName'].trim().slice(0, 120) : '';
  return {
    intent: intent as AskIntent,
    period: period as AskPeriod,
    ...(named ? { clientName: named } : {}),
  };
}

async function classifyQuestion(
  question: string,
  models: ReturnType<typeof textModels>,
  request: FastifyRequest,
  config: ApiConfig,
  businessId: string,
  userId: string,
): Promise<ParsedQuestion | null> {
  const { refund } = await takeAiUse(request, config, businessId, userId);
  try {
    const reply = await requestJsonText(models, {
      system: [
        'You route one question about a small business own invoices to a fixed set of answers.',
        'Reply with JSON only: {"intent":"...","period":"...","clientName":"..."}.',
        `intent is one of: ${INTENTS.join(', ')}.`,
        `period is one of: ${PERIODS.join(', ')}. Use "all" when no time range is given.`,
        'Do not answer the question. Extract a client name only if the user explicitly wrote one.',
        'Do not expect or request a client list; classify the question from its wording only.',
      ].join('\n'),
      user: redactPersonalData(question),
      schema: CLASSIFY_SCHEMA,
      shape: CLASSIFY_SHAPE,
      maxOutputTokens: 120,
      temperature: 0,
    });
    const parsed = parseClassification(reply);
    if (!parsed) {
      await refund();
      return null;
    }
    return parsed;
  } catch {
    await refund();
    return null;
  }
}

interface AnswerInput {
  intent: AskIntent;
  period: AskPeriod;
  clientName?: string;
  docs: DocumentRecord[];
  currency: string;
  today: string;
}

interface AskAnswer {
  answer: string;
  highlights: { label: string; value: string }[];
  scope: string;
}

/** Every figure comes from the invoices; only the wording is templated here. */
export function answerFor(input: AnswerInput): AskAnswer {
  const money = (amount: number) => formatMoney(amount, input.currency);
  const start = input.period === 'all' ? '' : addDays(input.today, -PERIOD_DAYS[input.period]);
  const inPeriod = (day: string | null | undefined) =>
    Boolean(day) && String(day).slice(0, 10) >= start && String(day).slice(0, 10) <= input.today;
  const label = PERIOD_LABEL[input.period];
  const invoices = input.docs.filter((doc) => doc.docType === 'invoice' && doc.status !== 'void');
  const totalsOf = (doc: DocumentRecord) => doc.totals ?? totalsFor(doc);
  const scope = `${invoices.length} invoice${invoices.length === 1 ? '' : 's'} in ${
    input.currency
  }`;

  if (input.intent === 'who_owes') {
    const balances = new Map<string, number>();
    for (const doc of invoices) {
      if (doc.status !== 'sent') continue;
      const totals = totalsOf(doc);
      if (totals.balance <= 0) continue;
      const name = doc.clientSnapshot?.name ?? 'No client';
      balances.set(name, (balances.get(name) ?? 0) + totals.balance);
    }
    const ranked = [...balances.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length === 0) {
      return { answer: 'Nobody owes you anything right now.', highlights: [], scope };
    }
    const [topName, topAmount] = ranked[0] as [string, number];
    const rest = ranked.slice(1).reduce((sum, [, amount]) => sum + amount, 0);
    return {
      answer:
        `${topName} owes the most: ${money(topAmount)}.` +
        (rest > 0 ? ` Other clients owe ${money(rest)} between them.` : ''),
      highlights: ranked
        .slice(0, 3)
        .map(([name, amount]) => ({ label: name, value: money(amount) })),
      scope,
    };
  }

  if (input.intent === 'client_paid' || input.intent === 'income') {
    const paidBy = new Map<string, number>();
    let total = 0;
    for (const doc of invoices) {
      const name = doc.clientSnapshot?.name ?? 'No client';
      for (const payment of doc.payments ?? []) {
        if (!inPeriod(payment.paidAt)) continue;
        paidBy.set(name, (paidBy.get(name) ?? 0) + payment.amount);
        total += payment.amount;
      }
    }
    if (input.intent === 'client_paid' && input.clientName) {
      const named = [...paidBy.entries()].find(
        ([name]) => name.toLowerCase() === input.clientName?.toLowerCase(),
      );
      return {
        answer: named
          ? `${input.clientName} paid ${money(named[1])} ${label}.`
          : `There are no payments from ${input.clientName} ${label}.`,
        highlights: [],
        scope,
      };
    }
    const ranked = [...paidBy.entries()].sort((a, b) => b[1] - a[1]);
    return {
      answer:
        total > 0
          ? `You collected ${money(total)} ${label}.`
          : `You have not collected anything ${label}.`,
      highlights: ranked
        .slice(0, 3)
        .map(([name, amount]) => ({ label: name, value: money(amount) })),
      scope,
    };
  }

  if (input.intent === 'tax') {
    const tax = invoices
      .filter((doc) => doc.status !== 'draft' && inPeriod(doc.issueDate))
      .reduce((sum, doc) => sum + totalsOf(doc).tax, 0);
    return {
      answer: `${money(tax)} of tax is on the invoices you issued ${label}. Check your own rate before setting it aside.`,
      highlights: [],
      scope,
    };
  }

  if (input.intent === 'overdue') {
    const late = invoices.filter((doc) => shownStatusFor(doc, input.today) === 'overdue');
    const amount = late.reduce((sum, doc) => sum + Math.max(0, totalsOf(doc).balance), 0);
    const ranked = late
      .map((doc) => ({
        name: doc.clientSnapshot?.name ?? 'No client',
        amount: Math.max(0, totalsOf(doc).balance),
      }))
      .sort((a, b) => b.amount - a.amount);
    return {
      answer:
        late.length === 0
          ? 'Nothing is late right now.'
          : `${late.length} invoice${late.length === 1 ? ' is' : 's are'} late, worth ${money(
              amount,
            )}.`,
      highlights: ranked.slice(0, 3).map((row) => ({ label: row.name, value: money(row.amount) })),
      scope,
    };
  }

  const drafts = invoices.filter((doc) => doc.status === 'draft');
  const worth = drafts.reduce((sum, doc) => sum + totalsOf(doc).total, 0);
  return {
    answer:
      drafts.length === 0
        ? 'You have no unsent drafts.'
        : `You have ${drafts.length} unsent draft${
            drafts.length === 1 ? '' : 's'
          }, worth ${money(worth)}.`,
    highlights: [],
    scope,
  };
}

/**
 * Ask your books: the model only maps a question to one of the fixed answers
 * above. Every number is calculated here from the business's own invoices, so a
 * reply can never invent a total.
 */
export const askRoutes: FastifyPluginAsync<AskRouteOptions> = async (app, { config }) => {
  const authenticateRequest = authenticate(config);

  app.post(
    '/ask',
    {
      preHandler: authenticateRequest,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request) => {
      const context = await resolveTenant(request);
      requireAction(context, 'reports:read');

      const { question } = parseOrThrow(bodySchema, request.body ?? {});
      const business = await Business.findById(context.businessId);
      if (!business) throw errors.notFound();

      const currency = business.defaultCurrency ?? 'USD';
      const docs = await scoped(Document, context).find({ docType: 'invoice', currency }, 2000);
      const today = requestToday(request);
      const clientNames = [
        ...new Set(
          docs
            .map((doc) => doc.clientSnapshot?.name)
            .filter((name): name is string => Boolean(name)),
        ),
      ];

      let parsed = parseQuestion(question, clientNames);
      if (!parsed) {
        const models = textModels(config);
        if (models.length === 0) {
          throw new AppError(
            'AI_FAILED',
            'Try asking "Who owes me the most?" or "How much did Acme pay me this year?"',
          );
        }
        parsed = await classifyQuestion(
          redactPersonalData(question),
          models,
          request,
          config,
          context.businessId,
          context.userId,
        );
        if (parsed && !parsed.clientName) {
          parsed.clientName = [...clientNames]
            .sort((a, b) => b.length - a.length)
            .find((name) => question.toLowerCase().includes(name.toLowerCase()));
        }
        if (!parsed) {
          throw new AppError(
            'AI_FAILED',
            'That question could not be understood. Try asking who owes you, what you collected, or how much tax is on your invoices.',
          );
        }
      }

      const result = answerFor({
        intent: parsed.intent,
        period: parsed.period,
        ...(parsed.clientName ? { clientName: parsed.clientName } : {}),
        docs,
        currency,
        today,
      });

      return {
        question,
        ...parsed,
        currency,
        ...result,
      };
    },
  );
};
