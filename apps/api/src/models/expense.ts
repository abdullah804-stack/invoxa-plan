import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Money going out. Expenses live beside invoices rather than inside them, so a
 * client's invoice total can never be changed by a receipt. Amounts are gross
 * minor units; the optional tax part is kept for reclaiming, not for totals.
 */
const expenseSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    /** Stable identity carried across business backup/restore operations. */
    backupId: { type: String, trim: true },
    date: { type: String, required: true },
    category: {
      type: String,
      enum: ['software', 'travel', 'meals', 'supplies', 'equipment', 'fees', 'other'],
      required: true,
    },
    description: { type: String, required: true, trim: true },
    vendor: { type: String, trim: true },
    amount: { type: Number, required: true },
    currency: { type: String, required: true },
    taxMinor: { type: Number },
    notes: { type: String },
    /** Only a billable expense can be put on an invoice, and only once. */
    billable: { type: Boolean, default: false },
    billedDocumentId: { type: Schema.Types.ObjectId, ref: 'Document' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

expenseSchema.index({ business: 1, date: -1 });
expenseSchema.index({ business: 1, category: 1, date: -1 });
expenseSchema.index({ business: 1, billedDocumentId: 1 });
expenseSchema.index(
  { business: 1, backupId: 1 },
  { unique: true, partialFilterExpression: { backupId: { $type: 'string' } } },
);

export type ExpenseRecord = InferSchemaType<typeof expenseSchema>;
export const Expense = model('Expense', expenseSchema);
