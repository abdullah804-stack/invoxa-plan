import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { Types } from 'mongoose';
import { dueDateIsValid, syncInvoicesRequestSchema, type DocumentInput } from '@invoxa/shared';
import type { ApiConfig } from '../config.js';
import { authenticate } from '../auth/authenticate.js';
import { Client } from '../models/client.js';
import { Document } from '../models/document.js';
import { Expense } from '../models/expense.js';
import { Project, TimeEntry } from '../models/project.js';
import { scoped } from '../scoped.js';
import {
  applyTotals,
  buildClientSnapshot,
  newLineItemId,
  requestToday,
  serializeDocument,
  type DocumentDocument,
} from '../services/documents.js';
import { logActivity } from '../services/activity.js';
import { requireAction, resolveTenant, type TenantContext } from '../tenant.js';
import { parseOrThrow } from '../validation.js';

interface SyncRouteOptions {
  config: ApiConfig;
}

type SyncResult =
  | {
      status: 'created' | 'updated';
      clientUuid: string;
      document: ReturnType<typeof serializeDocument>;
    }
  | {
      status: 'conflict' | 'failed';
      clientUuid: string;
      message: string;
      document?: ReturnType<typeof serializeDocument>;
    };

/** The device sent the server copy it started from; a newer server wins. */
function hasConflict(existing: DocumentDocument, base: string | null | undefined): boolean {
  if (!base) return false;
  const serverUpdatedAt = existing.updatedAt?.toISOString();
  return Boolean(serverUpdatedAt && serverUpdatedAt !== base);
}

/**
 * Sync saves the same draft an online save would, so it checks the same things:
 * the dates, the project its lines bill and the expenses they carry. A problem
 * is reported for that one item, never for the whole queue.
 */
async function validateSyncedDraft(
  context: TenantContext,
  input: DocumentInput,
  clientId: string | null,
  documentId: string | null,
): Promise<{ expenseIds: Types.ObjectId[]; timeEntryIds: Types.ObjectId[] }> {
  if (input.issueDate && input.dueDate && !dueDateIsValid(input.issueDate, input.dueDate)) {
    throw new Error('Due date cannot be before the issue date');
  }
  if (input.issueDate && input.validUntil && input.validUntil < input.issueDate) {
    throw new Error('Valid-until date cannot be before the issue date');
  }

  if (input.projectId) {
    if (!Types.ObjectId.isValid(input.projectId)) {
      throw new Error('That project could not be found');
    }
    const project = await scoped(Project, context).findById(input.projectId);
    if (!project) {
      throw new Error('That project could not be found');
    }
    if (project.currency !== input.currency) {
      throw new Error(`This project bills in ${project.currency}`);
    }
    if (project.clientId && clientId && String(project.clientId) !== clientId) {
      throw new Error('This project belongs to another client');
    }
  }

  const expenseIds = [...new Set(input.items.flatMap((item) => item.expenseIds ?? []))];
  const timeEntryIds = [...new Set(input.items.flatMap((item) => item.timeEntryIds ?? []))];

  if (expenseIds.some((id) => !Types.ObjectId.isValid(id))) {
    throw new Error('One of the billed expenses could not be found');
  }
  const expenses: Array<{
    _id: Types.ObjectId;
    billable?: boolean;
    currency: string;
    billedDocumentId?: Types.ObjectId | null;
  }> = expenseIds.length
    ? ((await scoped(Expense, context).find(
        { _id: { $in: expenseIds } },
        expenseIds.length,
      )) as unknown as Array<{
        _id: Types.ObjectId;
        billable?: boolean;
        currency: string;
        billedDocumentId?: Types.ObjectId | null;
      }>)
    : [];
  if (expenses.length !== expenseIds.length) {
    throw new Error('One of the billed expenses could not be found');
  }
  for (const expense of expenses) {
    if (!expense.billable) throw new Error('Only billable expenses can go on an invoice');
    if (expense.currency !== input.currency) {
      throw new Error(`That expense is in ${expense.currency}`);
    }
    if (expense.billedDocumentId && String(expense.billedDocumentId) !== String(documentId ?? '')) {
      throw new Error('That expense is already on another invoice');
    }
  }

  if (timeEntryIds.length > 0) {
    if (!input.projectId || !Types.ObjectId.isValid(input.projectId)) {
      throw new Error('Tracked time must belong to the invoice project');
    }
    if (timeEntryIds.some((id) => !Types.ObjectId.isValid(id))) {
      throw new Error('One of the tracked time entries could not be found');
    }
    const entries = (await scoped(TimeEntry, context).find(
      { _id: { $in: timeEntryIds } },
      timeEntryIds.length,
    )) as unknown as Array<{
      _id: Types.ObjectId;
      projectId: Types.ObjectId;
      billable?: boolean;
      currency: string;
      billedDocumentId?: Types.ObjectId | null;
    }>;
    if (entries.length !== timeEntryIds.length) {
      throw new Error('One of the tracked time entries could not be found');
    }
    for (const entry of entries) {
      if (!entry.billable) throw new Error('Only billable time can go on an invoice');
      if (String(entry.projectId) !== input.projectId) {
        throw new Error('Tracked time belongs to another project');
      }
      if (entry.currency !== input.currency) {
        throw new Error(`Tracked time is in ${entry.currency}`);
      }
      if (entry.billedDocumentId && String(entry.billedDocumentId) !== String(documentId ?? '')) {
        throw new Error('That time entry is already on another invoice');
      }
    }
  }

  return {
    expenseIds: expenses.map((expense) => expense._id),
    timeEntryIds: timeEntryIds.map((id) => new Types.ObjectId(id)),
  };
}

