import "server-only";

import { getDatabase } from "./db";
import type {
  ReconciliationException,
  ReconciliationGroup,
  ReconciliationReport,
} from "../types/audit";

type ReconciliationGroupRow = {
  currency: string;
  status: string;
  payment_status: string;
  booking_count: number;
  booking_total: string;
  refund_total: string;
};

type ReconciliationExceptionRow = {
  id: string;
  stay_name: string;
  currency: string;
  status: string;
  payment_status: string;
  total: string;
  refund_amount: string | null;
  reason: string;
};

export async function getInternalReconciliationReport(): Promise<ReconciliationReport> {
  const sql = getDatabase();
  const [groupRowsResult, exceptionRowsResult] = await Promise.all([
    sql`
      SELECT
        currency, status, payment_status,
        COUNT(*)::int AS booking_count,
        COALESCE(SUM(total), 0)::text AS booking_total,
        COALESCE(SUM(refund_amount), 0)::text AS refund_total
      FROM bookings
      GROUP BY currency, status, payment_status
      ORDER BY currency, status, payment_status
    `,
    sql`
      SELECT
        id, stay_name, currency, status, payment_status,
        total::text AS total, refund_amount::text AS refund_amount,
        CASE
          WHEN payment_status = 'blocked'
            THEN 'A blocked payment decision has a persisted booking.'
          WHEN payment_status = 'manual-review'
            THEN 'The booking is awaiting manual payment review; no processor settlement is available.'
          WHEN status = 'cancelled' AND cancelled_at IS NULL
            THEN 'The booking is cancelled but has no cancellation timestamp.'
          WHEN status = 'cancelled' AND refund_amount IS NULL
            THEN 'The booking is cancelled but has no recorded refund amount.'
          WHEN status <> 'cancelled'
            AND (cancelled_at IS NOT NULL OR refund_amount IS NOT NULL)
            THEN 'Cancellation or refund data exists on a non-cancelled booking.'
          WHEN refund_amount < 0 OR refund_amount > total
            THEN 'The recorded refund is outside the booking total.'
        END AS reason
      FROM bookings
      WHERE payment_status = 'blocked'
        OR payment_status = 'manual-review'
        OR (status = 'cancelled' AND
          (cancelled_at IS NULL OR refund_amount IS NULL))
        OR (status <> 'cancelled' AND
          (cancelled_at IS NOT NULL OR refund_amount IS NOT NULL))
        OR refund_amount < 0
        OR refund_amount > total
      ORDER BY created_at DESC
      LIMIT 100
    `,
  ]);

  const groupRows = groupRowsResult as ReconciliationGroupRow[];
  const exceptionRows = exceptionRowsResult as ReconciliationExceptionRow[];
  const groups = groupRows.map(
    (row): ReconciliationGroup => ({
      currency: row.currency,
      bookingStatus: row.status,
      paymentStatus: row.payment_status,
      bookingCount: row.booking_count,
      bookingTotal: row.booking_total,
      refundTotal: row.refund_total,
    }),
  );
  const exceptions = exceptionRows.map(
    (row): ReconciliationException => ({
      bookingId: row.id,
      stayName: row.stay_name,
      currency: row.currency,
      bookingStatus: row.status,
      paymentStatus: row.payment_status,
      total: row.total,
      refundAmount: row.refund_amount ?? undefined,
      reason: row.reason,
    }),
  );
  return {
    generatedAt: new Date().toISOString(),
    mode: "internal-demo-only",
    groups,
    exceptions,
  };
}
