import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { redactPersonalData } from '@invoxa/shared';
import type { ApiConfig } from '../config.js';
import { authenticate } from '../auth/authenticate.js';
import { AppError, errors } from '../errors.js';
import { Business } from '../models/business.js';
import { requestJsonText } from '../services/reminderWriter.js';
import { takeAiUse } from '../services/aiUsage.js';
import { textModels } from '../services/aiModels.js';
import { requireAction, resolveTenant } from '../tenant.js';
import { parseOrThrow } from '../validation.js';

interface AiWriteRouteOptions {
  config: ApiConfig;
}

const KIND_BRIEF = {
  estimate_scope:
    'Write the scope of an estimate: what is included, what is not included, and any assumption the client should confirm. 80 to 160 words, plain text with short line breaks.',
  payment_terms:
    'Write payment terms for an invoice or estimate. Use only the terms in the brief; if it gives no numbers, stay general instead of inventing a deposit or a deadline. 50 to 110 words.',
  statement_note:
    'Write a short cover note for a client statement of account: warm, factual, and inviting them to ask if anything looks wrong. 40 to 80 words.',
  late_fee_note:
    'Write a neutral note explaining that a late fee has been added to an overdue invoice and how it was calculated. Do not threaten and do not give legal advice. 40 to 90 words.',
} as const;

type WriteKind = keyof typeof KIND_BRIEF;
const KINDS = Object.keys(KIND_BRIEF) as WriteKind[];

const bodySchema = z.object({
  kind: z.enum(KINDS),
  brief: z.string().trim().min(3).max(600),
  clientName: z.string().trim().max(200).optional(),
  projectTitle: z.string().trim().max(200).optional(),
});

const WRITE_SCHEMA = {
  type: 'OBJECT',
  properties: { text: { type: 'STRING' } },
  required: ['text'],
} as const;

const WRITE_SHAPE = '{"text":"the writing"}';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function parseWritten(reply: string): string | null {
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
  const text = typeof raw['text'] === 'string' ? raw['text'].trim().slice(0, 2500) : '';
  return text.length >= 20 ? text : null;
}

/**
 * The writing assistant: scope, terms, a statement note or a late-fee note.
 * Text only, no facts invented, and the result is an editable suggestion that
 * is never saved or sent by the server.
 */
export const aiWriteRoutes: FastifyPluginAsync<AiWriteRouteOptions> = async (app, { config }) => {
  const authenticateRequest = authenticate(config);

  app.post(
    '/ai/write',
    {
      preHandler: authenticateRequest,
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request) => {
      const context = await resolveTenant(request);
      requireAction(context, 'ai:use');

      const input = parseOrThrow(bodySchema, request.body ?? {});
      const models = textModels(config);
      if (models.length === 0) {
        throw new AppError('AI_FAILED', 'The assistant is not set up on this server yet.');
      }

      const business = await Business.findById(context.businessId);
      if (!business) throw errors.notFound();

      const { used, refund } = await takeAiUse(request, config, context.businessId, context.userId);

      try {
        const reply = await requestJsonText(models, {
          system: [
            'You write one short piece of business text for a small business owner.',
            'Reply with JSON only: {"text":"..."}. Plain text, no markdown, no placeholders.',
            `Write in the language with code "${business.language ?? 'en'}".`,
            KIND_BRIEF[input.kind],
            `Business name: ${business.name}. Sign off with it only when the text is ` +
              'a note to a client.',
            input.clientName
              ? `Client: ${redactPersonalData(input.clientName)}`
              : 'No client name was given.',
            input.projectTitle ? `Project: ${redactPersonalData(input.projectTitle)}` : '',
            'Do not invent prices, dates, discounts, guarantees or legal claims. Never mention AI.',
          ]
            .filter(Boolean)
            .join('\n'),
          user: `Brief: ${redactPersonalData(input.brief)}`,
          schema: WRITE_SCHEMA,
          shape: WRITE_SHAPE,
          maxOutputTokens: 700,
          temperature: 0.4,
        });

        const text = parseWritten(reply);
        if (!text) {
          throw new AppError('AI_FAILED', 'The assistant reply could not be read. Try again.');
        }

        return {
          kind: input.kind,
          text,
          remaining: Math.max(0, config.aiDailyLimit - used),
        };
      } catch (error) {
        await refund();
        throw error;
      }
    },
  );
};
