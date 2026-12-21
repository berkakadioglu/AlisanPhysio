/** Time zone maths for the free call's times and for "today" where a client lives. */
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

const WALL_CLOCK_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

export interface LocalDateTime {
  /** Calendar date in the selected timezone, formatted YYYY-MM-DD. */
  date: string;
  /** Wall-clock time in the selected timezone, formatted HH:mm. */
  time: string;
}

export interface ZonedDateTimeParts extends LocalDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export type ZonedDateTimeFailureReason =
  | "invalid_date"
  | "invalid_time"
  | "invalid_time_zone"
  | "nonexistent_local_time"
  | "ambiguous_local_time";

export type ZonedDateTimeResolution =
  | {
      ok: true;
      /** ISO-8601 UTC instant, ready for a timestamptz column. */
      startsAt: string;
      offsetMinutes: number;
    }
  | {
      ok: false;
      reason: ZonedDateTimeFailureReason;
    };

export type ZonedDateTimeDisambiguation = "earlier" | "later" | "reject";

export interface FormattedZonedDateTime extends LocalDateTime {
  dateLabel: string;
  timeLabel: string;
  zoneLabel: string;
  label: string;
}

/** True only for a timezone name understood by the current Intl runtime. */
export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** The browser's time zone, or null when it names none we know. */
export function detectBrowserTimeZone(): string | null {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timeZone && isValidTimeZone(timeZone) ? timeZone : null;
  } catch {
    return null;
  }
}

function wallClockFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = WALL_CLOCK_FORMATTERS.get(timeZone);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat("en-CA-u-ca-gregory-nu-latn", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  WALL_CLOCK_FORMATTERS.set(timeZone, formatter);
  return formatter;
}

function numericPart(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): number {
  const value = parts.find((part) => part.type === type)?.value;
  return Number(value);
}

/** Calendar/wall-clock fields for an instant as seen in `timeZone`. */
export function zonedDateTimeParts(
  instant: string | number | Date,
  timeZone: string,
): ZonedDateTimeParts {
  if (!isValidTimeZone(timeZone)) {
    throw new RangeError(`Invalid IANA timezone: ${timeZone}`);
  }
  const date = new Date(instant);
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError("Invalid instant");
  }

  const parts = wallClockFormatter(timeZone).formatToParts(date);
  const year = numericPart(parts, "year");
  const month = numericPart(parts, "month");
  const day = numericPart(parts, "day");
  const hour = numericPart(parts, "hour");
  const minute = numericPart(parts, "minute");

  return {
    year,
    month,
    day,
    hour,
    minute,
    date: `${year.toString().padStart(4, "0")}-${month
      .toString()
      .padStart(2, "0")}-${day.toString().padStart(2, "0")}`,
    time: `${hour.toString().padStart(2, "0")}:${minute
      .toString()
      .padStart(2, "0")}`,
  };
}

function parseLocalDate(date: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return [year, month, day];
}

function parseLocalTime(time: string): [number, number] | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59
    ? [hour, minute]
    : null;
}

function timezoneOffsetMinutes(instantMs: number, timeZone: string): number {
  const instant = new Date(instantMs);
  const parts = wallClockFormatter(timeZone).formatToParts(instant);
  const asUtc = Date.UTC(
    numericPart(parts, "year"),
    numericPart(parts, "month") - 1,
    numericPart(parts, "day"),
    numericPart(parts, "hour"),
    numericPart(parts, "minute"),
    numericPart(parts, "second"),
  );
  // Intl only exposes whole seconds here. Discard milliseconds before comparing.
  const instantSeconds = Math.trunc(instantMs / 1_000) * 1_000;
  return Math.round((asUtc - instantSeconds) / MINUTE_MS);
}

function hasRequestedWallClock(
  instantMs: number,
  timeZone: string,
  requested: ZonedDateTimeParts,
): boolean {
  const actual = zonedDateTimeParts(instantMs, timeZone);
  return (
    actual.year === requested.year &&
    actual.month === requested.month &&
    actual.day === requested.day &&
    actual.hour === requested.hour &&
    actual.minute === requested.minute
  );
}

