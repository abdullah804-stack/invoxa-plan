import { useCallback, useEffect, useState } from 'react';
import { readSecure, writeSecure } from '../../lib/storage';

/**
 * The monthly collection goal, kept on this phone only. It is stored per
 * business and per currency, because targets are never added across
 * currencies, and the same phone can be signed into more than one business.
 */
function goalKey(businessId: string, currency: string): string {
  return `invoxa.homeGoal.${businessId}.${currency}`;
}

export interface MonthlyGoal {
  /** The target in minor units, or null until one is set. */
  goal: number | null;
  ready: boolean;
  save: (amount: number | null) => void;
}

export function useMonthlyGoal(businessId: string | null, currency: string): MonthlyGoal {
  const [goal, setGoal] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    if (!businessId) {
      setGoal(null);
      setReady(true);
      return undefined;
    }

    void readSecure(goalKey(businessId, currency)).then((raw) => {
      if (cancelled) return;
      const parsed = raw ? Number(raw) : Number.NaN;
      setGoal(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
      setReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [businessId, currency]);

  const save = useCallback(
    (amount: number | null) => {
      setGoal(amount && amount > 0 ? amount : null);
      if (!businessId) return;
      const key = goalKey(businessId, currency);
      void (amount && amount > 0 ? writeSecure(key, String(amount)) : writeSecure(key, ''));
    },
    [businessId, currency],
  );

  return { goal, ready, save };
}
