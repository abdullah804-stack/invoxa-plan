import { useMutation } from '@tanstack/react-query';
import { apiRequest } from './client';

/** The four pieces of text the assistant can draft. */
export type WriteKind = 'estimate_scope' | 'payment_terms' | 'statement_note' | 'late_fee_note';

export interface WriteResult {
  kind: WriteKind;
  text: string;
  remaining: number;
}

export function useAiWrite() {
  return useMutation({
    mutationFn: (input: {
      kind: WriteKind;
      brief: string;
      clientName?: string;
      projectTitle?: string;
    }) =>
      apiRequest<WriteResult>('/ai/write', {
        method: 'POST',
        body: input,
        timeoutMs: 35_000,
      }),
  });
}
