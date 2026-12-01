import { useMutation } from '@tanstack/react-query';
import { apiRequest } from './client';

/**
 * The AI reminder writer: one invoice in, an editable message out. The server
 * decides the stage from the due date and never stores or sends anything.
 */
export type ReminderStage = 'nudge' | 'follow_up' | 'final';

export interface ReminderHistory {
  paidInvoices: number;
  onTime: number;
  averageDaysLate: number;
}

export interface AiReminderResult {
  subject: string;
  text: string;
  stage: ReminderStage;
  /** `template` means the provider was unavailable and the standard wording was used. */
  source: 'ai' | 'template';
  history: ReminderHistory;
  remaining?: number;
}

export function requestAiReminder(documentId: string): Promise<AiReminderResult> {
  return apiRequest<AiReminderResult>('/ai/reminder', {
    method: 'POST',
    body: { documentId },
    // A provider that is waking up can take a while; a reminder is worth waiting for.
    timeoutMs: 35_000,
  });
}

export function useAiReminder() {
  return useMutation({ mutationFn: requestAiReminder });
}
