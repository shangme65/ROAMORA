import type { SupportCategory, SupportStatus } from "../types/support";

export const supportCategories: SupportCategory[] = [
  "booking",
  "payment",
  "cancellation",
  "refund",
  "property",
  "other",
];

export const supportStatuses: SupportStatus[] = [
  "open",
  "in_progress",
  "waiting_on_traveler",
  "resolved",
  "closed",
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSupportCategory(
  value: unknown,
): value is SupportCategory {
  return (
    typeof value === "string" &&
    supportCategories.includes(value as SupportCategory)
  );
}

export function isSupportStatus(value: unknown): value is SupportStatus {
  return (
    typeof value === "string" && supportStatuses.includes(value as SupportStatus)
  );
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
