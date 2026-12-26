import { isIP } from "node:net";

export type ICalendarEvent = {
  uid: string;
  startDate: string;
  endDate: string;
};

const maximumCalendarBytes = 1_000_000;
const maximumCalendarEvents = 5000;
const maximumDateRangeDays = 1095;

export function validateICalendarFeedUrl(value: string) {
  if (value.length > 2048) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    return (
      url.protocol === "https:" &&
      url.port === "" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      Boolean(hostname) &&
      hostname !== "localhost" &&
      !hostname.endsWith(".localhost") &&
      !hostname.endsWith(".local") &&
      isIP(hostname) === 0
    );
  } catch {
    return false;
  }
}

export function parseICalendar(value: string, today = new Date()) {
  if (
    value.length === 0 ||
    new TextEncoder().encode(value).length > maximumCalendarBytes ||
    !/BEGIN:VCALENDAR/i.test(value)
  ) {
    throw new Error("The calendar response is empty, too large, or not iCalendar.");
  }

  const lines = value
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n");
  const unfolded: string[] = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }

  const events: ICalendarEvent[] = [];
  let current: Map<string, string> | undefined;
  let calendarFound = false;
  let calendarEnded = false;
  for (const line of unfolded) {
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const property = line.slice(0, separator).split(";")[0].toUpperCase();
    const propertyValue = line.slice(separator + 1);
    if (property === "BEGIN" && propertyValue.toUpperCase() === "VCALENDAR") {
      if (calendarFound || calendarEnded) {
        throw new Error("The calendar contains multiple calendar sections.");
      }
      calendarFound = true;
    } else if (
      property === "END" &&
      propertyValue.toUpperCase() === "VCALENDAR"
    ) {
      if (!calendarFound || calendarEnded || current) {
        throw new Error("The calendar file is incomplete.");
      }
      calendarEnded = true;
    } else if (
      property === "BEGIN" &&
      propertyValue.toUpperCase() === "VEVENT"
    ) {
      if (!calendarFound || calendarEnded || current) {
        throw new Error("The calendar contains an invalid event section.");
      }
      current = new Map();
    } else if (
      property === "END" &&
      propertyValue.toUpperCase() === "VEVENT"
    ) {
      if (!current) throw new Error("The calendar contains an unmatched event.");
      if ((current.get("STATUS") ?? "").toUpperCase() !== "CANCELLED") {
        if (current.has("RRULE")) {
          throw new Error(
            "Recurring calendar events are not supported; export individual dates.",
          );
        }
        const startDate = parseCalendarDate(current.get("DTSTART"));
        const endDate = parseCalendarDate(current.get("DTEND"));
        const uid =
          current.get("UID")?.trim() ||
          `${startDate}-${endDate}-${events.length}`;
        if (!startDate || !endDate || endDate <= startDate || uid.length > 500) {
          throw new Error("The calendar contains an invalid booking event.");
        }
        const start = new Date(`${startDate}T00:00:00Z`);
        const end = new Date(`${endDate}T00:00:00Z`);
        const todayDate = new Date(today);
        todayDate.setUTCHours(0, 0, 0, 0);
        const latest = new Date(todayDate);
        latest.setUTCDate(latest.getUTCDate() + maximumDateRangeDays);
        if (end > todayDate && start <= latest) {
          events.push({ uid, startDate, endDate });
          if (events.length > maximumCalendarEvents) {
            throw new Error("The calendar contains too many booking events.");
          }
        }
      }
      current = undefined;
    } else if (current) {
      const key = line.slice(0, separator).split(";")[0].toUpperCase();
      current.set(key, propertyValue);
    }
  }
  if (!calendarFound || !calendarEnded || current) {
    throw new Error("The calendar file is incomplete.");
  }
  const seenUids = new Set<string>();
  for (const event of events) {
    if (seenUids.has(event.uid)) {
      throw new Error("The calendar contains duplicate booking event IDs.");
    }
    seenUids.add(event.uid);
  }
  return events;
}

function parseCalendarDate(value: string | undefined) {
  if (!value) return undefined;
  const date = value.match(
    /^(\d{4})(\d{2})(\d{2})(?:T\d{6}(?:\.\d+)?(?:Z|[+-]\d{4})?)?$/,
  );
  if (!date) return undefined;
  const normalized = `${date[1]}-${date[2]}-${date[3]}`;
  const parsed = new Date(`${normalized}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === normalized
    ? normalized
    : undefined;
}
