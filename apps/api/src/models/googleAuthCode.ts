import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Short-lived, one-use exchange codes keep the long-lived session JWT out of
 * browser history, referrer headers, analytics and deep-link logs.
 */
const googleAuthCodeSchema = new Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

googleAuthCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type GoogleAuthCodeRecord = InferSchemaType<typeof googleAuthCodeSchema>;
export const GoogleAuthCode = model('GoogleAuthCode', googleAuthCodeSchema);
