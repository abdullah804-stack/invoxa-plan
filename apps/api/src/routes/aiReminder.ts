import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { Types } from 'mongoose';
import { z } from 'zod';
import { buildReminderMessage, daysBetween } from '@invoxa/shared';
import type { ApiConfig } from '../config.js';
import { authenticate } from '../auth/authenticate.js';
import { AppError, errors } from '../errors.js';
import { AiUsage } from '../models/aiUsage.js';
import { Business } from '../models/business.js';
import { Document, type DocumentRecord } from '../models/document.js';
import { requestToday, totalsFor } from '../services/documents.js';
import {
  paymentHistoryFor,
  stageFor,
  writeReminder,
  type ReminderFacts,
} from '../services/reminderWriter.js';
import { scoped } from '../scoped.js';
import { requireAction, resolveTenant } from '../tenant.js';
import { parseOrThrow } from '../validation.js';
import type { AiModel } from '../services/ai.js';

interface AiReminderRouteOptions {
  config: ApiConfig;
}

const bodySchema = z.object({ documentId: z.string().trim().min(1).max(64) });

/**
 * The counter is the same one drafting uses: one shared daily allowance per
 * person across their businesses. It is repeated here rather than imported so
 * the reminder path stays in its own file; the collection, day and refund rules
 * are identical to routes/ai.ts.
 */
async function takeAiUse(
  request: FastifyRequest,
  config: ApiConfig,
  businessId: string,
  userId: string,
): Promise<{ used: number; refund: () => Promise<void> }> {
  const user = new Types.ObjectId(userId);
  const day = requestToday(request);

  const usage = await AiUsage.findOneAndUpdate(
    { business: new Types.ObjectId(businessId), user, day },
    { $inc: { count: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  if (!usage) {
    throw new AppError('AI_FAILED', 'The assistant usage counter could not be read.');
  }

  const totals = await AiUsage.aggregate<{ count: number }>([
    { $match: { user, day } },
    { $group: { _id: null, count: { $sum: '$count' } } },
  ]);
  const used = totals[0]?.count ?? usage.count;

  if (used > config.aiDailyLimit) {
    await AiUsage.updateOne({ _id: usage._id }, { $inc: { count: -1 } });
    throw new AppError(
      'AI_QUOTA',
      `You have used all ${config.aiDailyLimit} AI requests for today. Try again tomorrow.`,
    );
  }

  return {
    used,
    refund: async () => {
      await AiUsage.updateOne({ _id: usage._id }, { $inc: { count: -1 } });
    },
  };
}

/** Text providers only, in preference order: reminders never send an image. */
function reminderModels(config: ApiConfig): AiModel[] {
  const configured: AiModel[] = [];
  if (config.geminiApiKey) {
    configured.push({ provider: 'gemini', apiKey: config.geminiApiKey, model: config.geminiModel });
  }
  if (config.groqApiKey) {
    configured.push({ provider: 'groq', apiKey: config.groqApiKey, model: config.groqModel });
  }
  if (config.deepseekApiKey) {
    configured.push({
      provider: 'deepseek',
      apiKey: config.deepseekApiKey,
      model: config.deepseekModel,
    });
  }
  return [
    ...configured.filter((model) => model.provider === config.aiProvider),
    ...configured.filter((model) => model.provider !== config.aiProvider),
  ];
}

/** Same client, judged by the client record when there is one. */
function historyFilter(document: DocumentRecord) {
  if (document.clientId) return { clientId: document.clientId };
  const name = document.clientSnapshot?.name;
  return name ? { 'clientSnapshot.name': name } : { clientUuid: document.clientUuid };
}

/**
 * One reminder, written for the invoice's stage.
 *
 * Nothing is sent and nothing is stored: the message goes back to the phone to
 * be edited and shared. When no provider is configured, or every one of them
 * fails, the deterministic wording is returned instead and marked as such, so
 * the sender can still chase the invoice. A failed call is refunded.
 */
export const aiReminderRoutes: FastifyPluginAsync<AiReminderRouteOptions> = async (
  app,
  { config },
) => {
  const authenticateRequest = authenticate(config);

  app.post(
    '/ai/reminder',
    {
      preHandler: authenticateRequest,
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request) => {
      const context = await resolveTenant(request);
      requireAction(context, 'ai:use');

      const input = parseOrThrow(bodySchema, request.body ?? {});
      if (!Types.ObjectId.isValid(input.documentId)) throw errors.notFound();

      const document = (await scoped(Document, context).findOne({
        _id: new Types.ObjectId(input.documentId),
      })) as DocumentRecord | null;
      if (!document || document.docType !== 'invoice' || document.status !== 'sent') {
        throw errors.notFound();
      }

      const totals = document.totals ?? totalsFor(document);
      if (totals.balance <= 0) {
        throw errors.notFound('That invoice has nothing left to chase.');
      }

      const business = await Business.findById(context.businessId);
      if (!business) throw errors.notFound();

      const today = requestToday(request);
      const daysUntilDue = document.dueDate ? daysBetween(today, document.dueDate) : 0;
      const stage = stageFor(daysUntilDue);

      const related = await scoped(Document, context).find(
        { docType: 'invoice', ...historyFilter(document) },
        200,
      );
      const history = paymentHistoryFor(related);

      const facts: ReminderFacts = {
        clientName: document.clientSnapshot?.name ?? null,
        businessName: business.name,
        number: document.number ?? null,
        amount: totals.balance,
        currency: document.currency,
        dueDate: document.dueDate ?? null,
        daysUntilDue,
        language: business.language ?? 'en',
        history,
      };

      const fallback = buildReminderMessage({
        clientName: facts.clientName,
        businessName: facts.businessName,
        number: facts.number,
        amount: facts.amount,
        currency: facts.currency,
        dueDate: facts.dueDate,
        daysUntilDue: facts.daysUntilDue,
        language: facts.language,
      });
      const template = { subject: fallback.subject, text: fallback.body };

      const models = reminderModels(config);
      if (models.length === 0) {
        return { ...template, stage, source: 'template' as const, history };
      }

      const { used, refund } = await takeAiUse(request, config, context.businessId, context.userId);

      try {
        const message = await writeReminder({ models, facts, stage });
        return {
          ...message,
          stage,
          source: 'ai' as const,
          history,
          remaining: Math.max(0, config.aiDailyLimit - used),
        };
      } catch {
        // A failed call did not use the assistant, so it must not cost a request.
        await refund();
        return {
          ...template,
          stage,
          source: 'template' as const,
          history,
          remaining: Math.min(config.aiDailyLimit, Math.max(0, config.aiDailyLimit - used + 1)),
        };
      }
    },
  );
};
