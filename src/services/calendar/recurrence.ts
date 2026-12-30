export type Repeat = '' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';

export function readRepeat(rule?: string): { repeat: Repeat; interval: number } {
  if (!rule) return { repeat: '', interval: 1 };
  const freq = rule.match(/(?:^|;)FREQ=([^;]+)/)?.[1];
  const interval = Number(rule.match(/(?:^|;)INTERVAL=([^;]+)/)?.[1] ?? 1);
  return { repeat: ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq ?? '') ? freq as Repeat : 'CUSTOM', interval };
}

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/**
 * A series that moves to another day takes its rule along: "every Wednesday" moved to
 * Thursday becomes "every Thursday". Otherwise Home Assistant drops the moved date and keeps
 * repeating on the old weekday. Rules that name several days stay as they are.
 */
export function moveRule(rule: string | undefined, from: Date, to: Date): string | undefined {
  if (!rule) return rule;
  const frequency = readRepeat(rule).repeat;
  return rule.split(';').map(part => {
    if (frequency === 'WEEKLY' && part === `BYDAY=${DAY_CODES[from.getDay()]}`) return `BYDAY=${DAY_CODES[to.getDay()]}`;
    if (frequency === 'MONTHLY' && part === `BYMONTHDAY=${from.getDate()}`) return `BYMONTHDAY=${to.getDate()}`;
    return part;
  }).join(';');
}

/** Preserve weekdays, end conditions and other clauses when only the interval changes. */
export function repeatRule(repeat: Repeat, interval: number, original?: string): string | undefined {
  if (repeat === 'CUSTOM') return original;
  if (!repeat) return undefined;
  if (!Number.isSafeInteger(interval) || interval < 1) throw new Error('Invalid recurrence interval');
  const old = readRepeat(original);
  if (original && old.repeat === repeat && old.interval === interval) return original;
  const parts = original && old.repeat === repeat ? original.split(';').filter(p => !p.startsWith('INTERVAL=')) : [`FREQ=${repeat}`];
  if (interval !== 1) parts.push(`INTERVAL=${interval}`);
  return parts.join(';');
}
