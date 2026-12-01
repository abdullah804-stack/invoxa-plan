import type { FastifyPluginAsync } from 'fastify';
import { addDays } from '@invoxa/shared';
import type { ApiConfig } from '../config.js';
import { authenticate } from '../auth/authenticate.js';
import { Business } from '../models/business.js';
import { Document } from '../models/document.js';
import { shownStatusFor, requestToday, totalsFor } from '../services/documents.js';
import { paymentHistoryFor } from '../services/reminderWriter.js';
import { scoped } from '../scoped.js';
import { requireAction, resolveTenant } from '../tenant.js';

interface ReminderRouteOptions {
  config: ApiConfig;
}

function daysBetween(from: string, to: string): number {
  const start = Date.UTC(
    Number(from.slice(0, 4)),
    Number(from.slice(5, 7)) - 1,
    Number(from.slice(8, 10)),
  );
  const end = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  return Math.round((end - start) / 86_400_000);
}

/**
 * What needs a nudge today: sent invoices that are overdue or due inside the
 * business's warning window. The phone turns this into local notifications and
 * the Home card; nothing is emailed, because email would need a paid service.
 */
export const reminderRoutes: FastifyPluginAsync<ReminderRouteOptions> = async (app, { config }) => {
  const authenticateRequest = authenticate(config);

  app.get('/reminders', { preHandler: authenticateRequest }, async (request) => {
    const context = await resolveTenant(request);
    requireAction(context, 'documents:read');

    const business = await Business.findById(context.businessId);
    const settings = {
      enabled: business?.reminders?.enabled ?? true,
      hour: business?.reminders?.hour ?? 9,
      daysBefore: business?.reminders?.daysBefore ?? 2,
    };
    const today = requestToday(request);
    const horizon = addDays(today, settings.daysBefore);

    const documents = await scoped(Document, context).find(
      { docType: 'invoice', status: 'sent' },
      500,
    );

    const keyOf = (doc: { clientId?: unknown; clientSnapshot?: { name?: string } | null }) =>
      doc.clientId
        ? `id:${String(doc.clientId)}`
        : doc.clientSnapshot?.name
          ? `name:${doc.clientSnapshot.name}`
          : null;

    const overdue: Record<string, unknown>[] = [];
    const dueSoon: Record<string, unknown>[] = [];
    // Items waiting for their client's history, collected while the unpaid list
    // is built so the paid query can be narrowed to exactly those clients.
    const pending: {
      item: Record<string, unknown>;
      key: string | null;
      daysLate: number;
      balance: number;
    }[] = [];

    for (const doc of documents) {
      const totals = doc.totals ?? totalsFor(doc);
      if (totals.balance <= 0 || !doc.dueDate) continue;

      const shownStatus = shownStatusFor(doc, today);
      // Part-paid invoices are exactly the ones worth chasing, so they are not
      // skipped: a partial invoice keeps "part paid" as its shown status even
      // when it is late, so lateness is read from the due date here.
      if (shownStatus !== 'overdue' && shownStatus !== 'sent' && shownStatus !== 'partial')
        continue;
      const late = doc.dueDate < today;
      const inWindow = doc.dueDate <= horizon;
      if (!late && !inWindow) continue;

      const daysUntilDue = daysBetween(today, doc.dueDate);
      const item = {
        id: String(doc._id),
        number: doc.number ?? null,
        clientName: doc.clientSnapshot?.name ?? null,
        dueDate: doc.dueDate,
        currency: doc.currency,
        balance: totals.balance,
        total: totals.total,
        daysUntilDue,
      };

      if (shownStatus === 'overdue' || late) {
        overdue.push(item);
      } else {
        dueSoon.push(item);
      }
      pending.push({
        item,
        key: keyOf(doc),
        daysLate: Math.max(0, -daysUntilDue),
        balance: totals.balance,
      });
    }

    const clientIds = [
      ...new Set(
        pending
          .map((entry) => entry.key)
          .filter((key): key is string => Boolean(key?.startsWith('id:')))
          .map((key) => key.slice(3)),
      ),
    ];
    const clientNames = [
      ...new Set(
        pending
          .map((entry) => entry.key)
          .filter((key): key is string => Boolean(key?.startsWith('name:')))
          .map((key) => key.slice(5)),
      ),
    ];

    // Only these clients' paid invoices, never the whole collection.
    const paid =
      clientIds.length + clientNames.length > 0
        ? await scoped(Document, context).find(
            {
              docType: 'invoice',
              status: 'paid',
              $or: [
                ...(clientIds.length > 0 ? [{ clientId: { $in: clientIds } }] : []),
                ...(clientNames.length > 0
                  ? [{ 'clientSnapshot.name': { $in: clientNames } }]
                  : []),
              ],
            },
            400,
          )
        : [];

    const paidByClient = new Map<string, typeof paid>();
    for (const doc of paid) {
      const key = keyOf(doc);
      if (!key) continue;
      const group = paidByClient.get(key) ?? [];
      group.push(doc);
      paidByClient.set(key, group);
    }

    for (const entry of pending) {
      const history = entry.key ? paidByClient.get(entry.key) : undefined;
      const stats = history ? paymentHistoryFor(history) : undefined;
      entry.item['lateRisk'] =
        !stats || stats.paidInvoices < 2
          ? 'unknown'
          : stats.averageDaysLate >= 7
            ? 'likely_late'
            : stats.averageDaysLate <= 2
              ? 'usually_on_time'
              : 'sometimes_late';
      // Money first, then how late it is: a large invoice a week late is worth
      // more attention than a small one a month late.
      entry.item['priority'] = Math.round(entry.balance * (1 + Math.min(entry.daysLate, 60) / 10));
    }

    const byDueDate = (a: Record<string, unknown>, b: Record<string, unknown>) =>
      String(a['dueDate']).localeCompare(String(b['dueDate']));

    overdue.sort(byDueDate);
    dueSoon.sort(byDueDate);

    return {
      settings,
      today,
      counts: { overdue: overdue.length, dueSoon: dueSoon.length },
      overdue: overdue.slice(0, 20),
      dueSoon: dueSoon.slice(0, 20),
    };
  });
};
