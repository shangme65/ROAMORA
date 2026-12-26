export type AuditActorType = "account" | "staff" | "system" | "anonymous";

export type AuditEvent = {
  id: string;
  actorType: AuditActorType;
  actorId?: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ReconciliationGroup = {
  currency: string;
  bookingStatus: string;
  paymentStatus: string;
  bookingCount: number;
  bookingTotal: string;
  refundTotal: string;
};

export type ReconciliationException = {
  bookingId: string;
  stayName: string;
  currency: string;
  bookingStatus: string;
  paymentStatus: string;
  total: string;
  refundAmount?: string;
  reason: string;
};

export type ReconciliationReport = {
  generatedAt: string;
  mode: "internal-demo-only";
  groups: ReconciliationGroup[];
  exceptions: ReconciliationException[];
};