/** Atomically claims both billing resource types for an offline-synced draft. */
async function markBillingLinks(
  doc: DocumentDocument,
  expenseIds: Types.ObjectId[],
  timeEntryIds: Types.ObjectId[],
): Promise<void> {
  try {
    if (expenseIds.length) {
      const result = await Expense.updateMany(
        {
          business: doc.business,
          _id: { $in: expenseIds },
          $or: [{ billedDocumentId: { $exists: false } }, { billedDocumentId: doc._id }],
        },
        { $set: { billedDocumentId: doc._id } },
      );
      if (result.matchedCount !== expenseIds.length) {
        throw new Error('An expense was attached to another invoice.');
      }
    }

    if (timeEntryIds.length) {
      const result = await TimeEntry.updateMany(
        {
          business: doc.business,
          _id: { $in: timeEntryIds },
          billable: true,
          $or: [{ billedDocumentId: { $exists: false } }, { billedDocumentId: doc._id }],
        },
        { $set: { billedDocumentId: doc._id } },
      );
      if (result.matchedCount !== timeEntryIds.length) {
        throw new Error('A time entry was billed by another invoice.');
      }
    }
  } catch (error) {
    // Roll back only the IDs involved in this sync. Existing links elsewhere on
    // this draft must remain intact.
    if (expenseIds.length) {
      await Expense.updateMany(
        { business: doc.business, _id: { $in: expenseIds }, billedDocumentId: doc._id },
        { $unset: { billedDocumentId: 1 } },
      );
    }
    if (timeEntryIds.length) {
      await TimeEntry.updateMany(
        { business: doc.business, _id: { $in: timeEntryIds }, billedDocumentId: doc._id },
        { $unset: { billedDocumentId: 1 } },
      );
    }
    const expenseSet = new Set(expenseIds.map(String));
    const timeSet = new Set(timeEntryIds.map(String));
    doc.items = (doc.items ?? []).map((item) => ({
      ...(item.toObject?.() ?? item),
      expenseIds: (item.expenseIds ?? []).filter((id) => !expenseSet.has(id)),
      timeEntryIds: (item.timeEntryIds ?? []).filter((id) => !timeSet.has(id)),
    })) as typeof doc.items;
    applyTotals(doc);
    await doc.save();
    throw new Error(
      error instanceof Error ? error.message : 'A billing item could not be attached.',
    );
  }

  await Promise.all([
    Expense.updateMany(
      {
        business: doc.business,
        billedDocumentId: doc._id,
        ...(expenseIds.length ? { _id: { $nin: expenseIds } } : {}),
      },
      { $unset: { billedDocumentId: 1 } },
    ),
    TimeEntry.updateMany(
      {
        business: doc.business,
        billedDocumentId: doc._id,
        ...(timeEntryIds.length ? { _id: { $nin: timeEntryIds } } : {}),
      },
      { $unset: { billedDocumentId: 1 } },
    ),
  ]);
}

