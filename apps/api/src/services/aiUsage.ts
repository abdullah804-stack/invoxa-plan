import type { FastifyRequest } from 'fastify';
import { Types } from 'mongoose';
import type { ApiConfig } from '../config.js';
import { AppError } from '../errors.js';
import { AiUsage } from '../models/aiUsage.js';
import { requestToday } from './documents.js';

/**
 * The one shared AI allowance: a per-person daily cap counted across every
 * business they belong to. A caller refunds when the provider failed, because a
 * failed call did not use the assistant.
 */
export async function takeAiUse(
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
