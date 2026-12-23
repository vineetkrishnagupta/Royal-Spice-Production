export const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Parses an "HH:MM" 24-hour clock string into minutes from 00:00 (0..1439).
 */
export function parseTimeHHMM(value: string | null | undefined, fallbackMinutes = 240): number {
  if (!value || !TIME_HHMM_RE.test(value.trim())) return fallbackMinutes;
  const [hStr, mStr] = value.trim().split(':');
  return Number(hStr) * 60 + Number(mStr);
}

/**
 * Formats minutes (0..1439, wrapping modulo 1440) back to "HH:MM".
 */
export function formatMinutesHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats 24-hour "HH:MM" into human-readable 12-hour label (e.g. "06:00 PM").
 */
export function formatTime12h(hhmm: string | null | undefined): string {
  const mins = parseTimeHHMM(hhmm, 0);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Returns true when closingTime falls past midnight (e.g., 18:00 open -> 03:00 close).
 */
export function isOvernightSchedule(openingTime: string, closingTime: string): boolean {
  return parseTimeHHMM(closingTime, 1410) < parseTimeHHMM(openingTime, 540);
}

/**
 * Returns true if minuteOfDay sits strictly inside an active service window.
 * Supports same-day (09:00 -> 23:30) and overnight (18:00 -> 03:00) schedules.
 */
export function isMinuteInsideServiceWindow(
  minuteOfDay: number,
  openingTime: string,
  closingTime: string
): boolean {
  const open = parseTimeHHMM(openingTime, 540);
  const close = parseTimeHHMM(closingTime, 1410);
  if (open === close) return false;
  if (close > open) {
    return minuteOfDay > open && minuteOfDay < close;
  }
  return minuteOfDay > open || minuteOfDay < close;
}

/**
 * Convenience wrapper checking whether a HH:MM cutoff falls inside open operating hours.
 */
export function isCutoffInsideServiceWindow(
  dayResetTime: string,
  openingTime: string,
  closingTime: string
): boolean {
  return isMinuteInsideServiceWindow(parseTimeHHMM(dayResetTime, 240), openingTime, closingTime);
}

/**
 * Suggests a safe daily counter reset time outside operating hours (typically 1h after closing).
 */
export function suggestDayResetTime(openingTime: string, closingTime: string): string {
  const open = parseTimeHHMM(openingTime, 540);
  const close = parseTimeHHMM(closingTime, 1410);
  if (open === close) return '04:00';

  const gapMinutes = close < open ? open - close : 1440 - close + open;
  if (gapMinutes <= 0) return '04:00';
  const offset = Math.min(60, Math.floor(gapMinutes / 2));
  return formatMinutesHHMM(close + offset);
}

/**
 * Resolves the active business date ("YYYY-MM-DD") in the given IANA timezone (default Asia/Kolkata).
 * If current local time is earlier than `dayResetTime` (e.g., 02:30 AM with a 04:00 AM reset for
 * a restaurant open 6:00 PM - 3:00 AM), the order/KOT stays on the previous calendar day's
 * business date so daily counters do not falsely reset at midnight.
 */
export function computeBusinessDate(
  now: Date = new Date(),
  dayResetTime = '04:00',
  timeZone = 'Asia/Kolkata'
): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone || 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);

  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type === 'year' || p.type === 'month' || p.type === 'day' || p.type === 'hour' || p.type === 'minute') {
      map[p.type] = Number(p.value);
    }
  }

  const year = map.year || now.getUTCFullYear();
  const month = map.month || now.getUTCMonth() + 1;
  const day = map.day || now.getUTCDate();
  const hour = (map.hour || 0) === 24 ? 0 : map.hour || 0;
  const minute = map.minute || 0;

  const currentMinutes = hour * 60 + minute;
  const cutoffMinutes = parseTimeHHMM(dayResetTime, 240);

  const businessDateMs =
    currentMinutes < cutoffMinutes
      ? Date.UTC(year, month - 1, day - 1)
      : Date.UTC(year, month - 1, day);

  return new Date(businessDateMs).toISOString().slice(0, 10);
}
