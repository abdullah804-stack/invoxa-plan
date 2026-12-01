import type { FastifyPluginAsync } from 'fastify';
import { Types } from 'mongoose';
import { z } from 'zod';
import type { ApiConfig } from '../config.js';
import { authenticate } from '../auth/authenticate.js';
import { errors } from '../errors.js';
import { Business } from '../models/business.js';
import { Document, type DocumentRecord } from '../models/document.js';
import { scoped } from '../scoped.js';
import { requireAction, resolveTenant } from '../tenant.js';
import { parseOrThrow } from '../validation.js';

interface PriceMemoryRouteOptions {
  config: ApiConfig;
}

const querySchema = z.object({ clientId: z.string().trim().min(1).max(64) });

/** The middle price, so one unusually cheap or expensive invoice cannot move it. */
function typicalPrice(prices: number[]): number {
  const sorted = [...prices].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] as number)
    : Math.round(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2);
}

/**
 * What this client usually pays for each line, remembered from their recent
 * invoices. The phone opens a draft with these lines so a repeat invoice is a
 * confirmation, not a typing exercise. Nothing is written here.
 */
export const priceMemoryRoutes: FastifyPluginAsync<PriceMemoryRouteOptions> = async (
  app,
  { config },
) => {
  const authenticateRequest = authenticate(config);

  app.get('/price-memory', { preHandler: authenticateRequest }, async (request) => {
    const context = await resolveTenant(request);
    requireAction(context, 'documents:read');

    const { clientId } = parseOrThrow(querySchema, request.query ?? {});
    if (!Types.ObjectId.isValid(clientId)) throw errors.notFound();

    const documents = (await scoped(Document, context).findSorted(
      {
        docType: 'invoice',
        status: { $in: ['sent', 'paid'] },
        clientId: new Types.ObjectId(clientId),
      },
      { createdAt: -1 },
      20,
    )) as DocumentRecord[];

    const business = await Business.findById(context.businessId);
    const currency = documents[0]?.currency ?? business?.defaultCurrency ?? 'USD';
    const clientName = documents[0]?.clientSnapshot?.name ?? null;

    const lines = new Map<
      string,
      {
        description: string;
        prices: number[];
        quantity: number;
        unit?: string;
        times: number;
      }
    >();

    for (const document of documents) {
      for (const item of document.items ?? []) {
        const key = item.description.trim().toLowerCase();
        if (!key) continue;
        const entry = lines.get(key) ?? {
          description: item.description.trim(),
          prices: [],
          quantity: item.quantity,
          ...(item.unit ? { unit: item.unit } : {}),
          times: 0,
        };
        // Newest first: the first price is the last one charged.
        entry.prices.push(item.unitPrice);
        entry.times += 1;
        lines.set(key, entry);
      }
    }

    const remembered = [...lines.values()]
      .sort((a, b) => b.times - a.times || a.description.localeCompare(b.description))
      .slice(0, 15)
      .map((line) => ({
        description: line.description,
        usualPrice: typicalPrice(line.prices.slice(0, 5)),
        lastPrice: line.prices[0] ?? 0,
        quantity: line.quantity,
        ...(line.unit ? { unit: line.unit } : {}),
        times: line.times,
      }));

    return {
      clientId,
      clientName,
      currency,
      invoiceCount: documents.length,
      lines: remembered,
    };
  });
};
