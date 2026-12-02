import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * One atomic daily allowance per account, independent of the active business.
 * This is separate from the legacy per-business usage collection so existing
 * counters can be carried forward without a risky in-place index migration.
 */
const aiDailyUsageSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: String, required: true },
    count: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

aiDailyUsageSchema.index({ user: 1, day: 1 }, { unique: true });
aiDailyUsageSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export type AiDailyUsageRecord = InferSchemaType<typeof aiDailyUsageSchema>;
export const AiDailyUsage = model('AiDailyUsage', aiDailyUsageSchema);
