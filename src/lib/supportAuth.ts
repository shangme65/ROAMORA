import "server-only";

import { timingSafeEqual } from "node:crypto";

export function hasSupportStaffAccess(request: Request) {
  const expected = process.env.SUPPORT_STAFF_SECRET?.trim();
  const supplied = request.headers.get("x-support-key")?.trim();
  if (!expected || !supplied) return false;

  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  );
}
