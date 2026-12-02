import { Types, type HydratedDocument } from 'mongoose';
import { addDays, nextRunDate } from '@invoxa/shared';
import { Document, type DocumentRecord } from '../models/document.js';
import {
  RecurringInvoice,
  RecurringRun,
  type RecurringInvoiceRecord,
} from '../models/recurringInvoice.js';
import { applyTotals, newLineItemId } from './documents.js';

export type RecurringDocument = HydratedDocument<RecurringInvoiceRecord>;

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}

function serializeDiscount(discount: RecurringInvoiceRecord['discount']) {
  if (!discount || !discount.type) return null;
  return discount.type === 'percent'
    ? { type: 'percent' as const, valueBp: discount.valueBp ?? 0 }
    : { type: 'fixed' as const, valueMinor: discount.valueMinor ?? 0 };
}

export function serializeSchedule(schedule: RecurringDocument) {
  return {
    id: String(schedule._id),
    documentId: String(schedule.sourceDocumentId),
    clientId: schedule.clientId ? String(schedule.clientId) : null,
    clientName: schedule.clientSnapshot?.name ?? null,
    currency: schedule.currency,
    items: (schedule.items ?? []).map((item) => ({
      id: item.id,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      ...(item.discountBp !== undefined ? { discountBp: item.discountBp } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
    })),
    discount: serializeDiscount(schedule.discount),
    taxRateBp: schedule.taxRateBp ?? 0,
    taxMode: schedule.taxMode ?? 'added',
    interval: schedule.interval,
    intervalCount: schedule.intervalCount ?? 1,
    startDate: schedule.startDate,
    endDate: schedule.endDate ?? null,
    nextRunAt: schedule.nextRunAt,
    dueDays: schedule.dueDays ?? 14,
    active: schedule.active ?? true,
    lastRunAt: schedule.lastRunAt ?? null,
    lastDocumentId: schedule.lastDocumentId ? String(schedule.lastDocumentId) : null,
    lastError: schedule.lastError ?? null,
    createdAt: (schedule.createdAt as Date | undefined)?.toISOString() ?? new Date().toISOString(),
  };
}

/** One draft for one occurrence, with that occurrence's date as the issue date. */
async function createDraft(
  schedule: RecurringDocument,
  scheduledFor: string,
): Promise<HydratedDocument<DocumentRecord>> {
  const clientUuid = `rec-${String(schedule._id)}-${scheduledFor}`;
  const existing = await Document.findOne({ business: schedule.business, clientUuid });
  if (existing) return existing as HydratedDocument<DocumentRecord>;

  const doc = new Document({
    business: schedule.business,
    clientUuid,
    docType: 'invoice',
    status: 'draft',
    number: null,
    ...(schedule.clientId ? { clientId: schedule.clientId } : {}),
    ...(schedule.clientSnapshot ? { clientSnapshot: schedule.clientSnapshot } : {}),
    items: (schedule.items ?? []).map((item) => ({
      id: item.id || newLineItemId(),
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      ...(item.discountBp !== undefined ? { discountBp: item.discountBp } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
    })),
    currency: schedule.currency,
    ...(schedule.discount?.type
      ? {
          discount:
            schedule.discount.type === 'percent'
              ? { type: 'percent', valueBp: schedule.discount.valueBp ?? 0 }
              : { type: 'fixed', valueMinor: schedule.discount.valueMinor ?? 0 },
        }
      : {}),
    taxRateBp: schedule.taxRateBp ?? 0,
    taxMode: schedule.taxMode ?? 'added',
    issueDate: scheduledFor,
    dueDate: addDays(scheduledFor, schedule.dueDays ?? 14),
    ...(schedule.notes ? { notes: schedule.notes } : {}),
    ...(schedule.terms ? { terms: schedule.terms } : {}),
    source: 'recurring',
    ...(schedule.createdBy ? { createdBy: schedule.createdBy } : {}),
  }) as unknown as HydratedDocument<DocumentRecord>;

  applyTotals(doc);
  try {
    await doc.save();
    return doc;
  } catch (error) {
    // A stale lease can overlap a slow worker. The unique business/clientUuid
    // index ensures both workers converge on one occurrence document.
    if (!isDuplicateKey(error)) throw error;
    const raced = await Document.findOne({ business: schedule.business, clientUuid });
    if (!raced) throw error;
    return raced as HydratedDocument<DocumentRecord>;
  }
}

/**
 * Runs every schedule that is due, at most 12 occurrences per schedule so a long
 * outage cannot flood a business. A failed draft is logged on the schedule and
 * retried next time; its idempotency row is removed first.
 */
export async function runRecurring(options: {
  businessId?: string;
  today: string;
}): Promise<{ created: number; schedules: number; documents: string[] }> {
  const filter: Record<string, unknown> = { active: true, nextRunAt: { $lte: options.today } };
  if (options.businessId) filter['business'] = new Types.ObjectId(options.businessId);

  const schedules = (await RecurringInvoice.find(filter)
    .sort({ nextRunAt: 1 })
    .limit(50)
    .exec()) as RecurringDocument[];

  let created = 0;
  const documents: string[] = [];

  for (const schedule of schedules) {
    const originalNextRunAt = schedule.nextRunAt;
    let guard = 0;
    let scheduleChanged = false;

    while (schedule.active && schedule.nextRunAt <= options.today && guard < 12) {
      guard += 1;
      const scheduledFor = schedule.nextRunAt;

      const claimedAt = new Date();
      let ownsClaim = false;
      try {
        await RecurringRun.create({
          business: schedule.business,
          schedule: schedule._id,
          scheduledFor,
          claimedAt,
        });
        ownsClaim = true;
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;

        const run = await RecurringRun.findOne({ schedule: schedule._id, scheduledFor });
        if (run?.documentId) {
          // Another worker completed the occurrence and recorded its document.
          schedule.lastRunAt = scheduledFor;
          schedule.lastDocumentId = run.documentId;
          scheduleChanged = true;
          advance(schedule, scheduledFor);
          continue;
        }

        const existing = await Document.findOne({
          business: schedule.business,
          clientUuid: `rec-${String(schedule._id)}-${scheduledFor}`,
        });
        if (existing) {
          await RecurringRun.updateOne(
            { schedule: schedule._id, scheduledFor, documentId: { $exists: false } },
            { $set: { documentId: existing._id } },
          );
          schedule.lastRunAt = scheduledFor;
          schedule.lastDocumentId = existing._id;
          schedule.lastError = undefined;
          scheduleChanged = true;
          documents.push(String(existing._id));
          advance(schedule, scheduledFor);
          continue;
        }

        // A worker may have died after creating the run marker. Reclaim only
        // abandoned leases; a currently running worker keeps its claim.
        const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
        const reclaimed = await RecurringRun.findOneAndUpdate(
          {
            schedule: schedule._id,
            scheduledFor,
            documentId: { $exists: false },
            $or: [{ claimedAt: { $exists: false } }, { claimedAt: { $lt: staleBefore } }],
          },
          { $set: { claimedAt } },
          { new: true },
        );
        if (!reclaimed) break;
        ownsClaim = true;
      }

      try {
        const doc = await createDraft(schedule, scheduledFor);
        await RecurringRun.updateOne(
          { schedule: schedule._id, scheduledFor, claimedAt },
          { $set: { documentId: doc._id } },
        );
        schedule.lastRunAt = scheduledFor;
        schedule.lastDocumentId = doc._id;
        schedule.lastError = undefined;
        scheduleChanged = true;
        documents.push(String(doc._id));
        created += 1;
      } catch (error) {
        if (ownsClaim) {
          await RecurringRun.deleteOne({
            schedule: schedule._id,
            scheduledFor,
            claimedAt,
            documentId: { $exists: false },
          });
        }
        schedule.lastError =
          error instanceof Error ? error.message.slice(0, 300) : 'Could not create the draft';
        scheduleChanged = true;
        break;
      }

      advance(schedule, scheduledFor);
    }

    if (scheduleChanged) {
      // Compare-and-set prevents a slower worker from overwriting a schedule
      // that another worker has already advanced, or a user has paused.
      const update: Record<string, unknown> = {
        $set: {
          nextRunAt: schedule.nextRunAt,
          lastRunAt: schedule.lastRunAt,
          lastDocumentId: schedule.lastDocumentId,
          ...(schedule.active === false ? { active: false } : {}),
        },
      };
      if (schedule.lastError) {
        (update['$set'] as Record<string, unknown>)['lastError'] = schedule.lastError;
      } else {
        update['$unset'] = { lastError: 1 };
      }
      await RecurringInvoice.updateOne(
        {
          _id: schedule._id,
          nextRunAt: originalNextRunAt,
          active: true,
        },
        update,
      );
    }
  }

  return { created, schedules: schedules.length, documents };
}

function advance(schedule: RecurringDocument, scheduledFor: string): void {
  const next = nextRunDate(
    scheduledFor,
    schedule.startDate,
    schedule.interval,
    schedule.intervalCount ?? 1,
  );
  schedule.nextRunAt = next;

  if (schedule.endDate && next > schedule.endDate) {
    schedule.active = false;
  }
}
