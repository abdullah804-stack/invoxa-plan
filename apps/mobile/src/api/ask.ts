import { useMutation } from '@tanstack/react-query';
import { apiRequest } from './client';

/**
 * A question about the business's own invoices. The server routes it to one of
 * a fixed set of answers and calculates every figure itself; the model only
 * understands the question.
 */
export interface AskResult {
  question: string;
  intent: 'who_owes' | 'client_paid' | 'income' | 'tax' | 'overdue' | 'drafts';
  period: 'week' | 'month' | 'quarter' | 'year' | 'all';
  clientName?: string;
  currency: string;
  answer: string;
  highlights: { label: string; value: string }[];
  scope: string;
}

export function useAsk() {
  return useMutation({
    mutationFn: (question: string) =>
      apiRequest<AskResult>('/ask', {
        method: 'POST',
        body: { question },
        timeoutMs: 35_000,
      }),
  });
}
