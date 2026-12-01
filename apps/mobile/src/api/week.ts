import { useQuery } from '@tanstack/react-query';
import { useSession } from '../auth/SessionProvider';
import { apiRequest } from './client';

/**
 * The week at a glance: what came in, what was billed, and what is late, in the
 * business's own currency. Every figure is computed on the server; the phone
 * only formats it.
 */
export interface WeekDigest {
  today: string;
  from: string;
  currency: string;
  received: number;
  billed: number;
  outstanding: number;
  overdue: { count: number; amount: number; oldestDaysLate: number };
  topLate: { clientName: string | null; amount: number; daysLate: number } | null;
  drafts: number;
}

export function useWeekDigest() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['week', activeBusinessId],
    queryFn: () => apiRequest<WeekDigest>('/reports/week'),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
    staleTime: 60_000,
  });
}