function draftFields(input: DocumentInput) {
  return {
    items: input.items.map((item) => ({
      id: item.id ?? newLineItemId(),
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      ...(item.discountBp !== undefined ? { discountBp: item.discountBp } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
      ...(item.timeEntryIds && item.timeEntryIds.length > 0
        ? { timeEntryIds: item.timeEntryIds }
        : {}),
      ...(item.expenseIds && item.expenseIds.length > 0 ? { expenseIds: item.expenseIds } : {}),
    })),
    discount:
      input.discount === null || input.discount === undefined
        ? undefined
        : input.discount.type === 'percent'
          ? { type: 'percent', valueBp: input.discount.valueBp }
          : { type: 'fixed', valueMinor: input.discount.valueMinor },
    taxRateBp: input.taxRateBp,
    taxMode: input.taxMode,
    ...(input.issueDate ? { issueDate: input.issueDate } : {}),
    ...(input.dueDate ? { dueDate: input.dueDate } : {}),
    ...(input.validUntil ? { validUntil: input.validUntil } : {}),
    ...(input.reference ? { reference: input.reference } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    ...(input.terms ? { terms: input.terms } : {}),
    ...(input.projectId && Types.ObjectId.isValid(input.projectId)
      ? { projectId: new Types.ObjectId(input.projectId) }
      : {}),
  };
}

/**
 * Offline draft sync (plan week 10).
 *
 * The phone keeps drafts it wrote without a signal and sends them here when it is
 * back. `clientUuid` makes a retry a no-op and `baseUpdatedAt` turns a server
 * change into a conflict instead of a silent overwrite. One bad item never
 * rejects the others: every item gets its own result.
 *
 * A conflict is answered, not dropped: `resolution: 'keep-mine'` is the user
 * saying "keep the phone copy". It writes over the server draft, or — when the
 * document was already issued and must never change — carries the phone copy into
 * a new draft with a fresh clientUuid.
 */
export const syncRoutes: FastifyPluginAsync<SyncRouteOptions> = async (app, { config }) => {
  const authenticateRequest = authenticate(config);

  app.post('/sync/invoices', { preHandler: authenticateRequest }, async (request) => {
    const context = await resolveTenant(request);
    requireAction(context, 'drafts:create');

    const body = parseOrThrow(syncInvoicesRequestSchema, request.body ?? {});
    const documents = scoped(Document, context);
    const today = requestToday(request);
    const results: SyncResult[] = [];

    for (const item of body.invoices) {
      const input = item.document;
      const keepMine = item.resolution === 'keep-mine';
      try {
        const existing = await documents.findOne({ clientUuid: input.clientUuid });

        if (existing && existing.docType !== input.docType) {
          results.push({
            status: 'failed',
            clientUuid: input.clientUuid,
            message: 'A draft with that device ID already exists as another type',
          });
          continue;
        }

        // An issued document is history. The phone copy is kept as a new draft
        // instead, so nothing is thrown away and nothing is rewritten.
        if (existing && existing.status !== 'draft' && !keepMine) {
          results.push({
            status: 'conflict',
            clientUuid: input.clientUuid,
            message:
              'This draft was already issued on another device. Keep the phone copy to save it as a new draft.',
            document: serializeDocument(existing, today),
          });
          continue;
        }

        if (existing && existing.status === 'draft' && !keepMine) {
          if (hasConflict(existing, item.baseUpdatedAt)) {
            results.push({
              status: 'conflict',
              clientUuid: input.clientUuid,
              message: 'This draft changed on another device since you opened it here.',
              document: serializeDocument(existing, today),
            });
            continue;
          }
        }

        const client = input.clientId
          ? Types.ObjectId.isValid(input.clientId)
            ? await scoped(Client, context).findById(input.clientId)
            : null
          : null;
        if (input.clientId && !client) {
          results.push({
            status: 'failed',
            clientUuid: input.clientUuid,
            message: 'That client could not be found',
          });
          continue;
        }

        const billingIds = await validateSyncedDraft(
          context,
          input,
          client ? String(client._id) : null,
          existing ? String(existing._id) : null,
        );

        const fields = draftFields(input);

        if (existing && existing.status === 'draft') {
          existing.items = fields.items as typeof existing.items;
          existing.currency = input.currency;
          existing.discount = fields.discount as typeof existing.discount;
          existing.taxRateBp = fields.taxRateBp;
          existing.taxMode = fields.taxMode;
          existing.issueDate = fields.issueDate;
          existing.dueDate = fields.dueDate;
          existing.validUntil = fields.validUntil;
          existing.reference = fields.reference;
          existing.notes = fields.notes;
          existing.terms = fields.terms;
          existing.projectId = fields.projectId as typeof existing.projectId;

          if (client) {
            existing.clientId = client._id;
            existing.clientSnapshot = buildClientSnapshot(client) as typeof existing.clientSnapshot;
          } else if (input.clientSnapshot) {
            existing.clientSnapshot = input.clientSnapshot as typeof existing.clientSnapshot;
          }

          applyTotals(existing);
          await existing.save();
          await markBillingLinks(existing, billingIds.expenseIds, billingIds.timeEntryIds);
          results.push({
            status: 'updated',
            clientUuid: input.clientUuid,
            document: serializeDocument(existing, today),
          });
          continue;
        }

        const created = await documents.create({
          clientUuid: existing ? randomUUID() : input.clientUuid,
          docType: input.docType,
          status: 'draft',
          number: null,
          currency: input.currency,
          ...(client ? { clientId: client._id } : {}),
          ...(client
            ? { clientSnapshot: buildClientSnapshot(client) }
            : input.clientSnapshot
              ? { clientSnapshot: input.clientSnapshot }
              : {}),
          ...fields,
          source: input.source,
          createdBy: new Types.ObjectId(context.userId),
        });

        applyTotals(created);
        await created.save();
        await markBillingLinks(created, billingIds.expenseIds, billingIds.timeEntryIds);
        results.push({
          status: 'created',
          clientUuid: input.clientUuid,
          document: serializeDocument(created, today),
        });
      } catch (error) {
        results.push({
          status: 'failed',
          clientUuid: input.clientUuid,
          message: error instanceof Error ? error.message : 'This draft could not be synced',
        });
      }
    }

    const created = results.filter((result) => result.status === 'created').length;
    if (created > 0) {
      await logActivity(context, {
        type: 'document.created',
        summary: `Synced ${created} offline ${created === 1 ? 'draft' : 'drafts'}`,
      });
    }

    return { results };
  });
};
