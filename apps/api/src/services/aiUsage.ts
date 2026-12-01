import type { FastifyRequest } from 'fastify';
import { Types } from 'mongoose';
import type { ApiConfig } from '../config.js';
import { AppError } from '../errors.js';
import { AiDailyUsage } from '../models/aiDailyUsage.js';
import { AiUsage } from '../models/aiUsage.js';
import { requestToday } from './documents.js';

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * The one shared AI allowance: a per-person daily cap across every business.
 * The counter update is conditional and atomic, so simultaneous requests from
 * different businesses cannot both spend the final available request.
 *
 * On first use after this upgrade, carry forward today's legacy per-business
 * counters so a deployment does not reset an account's allowance mid-day.
 */
export async function takeAiUse(
  request: FastifyRequest,
  config: ApiConfig,
  _businessId: string,
  userId: string,
): Promise<{ used: number; refund: () => Promise<void> }> {
  const user = new Types.ObjectId(userId);
  const day = requestToday(request);

  let daily = await AiDailyUsage.findOne({ user, day });
  if (!daily) {
    const legacy = await AiUsage.aggregate<{ count: number }>([
      { $match: { user, day } },
      { $group: { _id: null, count: { $sum: '$count' } } },
    ]);
    try {
      daily = await AiDailyUsage.create({
        user,
        day,
        count: legacy[0]?.count ?? 0,
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      daily = await AiDailyUsage.findOne({ user, day });
    }
  }

  if (!daily) {
    throw new AppError(
      'AI_FAILED',
      'The assistant usage counter could not be read.',
    );
  }

  const usage = await AiDailyUsage.findOneAndUpdate(
    { _id: daily._id, count: { $lt: config.aiDailyLimit } },
    { $inc: { count: 1 } },
    { new: true },
  );

  if (!usage) {
    throw new AppError(
      'AI_QUOTA',
      `You have used all ${config.aiDailyLimit} AI requests for today. Try again tomorrow.`,
    );
  }

  return {
    used: usage.count,
    refund: async () => {
      await AiDailyUsage.updateOne(
        { _id: usage._id, count: { $gt: 0 } },
        { $inc: { count: -1 } },
      );
    },
  };
}
