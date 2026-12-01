import type { Role } from '@invoxa/shared';

/** "owner" → "Owner", for the small role note next to a name. */
export function roleLabel(role: Role | null | undefined): string {
  if (role === 'owner') return 'Owner';
  if (role === 'staff') return 'Staff';
  if (role === 'viewer') return 'Viewer';
  return '';
}

/** First letters of the first and last word: "Abdullah Studio" → "AS". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return 'A';
  if (parts.length === 1) return first.slice(0, 1).toUpperCase();
  const last = parts[parts.length - 1] ?? first;
  return `${first.slice(0, 1)}${last.slice(0, 1)}`.toUpperCase();
}

/** "Sunday, 30 November" from a YYYY-MM-DD string, or today when none is given. */
export function longDate(iso?: string | null): string {
  const date = iso ? new Date(`${iso}T00:00:00`) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}
