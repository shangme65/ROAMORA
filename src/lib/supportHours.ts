export type SupportHoursSnapshot = {
  configured: boolean;
  timezone?: string;
  days?: number[];
  opensAt?: string;
  closesAt?: string;
  isOpen?: boolean;
};

export function getSupportHoursSnapshot(now = new Date()): SupportHoursSnapshot {
  const timezone = process.env.SUPPORT_TIMEZONE?.trim();
  const opensAt = process.env.SUPPORT_OPEN_TIME?.trim();
  const closesAt = process.env.SUPPORT_CLOSE_TIME?.trim();
  const days = (process.env.SUPPORT_OPEN_DAYS ?? "")
    .split(",")
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value >= 1 && value <= 7);
  if (!timezone || !opensAt || !closesAt || days.length === 0 ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(opensAt) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(closesAt)) return { configured: false };
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const weekdayNumbers: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
    const weekday = parts.find((part) => part.type === "weekday")?.value;
    const localDay = weekdayNumbers[weekday ?? ""] ?? 0;
    const hour = Number(parts.find((part) => part.type === "hour")?.value ?? -1);
    const minute = Number(parts.find((part) => part.type === "minute")?.value ?? -1);
    const currentMinutes = hour * 60 + minute;
    const openMinutes = Number(opensAt.slice(0, 2)) * 60 + Number(opensAt.slice(3));
    const closeMinutes = Number(closesAt.slice(0, 2)) * 60 + Number(closesAt.slice(3));
    return { configured: true, timezone, days, opensAt, closesAt,
      isOpen: days.includes(localDay) && currentMinutes >= openMinutes && currentMinutes < closeMinutes };
  } catch {
    return { configured: false };
  }
}
