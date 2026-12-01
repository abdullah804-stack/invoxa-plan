import { useQuery } from '@tanstack/react-query';
import { useSession } from '../auth/SessionProvider';
import { apiRequest } from './client';

/** What a client usually pays for each line, from their recent invoices. */
export interface PriceMemoryLine {
  description: string;
  /** The middle of the last few prices, so one odd invoice does not set it. */
  usualPrice: number;
  lastPrice: number;
  quantity: number;
  unit?: string;
  times: number;
}

export interface PriceMemory {
  clientId: string;
  clientName: string | null;
  currency: string;
  invoiceCount: number;
  lines: PriceMemoryLine[];
}

export function usePriceMemory(clientId: string | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['price-memory', activeBusinessId, clientId ?? ''],
    queryFn: () =>
      apiRequest<PriceMemory>('/price-memory', { query: { clientId: clientId as string } }),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(clientId),
    staleTime: 60_000,
  });
}