/**
 * Resolve a local date/time to a real UTC instant without a date library.
 *
 * Offset candidates are sampled around the requested calendar day and then
 * verified by formatting each candidate back through Intl. That verification
 * is what makes DST gaps/folds safe: nonexistent times return a clear failure,
 * while an ambiguous fall-back time follows the requested disambiguation.
 */
export function resolveZonedDateTime(
  local: LocalDateTime,
  timeZone: string,
  disambiguation: ZonedDateTimeDisambiguation = "earlier",
): ZonedDateTimeResolution {
  const dateParts = parseLocalDate(local.date);
  if (!dateParts) return { ok: false, reason: "invalid_date" };
  const timeParts = parseLocalTime(local.time);
  if (!timeParts) return { ok: false, reason: "invalid_time" };
  if (!isValidTimeZone(timeZone)) {
    return { ok: false, reason: "invalid_time_zone" };
  }

  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  const requested: ZonedDateTimeParts = {
    year,
    month,
    day,
    hour,
    minute,
    date: local.date,
    time: local.time,
  };
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute);

  // A transition can expose two offsets on the same local day. Sampling both
  // sides of it supplies both candidates; formatting back proves validity.
  const sampledOffsets = new Set<number>();
  for (const dayOffset of [-2, -1, 0, 1, 2]) {
    sampledOffsets.add(
      timezoneOffsetMinutes(wallClockAsUtc + dayOffset * DAY_MS, timeZone),
    );
  }

  const matchingInstants = [...sampledOffsets]
    .map((offset) => wallClockAsUtc - offset * MINUTE_MS)
    .filter((instantMs) =>
      hasRequestedWallClock(instantMs, timeZone, requested),
    )
    .sort((a, b) => a - b);

  const uniqueInstants = [...new Set(matchingInstants)];
  if (uniqueInstants.length === 0) {
    return { ok: false, reason: "nonexistent_local_time" };
  }
  if (uniqueInstants.length > 1 && disambiguation === "reject") {
    return { ok: false, reason: "ambiguous_local_time" };
  }

  const instantMs =
    disambiguation === "later"
      ? uniqueInstants[uniqueInstants.length - 1]
      : uniqueInstants[0];
  return {
    ok: true,
    startsAt: new Date(instantMs).toISOString(),
    offsetMinutes: timezoneOffsetMinutes(instantMs, timeZone),
  };
}

/** Add whole calendar days without applying timezone/instant arithmetic. */
export function addLocalDays(date: string, days: number): string {
  const parsed = parseLocalDate(date);
  if (!parsed || !Number.isInteger(days)) {
    throw new RangeError("Invalid local date or day count");
  }
  const [year, month, day] = parsed;
  const result = new Date(Date.UTC(year, month - 1, day + days));
  return result.toISOString().slice(0, 10);
}

/** Localised viewer-facing date, time, and explicit short zone label. */
export function formatZonedDateTime(
  instant: string | number | Date,
  timeZone: string,
  locale = "en",
): FormattedZonedDateTime {
  if (!isValidTimeZone(timeZone)) {
    throw new RangeError(`Invalid IANA timezone: ${timeZone}`);
  }
  const date = new Date(instant);
  if (!Number.isFinite(date.getTime())) throw new RangeError("Invalid instant");

  const dateLabel = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
  const timeFormatter = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const zoneFormatter = new Intl.DateTimeFormat(locale, {
    timeZone,
    timeZoneName: "short",
  });
  const zoneParts = zoneFormatter.formatToParts(date);
  const zoneLabel =
    zoneParts.find((part) => part.type === "timeZoneName")?.value ?? timeZone;
  const timeLabel = timeFormatter.format(date).replace(/^(\d)(:)/, "0$1$2");
  const parts = zonedDateTimeParts(date, timeZone);

  return {
    date: parts.date,
    time: parts.time,
    dateLabel,
    timeLabel,
    zoneLabel,
    label: `${dateLabel} · ${timeLabel} ${zoneLabel}`,
  };
}
