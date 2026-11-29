import { addDays } from '@invoxa/shared';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { ReminderItem, ReminderList } from '../api/types';
import { readSecure, writeSecure } from './storage';

/**
 * Due-date reminders are local notifications: no push service, no server email
 * and no paid plan. They are best-effort, so every call is wrapped and a blocked
 * permission simply leaves the in-app card as the reminder.
 *
 * A reminder is not dropped because its planned moment has already gone: the app
 * is usually opened after 9am, or the phone was off that morning. A late one is
 * nudged shortly instead, once per invoice per day, and the day is remembered so
 * opening the app again does not repeat it.
 */

const PREFIX = 'invoxa-due-';
const LOG_KEY = 'invoxa.reminderLog';
/** A catch-up nudge waits this long, so it does not interrupt the first tap. */
const CATCH_UP_DELAY_MS = 60_000;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

function reminderInstant(dueDate: string, daysBefore: number, hour: number): Date {
  const [year, month, day] = addDays(dueDate, -daysBefore).split('-').map(Number) as [
    number,
    number,
    number,
  ];
  return new Date(year, month - 1, day, hour, 0, 0, 0);
}

/** The phone's own calendar day, e.g. 2026-11-29. */
function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function dueEntry(clientName: string | null, number: string | null, dueDate: string): string {
  const who = clientName ?? 'A client';
  const label = number ? `${number} for ${who}` : `The invoice for ${who}`;
  return `${label} is due on ${dueDate}.`;
}

function overdueEntry(clientName: string | null, number: string | null): string {
  const who = clientName ?? 'A client';
  return number
    ? `${number} for ${who} is past its due date.`
    : `The invoice for ${who} is past its due date.`;
}

type NudgeLog = Record<string, string>;

async function readLog(): Promise<NudgeLog> {
  const raw = await readSecure(LOG_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as NudgeLog) : {};
  } catch {
    return {};
  }
}

async function writeLog(log: NudgeLog): Promise<void> {
  await writeSecure(LOG_KEY, JSON.stringify(log));
}

interface Wanted {
  date: Date;
  id: string;
  title: string;
  body: string;
}

/**
 * Reconciles the phone's scheduled reminders with the current due list: keeps
 * what matches, cancels what no longer applies and schedules what is new.
 */
export async function syncDueReminders(reminders: ReminderList | undefined): Promise<void> {
  if (Platform.OS === 'web' || !reminders) return;

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const ours = scheduled.filter((item) => item.identifier.startsWith(PREFIX));
    const permissions = await Notifications.getPermissionsAsync();

    const wanted = new Map<string, Wanted>();
    const now = new Date();
    const today = localDay(now);

    if (reminders.settings.enabled && permissions.granted) {
      const log = await readLog();
      const items: { item: ReminderItem; overdue: boolean }[] = [
        ...reminders.overdue.map((item) => ({ item, overdue: true })),
        ...reminders.dueSoon.map((item) => ({ item, overdue: false })),
      ];

      for (const { item, overdue } of items) {
        const identifier = `${PREFIX}${item.id}`;
        let date = overdue
          ? // An overdue invoice is nudged today, at the reminder hour.
            reminderInstant(reminders.today, 0, reminders.settings.hour)
          : reminderInstant(item.dueDate, reminders.settings.daysBefore, reminders.settings.hour);

        if (date.getTime() <= now.getTime()) {
          // Already nudged today: leave it alone rather than nagging on every
          // app open.
          if (log[item.id] === today) continue;
          date = new Date(now.getTime() + CATCH_UP_DELAY_MS);
          log[item.id] = today;
        }

        wanted.set(identifier, {
          date,
          id: item.id,
          title: overdue
            ? 'Invoice overdue'
            : item.daysUntilDue <= 1
              ? 'Invoice due tomorrow'
              : 'Invoice due soon',
          body: overdue
            ? overdueEntry(item.clientName, item.number)
            : dueEntry(item.clientName, item.number, item.dueDate),
        });
      }

      await writeLog(log);
    }

    await Promise.all(
      ours
        .filter((item) => !wanted.has(item.identifier))
        .map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)),
    );

    for (const [identifier, entry] of wanted) {
      if (ours.some((item) => item.identifier === identifier)) continue;
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: {
          title: entry.title,
          body: entry.body,
          data: { documentId: entry.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: entry.date,
        },
      });
    }
  } catch {
    // A notification that cannot be scheduled must never break a screen.
  }
}
