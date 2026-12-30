import { addDays, minutesOfDay, startOfDay } from './dates.ts';

/**
 * Position of a time in the column of a day: minutes by the clock, 0 before and 1440
 * after that day. The minutes elapsed since midnight are an hour off once the clocks
 * have changed, while the hour labels and the line for now follow the clock.
 */
export function dayMinutes(time: Date, day: Date): number {
  if (time < startOfDay(day)) return 0;
  return time >= addDays(startOfDay(day), 1) ? 1440 : minutesOfDay(time);
}
