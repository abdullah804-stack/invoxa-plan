import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useOfflineDrafts, useReminders, useSyncOfflineDrafts } from '../api/hooks';
import { useSession } from '../auth/SessionProvider';
import { syncDueReminders } from '../lib/reminders';

/**
 * Keeps the phone in step without anyone opening a particular tab.
 *
 * Reminders are reconciled whenever the due list changes and every time the app
 * comes back to the front, because a local notification can only be scheduled
 * while the app is running. Drafts saved without a signal are sent as soon as
 * the app is in use, instead of waiting for someone to visit Invoices.
 */
export function AppSync(): null {
  const { status, activeBusinessId } = useSession();
  const reminders = useReminders();
  const offline = useOfflineDrafts();
  const sync = useSyncOfflineDrafts();
  const { mutate } = sync;

  // Read at the moment the app wakes, not when the listener was attached.
  const remindersNow = useRef(reminders.data);
  remindersNow.current = reminders.data;
  const queueNow = useRef(offline.data);
  queueNow.current = offline.data;

  const catchUp = useCallback(() => {
    void syncDueReminders(remindersNow.current);
    const waiting = (queueNow.current ?? []).filter((item) => !item.conflict && !item.failure);
    if (waiting.length > 0) mutate(undefined, { onError: () => undefined });
  }, [mutate]);

  // The due list arriving: first load, a new invoice, or a changed setting.
  useEffect(() => {
    if (status !== 'signedIn') return;
    void syncDueReminders(reminders.data);
  }, [status, activeBusinessId, reminders.data]);

  // A draft saved on this phone while it had no signal.
  useEffect(() => {
    if (status !== 'signedIn') return;
    const waiting = (offline.data ?? []).filter((item) => !item.conflict && !item.failure).length;
    if (waiting === 0) return;
    mutate(undefined, { onError: () => undefined });
  }, [status, activeBusinessId, offline.data, mutate]);

  // Coming back to the app: the phone may have been asleep for days.
  useEffect(() => {
    if (status !== 'signedIn') return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') catchUp();
    });
    return () => subscription.remove();
  }, [status, catchUp]);

  return null;
}
